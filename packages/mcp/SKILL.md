---
name: genesis-mcp
description: Serve a Genesis app as a remote MCP server (a Claude connector) with @marktiderman/genesis-mcp — tools declared with defineTool, served by createMcpHandler as the signed-in person over Supabase Auth's OAuth server, with the consent page and connected apps on genesis-ui. Load before building an MCP server or a Claude connector.
---

# genesis-mcp

**Experimental.** An MCP endpoint for a Genesis app. An assistant connects with OAuth (Supabase
Auth is the authorization server), and every tool runs as the person who approved it, under row
level security. The full guide, with examples, is the package's `README.md`.

## Install

First apply genesis-supabase's settings migrations, `0020_genesis_settings` to
`0025_genesis_settings_pattern`. Until they are applied the access
token hook stamps no audience, so the server rejects every token, while sign-in to the app still
works.

```bash
genesis add mcp-server   # the access token hook migration and its test, the routes, the steps
```

Then follow the printed steps: turn on Supabase Auth's OAuth 2.1 server with dynamic
registration, point its authorization URL at `/oauth/consent`, register
`private.genesis_mcp_access_token_hook` (or call `private.genesis_mcp_claims(claims)` from the
app's own hook), and set `mcp.enabled` and `mcp.resources`.

## Which entry point

| Need | Import |
|---|---|
| Declare tools, serve the endpoint, the metadata, the settings, Markdown answers | `@marktiderman/genesis-mcp` |
| Verify Supabase tokens; a database client as the caller | `@marktiderman/genesis-mcp/supabase` |
| The consent page and the connected apps panel | `@marktiderman/genesis-mcp/web` |
| An OAuth and MCP client against a local stack, for tests | `@marktiderman/genesis-mcp/testing` |

## Rules

- One tool per job, named snake_case, with a description written for the model: what it does,
  when to use it, and which tool to use instead. `kind` is honest: `read`, `write`, or
  `destructive` for anything that removes or publishes (clients ask the person first).
- Tools run as the caller: build the database client from the caller's token
  (`createCallerClient`), never the service key. A tool's `rule` only hides it; row security
  decides every row.
- Answer compact Markdown (`toListAnswer`, `toRecordAnswer`), paged with `pageInput` and
  `parsePage`. A failure the model can fix is a `ToolError` with a plain message.
- Keep the security checks on. The audience, OAuth client and Origin checks always run; only
  their values are settings. Don't add `offline_access` to `mcp.scopesSupported` unless the app
  means long-lived connections.
- List the assistant's https callbacks in `mcp.httpsRedirects`. A callback outside the policy is
  refused by the consent page, and there is no Allow button for it.
- A service-key route refuses OAuth client tokens: `isOAuthClientToken(claims)` → 403.
- Give people `ConnectedAppsPanel` in Settings, so they can see and end every connection.
- Test the tools with `createOAuthTestHarness` against the local stack, through the real flow.
