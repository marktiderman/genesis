/**
 * A real OAuth connection and a real MCP client, for an app's end-to-end tests against a local
 * Supabase stack. It registers a client the way an MCP client does (dynamic client registration),
 * starts an authorization with PKCE, approves it as the consent page does (as a person you signed
 * in), exchanges the code for a token, and connects the MCP SDK's own client to your handler in
 * this process. Only the publishable key: never the service key. Development only.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { SupabaseClient } from "@supabase/supabase-js";

/** @stability Experimental */
export interface OAuthTestHarnessOptions {
  /** The local stack's URL (`http://127.0.0.1:54321`). */
  readonly url: string;
  readonly publishableKey: string;
  /** Your MCP endpoint's handler (`createMcpHandler`'s result, or a wrapper around it). */
  readonly handler: (request: Request) => Promise<Response>;
  /** The endpoint's URL, as its tokens name it: requests are addressed here and handed to `handler`. */
  readonly resource: string;
  /** The client's callback. Default `http://127.0.0.1:33418/callback` (loopback, as a CLI registers). */
  readonly redirectUri?: string;
  /** The scope asked for. Default `openid email profile`. */
  readonly scope?: string;
  /** The registered client's name. Default `MCP test client`. */
  readonly clientName?: string;
}

/** A connection: the MCP client, and the token and client id behind it. @stability Experimental */
export interface OAuthTestConnection {
  readonly client: Client;
  readonly token: string;
  readonly clientId: string;
}

/** @stability Experimental */
export interface OAuthTestHarness {
  /** Registers an OAuth client (dynamic registration) and returns its id. */
  register(): Promise<string>;
  /** A token for the person `session` is signed in as, through the whole OAuth flow. */
  token(session: SupabaseClient, clientId?: string): Promise<{ token: string; clientId: string }>;
  /** An MCP client on the handler, as the person `session` is signed in as. */
  connect(session: SupabaseClient): Promise<OAuthTestConnection>;
  /** An MCP client on the handler with a token you already have (an app sign-in's, to test a refusal). */
  connectWith(token: string): Promise<Client>;
  /** A tool call's text, and whether it was an error. */
  call(client: Client, name: string, args?: Record<string, unknown>): Promise<{ text: string; isError: boolean }>;
}

function redirectUrlOf(data: unknown): string | null {
  const url = (data as { redirect_url?: unknown } | null)?.redirect_url;
  return typeof url === "string" ? url : null;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The harness. Refuses a stack that isn't on this computer, so it can't run against a hosted
 * project by mistake.
 *
 * @stability Experimental
 */
export function createOAuthTestHarness(options: OAuthTestHarnessOptions): OAuthTestHarness {
  if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(options.url))
    throw new Error("createOAuthTestHarness: url must be a local stack (http://127.0.0.1:…)");
  const auth = `${options.url.replace(/\/+$/, "")}/auth/v1`;
  const redirectUri = options.redirectUri ?? "http://127.0.0.1:33418/callback";
  const scope = options.scope ?? "openid email profile";
  const headers = { apikey: options.publishableKey };

  async function register(): Promise<string> {
    const res = await fetch(`${auth}/oauth/clients/register`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        client_name: options.clientName ?? "MCP test client",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      }),
    });
    if (!res.ok) throw new Error(`register: ${res.status} ${await res.text()}`);
    return ((await res.json()) as { client_id: string }).client_id;
  }

  async function token(session: SupabaseClient, given?: string): Promise<{ token: string; clientId: string }> {
    const clientId = given ?? (await register());
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const authorize = new URL(`${auth}/oauth/authorize`);
    for (const [k, v] of Object.entries({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "genesis-mcp-test",
      scope,
      resource: options.resource,
    }))
      authorize.searchParams.set(k, v);
    const start = await fetch(authorize, { redirect: "manual", headers });
    const consent = start.headers.get("location");
    const authorizationId = consent ? new URL(consent, options.url).searchParams.get("authorization_id") : null;
    if (!authorizationId) throw new Error(`authorize: ${start.status} ${consent ?? (await start.text())}`);

    // As the consent page: read the request (that ties it to the signed-in person), then approve it.
    // A client this person already approved gets its callback, code included, with the details:
    // that request is no longer pending, so there is nothing to approve.
    const details = await session.auth.oauth.getAuthorizationDetails(authorizationId);
    if (details.error) throw new Error(`details: ${details.error.message}`);
    const already = redirectUrlOf(details.data);
    let back: string | null;
    if (already) back = already;
    else {
      const approved = await session.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true });
      if (approved.error) throw new Error(`approve: ${approved.error.message}`);
      back = redirectUrlOf(approved.data);
    }
    const code = back ? new URL(back).searchParams.get("code") : null;
    if (!code) throw new Error(`approve: no code in ${back}`);

    const res = await fetch(`${auth}/oauth/token`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier }),
    });
    if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`);
    return { token: ((await res.json()) as { access_token: string }).access_token, clientId };
  }

  async function connectWith(bearer: string): Promise<Client> {
    const client = new Client({ name: "genesis-mcp-test", version: "0" });
    const transport = new StreamableHTTPClientTransport(new URL(options.resource), {
      requestInit: { headers: { authorization: `Bearer ${bearer}` } },
      fetch: (input, init) => options.handler(new Request(input, init)),
    });
    await client.connect(transport as unknown as Parameters<Client["connect"]>[0]);
    return client;
  }

  return {
    register,
    token,
    connectWith,
    async connect(session) {
      const t = await token(session);
      return { client: await connectWith(t.token), ...t };
    },
    async call(client, name, args = {}) {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text?: string }[]; isError?: boolean };
      return { text: r.content.map((c) => c.text ?? "").join("\n"), isError: r.isError === true };
    },
  };
}
