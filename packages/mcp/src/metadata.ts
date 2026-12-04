/**
 * The protected resource metadata (RFC 9728): the MCP endpoint's address and where to sign in. A
 * client that gets a 401 reads it from the `resource_metadata` URL in `WWW-Authenticate`, which is
 * the well-known path with the resource's path after it.
 */
import type { OAuthProtectedResourceMetadata } from "@modelcontextprotocol/sdk/shared/auth.js";

export type { OAuthProtectedResourceMetadata };

const WELL_KNOWN = "/.well-known/oauth-protected-resource";

/** The default `scopes_supported`: OpenID Connect's, without `offline_access`. @stability Experimental */
export const DEFAULT_SCOPES_SUPPORTED: readonly string[] = Object.freeze(["openid", "email", "profile"]);

/** @stability Experimental */
export interface ResourceMetadataOptions {
  /** The MCP endpoint's canonical URL. */
  readonly resource: string;
  /** The authorization servers' issuer URLs (Supabase Auth: `https://<project>.supabase.co/auth/v1`). */
  readonly authorizationServers: readonly string[];
  /** A name to show people. */
  readonly name: string;
  /** A page that explains the server. */
  readonly documentation?: string;
  /** `scopes_supported`. Default {@link DEFAULT_SCOPES_SUPPORTED}; an empty list leaves the field out. */
  readonly scopes?: readonly string[];
}

/**
 * Where a resource's metadata is: the origin, the well-known path, then the resource's path
 * (`https://acme.example/api/mcp` → `https://acme.example/.well-known/oauth-protected-resource/api/mcp`).
 *
 * @stability Experimental
 */
export function toResourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
  return `${url.origin}${WELL_KNOWN}${path}`;
}

/** The metadata document for one resource. @stability Experimental */
export function toResourceMetadata(options: ResourceMetadataOptions): OAuthProtectedResourceMetadata {
  const scopes = options.scopes ?? DEFAULT_SCOPES_SUPPORTED;
  return {
    resource: options.resource,
    authorization_servers: [...options.authorizationServers],
    bearer_methods_supported: ["header"],
    ...(scopes.length ? { scopes_supported: [...scopes] } : {}),
    resource_name: options.name,
    ...(options.documentation ? { resource_documentation: options.documentation } : {}),
  };
}

/**
 * Which resource a request for metadata is about: the one whose metadata path is the request's path,
 * or the first, for the bare well-known path. Null when it's neither.
 *
 * @stability Experimental
 */
export function matchWellKnownRequest(request: Request, resources: readonly string[]): string | null {
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  for (const resource of resources) if (new URL(toResourceMetadataUrl(resource)).pathname === path) return resource;
  return path === WELL_KNOWN && resources[0] ? resources[0] : null;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "mcp-protocol-version",
  "access-control-max-age": "600",
};

/**
 * Serves the metadata at its well-known paths: GET and HEAD with the document, OPTIONS for a
 * browser's preflight (the document is public, so any origin may read it), 404 for any other path,
 * 405 for any other method.
 *
 * @stability Experimental
 */
export function createResourceMetadataHandler(
  options: ResourceMetadataOptions | readonly ResourceMetadataOptions[],
): (request: Request) => Promise<Response> {
  const list = (Array.isArray(options) ? options : [options]) as readonly ResourceMetadataOptions[];
  if (!list.length) throw new TypeError("createResourceMetadataHandler: give at least one resource");
  const documents = new Map(list.map((o) => [o.resource, JSON.stringify(toResourceMetadata(o))]));
  const resources = list.map((o) => o.resource);
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405, headers: { ...CORS, allow: "GET, HEAD, OPTIONS" } });
    const resource = matchWellKnownRequest(request, resources);
    if (!resource) return new Response(null, { status: 404, headers: CORS });
    const headers = { ...CORS, "content-type": "application/json", "cache-control": "public, max-age=300" };
    return new Response(request.method === "HEAD" ? null : documents.get(resource)!, { status: 200, headers });
  };
}
