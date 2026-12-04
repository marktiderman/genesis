import type {
  AuthChangeEvent,
  Provider,
  Session,
  SupabaseClient,
} from "@supabase/supabase-js";
import { getChrome, type StorageChange } from "../chrome";

/**
 * @marktiderman/genesis-extension/supabase: a Supabase session in a Chrome
 * extension. It's kept in `chrome.storage` (an extension has no shared
 * `localStorage`: the service worker has none at all), signed in with
 * `chrome.identity.launchWebAuthFlow` (PKCE), and followed across the
 * service worker and every page. `@supabase/supabase-js` is a peer
 * dependency; React's `useExtensionSession` is in `./supabase/react`.
 *
 *   const supabase = createClient(url, key, { auth: extensionAuthOptions() });
 *   keepSessionSaved(supabase);
 *   await signInWithWebAuthFlow(supabase, { provider: "github" });
 */

/** Anything with Supabase's `auth`: a `SupabaseClient` of any schema. */
export interface AuthClient {
  auth: SupabaseClient["auth"];
}

/** The storage shape supabase-js takes for `auth.storage`. */
export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** Where the session is kept: `local` survives a browser restart, `session` doesn't. */
export type SessionArea = "local" | "session";

/** The storage key the session is kept under, unless you choose another. */
export const DEFAULT_SESSION_KEY = "genesis-extension:supabase-auth";

function area(name: SessionArea) {
  const store = getChrome().storage[name];
  if (!store)
    throw new Error(
      `genesis-extension: chrome.storage.${name} isn't available here.`,
    );
  return store;
}

/** supabase-js `auth.storage` on `chrome.storage.local` (or `.session`). */
export function chromeSessionStorage({
  area: name = "local",
}: { area?: SessionArea } = {}): SessionStorage {
  return {
    async getItem(key) {
      const value = (await area(name).get(key))[key];
      if (value == null) return null;
      return typeof value === "string" ? value : JSON.stringify(value);
    },
    async setItem(key, value) {
      await area(name).set({ [key]: value });
    },
    async removeItem(key) {
      await area(name).remove(key);
    },
  };
}

export interface ExtensionAuthOptions {
  storageKey?: string;
  area?: SessionArea;
}

/**
 * The `auth` options for `createClient` in an extension: the session in
 * `chrome.storage`, the PKCE flow, refreshed automatically, and never read
 * from the page's address (an extension page's address isn't a callback).
 */
export function extensionAuthOptions({
  storageKey = DEFAULT_SESSION_KEY,
  area: name = "local",
}: ExtensionAuthOptions = {}) {
  return {
    storage: chromeSessionStorage({ area: name }),
    storageKey,
    flowType: "pkce" as const,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  };
}

export type WebAuthFlowOptions = {
  /** Show the sign-in window (default); `false` tries silently and fails if the provider needs the user. */
  interactive?: boolean;
} & (
  | {
      /** Sign in with this OAuth provider through Supabase (PKCE). */
      provider: Provider;
      scopes?: string;
      queryParams?: Record<string, string>;
    }
  | {
      /**
       * The address to open, or a function from the redirect address
       * (`chrome.identity.getRedirectURL()`) to it. For PKCE, make it with
       * the same client (`signInWithOAuth` with `skipBrowserRedirect`), so
       * the client keeps the code verifier.
       */
      authorizeUrl: string | ((redirectTo: string) => string | Promise<string>);
    }
);

/**
 * Sign in with `chrome.identity.launchWebAuthFlow`: open the provider's
 * sign-in in Chrome's own window, take the address it comes back to, and
 * turn its code into a session (or keep its tokens, for an implicit flow).
 * Resolves with the session; throws when the user cancels or the provider
 * refuses.
 *
 * Needs the `identity` permission, and the redirect address
 * (`https://<extension-id>.chromiumapp.org/`) in the Supabase project's
 * allowed redirect URLs.
 */
export async function signInWithWebAuthFlow(
  client: AuthClient,
  options: WebAuthFlowOptions,
): Promise<Session> {
  const identity = getChrome().identity;
  if (!identity)
    throw new Error(
      "genesis-extension: chrome.identity isn't available (add the identity permission).",
    );
  const redirectTo = identity.getRedirectURL();
  let url: string;
  if ("provider" in options) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: options.provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        scopes: options.scopes,
        queryParams: options.queryParams,
      },
    });
    if (error) throw error;
    if (!data.url) throw new Error("genesis-extension: no sign-in address.");
    url = data.url;
  } else {
    url =
      typeof options.authorizeUrl === "function"
        ? await options.authorizeUrl(redirectTo)
        : options.authorizeUrl;
  }
  const back = await identity.launchWebAuthFlow({
    url,
    interactive: options.interactive ?? true,
  });
  if (!back) throw new Error("genesis-extension: sign-in was cancelled.");
  const returned = new URL(back);
  if (returned.origin !== new URL(redirectTo).origin)
    throw new Error("genesis-extension: sign-in came back somewhere else.");
  const query = returned.searchParams;
  const hash = new URLSearchParams(returned.hash.slice(1));
  const read = (name: string) => query.get(name) ?? hash.get(name);
  const refused = read("error_description") ?? read("error");
  if (refused) throw new Error(refused);
  const code = query.get("code");
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session;
  }
  const access_token = hash.get("access_token");
  const refresh_token = hash.get("refresh_token");
  if (access_token && refresh_token) {
    const { data, error } = await client.auth.setSession({
      access_token,
      refresh_token,
    });
    if (error) throw error;
    if (!data.session) throw new Error("genesis-extension: no session.");
    return data.session;
  }
  throw new Error("genesis-extension: sign-in returned no code.");
}

/** The events after which the session is saved again. */
const SAVED_ON: AuthChangeEvent[] = [
  "SIGNED_IN",
  "TOKEN_REFRESHED",
  "USER_UPDATED",
];

/**
 * Keep the session saved and shared: save it again after every sign-in,
 * token refresh and user update (awaited, so it's on disk before a service
 * worker goes idle), remove it on sign-out, and take a session another
 * context saved (the service worker refreshed it, a page signed in or out).
 * Each context then uses the newest refresh token, never one another
 * context has already spent. Use the same `storageKey` and `area` as the
 * client's `extensionAuthOptions`. Returns a function that stops.
 */
export function keepSessionSaved(
  client: AuthClient,
  {
    storageKey = DEFAULT_SESSION_KEY,
    area: name = "local",
  }: ExtensionAuthOptions = {},
): () => void {
  const storage = chromeSessionStorage({ area: name });
  let current: string | undefined;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (SAVED_ON.includes(event) && session) {
      current = session.refresh_token;
      // Not awaited inside the callback: supabase-js runs it under its own lock.
      void storage
        .setItem(storageKey, JSON.stringify(session))
        .catch(() => undefined);
    } else if (event === "SIGNED_OUT") {
      current = undefined;
      void storage.removeItem(storageKey).catch(() => undefined);
    }
  });
  const onChanged = (
    changes: Record<string, StorageChange>,
    areaName: string,
  ) => {
    const change = changes[storageKey];
    if (areaName !== name || !change) return;
    if (change.newValue == null) {
      if (current !== undefined) {
        current = undefined;
        void client.auth.signOut({ scope: "local" }).catch(() => undefined);
      }
      return;
    }
    let saved: Partial<Session> | null = null;
    try {
      saved =
        typeof change.newValue === "string"
          ? (JSON.parse(change.newValue) as Partial<Session>)
          : (change.newValue as Partial<Session>);
    } catch {
      return;
    }
    if (
      !saved?.access_token ||
      !saved.refresh_token ||
      saved.refresh_token === current
    )
      return;
    const next = {
      access_token: saved.access_token,
      refresh_token: saved.refresh_token,
    };
    current = next.refresh_token;
    // This context's own write (supabase-js saves through the same key)
    // needs nothing: only a session another context saved is taken.
    void client.auth
      .getSession()
      .then(({ data: own }) =>
        own.session?.refresh_token === next.refresh_token
          ? undefined
          : client.auth.setSession(next),
      )
      .catch(() => undefined);
  };
  const events = getChrome().storage.onChanged;
  events.addListener(onChanged);
  return () => {
    data.subscription.unsubscribe();
    events.removeListener(onChanged);
  };
}
