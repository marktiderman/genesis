# ADR 0031: genesis-mcp, a remote MCP server for an app

- Status: accepted (Mark, 2026-12-04)
- Date: 2026-12-04
- Features: `mcp-server`
- Related: ADR 0005 (layers), ADR 0006 (AI direction, section 3), ADR 0013 (ports); `packages/mcp/README.md`

## Context

An app built on Genesis should be usable from an assistant (Claude and other MCP clients) as the
person signed in to it, with the same row security as the app's own screens. Each app would
otherwise write its own MCP endpoint: the transport, token checks, the OAuth consent page, the
protected resource metadata (RFC 9728) and the paging of answers. Those parts are security
sensitive and identical across apps.

ADR 0006 (section 3) named `genesis-mcp` as the next AI package. Nothing in Genesis serves MCP to
remote clients today: `genesis-ai` calls models, and the CLI's MCP tools (the `genesis-mcp`
feature in features.ts) serve the doctor to a local coding agent over stdio, not an app to its
users.

## Decision

1. **A new package, `@marktiderman/genesis-mcp`** (`packages/mcp`), layer `primitive`, group
   `ai`. Entry points: `.` (`defineTool`, `resolveTools`, `createMcpHandler`, the resource
   metadata, the settings, answer helpers), `/supabase` (the Supabase verifier and a client acting
   as the caller), `/web` (the consent page and the connected-apps panel, on genesis-ui), `/testing`
   (a real OAuth flow and MCP client against a local stack) and `/blocks`. It ships one migration,
   the access-token hook, with its pgTAP test.
2. **Auth is split.** `createMcpHandler` takes a pluggable `verify` (a `TokenVerifier` returning
   the MCP SDK's `AuthInfo`), so the handler knows no identity provider. `/supabase` provides
   `createSupabaseTokenVerifier` for Supabase Auth's OAuth 2.1 server: it checks the audience, the
   OAuth client and that the grant is still live at Auth, and answers 503 (never 401) when Auth
   can't be reached. The access-token hook stamps the endpoint's URL into an OAuth client's tokens
   as their audience. Tools build their database client from the caller's token, never the
   service key.
3. **Stateless JSON transport.** Streamable HTTP, POST only, a fresh server per request and JSON
   responses (no server-sent stream), so it runs on serverless and edge functions. That rules out
   elicitation, progress and server notifications for now. A tool gets a timeout; when it passes,
   the answer says the outcome is unknown, since the tool isn't cancelled.
4. **Always-on checks.** The audience check, the OAuth client check (a token without `client_id`
   is the app's own sign-in, refused unless `acceptAppSessions`) and the Origin check (the MCP
   transport specification's) can't be turned off; only their values are settings. The service
   key is refused in either form.
5. **The consent page sends the browser only where it's allowed.** Exact https callbacks
   (`mcp.httpsRedirects`) and, unless turned off, loopback callbacks on any port, shown with a
   warning. Anything else gets no Allow button and no redirect, and the request is denied without
   sending the browser on. An already-approved request is forwarded on its own only to a listed
   https callback. The page refuses to act inside a frame, checks the account it showed before
   answering, and answers only the request whose details are on screen.
6. **Settings, not code, configure it.** The `mcp` namespace (`mcpSettings`, declared with
   genesis-config's `defineSettings` and stored by genesis-supabase's settings migrations
   `0020`–`0025`): `enabled` (off by default, and the hook stamps nothing while off), `resources`,
   `allowedOrigins`, `livenessCacheSeconds`, `scopesSupported`, `httpsRedirects`, `loopback`,
   `acceptAppSessions`.
7. **Experimental.** Every export is `@stability Experimental`, and the package adds no doctor
   rule or CI check.

## Glossary

- **Tool**: one job an MCP client can call (`defineTool`), with a kind of `read`, `write` or
  `destructive` mapped to the specification's hints. Not "action" (ADR 0030's word for a view's
  actions) or "function".
- **Resource** (in this package): the MCP endpoint's canonical URL, as OAuth uses the word (RFC
  8707, RFC 9728). Not a genesis-core resource.

## Alternatives

- **The MCP SDK's server classes in each app.** Every app would redo the token checks, Origin
  check and consent page, and get them subtly wrong; refused.
- **A session-ful transport with server-sent streams.** Needs sticky state that serverless hosts
  don't keep; deferred until a tool needs elicitation or progress.
- **Supabase built into the handler.** Ties the core to one provider; the verifier port keeps
  other identity providers possible.
- **Read-only first, writes with server-issued approvals (ADR 0006).** Tools carry an honest kind
  and clients ask the person before a `destructive` one; server-issued one-use approvals bound to
  the arguments remain the plan for when an app needs them.

## Consequences

- An app adds the migration and its test, sets the `mcp` settings, mounts the endpoint, the
  metadata route and the consent page, and turns on Supabase Auth's OAuth server (the package's
  `steps` and README).
- Server routes that use the service key must refuse an OAuth client's token
  (`isOAuthClientToken`): it is a real access token, valid at the Data API under row security.
- Left for later: tools generated from resources and view actions, MCP resources and prompts,
  server-issued approvals, and a doctor rule that apps serve MCP through `createMcpHandler` (a
  guard, so it waits for the maintainer's yes).
