// @feat:mcp-server
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createOAuthTestHarness } from "../testing/index";

const URL_ = "http://127.0.0.1:54321";
const CALLBACK = "http://127.0.0.1:33418/callback";

afterEach(() => vi.unstubAllGlobals());

function stubAuth() {
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/oauth/authorize")) return new Response(null, { status: 302, headers: { location: "/oauth/consent?authorization_id=az1" } });
    if (url.endsWith("/oauth/token")) {
      const code = new URLSearchParams(String(init?.body)).get("code");
      return new Response(JSON.stringify({ access_token: `token-for-${code}` }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function session(detailsData: unknown) {
  const oauth = {
    getAuthorizationDetails: vi.fn(async () => ({ data: detailsData, error: null })),
    approveAuthorization: vi.fn(async () => ({ data: { redirect_url: `${CALLBACK}?code=fresh` }, error: null })),
  };
  return { client: { auth: { oauth } } as unknown as SupabaseClient, oauth };
}

const harness = () =>
  createOAuthTestHarness({ url: URL_, publishableKey: "pk", resource: "http://127.0.0.1:3000/api/mcp", handler: async () => new Response(null) });

describe("createOAuthTestHarness token()", () => {
  it("approves a pending request and exchanges its code", async () => {
    stubAuth();
    const s = session({ authorization_id: "az1", client: { name: "MCP test client" }, redirect_uri: CALLBACK });
    expect(await harness().token(s.client, "c1")).toEqual({ token: "token-for-fresh", clientId: "c1" });
    expect(s.oauth.approveAuthorization).toHaveBeenCalledWith("az1", { skipBrowserRedirect: true });
  });

  it("uses the callback Supabase returns when the person already approved the client, without approving again", async () => {
    stubAuth();
    const s = session({ redirect_url: `${CALLBACK}?code=again` });
    expect(await harness().token(s.client, "c1")).toEqual({ token: "token-for-again", clientId: "c1" });
    expect(s.oauth.approveAuthorization).not.toHaveBeenCalled();
  });
});
