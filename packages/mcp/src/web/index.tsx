/**
 * The web screens an MCP server on Supabase Auth needs: the consent page Supabase's OAuth server
 * sends the person to (`OAuthConsentPage`), and the list of apps they connected, with Disconnect
 * (`ConnectedAppsPanel`). On genesis-ui, router-agnostic: the app's route reads
 * `?authorization_id` and passes it in, and says how to send a signed-out person to sign in.
 */
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, InlineAlert, SettingsRow, Spinner, toast } from "@marktiderman/genesis-ui";
import { AuthPage } from "@marktiderman/genesis-ui/layout";
import { DEFAULT_REDIRECT_POLICY, isAutoForwardPermitted, isRedirectPermitted, toRedirectKind } from "../redirects";
import type { RedirectPolicy } from "../settings";

/** An Auth error, as the consent page reads one. @stability Experimental */
export interface OAuthErrorLike {
  readonly message: string;
}

/**
 * What the consent page uses of a Supabase client: `auth.getUser` and three of `auth.oauth`'s
 * methods. The app's browser client (`SupabaseClient`) fits.
 *
 * @stability Experimental
 */
export interface ConsentAuthClient {
  readonly auth: {
    getUser(): Promise<{ data: { user: { id: string; email?: string | null | undefined } | null } }>;
    readonly oauth: {
      getAuthorizationDetails(authorizationId: string): Promise<{ data: unknown; error: OAuthErrorLike | null }>;
      approveAuthorization(authorizationId: string, options?: { skipBrowserRedirect?: boolean }): Promise<{ data: unknown; error: OAuthErrorLike | null }>;
      denyAuthorization(authorizationId: string, options?: { skipBrowserRedirect?: boolean }): Promise<{ data: unknown; error: OAuthErrorLike | null }>;
    };
  };
}

/** @stability Experimental */
export interface OAuthConsentPageProps {
  /** The app's browser Supabase client. */
  client: ConsentAuthClient;
  /** The request's id: the `authorization_id` search parameter Supabase sends. */
  authorizationId: string | null | undefined;
  /** The app's name, as people know it. */
  appName: string;
  /** The app's mark, above the headline. */
  logo?: ReactNode;
  /** Send a signed-out person to sign in, and back to `returnTo` (this page's path and query). */
  onSignedOut: (returnTo: string) => void;
  /** Where the browser may go back to (`toMcpSettings(…).redirects`). Default: loopback only. */
  redirects?: RedirectPolicy;
  /** Where the person disconnects an app later ("You can disconnect it any time in Settings."). */
  disconnectHint?: ReactNode;
  /** Sends the browser on. Default `window.location.replace`. */
  onLeave?: (url: string) => void;
  testID?: string;
}

type View =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "framed" }
  | { kind: "refused"; host: string }
  | {
      kind: "confirm";
      client: string;
      host: string;
      redirect: "listed" | "loopback" | "allowed";
      email: string;
      userId: string;
      busy: boolean;
      /** An already-approved request's callback: Allow goes there, nothing more is approved. */
      approvedUrl?: string;
    }
  | { kind: "going" }
  | { kind: "failed"; message: string };

function hostOf(url: string | null | undefined): string {
  try {
    const u = new URL(url ?? "");
    return u.hostname === "127.0.0.1" || u.hostname === "[::1]" || u.hostname === "localhost" ? "a program on this computer" : u.host;
  } catch {
    return "an unknown address";
  }
}

function redirectUrlOf(data: unknown): string | null {
  const url = (data as { redirect_url?: unknown } | null)?.redirect_url;
  return typeof url === "string" ? url : null;
}

function isFramed(): boolean {
  try {
    return window.top !== window.self;
  } catch {
    // Reading a cross-origin top throws: that is a frame too.
    return true;
  }
}

/**
 * The page Supabase Auth's OAuth server sends a person to (its authorization path) when an MCP
 * client asks to connect. Nothing is granted until they press Allow for the account it shows.
 *
 * - Framed, it shows no Allow and reads nothing (a page that frames it could get the click). Send
 *   `Content-Security-Policy: frame-ancestors 'none'` on the route too.
 * - It names the app, the account, and where the app sends them back to. A callback outside
 *   `redirects` gets no Allow button and no redirect, not even a deny one.
 * - A loopback callback (a program on this computer) is shown with a warning.
 * - An already-approved request goes straight back only to a listed https callback; anything else
 *   is asked again.
 * - Before approving, it checks the signed-in account is still the one it showed.
 *
 * @stability Experimental
 */
export function OAuthConsentPage(props: OAuthConsentPageProps) {
  const { client, authorizationId, appName, onSignedOut } = props;
  const policy = props.redirects ?? DEFAULT_REDIRECT_POLICY;
  const leave = props.onLeave ?? ((url: string) => window.location.replace(url));
  const testID = props.testID ?? "oauth-consent";
  const [view, setView] = useState<View>({ kind: "loading" });
  const policyRef = useRef(policy);
  policyRef.current = policy;
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const signedOutRef = useRef(onSignedOut);
  signedOutRef.current = onSignedOut;

  useEffect(() => {
    if (!authorizationId) {
      setView({ kind: "invalid" });
      return;
    }
    if (isFramed()) {
      setView({ kind: "framed" });
      return;
    }
    let live = true;
    void (async () => {
      const { data } = await client.auth.getUser();
      if (!live) return;
      if (!data.user) {
        signedOutRef.current(`${window.location.pathname}${window.location.search}`);
        return;
      }
      const user = { email: data.user.email || "your account", userId: data.user.id };
      const details = await client.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!live) return;
      const found = details.data as { client?: { name?: unknown }; redirect_uri?: unknown } | null;
      if (details.error || !found) {
        setView({ kind: "failed", message: "This request has expired or was already answered. Connect again from the app you started in." });
        return;
      }
      if (!found.client) {
        // Already approved for this login: Supabase answers with the callback, code included.
        const url = redirectUrlOf(found);
        const kind = toRedirectKind(url, policyRef.current);
        if (url && isAutoForwardPermitted(url, policyRef.current)) {
          setView({ kind: "going" });
          leaveRef.current(url);
        } else if (url && kind !== "refused") {
          setView({ kind: "confirm", client: "An app you connected before", host: hostOf(url), redirect: kind, busy: false, approvedUrl: url, ...user });
        } else {
          setView({ kind: "refused", host: hostOf(url) });
        }
        return;
      }
      const redirectUri = typeof found.redirect_uri === "string" ? found.redirect_uri : null;
      const kind = toRedirectKind(redirectUri, policyRef.current);
      if (kind === "refused") {
        setView({ kind: "refused", host: hostOf(redirectUri) });
        // Answer the request without sending the browser anywhere: the callback isn't trusted.
        void client.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true }).catch(() => {
          // The request then expires on its own; nothing to tell the person.
        });
        return;
      }
      const name = typeof found.client.name === "string" && found.client.name.trim() ? found.client.name : "An app";
      setView({ kind: "confirm", client: name, host: hostOf(redirectUri), redirect: kind, busy: false, ...user });
    })();
    return () => {
      live = false;
    };
  }, [authorizationId, client]);

  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    status.current?.focus();
  }, [view.kind]);

  async function decide(allow: boolean) {
    if (view.kind !== "confirm" || view.busy || !authorizationId || isFramed()) return;
    setView({ ...view, busy: true });
    // Only for the account this page showed.
    const { data } = await client.auth.getUser();
    if (data.user?.id !== view.userId) {
      setView({ kind: "failed", message: "You're now signed in as someone else. Connect again from the app you started in." });
      return;
    }
    if (view.approvedUrl) {
      if (!allow) {
        setView({ kind: "failed", message: "Not connected. You can close this page." });
        return;
      }
      setView({ kind: "going" });
      leave(view.approvedUrl);
      return;
    }
    const result = allow
      ? await client.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await client.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    const url = redirectUrlOf(result.data);
    if (result.error || !url || !isRedirectPermitted(url, policy)) {
      setView({ kind: "failed", message: "That didn't work. Connect again from the app you started in." });
      return;
    }
    setView({ kind: "going" });
    leave(url);
  }

  const headline =
    view.kind === "confirm"
      ? `Connect ${view.client} to ${appName}?`
      : view.kind === "refused"
        ? "This app can't be connected"
        : view.kind === "invalid" || view.kind === "framed"
          ? "This link isn't from a connection request"
          : view.kind === "failed"
            ? "Not connected"
            : "Connecting…";

  return (
    <AuthPage testID={testID} branding={{ ...(props.logo ? { logo: props.logo } : {}), headline, subhead: appName }}>
      <div ref={status} tabIndex={-1} aria-live="polite" className="outline-none">
        {(view.kind === "loading" || view.kind === "going") && (
          <div className="flex justify-center py-6" role="status">
            <Spinner aria-label="Connecting" />
          </div>
        )}
        {view.kind === "confirm" && (
          <div className="flex flex-col gap-4">
            <p className="text-center text-sm text-muted-foreground">
              {view.client} will act as <strong className="text-foreground">{view.email}</strong>: it can see and change
              everything you can in {appName}, and every change is recorded as yours. It sends you back to{" "}
              <strong className="text-foreground">{view.host}</strong>. Only allow an app you just asked to connect.
              {props.disconnectHint ? <> {props.disconnectHint}</> : null}
            </p>
            {view.redirect === "loopback" && (
              <InlineAlert
                variant="warning"
                testID={`${testID}-loopback`}
                title="This sends you back to a program on this computer"
                description="Any program on your computer can claim to be this app. Allow only if you just started this connection yourself, from a program you trust."
              />
            )}
            {view.redirect === "allowed" && (
              <InlineAlert
                variant="warning"
                testID={`${testID}-unlisted`}
                title={`${view.host} isn't one of the apps ${appName} knows`}
                description="Anyone can register an app under any name. Allow only if you trust where it sends you."
              />
            )}
            <div className="flex flex-col gap-2">
              <Button data-testid={`${testID}-allow`} disabled={view.busy} aria-busy={view.busy} onClick={() => void decide(true)}>
                {view.busy && <Spinner aria-hidden="true" />}
                Allow
              </Button>
              <Button data-testid={`${testID}-deny`} variant="outline" disabled={view.busy} onClick={() => void decide(false)}>
                Deny
              </Button>
            </div>
          </div>
        )}
        {view.kind === "refused" && (
          <p className="text-center text-sm text-muted-foreground">
            It would send you back to <strong className="text-foreground">{view.host}</strong>, which {appName} doesn't connect
            to. Nothing was shared. You can close this page.
          </p>
        )}
        {view.kind === "invalid" && (
          <p className="text-center text-sm text-muted-foreground">Start the connection from the app you want to connect.</p>
        )}
        {view.kind === "framed" && (
          <p className="text-center text-sm text-muted-foreground">Open this page in its own tab, from the app you want to connect.</p>
        )}
        {view.kind === "failed" && <p className="text-center text-sm text-muted-foreground">{view.message}</p>}
      </div>
    </AuthPage>
  );
}

// ---- Connected apps ----------------------------------------------------------------------------

/** One app the person connected, as Supabase Auth lists it. @stability Experimental */
export interface OAuthGrant {
  readonly client: { readonly id: string; readonly name: string; readonly uri?: string; readonly logo_uri?: string };
  readonly scopes: readonly string[];
  readonly granted_at: string;
}

/** What the connected-apps list uses of a Supabase client. The app's `SupabaseClient` fits. @stability Experimental */
export interface GrantsAuthClient {
  readonly auth: {
    readonly oauth: {
      listGrants(): Promise<{ data: readonly OAuthGrant[] | null; error: OAuthErrorLike | null }>;
      revokeGrant(options: { clientId: string }): Promise<{ error: OAuthErrorLike | null }>;
    };
  };
}

const GRANTS_KEY = ["genesis-mcp", "oauth-grants"] as const;

/**
 * The apps the signed-in person connected (Supabase Auth's OAuth grants). Needs a
 * `QueryClientProvider`.
 *
 * @stability Experimental
 */
export function useOAuthGrants(client: GrantsAuthClient): UseQueryResult<readonly OAuthGrant[]> {
  return useQuery({
    queryKey: GRANTS_KEY,
    queryFn: async () => {
      const { data, error } = await client.auth.oauth.listGrants();
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    staleTime: 30_000,
  });
}

/** @stability Experimental */
export interface ConnectedAppsPanelProps {
  client: GrantsAuthClient;
  /** Shown first: how to connect an app (the server's address, say). */
  intro?: ReactNode;
  /** After an app is disconnected. */
  onRevoked?: (clientId: string) => void;
  testID?: string;
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The apps the person connected through the consent page, each with Disconnect, which revokes the
 * grant: its sessions end, and the MCP server refuses its token on the next call. Reconnecting
 * undoes it, so there is no confirm step. Needs a `QueryClientProvider`.
 *
 * @stability Experimental
 */
export function ConnectedAppsPanel(props: ConnectedAppsPanelProps) {
  const testID = props.testID ?? "connected-apps";
  const qc = useQueryClient();
  const grants = useOAuthGrants(props.client);
  const [busy, setBusy] = useState<string | null>(null);

  async function disconnect(clientId: string, name: string) {
    setBusy(clientId);
    try {
      const { error } = await props.client.auth.oauth.revokeGrant({ clientId });
      if (error) toast.error(`${name} wasn't disconnected. Try again.`);
      else {
        toast.success(`${name} is disconnected.`);
        props.onRevoked?.(clientId);
      }
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: GRANTS_KEY });
    }
  }

  const list = grants.data ?? [];
  return (
    <div data-testid={testID}>
      {props.intro}
      {grants.isPending && (
        <div className="flex justify-center py-4" role="status">
          <Spinner aria-label="Loading connected apps" />
        </div>
      )}
      {grants.isError && <p className="py-2 text-sm text-muted-foreground">Your connected apps couldn't be read.</p>}
      {grants.isSuccess && list.length === 0 && <p className="py-2 text-sm text-muted-foreground">No apps are connected.</p>}
      {list.map((g) => {
        const name = g.client.name || "An app";
        const since = when(g.granted_at);
        const site = g.client.uri ? hostOf(g.client.uri) : null;
        const description = [since ? `Connected ${since}.` : null, site ? `From ${site}.` : null, g.scopes.length ? `Scopes: ${g.scopes.join(", ")}.` : null]
          .filter(Boolean)
          .join(" ");
        return (
          <SettingsRow key={g.client.id} label={name} description={description}>
            <Button
              data-testid={`${testID}-disconnect-${g.client.id}`}
              variant="outline"
              disabled={busy === g.client.id}
              aria-busy={busy === g.client.id}
              onClick={() => void disconnect(g.client.id, name)}
            >
              Disconnect
            </Button>
          </SettingsRow>
        );
      })}
    </div>
  );
}
