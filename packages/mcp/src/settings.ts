/**
 * The MCP server's settings, declared with genesis-config (`defineSettings`). The same declarations
 * are in this package's package.json (`genesis.settings`), so the CLI's doctor checks an app's
 * genesis.config.json without running the package; a test keeps the two the same.
 *
 * What isn't a setting: the audience check, the `client_id` check and the Origin check. The MCP
 * authorization and transport specifications require them, so they are always on; only their values
 * (`mcp.resources`, `mcp.allowedOrigins`) are settings.
 */
import { defineSettings, settingValueProblem, type ResolvedSettings } from "@marktiderman/genesis-config/settings";

/** `mcp.*`, as declared (and as package.json `genesis.settings` repeats it). @stability Experimental */
export const MCP_SETTING_SPECS = {
  enabled: {
    type: "boolean",
    default: false,
    feature: "mcp-server",
    summary: "The MCP server. Off until the app turns it on; the access-token hook stamps no audience while it is off, so the server accepts no token.",
  },
  resources: {
    type: "list",
    default: [],
    summary: "The MCP endpoint's canonical URLs, production first: the audiences the access-token hook stamps on an OAuth client's token and the server accepts.",
  },
  allowedOrigins: {
    type: "list",
    default: [],
    summary: "Browser origins that may call the endpoint, besides the endpoint's own. A request with no Origin (a server, a CLI) is always fine; any other origin gets 403.",
  },
  livenessCacheSeconds: {
    type: "number",
    default: 0,
    min: 0,
    max: 60,
    integer: true,
    summary: "How long a token's live check at Supabase Auth is remembered. 0 checks on every call, so a connection the person ended stops at once.",
  },
  scopesSupported: {
    type: "list",
    default: ["openid", "email", "profile"],
    summary: "scopes_supported in the protected resource metadata. Leave offline_access out (the MCP specification says so).",
  },
  httpsRedirects: {
    type: "list",
    default: [],
    summary: "The exact https callbacks (origin and path) the consent page may send the browser back to. Anything else gets no Allow button.",
  },
  loopback: {
    type: "string",
    default: "any-port",
    options: ["any-port", "off"],
    summary: "Loopback callbacks (http on 127.0.0.1, [::1] or localhost, any port), as desktop and command-line clients use: allowed with a warning, or off.",
  },
  redirectMode: {
    type: "string",
    default: "enforce",
    options: ["enforce", "warn"],
    summary: "enforce refuses a callback outside the list; warn lets any https callback through with a warning (for debugging).",
  },
  acceptAppSessions: {
    type: "boolean",
    default: false,
    summary: "Accept the app's own sign-in tokens (no client_id), as a first-party command-line client sends. Off: only OAuth clients' tokens.",
  },
} as const;

/** The `mcp` settings declaration. @stability Experimental */
export const mcpSettings = defineSettings("mcp", MCP_SETTING_SPECS);

/** How the consent page treats where an app sends the browser back to. @stability Experimental */
export interface RedirectPolicy {
  /** Exact https callbacks (origin and path; any query) that may be connected. */
  readonly httpsRedirects: readonly string[];
  /** Loopback (RFC 8252 §7.3): http on 127.0.0.1, [::1] or localhost, any port. `"off"` refuses it. */
  readonly loopback: "any-port" | "off";
  /** `"enforce"` refuses anything else; `"warn"` lets any https callback through, with a warning. */
  readonly mode: "enforce" | "warn";
}

/** The settings' values, typed, with every default filled. @stability Experimental */
export interface McpSettings {
  readonly enabled: boolean;
  readonly resources: readonly string[];
  readonly allowedOrigins: readonly string[];
  readonly livenessCacheSeconds: number;
  readonly scopesSupported: readonly string[];
  readonly redirects: RedirectPolicy;
  readonly acceptAppSessions: boolean;
}

type SettingsInput = Pick<ResolvedSettings, "values"> | { readonly [key: string]: unknown };

function own(values: { readonly [key: string]: unknown }, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
}

/**
 * The `mcp.*` values from what `resolveSettings` returned (or the values alone, by full key), typed.
 * A value that is missing or doesn't fit its key is replaced by the key's default.
 *
 * @stability Experimental
 */
export function toMcpSettings(input?: SettingsInput | null): McpSettings {
  const raw = input ?? {};
  const nested = own(raw as { readonly [key: string]: unknown }, "values");
  const values = (typeof nested === "object" && nested !== null && !Array.isArray(nested) ? nested : raw) as {
    readonly [key: string]: unknown;
  };
  const read = <T>(name: keyof typeof MCP_SETTING_SPECS): T => {
    const def = mcpSettings.keys[`mcp.${name}`];
    const v = own(values, def.key);
    return (v !== undefined && settingValueProblem(def, v) === null ? v : def.defaults.max) as T;
  };
  const strings = (name: keyof typeof MCP_SETTING_SPECS): readonly string[] =>
    Object.freeze(read<readonly unknown[]>(name).filter((x): x is string => typeof x === "string"));
  return Object.freeze({
    enabled: read<boolean>("enabled"),
    resources: strings("resources"),
    allowedOrigins: strings("allowedOrigins"),
    livenessCacheSeconds: read<number>("livenessCacheSeconds"),
    scopesSupported: strings("scopesSupported"),
    redirects: Object.freeze({
      httpsRedirects: strings("httpsRedirects"),
      loopback: read<RedirectPolicy["loopback"]>("loopback"),
      mode: read<RedirectPolicy["mode"]>("redirectMode"),
    }),
    acceptAppSessions: read<boolean>("acceptAppSessions"),
  });
}
