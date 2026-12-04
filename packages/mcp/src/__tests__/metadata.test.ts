// @feat:mcp-server
import { describe, expect, it } from "vitest";
import { createResourceMetadataHandler, matchWellKnownRequest, toResourceMetadata, toResourceMetadataUrl } from "../index";
import { toSupabaseResourceMetadata } from "../supabase/index";

const RESOURCE = "https://acme.example/api/mcp";
const AS = "https://db.acme.example/auth/v1";

describe("protected resource metadata", () => {
  it("puts the well-known path before the resource's path (RFC 9728)", () => {
    expect(toResourceMetadataUrl(RESOURCE)).toBe("https://acme.example/.well-known/oauth-protected-resource/api/mcp");
    expect(toResourceMetadataUrl("https://acme.example/")).toBe("https://acme.example/.well-known/oauth-protected-resource");
    expect(toResourceMetadataUrl("https://acme.example/api/mcp/")).toBe("https://acme.example/.well-known/oauth-protected-resource/api/mcp");
  });

  it("describes the resource, with scopes that leave offline_access out by default", () => {
    const doc = toResourceMetadata({ resource: RESOURCE, authorizationServers: [AS], name: "Acme", documentation: "https://acme.example/help" });
    expect(doc).toEqual({
      resource: RESOURCE,
      authorization_servers: [AS],
      bearer_methods_supported: ["header"],
      scopes_supported: ["openid", "email", "profile"],
      resource_name: "Acme",
      resource_documentation: "https://acme.example/help",
    });
    expect(toResourceMetadata({ resource: RESOURCE, authorizationServers: [AS], name: "Acme", scopes: ["openid"] }).scopes_supported).toEqual(["openid"]);
    expect(toResourceMetadata({ resource: RESOURCE, authorizationServers: [AS], name: "Acme", scopes: [] })).not.toHaveProperty("scopes_supported");
  });

  it("names Supabase Auth as the authorization server", () => {
    expect(toSupabaseResourceMetadata({ url: "https://db.acme.example/", resource: RESOURCE, name: "Acme" }).authorization_servers).toEqual([AS]);
  });

  it("matches a well-known request to its resource", () => {
    const two = [RESOURCE, "https://acme.example/api/mcp-beta"];
    expect(matchWellKnownRequest(new Request("https://acme.example/.well-known/oauth-protected-resource/api/mcp-beta"), two)).toBe(two[1]);
    expect(matchWellKnownRequest(new Request("https://acme.example/.well-known/oauth-protected-resource"), two)).toBe(RESOURCE);
    expect(matchWellKnownRequest(new Request("https://acme.example/.well-known/oauth-protected-resource/other"), two)).toBeNull();
  });

  it("serves the document with CORS for GET, HEAD and OPTIONS", async () => {
    const h = createResourceMetadataHandler({ resource: RESOURCE, authorizationServers: [AS], name: "Acme" });
    const url = toResourceMetadataUrl(RESOURCE);
    const res = await h(new Request(url));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toMatchObject({ resource: RESOURCE });
    const head = await h(new Request(url, { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    const pre = await h(new Request(url, { method: "OPTIONS" }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-methods")).toContain("GET");
    expect((await h(new Request(url, { method: "POST" }))).status).toBe(405);
    expect((await h(new Request("https://acme.example/.well-known/oauth-protected-resource/nope"))).status).toBe(404);
  });
});
