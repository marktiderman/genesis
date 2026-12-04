/**
 * @marktiderman/genesis-mcp: a remote MCP server for a Genesis app. Tools declared once
 * (`defineTool`), served statelessly over streamable HTTP (`createMcpHandler`) as the signed-in
 * person, with the OAuth protected resource metadata (RFC 9728) and the consent page's redirect
 * policy. Runtime-neutral: Node, edge functions, Deno and Workers. Supabase Auth is in `/supabase`,
 * the consent page and connected apps in `/web`, an OAuth and MCP test harness in `/testing`.
 *
 * @packageDocumentation
 */
export {
  defineTool,
  resolveTools,
  toToolAnnotations,
  ToolDefinitionError,
  ToolError,
  type ToolAnswer,
  type ToolDef,
  type ToolKind,
} from "./tools";
export {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  pageInput,
  parsePage,
  toListAnswer,
  toMarkdownCell,
  toMarkdownTable,
  toNextCursor,
  toRecordAnswer,
  type MarkdownColumns,
} from "./answers";
export { readBearerToken, type AuthInfo, type McpAuthInfo, type TokenVerifier, type VerifyResult } from "./verify";
export { createMcpHandler, type McpHandlerOptions, type McpServerInfo, type McpToolCallEvent } from "./handler";
export {
  createResourceMetadataHandler,
  DEFAULT_SCOPES_SUPPORTED,
  matchWellKnownRequest,
  toResourceMetadata,
  toResourceMetadataUrl,
  type OAuthProtectedResourceMetadata,
  type ResourceMetadataOptions,
} from "./metadata";
export {
  DEFAULT_REDIRECT_POLICY,
  isAutoForwardPermitted,
  isRedirectPermitted,
  toRedirectKind,
  type RedirectKind,
} from "./redirects";
export { MCP_SETTING_SPECS, mcpSettings, toMcpSettings, type McpSettings, type RedirectPolicy } from "./settings";
