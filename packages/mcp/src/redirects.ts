/**
 * Where the consent page may send the browser back to. With dynamic client registration anyone can
 * register an OAuth client under any name (RFC 7591 §5), so a client's name proves nothing: the
 * page connects only apps that return to a listed https callback or to a program on this computer
 * (RFC 8252 §7.3, any port), and refuses the rest outright. A refused request gets no Allow button
 * and no redirect, not even a deny one (OAuth 2.1 §7.12.2, RFC 9700 §4.1).
 */
import type { RedirectPolicy } from "./settings";

/**
 * What a callback is under a policy:
 * - `listed`: one of the policy's https callbacks;
 * - `loopback`: a program on this computer (shown with a warning, never forwarded to unasked);
 * - `allowed`: any other https callback, only in `"warn"` mode (shown with a warning);
 * - `refused`: anything else.
 *
 * @stability Experimental
 */
export type RedirectKind = "listed" | "loopback" | "allowed" | "refused";

/** Listed callbacks: none. Loopback: any port. Mode: enforce. @stability Experimental */
export const DEFAULT_REDIRECT_POLICY: RedirectPolicy = Object.freeze({
  httpsRedirects: Object.freeze([]) as readonly string[],
  loopback: "any-port",
  mode: "enforce",
});

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]", "localhost"]);

/** A callback's kind under the policy. @stability Experimental */
export function toRedirectKind(url: string | null | undefined, policy: RedirectPolicy = DEFAULT_REDIRECT_POLICY): RedirectKind {
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    return "refused";
  }
  if (u.username || u.password || u.hash) return "refused";
  const base = `${u.origin}${u.pathname}`;
  if (u.protocol === "https:" && LOOPBACK_HOSTS.has(u.hostname)) return "refused";
  if (u.protocol === "https:" && policy.httpsRedirects.includes(base)) return "listed";
  if (u.protocol === "http:" && LOOPBACK_HOSTS.has(u.hostname)) return policy.loopback === "any-port" ? "loopback" : "refused";
  if (u.protocol === "https:" && policy.mode === "warn") return "allowed";
  return "refused";
}

/** Whether the browser may be sent to the callback at all. @stability Experimental */
export function isRedirectPermitted(url: string | null | undefined, policy: RedirectPolicy = DEFAULT_REDIRECT_POLICY): boolean {
  return toRedirectKind(url, policy) !== "refused";
}

/**
 * Whether an already-approved request may go straight back to the app, with nothing asked: only a
 * listed https callback. A loopback one is asked again (any program on the computer can claim a
 * loopback port), as RFC 8252 §8.6 advises for a client whose identity can't be assured.
 *
 * @stability Experimental
 */
export function isAutoForwardPermitted(url: string | null | undefined, policy: RedirectPolicy = DEFAULT_REDIRECT_POLICY): boolean {
  return toRedirectKind(url, policy) === "listed";
}
