// @feat:mcp-server
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createMcpHandler, defineTool, ToolError, type McpHandlerOptions, type TokenVerifier } from "../index";

const RESOURCE = "https://acme.example/api/mcp";
const METADATA = "https://acme.example/.well-known/oauth-protected-resource/api/mcp";

type Ctx = { who: string };
const hello = defineTool<Ctx, { name: z.ZodOptional<z.ZodString> }>({
  name: "hello",
  title: "Hello",
  description: "Says hello.",
  kind: "read",
  input: { name: z.string().optional() },
  run: async (ctx, args) => `hello ${args.name ?? ctx.who}`,
});
const refuses = defineTool<Ctx, Record<string, never>>({
  name: "refuses",
  title: "Refuses",
  description: "Refuses.",
  kind: "write",
  input: {},
  run: async () => {
    throw new ToolError("Only admins can do that.");
  },
});
const crashes = defineTool<Ctx, Record<string, never>>({
  name: "crashes",
  title: "Crashes",
  description: "Crashes.",
  kind: "destructive",
  input: {},
  run: async () => {
    throw new Error("secret detail");
  },
});
const slow = defineTool<Ctx, Record<string, never>>({
  name: "slow",
  title: "Slow",
  description: "Never ends.",
  kind: "read",
  input: {},
  run: () => new Promise<string>(() => {}),
});
const counts = defineTool<Ctx, Record<string, never>, { total: z.ZodNumber }>({
  name: "counts",
  title: "Counts",
  description: "Counts.",
  kind: "read",
  input: {},
  output: { total: z.number() },
  run: async () => ({ text: "3 in all", data: { total: 3 } }),
});

const verifyOk: TokenVerifier = async (request) =>
  request.headers.get("authorization") === "Bearer good"
    ? { ok: true, auth: { token: "good", clientId: "c1", scopes: [], userId: "u1" } }
    : { ok: false, status: 401, error: "invalid_token", message: "This connection has ended. Connect again." };

function handler(over: Partial<McpHandlerOptions<Ctx>> = {}) {
  return createMcpHandler<Ctx>({
    server: { name: "acme", version: "1.0.0", instructions: "Acme's tools." },
    resource: RESOURCE,
    verify: verifyOk,
    session: async (auth) => ({ ctx: { who: auth.userId }, tools: [hello, refuses, crashes, slow, counts] }),
    allowedOrigins: ["https://client.example"],
    onError: () => {},
    ...over,
  });
}

const rpc = (body: object, headers: Record<string, string> = {}, token = "good") =>
  new Request(RESOURCE, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });
const call = (name: string, args: object = {}) => rpc({ method: "tools/call", params: { name, arguments: args } });

describe("createMcpHandler", () => {
  it("names its metadata in a 401, so the client knows where to sign in", async () => {
    const res = await handler()(rpc({ method: "tools/list" }, {}, ""));
    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain(`resource_metadata="${METADATA}"`);
    expect(challenge).toContain('error="invalid_token"');
    expect((await res.json()).error.message).toMatch(/ended/);
  });

  it("answers 503, not 401, when the verifier throws or says so", async () => {
    const onError = vi.fn();
    const res = await handler({ verify: async () => Promise.reject(new Error("down")), onError })(rpc({ method: "tools/list" }));
    expect(res.status).toBe(503);
    expect(onError).toHaveBeenCalledWith(expect.any(Error), "verify");
    const busy = await handler({ verify: async () => ({ ok: false, status: 503, error: "temporarily_unavailable", message: "later" }) })(rpc({ method: "tools/list" }));
    expect(busy.status).toBe(503);
    expect(busy.headers.get("www-authenticate")).toBeNull();
  });

  it("answers 403 with insufficient_scope for a client the verifier refuses", async () => {
    const res = await handler({ verify: async () => ({ ok: false, status: 403, error: "insufficient_scope", message: "No." }) })(rpc({ method: "tools/list" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });

  it("refuses another page's origin before anything else, and allows none, its own and listed ones", async () => {
    const verify = vi.fn(verifyOk);
    const h = handler({ verify });
    expect((await h(rpc({ method: "tools/list" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect(verify).not.toHaveBeenCalled();
    expect((await h(rpc({ method: "tools/list" }))).status).toBe(200);
    const own = await h(rpc({ method: "tools/list" }, { origin: "https://acme.example" }));
    expect(own.status).toBe(200);
    expect(own.headers.get("access-control-allow-origin")).toBe("https://acme.example");
    expect(own.headers.get("access-control-expose-headers")).toContain("www-authenticate");
    expect((await h(rpc({ method: "tools/list" }, { origin: "https://client.example" }))).status).toBe(200);
  });

  it("answers a browser's preflight with CORS headers, and GET with 405", async () => {
    const h = handler();
    const pre = await h(new Request(RESOURCE, { method: "OPTIONS", headers: { origin: "https://client.example" } }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("https://client.example");
    expect(pre.headers.get("access-control-allow-headers")).toContain("authorization");
    expect(pre.headers.get("access-control-allow-headers")).toContain("mcp-protocol-version");
    expect((await h(new Request(RESOURCE, { method: "OPTIONS", headers: { origin: "https://evil.example" } }))).status).toBe(403);
    const get = await h(new Request(RESOURCE, { method: "GET" }));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST, OPTIONS");
  });

  it("refuses a body over the limit with 413, before verifying", async () => {
    const verify = vi.fn(verifyOk);
    const h = handler({ verify, maxBodyBytes: 64 });
    const big = rpc({ method: "tools/list", params: { pad: "x".repeat(200) } });
    const res = await h(new Request(big, { headers: { ...Object.fromEntries(big.headers), "content-length": "300" } }));
    expect(res.status).toBe(413);
    expect(verify).not.toHaveBeenCalled();
  });

  it("enforces the body limit without a Content-Length too", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { pad: "x".repeat(200) } });
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(body));
        c.close();
      },
    });
    const req = new Request(RESOURCE, {
      method: "POST",
      body: stream,
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer good" },
      duplex: "half",
    } as RequestInit);
    expect((await handler({ maxBodyBytes: 64 })(req)).status).toBe(413);
  });

  it("answers a throwing session() as a JSON-RPC error, not a bare 500", async () => {
    const onError = vi.fn();
    const res = await handler({ session: async () => Promise.reject(new Error("db down")), onError })(rpc({ method: "tools/list" }));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32603 }, id: null });
    expect(onError).toHaveBeenCalledWith(expect.any(Error), "session");
  });

  it("refuses a session whose tools share a name", async () => {
    const res = await handler({ session: async () => ({ ctx: { who: "u1" }, tools: [hello, hello] }) })(rpc({ method: "tools/list" }));
    expect(res.status).toBe(500);
  });

  it("lists the caller's tools with annotations and output schemas, and runs them as the caller", async () => {
    const h = handler();
    const list = await (await h(rpc({ method: "tools/list" }))).json();
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(["hello", "refuses", "crashes", "slow", "counts"]);
    expect(list.result.tools[0].annotations).toMatchObject({ title: "Hello", readOnlyHint: true, openWorldHint: false });
    expect(list.result.tools[2].annotations).toMatchObject({ destructiveHint: true });
    expect(list.result.tools[4].outputSchema).toMatchObject({ type: "object", properties: { total: { type: "number" } } });
    const called = await (await h(call("hello"))).json();
    expect(called.result.content[0].text).toBe("hello u1");
    const named = await (await h(call("hello", { name: "Sam" }))).json();
    expect(named.result.content[0].text).toBe("hello Sam");
  });

  it("returns structured content beside the text", async () => {
    const res = await (await handler()(call("counts"))).json();
    expect(res.result).toMatchObject({ content: [{ text: "3 in all" }], structuredContent: { total: 3 } });
  });

  it("returns a refusal in the tool's words, and hides anything else", async () => {
    const onError = vi.fn();
    const onToolCall = vi.fn();
    const h = handler({ onError, onToolCall });
    const refused = await (await h(call("refuses"))).json();
    expect(refused.result).toMatchObject({ isError: true, content: [{ text: "Only admins can do that." }] });
    expect(onError).not.toHaveBeenCalled();
    const crashed = await (await h(call("crashes"))).json();
    expect(crashed.result.isError).toBe(true);
    expect(crashed.result.content[0].text).not.toContain("secret");
    expect(onError).toHaveBeenCalledWith(expect.any(Error), "tool");
    expect(onToolCall).toHaveBeenCalledWith(expect.objectContaining({ tool: "crashes", userId: "u1", clientId: "c1", ok: false }));
    expect(onToolCall).toHaveBeenCalledWith(expect.objectContaining({ tool: "refuses", ok: false }));
  });

  it("answers a tool that runs past its timeout with a tool error saying the outcome is unknown", async () => {
    const res = await (await handler({ toolTimeoutMs: 20 })(call("slow"))).json();
    expect(res.result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/too long/) }] });
    expect(res.result.content[0].text).toMatch(/outcome is unknown/);
    expect(res.result.content[0].text).not.toMatch(/stopped/);
  });

  it("returns a tool's result even when the onToolCall hook throws, and reports the hook's error", async () => {
    const onError = vi.fn();
    const onToolCall = vi.fn(() => {
      throw new Error("log down");
    });
    const res = await (await handler({ onError, onToolCall })(call("hello"))).json();
    expect(res.result).toMatchObject({ content: [{ text: "hello u1" }] });
    expect(res.result.isError).toBeUndefined();
    expect(onToolCall).toHaveBeenCalledWith(expect.objectContaining({ tool: "hello", ok: true }));
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "log down" }), "hook");
  });

  it("accepts several resources and advertises the first", async () => {
    const res = await handler({ resource: [RESOURCE, "https://mcp.acme.example/api/mcp"] })(rpc({ method: "tools/list" }, {}, ""));
    expect(res.headers.get("www-authenticate")).toContain(`resource_metadata="${METADATA}"`);
    const other = await handler({ resource: [RESOURCE, "https://mcp.acme.example/api/mcp"] })(
      rpc({ method: "tools/list" }, { origin: "https://mcp.acme.example" }),
    );
    expect(other.status).toBe(200);
  });

  it("passes the verified AuthInfo to the session", async () => {
    const session = vi.fn(async () => ({ ctx: { who: "x" }, tools: [hello] }));
    await handler({ session })(rpc({ method: "tools/list" }));
    expect(session).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1", clientId: "c1", token: "good" }), expect.any(Request));
  });
});
