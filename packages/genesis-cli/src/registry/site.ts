/**
 * The site manifest: the app's lists, as a person browses them (Site contents), read from the
 * registry. `genesis registry build` writes it beside the registry (`site.json`) and
 * `genesisRegistry()` serves it to the app as `virtual:genesis/site`. The app's crafted layer
 * (`defineSite`) and an admin's choices go on top of it, in genesis-core's `resolveSiteLists`.
 *
 * - A **list** is a view the app wrote (`defineView`), one per table: a table read by several
 *   views is one list, its other views named in `views` (the one a menu opens leads).
 * - A **default** is a table with no view: it is a list through `toDefaultView` all the same.
 *   Every table is in the manifest, plumbing and other schemas included; `resolveSiteLists`
 *   files those under System.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import type { SiteDefinitionJson } from "./site-config.js";
import type { Registry, RegistryEdge, RegistryNode } from "./types.js";

// The manifest's shape is genesis-core's (`SiteManifest`, resource-view/site.ts), the app's reader.
// The CLI doesn't depend on genesis-core, so it is written out here; a test checks core reads it.
export interface SiteListFeature {
  readonly id: string;
  readonly title: string;
  readonly status?: string;
  readonly confidence?: "exact" | "heuristic";
}
export interface SiteListEntry {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly kind: "list" | "default" | "system";
  readonly table?: string;
  readonly view?: string;
  readonly feature?: SiteListFeature;
  readonly menu?: readonly { readonly title: string; readonly path: string }[];
  readonly routes?: readonly string[];
  readonly recordViews?: readonly string[];
  readonly actions?: readonly string[];
  readonly columns?: number;
  readonly at?: string;
  readonly views?: readonly string[];
}
export interface SiteManifest {
  readonly schema: 1;
  readonly app: string | null;
  readonly lists: readonly SiteListEntry[];
}

/** `public.coach_notes` → "Coach notes"; a `my_` view's prefix dropped. */
export function humanTable(name: string): string {
  const bare = name.slice(name.lastIndexOf(".") + 1).replace(/^my_/, "").replace(/_/g, " ").trim();
  return bare ? bare[0]!.toUpperCase() + bare.slice(1) : name;
}

/** `teamInboxView` → "Team inbox". */
function humanView(name: string): string {
  const words = name.replace(/View$/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
}

const at = (n: RegistryNode): string | undefined => (n.at && "file" in n.at ? `${n.at.file}:${n.at.line}` : undefined);

/** The site manifest of a registry. Pure: sorted by id, so the same code gives the same bytes. */
export function toSiteManifest(registry: Registry): SiteManifest {
  const byId = new Map<string, RegistryNode>(registry.nodes.map((n) => [n.id, n]));
  const from = new Map<string, RegistryEdge[]>();
  const to = new Map<string, RegistryEdge[]>();
  for (const e of registry.edges) {
    from.set(e.from, [...(from.get(e.from) ?? []), e]);
    to.set(e.to, [...(to.get(e.to) ?? []), e]);
  }
  const out = (id: string, type?: string) => (from.get(id) ?? []).filter((e) => !type || e.type === type);
  const into = (id: string, type?: string) => (to.get(id) ?? []).filter((e) => !type || e.type === type);
  const members = new Map<string, number>();
  for (const e of registry.edges) if (e.type === "partOf") members.set(e.to, (members.get(e.to) ?? 0) + 1);

  /** The feature: one the code names (gated by, part of, exact) wins; else the most specific a guess gives. */
  const featureOf = (ids: readonly string[]): SiteListFeature | undefined => {
    const toFeature = (id: string, confidence: "exact" | "heuristic"): SiteListFeature | undefined => {
      const f = byId.get(id);
      if (!f) return undefined;
      const status = typeof f.data.status === "string" ? f.data.status : undefined;
      return { id: f.name, title: f.title ?? f.name, ...(status ? { status } : {}), confidence };
    };
    for (const id of ids) {
      for (const e of [...out(id, "gatedBy"), ...out(id, "partOf")]) if (e.confidence === "exact" && e.to.startsWith("feature:")) return toFeature(e.to, "exact");
    }
    const guesses = ids.flatMap((id) => out(id, "partOf").filter((e) => e.to.startsWith("feature:")).map((e) => e.to));
    guesses.sort((a, b) => (members.get(a) ?? 0) - (members.get(b) ?? 0) || a.localeCompare(b));
    return guesses[0] ? toFeature(guesses[0], "heuristic") : undefined;
  };

  /** A route that renders this view alone first: one that renders every view (a site map) says little. */
  const viewsOf = (route: string) => out(route, "uses").filter((e) => e.to.startsWith("view:")).length;
  const bySpecificity = (routes: readonly string[]) => [...new Set(routes)].sort((a, b) => viewsOf(a) - viewsOf(b) || a.localeCompare(b));
  type Candidate = { view: RegistryNode; source?: RegistryNode; routes: string[]; menu: RegistryNode[] };
  const bySource = new Map<string, Candidate[]>();
  const loose: Candidate[] = [];
  for (const view of registry.nodes.filter((n) => n.type === "view")) {
    const src = out(view.id, "uses").find((e) => e.to.startsWith("table:") || e.to.startsWith("resource:"));
    const routes = into(view.id, "uses").filter((e) => e.from.startsWith("route:")).map((e) => e.from);
    const menu = [...new Set(routes.flatMap((r) => into(r, "opens").filter((e) => e.from.startsWith("nav-item:")).map((e) => e.from)))]
      .map((id) => byId.get(id))
      .filter((n): n is RegistryNode => !!n);
    const c: Candidate = { view, ...(src && byId.get(src.to) ? { source: byId.get(src.to)! } : {}), routes, menu };
    if (c.source) bySource.set(c.source.id, [...(bySource.get(c.source.id) ?? []), c]);
    else loose.push(c);
  }

  const lists: SiteListEntry[] = [];
  const listFor = (lead: Candidate, others: Candidate[]): SiteListEntry => {
    const { view, source } = lead;
    const table = source?.type === "table" ? source.name : undefined;
    const recordViews = into(view.id, "uses").filter((e) => e.from.startsWith("record-view:")).map((e) => e.from.slice("record-view:".length));
    const actions = source ? into(source.id, "actsOn").filter((e) => e.from.startsWith("action:")).map((e) => byId.get(e.from)?.name ?? e.from.slice("action:".length)) : [];
    const ownActions = (view.options ?? []).filter((o) => o.kind === "action").map((o) => o.name);
    const feature = featureOf([...lead.menu.map((m) => m.id), view.id, ...lead.routes]);
    const columns = (source?.options ?? []).filter((o) => o.kind === "column").length;
    const title = view.title ?? lead.menu[0]?.title ?? (source ? humanTable(source.name) : humanView(view.name));
    const description = view.purpose ?? source?.purpose;
    const menu = lead.menu.map((m) => ({ title: m.title ?? m.name, path: typeof m.data.path === "string" ? m.data.path : m.name }));
    const sorted = <T>(xs: T[]) => [...new Set(xs)].sort();
    return {
      id: view.name,
      title,
      ...(description ? { description } : {}),
      kind: "list",
      ...(table ? { table } : {}),
      view: view.name,
      ...(feature ? { feature } : {}),
      ...(menu.length ? { menu } : {}),
      ...(lead.routes.length ? { routes: bySpecificity(lead.routes).map((r) => r.slice("route:".length)) } : {}),
      ...(recordViews.length ? { recordViews: sorted(recordViews) } : {}),
      ...(actions.length || ownActions.length ? { actions: sorted([...ownActions, ...actions]) } : {}),
      ...(columns ? { columns } : {}),
      ...(at(view) ? { at: at(view)! } : {}),
      ...(others.length ? { views: sorted(others.map((o) => o.view.name)) } : {}),
    };
  };
  // A menu opens the lead; else the one most routes render; else the first by name.
  const rank = (a: Candidate, b: Candidate) => b.menu.length - a.menu.length || b.routes.length - a.routes.length || a.view.name.localeCompare(b.view.name);
  for (const group of bySource.values()) {
    const [lead, ...others] = [...group].sort(rank);
    lists.push(listFor(lead!, others));
  }
  for (const c of loose) lists.push(listFor(c, []));

  // Every table with no view: a default list (or plumbing, which resolveSiteLists decides).
  for (const t of registry.nodes.filter((n) => n.type === "table")) {
    if (bySource.has(t.id) || t.variant === "view") continue;
    // A table known only from its migration has no columns listed; it is a list all the same.
    const columns = (t.options ?? []).filter((o) => o.kind === "column").length;
    const feature = featureOf([t.id]);
    lists.push({
      id: `table:${t.name}`,
      title: t.title ?? humanTable(t.name),
      ...(t.purpose ? { description: t.purpose } : {}),
      kind: "default",
      table: t.name,
      ...(feature ? { feature } : {}),
      ...(columns ? { columns } : {}),
      ...(at(t) ? { at: at(t)! } : {}),
    });
  }
  lists.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { schema: 1, app: registry.app, lists };
}

/** Where the manifest goes: beside the registry. */
export function sitePath(registryFile: string): string {
  return path.join(path.dirname(registryFile), "site.json");
}

/** Write the manifest beside the registry, only when its bytes change. */
export function writeSiteManifest(registryFile: string, manifest: SiteManifest): { path: string; changed: boolean } {
  const file = sitePath(registryFile);
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  if (existsSync(file) && readFileSync(file, "utf8") === text) return { path: file, changed: false };
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
  return { path: file, changed: true };
}

/** What a page loads: the generated manifest and the crafted layer (genesis-core's `SiteBundle`). */
export interface SiteBundleJson {
  readonly manifest: SiteManifest;
  readonly site: SiteDefinitionJson;
}

/**
 * The live copy of a bundle: no source paths, no list over a table outside `public`, and only the
 * crafted entries the remaining lists need. genesis-core's `toLiveSite`, written out here because
 * the CLI doesn't depend on core; a test checks the two agree.
 */
export function toLiveSiteBundle(bundle: SiteBundleJson): SiteBundleJson {
  const lists = bundle.manifest.lists.filter((l) => !l.table || l.table.startsWith("public.")).map(({ at: _at, ...rest }) => rest);
  const ids = new Set(lists.map((l) => l.id));
  const crafted = bundle.site.lists ? Object.entries(bundle.site.lists).filter(([id]) => ids.has(id)) : [];
  const { lists: _lists, ...others } = bundle.site;
  const site: SiteDefinitionJson = crafted.length ? { ...others, lists: Object.fromEntries(crafted) } : others;
  return { manifest: { ...bundle.manifest, lists }, site };
}
