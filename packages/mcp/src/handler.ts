/**
 * An MCP endpoint as a Web `Request → Response` handler: streamable HTTP, stateless (a fresh server
 * per request, so it runs on serverless and edge functions), JSON responses, POST only. Each request
 * has its Origin checked, its token verified (`verify`), and then gets a server holding only the
 * tools the app's `session()` gives that caller.
 *
 * Stateless JSON mode has no server-sent stream: no elicitation, progress, sampling or server-sent
 * notifications. A long tool ends with a timeout (`toolTimeoutMs`) rather than the function's.
 */
import { reportError } from "@marktiderman/genesis-core/errors";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ZodRawShape } from "zod";
import { toResourceMetadataUrl } from "./metadata";
import { assertUniqueNames, toToolAnnotations, ToolError, type ToolAnswer, type ToolDef } from "./tools";
import type { McpAuthInfo, TokenVerifier, VerifyResult } from "./verify";

/** The server's name and version, and what it tells the model first. @stability Experimental */
export interface McpServerInfo {
  readonly name: string;
  readonly version: string;
  readonly title?: string;
  /** Sent at initialize: what the app is, and how its tools fit together. */
  readonly instructions?: string;
}

/** One tool call, for the app's log. Never its arguments or result. @stability Experimental */
export interface McpToolCallEvent {
  readonly tool: string;
  readonly userId: string;
  readonly clientId: string;
  readonly ms: number;
  readonly ok: boolean;
}

/** @stability Experimental */
export interface McpHandlerOptions<Ctx, Rule = unknown> {
  readonly server: McpServerInfo;
  /**
   * The endpoint's canonical URL, or several (production, a custom domain): the audiences its
   * verifier accepts. The first is the one the 401 advertises.
   */
  readonly resource: string | readonly string[];
  /** Where the protected resource metadata is. Default: the first resource's well-known URL. */
  readonly resourceMetadataUrl?: string;
  /** Checks the caller's token (`createSupabaseTokenVerifier` from `/supabase`, or your own). */
  readonly verify: TokenVerifier;
  /** The caller's context and the tools they may use (`resolveTools` picks them). */
  readonly session: (auth: McpAuthInfo, request: Request) => Promise<{ ctx: Ctx; tools: readonly ToolDef<Ctx, Rule>[] }>;
  /**
   * Browser origins that may call, besides each resource's own origin. A request with no Origin
   * (a server, a CLI) is always fine; one from any other origin is refused with 403 (the MCP
   * transport specification requires the check; only this list is configurable).
   */
  readonly allowedOrigins?: readonly string[];
  /** The largest request body read, in bytes. Default 1 MiB; larger is answered 413. */
  readonly maxBodyBytes?: number;
  /**
   * How long the server waits for one tool, in milliseconds. Default 25 000; then it answers a tool
   * error saying the outcome is unknown. The tool itself isn't cancelled and may still finish.
   */
  readonly toolTimeoutMs?: number;
  /**
   * One event per tool call, for the app's log. If it throws, the error goes to `onError` (as
   * `"hook"`) and the tool's result is still returned.
   */
  readonly onToolCall?: (event: McpToolCallEvent) => void;
  /** An unexpected error. Default: `reportError` from genesis-core. */
  readonly onError?: (error: unknown, where: "verify" | "session" | "tool" | "hook") => void;
}

const JSON_TYPE = { "content-type": "application/json" };
const ALLOW = "POST, OPTIONS";
const DEFAULT_MAX_BODY = 1_048_576;
const DEFAULT_TOOL_TIMEOUT = 25_000;

function rpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { ...JSON_TYPE, ...headers },
  });
}

/** A header value is printable ASCII without quotes or backslashes; the body carries the message in full. */
function headerText(text: string): string {
  return text.replace(/[^\x20-\x7e]|["\\]/g, "").trim();
}

function refusal(result: Extract<VerifyResult, { ok: false }>, metadataUrl: string): Response {
  if (result.status === 503) return rpcError(503, -32001, result.message, { "retry-after": "5" });
  const challenge = `Bearer resource_metadata="${metadataUrl}", error="${result.error}", error_description="${headerText(result.message)}"`;
  return rpcError(result.status, -32001, result.message, { "www-authenticate": challenge });
}

class ToolTimeout extends Error {
  override name = "ToolTimeout";
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeout(`The tool took longer than ${ms} ms.`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * An MCP endpoint: POST (JSON-RPC), OPTIONS (a browser's preflight), 405 for anything else.
 *
 * @stability Experimental
 */
export function createMcpHandler<Ctx, Rule = unknown>(options: McpHandlerOptions<Ctx, Rule>): (request: Request) => Promise<Response> {
  const resources = (typeof options.resource === "string" ? [options.resource] : [...options.resource]) as string[];
  if (!resources.length) throw new TypeError("createMcpHandler: give the endpoint's resource URL");
  const metadataUrl = options.resourceMetadataUrl ?? toResourceMetadataUrl(resources[0]!);
  const origins = new Set([...resources.map((r) => new URL(r).origin), ...(options.allowedOrigins ?? [])]);
  const maxBody = options.maxBodyBytes ?? DEFAULT_MAX_BODY;
  const toolTimeout = options.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT;
  const onError = options.onError ?? ((error, where) => reportError(error, `genesis-mcp:${where}`));

  return async (request) => {
    const origin = request.headers.get("origin");
    if (origin !== null && !origins.has(origin)) return rpcError(403, -32001, "That origin can't call this server.");
    const cors: Record<string, string> = origin
      ? {
          "access-control-allow-origin": origin,
          "access-control-expose-headers": "www-authenticate, mcp-session-id, mcp-protocol-version",
          vary: "Origin",
        }
      : {};
    if (request.method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          allow: ALLOW,
          ...cors,
          ...(origin
            ? {
                "access-control-allow-methods": ALLOW,
                "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id",
                "access-control-max-age": "600",
              }
            : {}),
        },
      });
    // Stateless: no server-sent stream to open (GET) and no session to close (DELETE).
    if (request.method !== "POST") return rpcError(405, -32000, "Method not allowed: send JSON-RPC with POST.", { allow: ALLOW, ...cors });
    const length = Number(request.headers.get("content-length") ?? "");
    if (Number.isFinite(length) && length > maxBody) return rpcError(413, -32000, "That request is too large.", cors);

    let verified: VerifyResult;
    try {
      verified = await options.verify(request);
    } catch (error) {
      onError(error, "verify");
      return rpcError(503, -32001, "Sign-in couldn't be checked just now: try again shortly.", { "retry-after": "5", ...cors });
    }
    if (!verified.ok) {
      const res = refusal(verified, metadataUrl);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }
    const auth = verified.auth;

    let session: { ctx: Ctx; tools: readonly ToolDef<Ctx, Rule>[] };
    try {
      session = await options.session(auth, request);
      assertUniqueNames(session.tools);
    } catch (error) {
      onError(error, "session");
      return rpcError(500, -32603, "The server couldn't start this session. Try again shortly.", cors);
    }

    const server = new McpServer(
      { name: options.server.name, version: options.server.version, ...(options.server.title ? { title: options.server.title } : {}) },
      options.server.instructions ? { instructions: options.server.instructions } : {},
    );
    for (const tool of session.tools) register(server, tool, session.ctx, auth);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: maxBody });
    await server.connect(transport);
    try {
      const res = await transport.handleRequest(request, { authInfo: auth });
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } finally {
      await server.close();
    }
  };

  function register(server: McpServer, tool: ToolDef<Ctx, Rule>, ctx: Ctx, auth: McpAuthInfo): void {
    // registerTool's generics are too deep for a loop over every tool's schema: one plain signature.
    const add = server.registerTool.bind(server) as unknown as (
      name: string,
      config: { title: string; description: string; inputSchema: ZodRawShape; outputSchema?: ZodRawShape; annotations: Record<string, unknown> },
      cb: (args: unknown) => Promise<CallToolResult>,
    ) => void;
    add(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        ...(tool.output ? { outputSchema: tool.output } : {}),
        annotations: { ...toToolAnnotations(tool) },
      },
      async (args) => {
        const started = Date.now();
        const result = await answer(tool, () => withTimeout(tool.run(ctx, (args ?? {}) as Record<string, unknown>), toolTimeout));
        // The log hook never changes the answer: a write that went through must not read as failed.
        try {
          options.onToolCall?.({ tool: tool.name, userId: auth.userId, clientId: auth.clientId, ms: Date.now() - started, ok: !result.isError });
        } catch (error) {
          try {
            onError(error, "hook");
          } catch {
            // Reporting failed too; the tool's result still goes back.
          }
        }
        return result;
      },
    );
  }

  /** One call's result: its answer, the refusal in the tool's words, or a generic failure (reported). */
  async function answer(tool: ToolDef<Ctx, Rule>, run: () => Promise<string | ToolAnswer>): Promise<CallToolResult> {
    try {
      const out = await run();
      const text = typeof out === "string" ? out : out.text;
      const data = typeof out === "string" ? undefined : out.data;
      if (tool.output && !data) throw new Error(`Tool ${tool.name} declares an output but answered without data.`);
      return { content: [{ type: "text", text }], ...(data ? { structuredContent: data } : {}) };
    } catch (error) {
      if (error instanceof ToolError) return { isError: true, content: [{ type: "text", text: error.message }] };
      onError(error, "tool");
      const text =
        error instanceof ToolTimeout
          ? "That took too long to answer, so its outcome is unknown: it may still finish. Check whether it took effect before trying again, or do it in the app."
          : "Something went wrong on the server. Try again, or do it in the app.";
      return { isError: true, content: [{ type: "text", text }] };
    }
  }
}
