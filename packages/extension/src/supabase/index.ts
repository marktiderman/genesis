import type { Provider, Session, SupabaseClient } from "@supabase/supabase-js";
import { getChrome, type StorageChange } from "../chrome";

/**
 * @marktiderman/genesis-extension/supabase: a Supabase session in a Chrome
 * extension. It's kept in `chrome.storage` (an extension has no shared
 * `localStorage`: the service worker has none at all), signed in with
 * `chrome.identity.launchWebAuthFlow` (PKCE), and followed in every page and
 * the service worker. `@supabase/supabase-js` is a peer dependency; React's
 * `useExtensionSession` is in `./supabase/react`.
 *
 *   const supabase = createClient(url, key, { auth: extensionAuthOptions() });
 *   await signInWithWebAuthFlow(supabase, { provider: "github" });
 *   onExtensionSession(supabase, (session) => render(session));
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

export interface SessionStorageOptions {
  area?: SessionArea;
  /**
   * Keep content scripts out of the area the session is in (default true):
   * before its first read or write, the area's access level is set to
   * `TRUSTED_CONTEXTS`, so only the extension's own pages and its service
   * worker can read the refresh token. If that can't be done, reads and
   * writes fail rather than use an area content scripts can read. Content scripts run in pages a site
   * controls, and `chrome.storage.local` is open to them by default. This
   * covers the whole area: a content script of yours that reads other keys
   * in `local` loses them too (send it what it needs by message instead), or
   * pass `false` and keep the session in `area: "session"` (closed to
   * content scripts already, but gone when the browser closes).
   */
  trustedOnly?: boolean;
}

/** supabase-js `auth.storage` on `chrome.storage.local` (or `.session`). */
export function chromeSessionStorage({
  area: name = "local",
  trustedOnly = true,
}: SessionStorageOptions = {}): SessionStorage {
  let closed: Promise<void> | undefined;
  // `session` is closed to content scripts already. For `local`, the session
  // is never read or written until the area is closed: if Chrome can't close
  // it (no setAccessLevel, or a refusal), every call fails, and tries again
  // next time, rather than keep the token where content scripts can read it.
  const open = async () => {
    const store = area(name);
    if (!trustedOnly || name === "session") return store;
    if (!store.setAccessLevel)
      throw new Error(
        "genesis-extension: chrome.storage.local can't be closed to content scripts here (Chrome 102+); pass trustedOnly: false to keep the session there anyway.",
      );
    closed ??= store
      .setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })
      .catch((error: unknown) => {
        closed = undefined;
        throw error;
      });
    await closed;
    return store;
  };
  return {
    async getItem(key) {
      const value = (await (await open()).get(key))[key];
      if (value == null) return null;
      return typeof value === "string" ? value : JSON.stringify(value);
    },
    async setItem(key, value) {
      await (await open()).set({ [key]: value });
    },
    async removeItem(key) {
      await (await open()).remove(key);
    },
  };
}

export interface ExtensionAuthOptions extends SessionStorageOptions {
  storageKey?: string;
}

/**
 * The `auth` options for `createClient` in an extension: the session in
 * `chrome.storage`, the PKCE flow, refreshed automatically, and never read
 * from the page's address (an extension page's address isn't a callback).
 * supabase-js saves the session through this storage on every sign-in and
 * token refresh, and reads it from there each time, so every context with a
 * client on the same key uses the newest refresh token.
 */
export function extensionAuthOptions({
  storageKey = DEFAULT_SESSION_KEY,
  area: name = "local",
  trustedOnly = true,
}: ExtensionAuthOptions = {}) {
  return {
    storage: chromeSessionStorage({ area: name, trustedOnly }),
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
       * (`chrome.identity.getRedirectURL()`) to it. Make it with the same
       * client (`signInWithOAuth` with `skipBrowserRedirect` and the PKCE
       * flow), so the client keeps the code verifier that binds the code it
       * comes back with to this sign-in.
       */
      authorizeUrl: string | ((redirectTo: string) => string | Promise<string>);
      /**
       * Also take tokens in the fragment (`#access_token=…`, an implicit
       * flow). Off by default: nothing binds such tokens to this sign-in, so
       * anything that can land the flow on that address could sign the user
       * in to another account. Turn it on only for a provider that has no
       * PKCE, and only if that's acceptable.
       */
      allowImplicitTokens?: boolean;
    }
);

/**
 * Sign in with `chrome.identity.launchWebAuthFlow`: open the provider's
 * sign-in in Chrome's own window, take the address it comes back to, and
 * turn its code into a session. Resolves with the session; throws when the
 * user cancels or the provider refuses.
 *
 * Call it from the side panel, the options page or the service worker (a
 * page can ask the worker with a message), never from the toolbar popup:
 * Chrome's sign-in window takes the focus, which closes the popup and ends
 * its script before the code comes back.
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
    if (!("authorizeUrl" in options) || !options.allowImplicitTokens)
      throw new Error(
        "genesis-extension: sign-in returned tokens instead of a code (use the PKCE flow, or allowImplicitTokens).",
      );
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

/**
 * Call `listener` with the session now, and again whenever it changes: here
 * (sign-in, token refresh, sign-out) or in another context of the extension
 * (the service worker refreshed it, the options page signed in or out),
 * which supabase-js doesn't report to this client by itself. On a change
 * in storage it reads the session again with `getSession()`, which reads
 * the newest saved one; it never writes a session back, so no context can
 * put a refresh token another has already spent over a newer one. Use the
 * same `storageKey` and
 * `area` as the client's `extensionAuthOptions`. Returns a function that
 * stops.
 */
export function onExtensionSession(
  client: AuthClient,
  listener: (session: Session | null) => void,
  {
    storageKey = DEFAULT_SESSION_KEY,
    area: name = "local",
  }: ExtensionAuthOptions = {},
): () => void {
  let live = true;
  let last: string | undefined;
  // Auth events reach the listener even with the same tokens (USER_UPDATED
  // keeps both); the first session and a re-read only when they're new.
  const emit = (session: Session | null, always = false) => {
    if (!live) return;
    const key = session
      ? `${session.access_token} ${session.refresh_token} ${session.user?.updated_at ?? ""}`
      : "";
    if (key === last && !always) return;
    last = key;
    listener(session);
  };
  // Reads one at a time (supabase-js hands concurrent getSession() calls the
  // read already in flight, which may predate the change): a change during a
  // read reads again after it. A read overtaken by a change or an auth event
  // is dropped.
  let reading = false;
  let dirty = false;
  let events = 0;
  const reread = async () => {
    dirty = true;
    if (reading) return;
    reading = true;
    while (dirty && live) {
      dirty = false;
      const at = events;
      try {
        const { data, error } = await client.auth.getSession();
        // A failed read isn't a sign-out: keep the last session.
        if (!error && !dirty && at === events) emit(data.session);
      } catch {
        /* as a failed read; a later change reads again */
      }
    }
    reading = false;
  };
  const { data } = client.auth.onAuthStateChange((event, session) => {
    events++;
    emit(session, event !== "INITIAL_SESSION");
  });
  const onChanged = (
    changes: Record<string, StorageChange>,
    areaName: string,
  ) => {
    if (areaName === name && changes[storageKey]) void reread();
  };
  const changed = getChrome().storage.onChanged;
  changed.addListener(onChanged);
  void reread();
  return () => {
    live = false;
    data.subscription.unsubscribe();
    changed.removeListener(onChanged);
  };
}
