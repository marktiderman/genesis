// @feat:mcp-server
import { describe, expect, it, vi } from "vitest";
import { createSupabaseTokenVerifier, hasAudience, isOAuthClientToken, readClaims, type SupabaseVerifierOptions, type TokenIdentity } from "../supabase/index";

const RESOURCE = "https://acme.example/api/mcp";
const b64 = (o: object) => Buffer.from(JSON.stringify(o), "utf8").toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims: object) => `${b64({ alg: "ES256" })}.${b64(claims)}.sig`;
const future = Math.floor(Date.now() / 1000) + 3600;
const oauthClaims = { sub: "u1", role: "authenticated", aud: RESOURCE, client_id: "c1", exp: future, scope: "openid email" };

const live: TokenIdentity = async () => ({ status: 200, sub: "u1" });
const verifier = (over: Partial<SupabaseVerifierOptions> = {}) =>
  createSupabaseTokenVerifier({ url: "https://db.acme.example", publishableKey: "sb_publishable_x", resource: RESOURCE, identity: live, ...over });
const req = (token?: string) => new Request(RESOURCE, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} });

describe("createSupabaseTokenVerifier", () => {
  it("accepts a live token issued to an OAuth client for this resource, as the SDK's AuthInfo", async () => {
    const token = jwt(oauthClaims);
    const r = await verifier()(req(token));
    expect(r).toMatchObject({ ok: true, auth: { token, userId: "u1", clientId: "c1", scopes: ["openid", "email"], expiresAt: future } });
    expect(r.ok && r.auth.resource?.href).toBe(RESOURCE);
  });

  it("asks for a sign-in when there's no token", async () => {
    expect(await verifier()(req())).toMatchObject({ ok: false, status: 401, error: "invalid_token" });
  });

  it("refuses the service key in either form", async () => {
    expect(await verifier()(req("sb_secret_abc"))).toMatchObject({ ok: false, status: 401 });
    expect(await verifier()(req(jwt({ role: "service_role", iss: "supabase" })))).toMatchObject({ ok: false, status: 401 });
    expect(await verifier()(req(jwt({ ...oauthClaims, role: "service_role" })))).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses an app sign-in (no client_id) unless asked to accept app sessions", async () => {
    const { client_id: _, ...app } = { ...oauthClaims, aud: "authenticated" };
    expect(await verifier()(req(jwt(app)))).toMatchObject({ ok: false, status: 401 });
    const identity = vi.fn(live);
    expect(await verifier({ acceptAppSessions: true, identity })(req(jwt(app)))).toMatchObject({ ok: true, auth: { clientId: "app", userId: "u1" } });
    expect(identity).toHaveBeenCalledWith(expect.objectContaining({ kind: "app" }));
  });

  it("refuses a token for another resource, and an expired one", async () => {
    expect(await verifier()(req(jwt({ ...oauthClaims, aud: "https://other.example/mcp" })))).toMatchObject({ ok: false, status: 401 });
    expect(await verifier()(req(jwt({ ...oauthClaims, aud: "authenticated" })))).toMatchObject({ ok: false, status: 401 });
    expect(await verifier()(req(jwt({ ...oauthClaims, exp: 1 })))).toMatchObject({ ok: false, status: 401 });
  });

  it("accepts any of several resources", async () => {
    const r = await verifier({ resource: ["https://x.example/mcp", RESOURCE] })(req(jwt({ ...oauthClaims, aud: [RESOURCE, "authenticated"] })));
    expect(r.ok && r.auth.resource?.href).toBe(RESOURCE);
  });

  it("refuses with 403 a client allowClient refuses", async () => {
    expect(await verifier({ allowClient: (id) => id === "other" })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 403, error: "insufficient_scope" });
  });

  it("refuses an ended connection, and a token for someone else", async () => {
    expect(await verifier({ identity: async () => ({ status: 403 }) })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 401 });
    expect(await verifier({ identity: async () => ({ status: 200, sub: "u2" }) })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 401 });
  });

  it("answers 503, not 401, when Supabase Auth can't be reached or is busy", async () => {
    expect(await verifier({ identity: async () => Promise.reject(new Error("down")) })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 503 });
    expect(await verifier({ identity: async () => ({ status: 429 }) })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 503 });
    expect(await verifier({ identity: async () => ({ status: 502 }) })(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 503 });
  });

  it("checks liveness on every call by default, and remembers a positive check only when asked", async () => {
    const identity = vi.fn(live);
    const token = jwt(oauthClaims);
    await verifier({ identity })(req(token));
    const v = verifier({ identity });
    await v(req(token));
    await v(req(token));
    expect(identity).toHaveBeenCalledTimes(3);

    const cachedIdentity = vi.fn(live);
    const cached = verifier({ identity: cachedIdentity, livenessCacheSeconds: 30 });
    await cached(req(token));
    await cached(req(token));
    expect(cachedIdentity).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => ({ status: 401 }));
    const noCacheOfFailures = verifier({ identity: failing, livenessCacheSeconds: 30 });
    await noCacheOfFailures(req(token));
    await noCacheOfFailures(req(token));
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("calls /oauth/userinfo with the publishable key by default", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ sub: "u1" }), { status: 200 }));
    const v = createSupabaseTokenVerifier({ url: "https://db.acme.example/", publishableKey: "pk", resource: RESOURCE, fetch: fetcher as unknown as typeof fetch });
    expect(await v(req(jwt(oauthClaims)))).toMatchObject({ ok: true });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://db.acme.example/auth/v1/oauth/userinfo");
    expect(init.headers).toMatchObject({ apikey: "pk" });
  });

  it("answers 503, not 401, when Auth's answer body fails to arrive or parse", async () => {
    const broken = new Response(new ReadableStream({ pull: (c) => c.error(new Error("reset")) }), { status: 200 });
    const v = createSupabaseTokenVerifier({ url: "https://db.acme.example", publishableKey: "pk", resource: RESOURCE, fetch: (async () => broken) as unknown as typeof fetch });
    expect(await v(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 503 });
    const garbled = createSupabaseTokenVerifier({
      url: "https://db.acme.example",
      publishableKey: "pk",
      resource: RESOURCE,
      fetch: (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch,
    });
    expect(await garbled(req(jwt(oauthClaims)))).toMatchObject({ ok: false, status: 503 });
  });
});

describe("claims helpers", () => {
  it("reads a JWT's payload, base64url and UTF-8, or null", () => {
    expect(readClaims(jwt({ sub: "u1", name: "Zoë/?>" }))).toEqual({ sub: "u1", name: "Zoë/?>" });
    expect(readClaims("sb_secret_abc")).toBeNull();
    expect(readClaims("a.b.c")).toBeNull();
  });

  it("reads audiences as a string or a list", () => {
    expect(hasAudience({ aud: [RESOURCE, "x"] }, RESOURCE)).toBe(true);
    expect(hasAudience({ aud: "authenticated" }, RESOURCE)).toBe(false);
    expect(hasAudience({ aud: RESOURCE }, ["https://x.example", RESOURCE])).toBe(true);
  });

  it("tells an OAuth client's token from the app's own", () => {
    expect(isOAuthClientToken({ client_id: "c1" })).toBe(true);
    expect(isOAuthClientToken({ client_id: "" })).toBe(false);
    expect(isOAuthClientToken({ sub: "u1" })).toBe(false);
    expect(isOAuthClientToken(null)).toBe(false);
  });
});
