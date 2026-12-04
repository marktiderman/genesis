// @feat:mcp-server
import { describe, expect, it } from "vitest";
import { DEFAULT_REDIRECT_POLICY, isAutoForwardPermitted, isRedirectPermitted, toRedirectKind, type RedirectPolicy } from "../index";

const CALLBACK = "https://client.example/oauth/callback";
const policy: RedirectPolicy = { httpsRedirects: [CALLBACK], loopback: "any-port", mode: "enforce" };

describe("the consent page's redirect policy", () => {
  it("lists exact https callbacks, any query", () => {
    expect(toRedirectKind(CALLBACK, policy)).toBe("listed");
    expect(toRedirectKind(`${CALLBACK}?code=x&state=y`, policy)).toBe("listed");
    expect(toRedirectKind("https://client.example/oauth/callback/extra", policy)).toBe("refused");
    expect(toRedirectKind("https://evil.example/oauth/callback", policy)).toBe("refused");
    expect(toRedirectKind("http://client.example/oauth/callback", policy)).toBe("refused");
    expect(toRedirectKind("https://client.example:8443/oauth/callback", policy)).toBe("refused");
  });

  it("allows loopback on any port and path over http, and refuses it over https or when off", () => {
    for (const url of ["http://127.0.0.1:33418/callback", "http://[::1]:9/cb", "http://localhost:5000/anything"])
      expect(toRedirectKind(url, policy)).toBe("loopback");
    expect(toRedirectKind("https://localhost:5000/callback", policy)).toBe("refused");
    expect(toRedirectKind("http://127.0.0.1:1/callback", { ...policy, loopback: "off" })).toBe("refused");
    expect(toRedirectKind("http://localhost.evil.example/callback", policy)).toBe("refused");
  });

  it("refuses custom schemes, credentials, fragments and junk", () => {
    for (const url of ["javascript:alert(1)", "acme://callback", "https://u:p@client.example/oauth/callback", `${CALLBACK}#x`, "", null, undefined, "not a url"])
      expect(toRedirectKind(url, policy)).toBe("refused");
  });

  it("lets any https callback through in warn mode, as unlisted", () => {
    expect(toRedirectKind("https://other.example/cb", { ...policy, mode: "warn" })).toBe("allowed");
    expect(toRedirectKind("acme://cb", { ...policy, mode: "warn" })).toBe("refused");
  });

  it("auto-forwards only to a listed https callback, never loopback", () => {
    expect(isAutoForwardPermitted(`${CALLBACK}?code=x`, policy)).toBe(true);
    expect(isAutoForwardPermitted("http://127.0.0.1:1/callback?code=x", policy)).toBe(false);
    expect(isAutoForwardPermitted("https://other.example/cb", { ...policy, mode: "warn" })).toBe(false);
    expect(isRedirectPermitted("http://127.0.0.1:1/callback", policy)).toBe(true);
  });

  it("defaults to loopback only", () => {
    expect(toRedirectKind(CALLBACK)).toBe("refused");
    expect(toRedirectKind("http://127.0.0.1:1/callback")).toBe("loopback");
    expect(DEFAULT_REDIRECT_POLICY).toEqual({ httpsRedirects: [], loopback: "any-port", mode: "enforce" });
  });
});
