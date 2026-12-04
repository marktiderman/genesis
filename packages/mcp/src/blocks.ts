/**
 * The MCP server block, as a `defineBlock` declaration: what `genesis add mcp-server` installs (the
 * access-token hook migration and its pgTAP test), the routes it needs, and what it means for
 * privacy. Node-safe: no React, no Supabase client.
 */
import { defineBlock } from "@marktiderman/genesis-config/blocks";

const PACKAGE = "@marktiderman/genesis-mcp";

/**
 * A remote MCP server: an app's tools, as the signed-in person, for MCP clients that sign in
 * through Supabase Auth's OAuth 2.1 server.
 *
 * @stability Experimental
 */
export const mcpServerBlock = defineBlock({
  id: "mcp-server",
  platforms: ["web", "server"],
  contributes: {
    routes: [
      { path: "/api/mcp", description: "The MCP endpoint (POST, JSON-RPC): createMcpHandler" },
      { path: "/.well-known/oauth-protected-resource/api/mcp", description: "Its protected resource metadata (RFC 9728): createResourceMetadataHandler" },
      { path: "/oauth/consent", description: "Supabase Auth's authorization path: OAuthConsentPage" },
    ],
    migrations: [{ package: PACKAGE, file: "migrations/0001_genesis_mcp.sql", test: "migrations/tests/0001_genesis_mcp.test.sql" }],
    privacy: {
      notes: [
        "An app the person connects acts as them, under row level security, until they disconnect it.",
        "Supabase Auth keeps each connection (the app, its scopes, when it was granted) until the person disconnects it.",
        "Each tool call can be logged with the tool's name, the person, the app, its duration and whether it worked; never its arguments or results.",
      ],
    },
  },
});
