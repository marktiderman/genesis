// Site contents: every list an app has, the way a person browses them (a SharePoint site's "Site
// contents"). Three layers, each owned by whoever knows it:
//
// 1. Generated: the site manifest (`SiteManifest`), written by `genesis registry build` from the
//    code (views, tables, menus, routes, features) and read in the app (`virtual:genesis/site`).
// 2. Crafted: `defineSite`, a short file the app keeps in code review, that names, describes,
//    groups and hides what the code can't say well.
// 3. Chosen: the lists an admin hid or showed at run time (`SiteVisibility`), kept wherever the
//    app keeps settings.
//
// `resolveSiteLists` puts the three together. Pure, platform-neutral, shared by web and native.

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
  /** Hidden from Site contents by default; an admin can still show it. */
  readonly hidden?: boolean;
  /** Treat it as plumbing (`system`) or as a list. */
  readonly kind?: SiteListKind;
}

/** The app's crafted layer: a small file in code review. */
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
  /** Patterns of lists hidden by default (an admin can show them). */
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

/** A list after all three layers: what Site contents draws. */
export interface SiteList extends SiteListEntry {
  /** As it shows: the app's title, else the generated one, made unique among the site's lists. */
  readonly title: string;
  readonly kind: SiteListKind;
  readonly group?: string | undefined;
  /** Hidden from Site contents' lists (it shows under Hidden). */
  readonly hidden: boolean;
  /** Who hid or showed it last: the app's code, an admin, or no one (the default for its kind). */
  readonly visibilityBy: "code" | "admin" | null;
}

/** An admin's choices, by list id: `true` hides a list, `false` shows one the code hid. */
export type SiteVisibility = Readonly<Record<string, boolean>>;

/** Declare the app's crafted layer. Checks nothing it can't: a list id it names may come from a later build. */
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
 * Put the generated manifest, the app's crafted layer and an admin's choices together: each list's
 * title, description, group, kind and whether it's hidden. Titles two lists share are told apart by
 * their feature or table. Sorted by group, then title.
 */
export function resolveSiteLists(manifest: SiteManifest, site: SiteDefinition = {}, visibility: SiteVisibility = {}): SiteList[] {
  const system = [...(site.systemPatterns === false ? [] : SYSTEM_PATTERNS), ...(site.system ?? [])];
  const hide = site.hide ?? [];
  const resolved = manifest.lists.map((entry): SiteList => {
    const crafted = site.lists?.[entry.id];
    const nonPublic = entry.kind !== "list" && !!entry.table && !entry.table.startsWith("public.");
    const kind: SiteListKind = crafted?.kind ?? (entry.kind !== "list" && (nonPublic || anyMatch(system, entry)) ? "system" : entry.kind);
    const codeHidden = crafted?.hidden ?? anyMatch(hide, entry);
    const chosen = visibility[entry.id];
    // Plumbing is out of the lists already (its own tab); hiding is for lists.
    const hidden = chosen ?? codeHidden;
    return {
      ...entry,
      title: crafted?.title ?? entry.title,
      description: crafted?.description ?? plainDescription(entry.description),
      kind,
      ...(crafted?.group ? { group: crafted.group } : {}),
      hidden,
      visibilityBy: chosen !== undefined ? "admin" : crafted?.hidden !== undefined || codeHidden ? "code" : null,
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

/** How many lists of each kind, and how many hidden. */
export function siteCounts(lists: readonly SiteList[]): { lists: number; defaults: number; system: number; hidden: number } {
  let lists_ = 0;
  let defaults = 0;
  let system = 0;
  let hidden = 0;
  for (const l of lists) {
    if (l.kind === "system") system++;
    else if (l.hidden) hidden++;
    else if (l.kind === "list") lists_++;
    else defaults++;
  }
  return { lists: lists_, defaults, system, hidden };
}

/** Whether a value read from a file is a site manifest this version reads. */
export function isSiteManifest(value: unknown): value is SiteManifest {
  if (!value || typeof value !== "object") return false;
  const v = value as { schema?: unknown; lists?: unknown };
  return v.schema === 1 && Array.isArray(v.lists) && v.lists.every((l) => !!l && typeof l === "object" && typeof (l as SiteListEntry).id === "string" && typeof (l as SiteListEntry).title === "string" && ["list", "default", "system"].includes((l as SiteListEntry).kind));
}
