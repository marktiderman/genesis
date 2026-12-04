/**
 * Supabase Auth as the MCP server's authorization server (its OAuth 2.1 server). An MCP client
 * signs the person in there and sends the access token as a Bearer token. The verifier accepts only
 * a token issued for this server: one with a `client_id` (an OAuth client's) and this server's
 * address as its audience, which the access-token hook (migration 0001) stamps. It then checks at
 * Supabase Auth's `/oauth/userinfo` that the token is genuine and its connection still live, so a
 * connection the person ended stops at once. The server then talks to Supabase as that person, with
 * the publishable key, under row level security: never the service key, which is refused.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { toResourceMetadata, type OAuthProtectedResourceMetadata } from "../metadata";
import { readBearerToken, type TokenVerifier, type VerifyResult } from "../verify";

/** Who a token signs in as, per Supabase Auth: the HTTP status, and the login's id. A test seam. @stability Experimental */
export type TokenIdentity = (request: { url: string; publishableKey: string; token: string; kind: "oauth" | "app" }) => Promise<{
  status: number;
  sub?: string;
}>;

/** @stability Experimental */
export interface SupabaseVerifierOptions {
  /** The project's URL (`https://<project>.supabase.co`, or the local stack's). */
  readonly url: string;
  readonly publishableKey: string;
  /** The audiences accepted: the endpoint's canonical URL(s), as the hook stamps them (`mcp.resources`). */
  readonly resource: string | readonly string[];
  /** Accept the app's own sign-in tokens too (no `client_id`), as a first-party CLI sends. Default false. */
  readonly acceptAppSessions?: boolean;
  /** Which OAuth clients may call. Default: any client the person approved. A refused one gets 403. */
  readonly allowClient?: (clientId: string) => boolean;
  /** How long a positive live check is remembered, in seconds (0 to 60; default 0, every call). */
  readonly livenessCacheSeconds?: number;
  /** How long the live check may take. Default 10 000 ms. */
  readonly timeoutMs?: number;
  /** Replaces the live check (tests). Default: Supabase Auth's `/oauth/userinfo` (`/user` for app sessions). */
  readonly identity?: TokenIdentity;
  /** The fetch the default live check uses. */
  readonly fetch?: typeof fetch;
}

/**
 * A JWT's payload, unverified: only for routing a request (the verifier then has Supabase Auth
 * check the token itself). Null when it isn't a JWT.
 *
 * @stability Experimental
 */
export function readClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return claims && typeof claims === "object" && !Array.isArray(claims) ? (claims as Record<string, unknown>) : null;
  } catch {
    // Not base64url JSON: not a JWT.
    return null;
  }
}

/** Whether a token names one of the resources as (one of) its audiences. @stability Experimental */
export function hasAudience(claims: Record<string, unknown> | null, resource: string | readonly string[]): boolean {
  const wanted = typeof resource === "string" ? [resource] : resource;
  const aud = claims?.["aud"];
  const audiences = Array.isArray(aud) ? aud : [aud];
  return wanted.some((r) => audiences.includes(r));
}

/**
 * Whether a token was issued to an OAuth client (it has a `client_id`). An app's own server routes
 * that act with the service key must refuse such a token: it works at the Data API under row
 * security, and nowhere else.
 *
 * @stability Experimental
 */
export function isOAuthClientToken(claims: Record<string, unknown> | null): boolean {
  const id = claims?.["client_id"];
  return typeof id === "string" && id !== "";
}

const defaultIdentity =
  (fetcher: typeof fetch, timeoutMs: number): TokenIdentity =>
  async ({ url, publishableKey, token, kind }) => {
    // /oauth/userinfo answers an OAuth client's token (from Auth v2.198.0 /user refuses them).
    const path = kind === "oauth" ? "/auth/v1/oauth/userinfo" : "/auth/v1/user";
    const res = await fetcher(`${url.replace(/\/+$/, "")}${path}`, {
      headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { status: res.status };
    // A body that fails to arrive or parse rejects, and the verifier answers 503 (retry), not 401.
    const body = (await res.json()) as { sub?: unknown; id?: unknown } | null;
    const sub = typeof body?.sub === "string" ? body.sub : typeof body?.id === "string" ? body.id : undefined;
    return { status: res.status, ...(sub ? { sub } : {}) };
  };

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const CACHE_LIMIT = 1000;

/**
 * A verifier for `createMcpHandler` on Supabase Auth's OAuth 2.1 server. It refuses, with 401, a
 * missing token, a token without a `client_id` (unless `acceptAppSessions`), a token for another
 * audience, the service key in either form, an expired token and an ended connection; with 403 a
 * client `allowClient` refuses; with 503 (never 401) when Supabase Auth can't be reached.
 *
 * @stability Experimental
 */
export function createSupabaseTokenVerifier(options: SupabaseVerifierOptions): TokenVerifier {
  const resources = typeof options.resource === "string" ? [options.resource] : [...options.resource];
  if (!resources.length) throw new TypeError("createSupabaseTokenVerifier: give the endpoint's resource URL");
  const url = options.url.replace(/\/+$/, "");
  const identity = options.identity ?? defaultIdentity(options.fetch ?? fetch, options.timeoutMs ?? 10_000);
  const cacheMs = Math.min(Math.max(Math.trunc(options.livenessCacheSeconds ?? 0), 0), 60) * 1000;
  const live = new Map<string, { sub: string; until: number }>();

  const refuse = (status: 401 | 403 | 503, message: string): VerifyResult => ({
    ok: false,
    status,
    error: status === 401 ? "invalid_token" : status === 403 ? "insufficient_scope" : "temporarily_unavailable",
    message,
  });

  return async (request) => {
    const token = readBearerToken(request);
    if (!token) return refuse(401, "Sign in to use this server.");
    const claims = readClaims(token);
    const sub = claims?.["sub"];
    const exp = claims?.["exp"];
    if (!claims || typeof sub !== "string" || !sub) return refuse(401, "That token wasn't issued for this server. Connect again.");
    const oauth = isOAuthClientToken(claims);
    // MCP authorization: a server accepts only tokens issued for it. The service key (no sub, or
    // role service_role), an app sign-in (no client_id) unless asked for, and a token for another
    // resource are refused, never passed through.
    const role = claims["role"];
    if (typeof role !== "string" || role === "service_role" || role === "anon" || (!oauth && role !== "authenticated"))
      return refuse(401, "That token wasn't issued for this server. Connect again.");
    if (oauth ? !hasAudience(claims, resources) : !options.acceptAppSessions)
      return refuse(401, "That token wasn't issued for this server. Connect again.");
    if (typeof exp === "number" && exp * 1000 <= Date.now()) return refuse(401, "That sign-in has expired. Connect again.");
    const clientId = oauth ? (claims["client_id"] as string) : "app";
    if (oauth && options.allowClient && !options.allowClient(clientId)) return refuse(403, "This app may not use this server.");

    const key = cacheMs ? await sha256(token) : "";
    const cached = cacheMs ? live.get(key) : undefined;
    if (!cached || cached.until <= Date.now()) {
      if (cached) live.delete(key);
      const who = await identity({ url, publishableKey: options.publishableKey, token, kind: oauth ? "oauth" : "app" }).catch(
        () => ({ status: 0 }) as { status: number; sub?: string },
      );
      // Auth down, busy or rate-limited isn't an ended connection: a 401 would send the client back
      // to sign in again.
      if (who.status === 0 || who.status >= 500 || who.status === 408 || who.status === 429)
        return refuse(503, "Sign-in couldn't be checked just now: try again shortly.");
      if (who.status !== 200 || who.sub !== sub) return refuse(401, "This connection has ended. Connect again.");
      if (cacheMs) {
        if (live.size >= CACHE_LIMIT) live.delete(live.keys().next().value as string);
        const until = Math.min(Date.now() + cacheMs, typeof exp === "number" ? exp * 1000 : Infinity);
        live.set(key, { sub, until });
      }
    }

    const scope = claims["scope"];
    const audience = oauth ? resources.find((r) => hasAudience(claims, r)) : undefined;
    return {
      ok: true,
      auth: {
        token,
        clientId,
        userId: sub,
        scopes: typeof scope === "string" ? scope.split(/\s+/).filter(Boolean) : [],
        ...(typeof exp === "number" ? { expiresAt: exp } : {}),
        ...(audience ? { resource: new URL(audience) } : {}),
        extra: { claims },
      },
    };
  };
}

/**
 * A Supabase client acting as the caller, under row security: the publishable key and the caller's
 * token, no saved session. Pass the app's own `fetch` (a retry wrapper, say).
 *
 * @stability Experimental
 */
export function createCallerClient(options: { url: string; publishableKey: string; token: string; fetch?: typeof fetch }): SupabaseClient {
  return createClient(options.url, options.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${options.token}` }, ...(options.fetch ? { fetch: options.fetch } : {}) },
  });
}

/** The protected resource metadata with Supabase Auth (`<url>/auth/v1`) as the authorization server. @stability Experimental */
export function toSupabaseResourceMetadata(options: {
  url: string;
  resource: string;
  name: string;
  documentation?: string;
  scopes?: readonly string[];
}): OAuthProtectedResourceMetadata {
  return toResourceMetadata({
    resource: options.resource,
    authorizationServers: [`${options.url.replace(/\/+$/, "")}/auth/v1`],
    name: options.name,
    ...(options.documentation ? { documentation: options.documentation } : {}),
    ...(options.scopes ? { scopes: options.scopes } : {}),
  });
}
