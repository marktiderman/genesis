/**
 * Who calls: the seam between the MCP handler and whatever issued the token. The handler takes a
 * `verify` function that returns the MCP SDK's own `AuthInfo` (plus the login's id), the shape the
 * official SDK's and other servers' bearer middleware use; `/supabase` has one for Supabase Auth.
 */
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";

export type { AuthInfo };

/** A verified caller: the SDK's `AuthInfo` and the login's id. @stability Experimental */
export interface McpAuthInfo extends AuthInfo {
  readonly userId: string;
}

/**
 * What a verifier decided. A refusal names its HTTP status and OAuth error:
 * - 401 `invalid_token`: no token, a token not issued for this server, or an ended connection
 *   (the client signs in again);
 * - 403 `insufficient_scope`: a valid token that may not use this server;
 * - 503 `temporarily_unavailable`: the token couldn't be checked just now (never a 401, which would
 *   send the client back to sign in).
 *
 * @stability Experimental
 */
export type VerifyResult =
  | { readonly ok: true; readonly auth: McpAuthInfo }
  | {
      readonly ok: false;
      readonly status: 401 | 403 | 503;
      readonly error: "invalid_token" | "insufficient_scope" | "temporarily_unavailable";
      readonly message: string;
    };

/** Checks a request's token. It may throw; the handler then answers 503. @stability Experimental */
export type TokenVerifier = (request: Request) => Promise<VerifyResult>;

/** The request's Bearer token, or null. @stability Experimental */
export function readBearerToken(request: Request): string | null {
  return /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}
