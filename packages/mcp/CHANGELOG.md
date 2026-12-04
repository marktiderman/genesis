# @marktiderman/genesis-mcp

## 0.1.2

### Patch Changes

- Updated dependencies [fd2f186]
  - @marktiderman/genesis-config@0.14.0

## 0.1.1

### Patch Changes

- f371953: New package, experimental: a remote MCP server for a Genesis app. `defineTool` declares a tool once (a snake_case name, a kind of read, write or destructive, a zod input and an optional output); `createMcpHandler` serves the tools statelessly over streamable HTTP as the signed-in person, with a pluggable verifier that returns the SDK's `AuthInfo`, the Origin check, a body limit, a timeout per tool, and session errors as JSON-RPC errors. `/supabase` verifies Supabase Auth's OAuth tokens (the audience, the OAuth client, and a live check on each call) and ships an access token hook (`migrations/0001_genesis_mcp.sql`, with its pgTAP test) that stamps the endpoint's URL as the audience, read from the `mcp` settings. `/web` has the consent page, which sends the browser only to listed https or loopback callbacks, and a connected apps panel that revokes grants. `/testing` runs the whole OAuth flow and an MCP client against a local stack.
