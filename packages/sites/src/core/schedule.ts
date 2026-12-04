/**
 * A page's window: shown from `showFrom` until `showUntil` (ISO times with an
 * offset, on the page's root props). Outside it, a published page is as if
 * it weren't there: an unknown path, its 404 page, and out of the sitemap.
 * A sale's landing page that ends at midnight, say. The page's cache lasts no
 * longer than its next boundary, so it switches without a purge.
 */
import { NOT_FOUND_PATH } from "./not-found";
import type { PageDoc } from "./schemas";

type Root = Pick<PageDoc, "root">;

function time(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/** The page's window, as epoch milliseconds (null where open). */
export function pageWindow(doc: Root): { from: number | null; until: number | null } {
  return { from: time(doc.root.props.showFrom), until: time(doc.root.props.showUntil) };
}

/** Is the page shown at `at`? A page with no window always is. */
export function isPageShown(doc: Root, at: Date): boolean {
  const { from, until } = pageWindow(doc);
  const now = at.getTime();
  return (from === null || now >= from) && (until === null || now < until);
}

/** The page's next boundary after `at` (when it appears or disappears), or null. */
export function nextPageBoundary(doc: Root, at: Date): number | null {
  const now = at.getTime();
  const { from, until } = pageWindow(doc);
  const next = [from, until].filter((t): t is number => t !== null && t > now);
  return next.length ? Math.min(...next) : null;
}

/** Why a page can't have this window (empty when it can). */
export function pageWindowProblems(doc: Root, path: string): string[] {
  const { showFrom, showUntil } = doc.root.props;
  if (showFrom === undefined && showUntil === undefined) return [];
  if (path === "/") return ["The home page is always shown; it can't have show dates."];
  if (path === NOT_FOUND_PATH) return ["The 404 page is always shown; it can't have show dates."];
  const { from, until } = pageWindow(doc);
  const problems: string[] = [];
  if (showFrom !== undefined && from === null) problems.push(`"${String(showFrom)}" isn't a date and time.`);
  if (showUntil !== undefined && until === null) problems.push(`"${String(showUntil)}" isn't a date and time.`);
  if (from !== null && until !== null && until <= from) problems.push("The page would be hidden before it is shown: set its end after its start.");
  return problems;
}
