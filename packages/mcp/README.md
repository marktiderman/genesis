# @marktiderman/genesis-mcp

**Experimental.** A remote MCP server for a Genesis app, so an assistant (Claude, or any MCP
client) can work in the app as the signed-in person. Tools are declared once with `defineTool`,
served statelessly over MCP's streamable HTTP transport by `createMcpHandler`, and authorized by
the app's own Supabase Auth acting as the OAuth 2.1 server. Every tool runs as the caller, under
row level security: the connector sees exactly what the person sees in the app, never more.

It runs anywhere that has `Request` and `Response`: Node, edge functions, Deno, Workers.

## Entry points

| Import | What |
|---|---|
| `@marktiderman/genesis-mcp` | `defineTool`, `resolveTools`, `ToolError`, `createMcpHandler`, the protected resource metadata (`toResourceMetadata`, `createResourceMetadataHandler`), the consent page's redirect policy (`toRedirectKind`), the settings (`mcpSettings`, `toMcpSettings`) and answer helpers (`toListAnswer`, `toRecordAnswer`, `pageInput`). |
| `/supabase` | `createSupabaseTokenVerifier`, `createCallerClient`, `toSupabaseResourceMetadata`, `isOAuthClientToken`. |
| `/web` | `OAuthConsentPage` and `ConnectedAppsPanel`, on genesis-ui. |
| `/testing` | `createOAuthTestHarness`: the whole OAuth flow and an MCP client against a local stack. |
| `/blocks` | `mcpServerBlock`: the routes, the migration and its test, the privacy notes. |

The package ships `migrations/0001_genesis_mcp.sql` with its pgTAP test: the access token hook
that stamps the endpoint's URL into an OAuth client's tokens as their audience.

## Set up

1. Copy the migration into `supabase/migrations/` under a new timestamped name and its test into
   `supabase/tests/database/` (`genesis add mcp-server` does both). It needs genesis-supabase's
   settings migrations (`0020` to `0025`).
2. Turn on Supabase Auth's OAuth 2.1 server, with dynamic client registration, and point its
   authorization URL at your consent page (`/oauth/consent`).
3. Register the hook as the project's custom access token hook:
   `pg-functions://postgres/private/genesis_mcp_access_token_hook`. An app that already has a hook
   calls `private.genesis_mcp_claims(claims)` from its own instead.
4. Set the settings (below): at least `mcp.enabled` and `mcp.resources`.
5. Serve the endpoint, the metadata and the consent page.

### The endpoint

```ts
import { z } from "zod";
import { createMcpHandler, defineTool, resolveTools, toListAnswer, pageInput, parsePage } from "@marktiderman/genesis-mcp";
import { createCallerClient, createSupabaseTokenVerifier } from "@marktiderman/genesis-mcp/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://db.acme.example";
const PUBLISHABLE_KEY = "sb_publishable_example";
const RESOURCE = "https://acme.example/api/mcp";

interface Ctx {
  db: SupabaseClient;
  userId: string;
}

const listProjects = defineTool({
  name: "list_projects",
  title: "List projects",
  description: "The projects the person can see, newest first. Use get_project for one project's details.",
  kind: "read",
  input: { search: z.string().optional(), ...pageInput },
  async run({ db }: Ctx, { search, limit, cursor }) {
    const page = parsePage({ limit, cursor });
    let query = db.from("projects").select("id, name, status").order("created_at", { ascending: false });
    if (search) query = query.ilike("name", `%${search}%`);
    const { data, error } = await query.range(page.offset, page.offset + page.limit);
    if (error) throw error;
    return toListAnswer({
      title: "Projects",
      rows: data ?? [],
      columns: [["name", "Name"], ["status", "Status"], ["id", "Id"]],
      ...page,
      empty: "No projects yet.",
    });
  },
});

export const handleMcp = createMcpHandler<Ctx>({
  server: { name: "acme", version: "1.0.0", instructions: "Acme's projects and tasks, as the signed-in person." },
  resource: RESOURCE,
  verify: createSupabaseTokenVerifier({ url: SUPABASE_URL, publishableKey: PUBLISHABLE_KEY, resource: RESOURCE }),
  async session(auth) {
    const db = createCallerClient({ url: SUPABASE_URL, publishableKey: PUBLISHABLE_KEY, token: auth.token });
    return { ctx: { db, userId: auth.userId }, tools: resolveTools([listProjects], () => true) };
  },
});
```

`session` runs once a request, after the token is verified: it builds the caller's context and
picks their tools. `resolveTools(tools, can, { toolsets })` keeps the tools whose `rule` the
caller passes (`can` is the app's own access check) and, when given, only the named toolsets.
The rule hides a tool; row level security still decides every row it reads or writes.

A tool answers compact Markdown (`toListAnswer`, `toRecordAnswer`), or `{ text, data }` with
`data` matching its `output` shape, sent as `structuredContent`. Throw a `ToolError` for a
failure the model can act on: its message goes back as is. Any other error goes back as a
generic message and is reported through `onError` (`reportError` by default).

### The metadata

A 401 points the client at the protected resource metadata (RFC 9728), which names Supabase Auth
as the authorization server. Serve it at the well-known URL `toResourceMetadataUrl(resource)`:

```ts
import { createResourceMetadataHandler } from "@marktiderman/genesis-mcp";

export const handleMetadata = createResourceMetadataHandler({
  resource: "https://acme.example/api/mcp",
  authorizationServers: ["https://db.acme.example/auth/v1"],
  name: "Acme",
});
```

### The consent page

Supabase Auth sends the person to the app's consent page with an `authorization_id`:

```tsx
import { OAuthConsentPage } from "@marktiderman/genesis-mcp/web";
import { toMcpSettings } from "@marktiderman/genesis-mcp";
import type { SupabaseClient } from "@supabase/supabase-js";

declare const supabase: SupabaseClient;
declare const authorizationId: string | null;

export function ConsentRoute() {
  const settings = toMcpSettings({ "mcp.httpsRedirects": ["https://claude.ai/api/mcp/auth_callback"] });
  return (
    <OAuthConsentPage
      client={supabase}
      authorizationId={authorizationId}
      appName="Acme"
      redirects={settings.redirects}
      onSignedOut={(returnTo) => window.location.assign(`/sign-in?next=${encodeURIComponent(returnTo)}`)}
      disconnectHint="You can disconnect it any time in Settings › Connected apps."
    />
  );
}
```

It names the app asking, where it sends the person back and the account it acts as, and grants
nothing until Allow. It refuses to work in a frame, re-checks the signed-in account before it
answers, and only sends the browser to a callback the redirect policy permits:

- a listed https callback (`mcp.httpsRedirects`, exact match; any query);
- a loopback callback (`http` on `127.0.0.1`, `[::1]` or `localhost`, any port), with a warning
  that a program on this computer is asking, unless `mcp.loopback` is `off`;
- in `warn` mode only, any other https callback, with a warning.

A callback outside the policy gets no Allow button and no redirect: the request is denied and the
page says why. A request the person already approved is forwarded straight back only to a listed
https callback; a loopback one asks again.

### Connected apps

`ConnectedAppsPanel` lists the apps the person connected and disconnects one by revoking its
grant (Supabase Auth's `listGrants` and `revokeGrant`). Put it in Settings, inside a
`QueryClientProvider`:

```tsx
import { ConnectedAppsPanel } from "@marktiderman/genesis-mcp/web";
import type { SupabaseClient } from "@supabase/supabase-js";

declare const supabase: SupabaseClient;

export function ConnectedApps() {
  return <ConnectedAppsPanel client={supabase} intro="Connect an assistant at https://acme.example/api/mcp." />;
}
```

## Settings

Declared as the `mcp` namespace (`mcpSettings`, from `@marktiderman/genesis-config/settings`).
`toMcpSettings(resolved)` reads them with their defaults.

| Key | Default | What |
|---|---|---|
| `mcp.enabled` | `false` | The hook stamps the audience only when on. |
| `mcp.resources` | `[]` | The endpoint's canonical URLs; the hook's audience and the verifier's. |
| `mcp.allowedOrigins` | `[]` | Browser origins that may call, besides each resource's own. |
| `mcp.livenessCacheSeconds` | `0` | How long a positive live check of a token is remembered (0 to 60). |
| `mcp.scopesSupported` | `openid email profile` | What the metadata advertises; `offline_access` is left out. |
| `mcp.httpsRedirects` | `[]` | The https callbacks the consent page sends the browser to. |
| `mcp.loopback` | `any-port` | `any-port` or `off`: loopback callbacks for CLIs and desktop apps. |
| `mcp.redirectMode` | `enforce` | `enforce`, or `warn` to let unlisted https callbacks through with a warning. |
| `mcp.acceptAppSessions` | `false` | Accept the app's own sign-in tokens too (a first-party CLI). |

What isn't a setting: the audience check, the OAuth client check (a token with no `client_id` is
the app's own sign-in, refused unless `acceptAppSessions`) and the Origin check are always on.
Only their values are configurable.

## Security notes

- A token issued to an OAuth client is a real Supabase access token: it works against PostgREST
  and Storage too, under the person's row level security. That's the point (tools run as the
  person), and it's why the consent page is strict about where the browser goes.
- A route that uses the service key must refuse such a token: check `isOAuthClientToken(claims)`
  and answer 403.
- The verifier asks Supabase Auth about every call by default, so a revoked grant or a signed-out
  session stops working at once. `livenessCacheSeconds` trades that for fewer calls; failures are
  never remembered.
- Supabase Auth being unreachable is a 503, never a 401: a 401 would make the client drop the
  connection and ask the person to sign in again.

## Testing

`createOAuthTestHarness` runs the whole flow against a local stack (it refuses any other): it
registers a client, approves as a signed-in person, exchanges the code, and connects an MCP
client to your handler.

```ts
import { createOAuthTestHarness } from "@marktiderman/genesis-mcp/testing";
import type { SupabaseClient } from "@supabase/supabase-js";

declare const handleMcp: (request: Request) => Promise<Response>;
declare const signedIn: SupabaseClient;

const harness = createOAuthTestHarness({
  url: "http://127.0.0.1:54321",
  publishableKey: "sb_publishable_local",
  handler: handleMcp,
  resource: "https://acme.example/api/mcp",
});
const { client } = await harness.connect(signedIn);
const { text, isError } = await harness.call(client, "list_projects", { limit: 5 });
```
