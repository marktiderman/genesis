/**
 * Redirects an editor adds by hand: an old or short address on the site that
 * sends visitors somewhere else, permanently (301) or for now (302). The
 * destination is one of the site's own pages or landing pages, a place the
 * host app offers (`RedirectDestination`, a form or an offer, say), or any
 * other address. Page moves add their own redirects (`redirectsAfterMove`);
 * these helpers keep the same rules: one redirect per address, never from a
 * page's address or a reserved one, and no chains.
 */
import { isLandingPage } from "./landing";
import { isNotFoundPage, NOT_FOUND_PATH } from "./not-found";
import type { PageMeta, Redirect } from "./schemas";
import { redirectLoops } from "./seo";
import { DEFAULT_RESERVED_PATHS, isSafeHref, pagePathProblems, type ReservedPaths } from "./urls";

/**
 * A place a redirect can go, offered in the editor's picker: `path` is a site
 * path (`/f/feedback`) or a full URL, `label` names it, and `group` is the
 * heading it is listed under ("Forms", "Offers").
 */
export interface RedirectDestination {
  group: string;
  label: string;
  path: string;
}

/** The site's own pages and landing pages as destinations, then the host's (`extra`), each path once. */
export function redirectDestinations(pages: readonly Pick<PageMeta, "path" | "title" | "kind">[], extra: readonly RedirectDestination[] = []): RedirectDestination[] {
  const own: RedirectDestination[] = [];
  for (const p of pages) if (!isNotFoundPage(p) && !isLandingPage(p)) own.push({ group: "Pages", label: p.title, path: p.path });
  for (const p of pages) if (isLandingPage(p)) own.push({ group: "Landing pages", label: p.title, path: p.path });
  const seen = new Set<string>();
  return [...own, ...extra].filter((d) => (seen.has(d.path) ? false : (seen.add(d.path), true)));
}

/** The path a site-path destination names, without its query or fragment; null for a full URL. */
function sitePathOf(to: string): string | null {
  if (!to.startsWith("/")) return null;
  const path = to.split(/[?#]/)[0]!;
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

export interface RedirectContext {
  /** The site's redirects now. */
  redirects: readonly Redirect[];
  /** The site's pages: a redirect can't take a page's address. */
  pages: readonly Pick<PageMeta, "path">[];
  reserved?: ReservedPaths | undefined;
  /** The address of the redirect being edited, which may keep it. */
  editing?: string | undefined;
}

/** Why a redirect can't be from `from` (empty when it can). */
export function redirectFromProblems(from: string, ctx: RedirectContext, how: RedirectMatch = {}): string[] {
  const problems = pagePathProblems(from, ctx.reserved ?? DEFAULT_RESERVED_PATHS).map((p) => p.replace(/^A page path/, "The old address"));
  if (from === "/") problems.push("The home page can't redirect.");
  if (from === NOT_FOUND_PATH) problems.push(`${NOT_FOUND_PATH} is the site's 404 page and can't redirect.`);
  // Pages win over a prefix redirect, so only an exact one would hide the page at its address.
  if (how.match !== "prefix" && ctx.pages.some((p) => p.path === from)) problems.push(`A page is at ${from}; a redirect there would hide it.`);
  if (from !== ctx.editing && ctx.redirects.some((r) => r.from === from)) problems.push(`${from} already redirects.`);
  return problems;
}

/** How a redirect matches: its `from` only, or everything under it too. */
export interface RedirectMatch {
  match?: "prefix" | undefined;
  keepRest?: boolean | undefined;
}

/** Why a redirect from `from` can't go to `to` (empty when it can). */
export function redirectToProblems(from: string, to: string, ctx: RedirectContext, how: RedirectMatch = {}): string[] {
  if (!to) return ["Choose where it goes."];
  if (!isSafeHref(to) || to.startsWith("#")) return ["Use a site path (/about) or a full https link."];
  const target = sitePathOf(to);
  if (target === from) return ["A redirect can't go to its own address."];
  if (how.match === "prefix" && target !== null && target.startsWith(`${from}/`)) return [`${to} is under ${from} itself, so it would redirect again.`];
  if (how.keepRest && how.match !== "prefix") return ["Keeping the rest of the address needs everything under the old address."];
  if (how.keepRest && target === null) return ["Keeping the rest of the address needs a site path (/team), not a full link."];
  const onward = target === null ? undefined : ctx.redirects.find((r) => r.from === target && r.from !== ctx.editing);
  if (onward) return [`${target} redirects to ${onward.to} itself; choose ${onward.to} instead.`];
  // Through the other redirects (an address under a prefix one, say) it may still come back here.
  const after = upsertRedirect(ctx.redirects, { from, to, status: 301, ...(how.match ? { match: how.match } : {}), ...(how.keepRest ? { keepRest: true } : {}) }, ctx.editing);
  const pages = new Set(ctx.pages.map((p) => p.path));
  if (redirectLoops(after, (p) => pages.has(p)).length) return [`Visitors would go round in circles: following the redirects from ${from} comes back to an address they passed.`];
  return [];
}

/**
 * The redirects with `next` added, or put in place of the one from `replacing`.
 * Redirects that went to `next.from` go straight to `next.to` (no chains),
 * and any left pointing at their own address are dropped.
 */
export function upsertRedirect(redirects: readonly Redirect[], next: Redirect, replacing?: string): Redirect[] {
  const out: Redirect[] = [];
  let placed = false;
  for (const r of redirects) {
    if (r.from === replacing || r.from === next.from) {
      if (!placed) out.push(next);
      placed = true;
      continue;
    }
    // Point straight at the new destination, unless that is under the redirect's own prefix (it would catch itself).
    const target = sitePathOf(next.to);
    const catchesItself = r.match === "prefix" && target !== null && (target === r.from || target.startsWith(`${r.from}/`));
    const pointed = sitePathOf(r.to) === next.from && !catchesItself ? { ...r, to: next.to } : r;
    if (sitePathOf(pointed.to) !== pointed.from) out.push(pointed);
  }
  if (!placed) out.push(next);
  return out;
}

/** The redirects without the one from `from`. */
export function removeRedirect(redirects: readonly Redirect[], from: string): Redirect[] {
  return redirects.filter((r) => r.from !== from);
}
