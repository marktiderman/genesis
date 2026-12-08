// Site contents: every list an app has, the way a person browses them (a SharePoint site's "Site
// contents"). Two layers:
//
// 1. Generated: the site manifest (`SiteManifest`), written by `genesis registry build` from the
//    code (views, tables, menus, routes, features) and read in the app (`virtual:genesis/site`).
// 2. Crafted: the app's site definition (`SiteDefinition`), the `site` block of genesis.config.json,
//    kept in code review: it names, describes and groups lists, and says which are on (active) or
//    off (hidden). Site contents' switches write it from the dev server.
//
// `resolveSiteLists` puts the two together. Pure, platform-neutral, shared by web and native.

/** How the code made a list: a view written for it, a table with no view (it gets `toDefaultView`), or plumbing. */
export type SiteListKind = "list" | "default" | "system";

/** A feature a list belongs to, and whether the build read that from the code (`exact`) or guessed it. */
export interface SiteListFeature {
  readonly id: string;
  readonly title: string;
  readonly status?: string | undefined;
  readonly confidence?: "exact" | "heuristic" | undefined;
}

/** One list as the build found it. */
export interface SiteListEntry {
  /** Stable id: the view's name (`goalsView`), or `table:<schema>.<name>` for a table with no view. */
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly kind: SiteListKind;
  /** The table it reads, schema-qualified (`public.goals`), when it reads one. */
  readonly table?: string | undefined;
  /** The view's export name, for a `list`. */
  readonly view?: string | undefined;
  readonly feature?: SiteListFeature | undefined;
  /** The menu entries that open it. */
  readonly menu?: readonly { readonly title: string; readonly path: string }[] | undefined;
  /** Routes that render it. */
  readonly routes?: readonly string[] | undefined;
  /** Record views built on it. */
  readonly recordViews?: readonly string[] | undefined;
  /** Its named actions. */
  readonly actions?: readonly string[] | undefined;
  /** How many columns its table has. */
  readonly columns?: number | undefined;
  /** Where it is declared: `file:line`. */
  readonly at?: string | undefined;
  /** Other views over the same table (a list is one per table; these are its other views). */
  readonly views?: readonly string[] | undefined;
}

/** What `genesis registry build` writes for the app to read: its lists. */
export interface SiteManifest {
  readonly schema: 1;
  readonly app: string | null;
  readonly lists: readonly SiteListEntry[];
}

/** An empty manifest: the app before its first registry build. */
export const EMPTY_SITE_MANIFEST: SiteManifest = Object.freeze({ schema: 1, app: null, lists: Object.freeze([]) });

/** What the app says about one list. */
export interface SiteListCrafted {
  readonly title?: string;
  readonly description?: string;
  /** A heading Site contents groups it under ("Coaching", "Gym"). */
  readonly group?: string;
  /** Off: under Hidden, not Active. Absent: the default for its kind (system tables are off). */
  readonly hidden?: boolean;
  /** Treat it as plumbing (`system`) or as a list. */
  readonly kind?: SiteListKind;
}

/** The app's crafted layer: genesis.config.json's `site` block, in code review. */
export interface SiteDefinition {
  /** The site's name, for headings. Default: the manifest's app name. */
  readonly title?: string;
  /** By list id. */
  readonly lists?: Readonly<Record<string, SiteListCrafted>>;
  /**
   * Table or list-id patterns that are plumbing (`"*_audit"`, `"public.push_*"`, `"private.*"`).
   * `*` matches any run of characters. Added to Genesis's own ({@link SYSTEM_PATTERNS}) unless
   * `systemPatterns: false`.
   */
  readonly system?: readonly string[];
  /** Patterns of lists that are off unless a list says otherwise. */
  readonly hide?: readonly string[];
  /** `false` turns off Genesis's own plumbing patterns. */
  readonly systemPatterns?: false;
}

/**
 * Genesis's patterns for tables a person never manages as a list: audit trails, deliveries and
 * receipts, change and version history, rate limits, sync state, join-only and settings tables,
 * and every schema but `public`.
 */
export const SYSTEM_PATTERNS: readonly string[] = Object.freeze([
  "*_audit",
  "*_audit_*",
  "*_log",
  "*_logs",
  "*_changes",
  "*_deliveries",
  "*_receipts",
  "*_purges",
  "*_rate_limits",
  "*_revisions",
  "*_versions",
  "*_sync_state",
  "*_suppressions",
  "*_rotations",
  "*_slugs",
  "*_moves",
  "*_ancestors",
  "*_mentions",
  "*_proposals",
]);

/** A list after both layers: what Site contents draws. */
export interface SiteList extends SiteListEntry {
  /** As it shows: the app's title, else the generated one, made unique among the site's lists. */
  readonly title: string;
  readonly kind: SiteListKind;
  readonly group?: string | undefined;
  /** Off: under Hidden. */
  readonly hidden: boolean;
  /** Whether it would be off with nothing said about it (a system table, a `hide` pattern). */
  readonly hiddenByDefault: boolean;
}

/** Declare the app's crafted layer in code. Checks nothing it can't: a list id it names may come from a later build. */
export function defineSite(definition: SiteDefinition): SiteDefinition {
  return Object.freeze({ ...definition });
}

const patternCache = new Map<string, RegExp>();
function matches(pattern: string, value: string): boolean {
  let re = patternCache.get(pattern);
  if (!re) {
    re = new RegExp(`^${pattern.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i");
    patternCache.set(pattern, re);
  }
  return re.test(value);
}

/** The names a pattern is tried against: the list's id, its table in full, and the table's own name. */
function namesOf(entry: SiteListEntry): string[] {
  const names = [entry.id];
  if (entry.table) names.push(entry.table, entry.table.slice(entry.table.lastIndexOf(".") + 1));
  return names;
}

const anyMatch = (patterns: readonly string[], entry: SiteListEntry) => {
  const names = namesOf(entry);
  return patterns.some((p) => names.some((n) => matches(p, n)));
};

/** `public.coach_notes` → "Coach notes". */
function tableTitle(table: string): string {
  const bare = table.slice(table.lastIndexOf(".") + 1).replace(/_/g, " ");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/**
 * Generated descriptions come from doc comments written for developers: keep the first sentence,
 * drop code marks and references to files.
 */
export function plainDescription(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const first = (/^([\s\S]+?[.!?])(\s|$)/.exec(text.trim())?.[1] ?? text.trim())
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s*\((?:docs|src|packages|apps|supabase)\/[^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return first || undefined;
}

/**
 * Put the generated manifest and the app's crafted layer together: each list's title,
 * description, group, kind and whether it's on. Titles two lists share are told apart by their
 * feature or table. Sorted by group, then title.
 */
export function resolveSiteLists(manifest: SiteManifest, site: SiteDefinition = {}): SiteList[] {
  const system = [...(site.systemPatterns === false ? [] : SYSTEM_PATTERNS), ...(site.system ?? [])];
  const hide = site.hide ?? [];
  const resolved = manifest.lists.map((entry): SiteList => {
    const crafted = site.lists?.[entry.id];
    const nonPublic = entry.kind !== "list" && !!entry.table && !entry.table.startsWith("public.");
    const kind: SiteListKind = crafted?.kind ?? (entry.kind !== "list" && (nonPublic || anyMatch(system, entry)) ? "system" : entry.kind);
    const hiddenByDefault = kind === "system" || anyMatch(hide, entry);
    return {
      ...entry,
      title: crafted?.title ?? entry.title,
      description: crafted?.description ?? plainDescription(entry.description),
      kind,
      ...(crafted?.group ? { group: crafted.group } : {}),
      hidden: crafted?.hidden ?? hiddenByDefault,
      hiddenByDefault,
    };
  });
  // Two lists with one title: say which is which, by feature, else by table.
  const byTitle = new Map<string, SiteList[]>();
  for (const l of resolved) {
    if (l.kind === "system") continue;
    const k = l.title.toLowerCase();
    byTitle.set(k, [...(byTitle.get(k) ?? []), l]);
  }
  const renamed = new Map<string, string>();
  for (const same of byTitle.values()) {
    if (same.length < 2) continue;
    for (const l of same) {
      if (site.lists?.[l.id]?.title) continue;
      const tag = l.feature && same.filter((o) => o.feature?.title === l.feature!.title).length === 1 ? l.feature.title : l.table ? tableTitle(l.table) : l.id;
      renamed.set(l.id, `${l.title} (${tag})`);
    }
  }
  return resolved
    .map((l) => (renamed.has(l.id) ? { ...l, title: renamed.get(l.id)! } : l))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** How many lists are on and off, and how many of each kind are on. */
export function siteCounts(lists: readonly SiteList[]): { active: number; hidden: number; lists: number; defaults: number; system: number } {
  const counts = { active: 0, hidden: 0, lists: 0, defaults: 0, system: 0 };
  for (const l of lists) {
    if (l.hidden) {
      counts.hidden++;
      continue;
    }
    counts.active++;
    if (l.kind === "list") counts.lists++;
    else if (l.kind === "default") counts.defaults++;
    else counts.system++;
  }
  return counts;
}

/**
 * Turn lists on or off in the crafted layer: `true` off, `false` on, `null` back to the default for
 * its kind (no entry). A list left with nothing to say is dropped. What Site contents' switches
 * write, and what genesis-cli's dev server saves to genesis.config.json.
 */
export function withListsHidden(site: SiteDefinition, changes: Readonly<Record<string, boolean | null>>): SiteDefinition {
  const lists: Record<string, SiteListCrafted> = { ...(site.lists ?? {}) };
  for (const [id, hidden] of Object.entries(changes)) {
    // Own keys only, so an id like `constructor` or `__proto__` is a list id like any other.
    const { hidden: _old, ...rest } = Object.hasOwn(lists, id) ? lists[id]! : {};
    const next = hidden === null ? rest : { ...rest, hidden };
    if (Object.keys(next).length) Object.defineProperty(lists, id, { value: next, enumerable: true, writable: true, configurable: true });
    else delete lists[id];
  }
  const { lists: _lists, ...others } = site;
  return Object.keys(lists).length ? { ...others, lists } : others;
}

/** The change one switch makes: `null` (no entry) when the list goes back to its default. */
export function listHiddenChange(list: Pick<SiteList, "hiddenByDefault">, hidden: boolean): boolean | null {
  return hidden === list.hiddenByDefault ? null : hidden;
}

/** Whether a value read from a file is a site manifest this version reads. */
export function isSiteManifest(value: unknown): value is SiteManifest {
  if (!value || typeof value !== "object") return false;
  const v = value as { schema?: unknown; lists?: unknown };
  return v.schema === 1 && Array.isArray(v.lists) && v.lists.every((l) => !!l && typeof l === "object" && typeof (l as SiteListEntry).id === "string" && typeof (l as SiteListEntry).title === "string" && ["list", "default", "system"].includes((l as SiteListEntry).kind));
}

/** What a page loads to draw Site contents: the generated manifest and the crafted layer. */
export interface SiteBundle {
  readonly manifest: SiteManifest;
  readonly site: SiteDefinition;
}

/** Whether a list reads a table outside the `public` schema (`private.*`, `auth.*`). */
const outsidePublic = (entry: SiteListEntry) => !!entry.table && !entry.table.startsWith("public.");

/**
 * The manifest a live app may serve to its admins: no source paths (`at`), and no list over a table
 * outside the `public` schema. In `vite dev` the developer sees everything; a deployed app answers
 * with this, from a server route behind its admin guard (`createSiteHandler`), never in its bundle.
 * The crafted layer keeps only what the remaining lists need, so a hidden private table's id doesn't
 * leave the server either.
 */
export function toLiveSite(bundle: SiteBundle): SiteBundle {
  const lists = bundle.manifest.lists.filter((l) => !outsidePublic(l)).map(({ at: _at, ...rest }) => rest);
  const ids = new Set(lists.map((l) => l.id));
  const crafted = bundle.site.lists ? Object.entries(bundle.site.lists).filter(([id]) => ids.has(id)) : [];
  const { lists: _lists, ...others } = bundle.site;
  const site: SiteDefinition = crafted.length ? { ...others, lists: Object.fromEntries(crafted) } : others;
  return { manifest: { ...bundle.manifest, lists }, site };
}

/** Whether a value is a site bundle this version reads: what `createSiteHandler` answers. */
export function isSiteBundle(value: unknown): value is SiteBundle {
  if (!value || typeof value !== "object") return false;
  const v = value as { manifest?: unknown; site?: unknown };
  return isSiteManifest(v.manifest) && !!v.site && typeof v.site === "object" && !Array.isArray(v.site);
}

export interface SiteHandlerOptions {
  /** The bundle to serve: `serverSite` from `virtual:genesis/site/server` (genesis-cli's `genesisRegistry()`). */
  site: SiteBundle | (() => SiteBundle | Promise<SiteBundle>);
  /**
   * Whether this request may read the app's inventory: the app's admin check, on the server. Answer
   * `true` to serve it, `false` to refuse (403), or a `Response` of the app's own (a redirect, a 401).
   */
  authorize: (request: Request) => boolean | Response | Promise<boolean | Response>;
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  // Per person, never shared by a cache, never sniffed as something else.
  "cache-control": "private, no-store",
  vary: "authorization, cookie",
  "x-content-type-options": "nosniff",
} as const;

/**
 * The server route a live app mounts for Site contents (ADR 0032): answers `GET` with the app's
 * inventory (`toLiveSite`: no source paths, no tables outside `public`), only when `authorize` says
 * the caller is an admin. Web-standard `Request` in, `Response` out, so it fits a React Router
 * resource route's `loader` and a TanStack Start server route's `GET` handler alike.
 *
 * ```ts
 * import { serverSite } from "virtual:genesis/site/server";
 * const handle = createSiteHandler({ site: serverSite, authorize: (request) => isAdmin(request) });
 * export const loader = ({ request }: { request: Request }) => handle(request);
 * ```
 *
 * @stability Beta
 */
export function createSiteHandler(options: SiteHandlerOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("GET the site.", { status: 405, headers: { allow: "GET, HEAD", "cache-control": "no-store" } });
    let verdict: boolean | Response;
    try {
      verdict = await options.authorize(request);
    } catch {
      verdict = false;
    }
    if (verdict instanceof Response) return verdict;
    if (verdict !== true) return new Response("Not allowed.", { status: 403, headers: { "cache-control": "no-store" } });
    const bundle = typeof options.site === "function" ? await options.site() : options.site;
    return new Response(request.method === "HEAD" ? null : JSON.stringify(toLiveSite(bundle)), { status: 200, headers: JSON_HEADERS });
  };
}
