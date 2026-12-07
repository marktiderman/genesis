/**
 * Pure readers over a built registry, for agents and people asking "does this exist?", "how do I
 * use it?", "what depends on it?" and "what looks like it?". No I/O: `genesis registry
 * find|show|uses|similar` and the MCP tools load the registry and call these.
 */
import type { EdgeType, NodeId, NodeLocation, NodeOption, Registry, RegistryEdge, RegistryNode } from "./types.js";

/** Words that say nothing about a need. */
const STOP = new Set(["a", "an", "the", "of", "for", "to", "in", "on", "and", "or", "with", "that", "this", "it", "its", "is", "are", "be", "i", "we", "my", "our", "their", "some", "something", "someone", "thing", "need", "want", "like", "use", "using", "how", "do", "does", "can", "from", "by", "as", "at", "who", "what", "which", "where", "when", "there", "has", "have", "only"]);

/** The words of a text: camelCase, snake_case, kebab, dots and slashes split; lower-cased. */
export function toWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

/** Two words match when equal, or one is the other with a short ending (date/dates, pick/picker). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short) && long.length - short.length <= 3;
}

const hit = (word: string, words: readonly string[]) => words.some((w) => sameWord(word, w));

/**
 * What each type of node is, in the words a need uses for it: a view is the list or table people
 * see, a table is the database's. Searched with the type, at the weakest weight.
 */
const TYPE_WORDS: Record<string, string> = {
  view: "view list table collection",
  "record-view": "record view detail page",
  table: "table database columns rows",
  resource: "resource data rows",
  function: "function database",
  route: "route page screen",
  "nav-item": "navigation menu item",
};

/** Node types that place a need rather than answer it: ranked below the pieces themselves. */
const CONTEXT_TYPES: ReadonlySet<string> = new Set(["feature", "nav-item", "route", "flag"]);

/** A name's own last segment (`src/components/gym/WorkoutsTable/WorkoutsTable` → `WorkoutsTable`), and the folders before it. */
function nameParts(name: string): { own: string; path: string } {
  const at = name.lastIndexOf("/");
  if (at < 0 || (name.startsWith("@") && name.indexOf("/") === at)) return { own: name, path: "" };
  const own = name.slice(at + 1);
  // A package's scope and name are where it comes from, not what it is; an app file's folders say its area.
  const path = name.startsWith("@") ? name.slice(name.indexOf("/") + 1, at) : name.slice(0, at);
  return { own, path: path.split("/").filter((s) => s !== own).join(" ") };
}

/** The text fields a node is found by, from strongest to weakest. */
function searchFields(node: RegistryNode): Array<{ weight: number; words: string[] }> {
  const data = node.data ?? {};
  const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const { own, path } = nameParts(node.name);
  const file = node.at && "file" in node.at ? node.at.file.replace(/\.[a-z]+$/, "") : "";
  // A purpose's first sentence says what the node is; the rest, how it works, and counts as little as an option.
  const purpose = node.purpose ?? "";
  const cut = /\.(\s|$)/.exec(purpose);
  const lead = cut ? purpose.slice(0, cut.index) : purpose;
  const rest = cut ? purpose.slice(cut.index) : "";
  return [
    { weight: 3, words: toWords(`${own} ${node.title ?? ""}`) },
    { weight: 2, words: toWords([lead, ...strings(data.keywords), ...strings(data.need), ...strings(data.needs)].join(" ")) },
    {
      weight: 1,
      words: toWords([rest, node.type, TYPE_WORDS[node.type] ?? "", node.variant ?? "", path, path ? "" : file, ...(node.options ?? []).map((o) => `${o.name} ${o.description ?? ""}`)].join(" ")),
    },
  ];
}

export interface FindResult {
  id: NodeId;
  type: string;
  name: string;
  title?: string;
  purpose?: string;
  layer: string;
  at?: NodeLocation;
  score: number;
  options?: NodeOption[];
}

export interface FindOptions {
  /** Only nodes of this type. */
  type?: string;
  /** How many results (default 10). */
  limit?: number;
  /**
   * More of the need, said at length (what a new file's doc comment says it is): its words find
   * and rank at half weight, and a node isn't marked down for missing them.
   */
  context?: string;
  /** Words that only rank (the area a new file is in): a node they match scores more, but none is found by them alone. */
  near?: string;
  /** Rank up nodes whose id starts with one of these (`component:<a package a new file imports>/`): half again their score. */
  prefer?: readonly string[];
}

/** Each registry's search fields, worked out once. */
const fieldsCache = new WeakMap<Registry, Map<NodeId, Array<{ weight: number; words: string[] }>>>();

function fieldsOf(registry: Registry): Map<NodeId, Array<{ weight: number; words: string[] }>> {
  let m = fieldsCache.get(registry);
  if (!m) {
    m = new Map(registry.nodes.map((n) => [n.id, searchFields(n)]));
    fieldsCache.set(registry, m);
  }
  return m;
}

/**
 * The nodes that answer a need ("a time of day picker"), best first, each with its options.
 * Each word of the need counts the strongest field a node has it in (name or title 3, purpose or
 * keywords 2, type, area or options 1), times how rare the word is across the registry: a word
 * half the nodes carry ("table", "list") says little, a rare one ("workouts") says a lot. A node
 * that matches more of the need's words keeps more of its score.
 */
export function resolveFind(registry: Registry, need: string, options: FindOptions = {}): { results: FindResult[]; more?: number } {
  const wordsOf = (text: string | undefined, min: number, not: readonly string[]) => [...new Set(toWords(text ?? "").filter((w) => !STOP.has(w) && w.length >= min && !not.includes(w)))];
  const words = wordsOf(need, 2, []);
  const context = wordsOf(options.context, 3, words);
  if (!words.length && !context.length) return { results: [] };
  const near = wordsOf(options.near, 3, [...words, ...context]);
  // Each word with what it counts for: a need's word 1, a context's ½, a near word ½ (ranks only).
  const terms = [...words.map((w) => ({ w, k: 1, finds: true })), ...context.map((w) => ({ w, k: 0.5, finds: true })), ...near.map((w) => ({ w, k: 0.5, finds: false }))];
  const all = fieldsOf(registry);
  const candidates = registry.nodes.filter((n) => !options.type || n.type === options.type);
  // Per node, the best field weight of each word; and per word, how many nodes have it.
  const best = new Map<NodeId, number[]>();
  const df = new Array<number>(terms.length).fill(0);
  for (const node of candidates) {
    const fields = all.get(node.id)!;
    const weights = terms.map((t) => fields.find((f) => hit(t.w, f.words))?.weight ?? 0);
    weights.forEach((w, i) => {
      if (w) df[i]!++;
    });
    if (weights.some((w, i) => w && terms[i]!.finds)) best.set(node.id, weights);
  }
  const total = Math.max(registry.nodes.length, 1);
  const idf = df.map((d) => Math.log(1 + total / Math.max(d, 1)));
  // However long the context or the area, together they weigh no more than a whole match
  // of the need: a paragraph mustn't outvote the few words that name the thing.
  const most = (from: number, to: number) => terms.slice(from, to).reduce((sum, _, i) => sum + 3 * idf[from + i]!, 0);
  const whole = most(0, words.length) || 3 * Math.log(1 + total);
  const extra = most(words.length, terms.length);
  const scale = terms.map((_, i) => (i < words.length || !extra ? 1 : Math.min(1, (2 * whole) / extra)));
  const prefer = options.prefer ?? [];
  const scored: Array<{ node: RegistryNode; score: number }> = [];
  for (const node of candidates) {
    const weights = best.get(node.id);
    if (!weights) continue;
    let score = 0;
    let matched = 0;
    words.forEach((_, i) => {
      score += weights[i]! * idf[i]!;
      if (weights[i]) matched++;
    });
    // Half of a node's score stands on its own; the other half needs the rest of the need's words.
    if (words.length) score *= 0.5 + (0.5 * matched) / words.length;
    for (let i = words.length; i < terms.length; i++) score += terms[i]!.k * scale[i]! * weights[i]! * idf[i]!;
    if (prefer.some((p) => node.id.startsWith(p))) score *= 1.5;
    // A feature, a nav item, a route or a flag says where something is; the pieces build it.
    if (CONTEXT_TYPES.has(node.type)) score *= 0.8;
    scored.push({ node, score });
  }
  // A view is the piece to reuse; a screen that renders it is one use of it. A view the need's
  // words reach ranks at least with the best screen found that renders it.
  const byId = new Map(scored.map((s) => [s.node.id, s]));
  for (const e of registry.edges) {
    if (e.type !== "uses" || !e.to.startsWith("view:")) continue;
    const screen = byId.get(e.from);
    const view = byId.get(e.to);
    if (screen && view && (screen.node.type === "component" || screen.node.type === "route")) view.score = Math.max(view.score, screen.score + 0.05);
  }
  scored.sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id));
  const limit = options.limit ?? 10;
  const results = scored.slice(0, limit).map(({ node, score }) => ({
    id: node.id,
    type: node.type,
    name: node.name,
    ...(node.title ? { title: node.title } : {}),
    ...(node.purpose ? { purpose: node.purpose } : {}),
    layer: node.layer,
    ...(node.at ? { at: node.at } : {}),
    score: Math.round(score * 10) / 10,
    ...(node.options?.length ? { options: node.options } : {}),
  }));
  return { results, ...(scored.length > limit ? { more: scored.length - limit } : {}) };
}

/** A node named by its full id, or by its name when only one node has it. */
export type Lookup = { node: RegistryNode } | { node: null; candidates: NodeId[] };

export function resolveNode(registry: Registry, ref: string): Lookup {
  const exact = registry.nodes.find((n) => n.id === ref);
  if (exact) return { node: exact };
  const want = ref.toLowerCase();
  const byName = registry.nodes.filter((n) => n.name.toLowerCase() === want || n.id.toLowerCase() === want || n.name.toLowerCase().endsWith(`/${want}`));
  if (byName.length === 1) return { node: byName[0]! };
  const candidates = (byName.length ? byName : registry.nodes.filter((n) => n.id.toLowerCase().includes(want))).map((n) => n.id).slice(0, 20);
  return { node: null, candidates };
}

export interface ShowResult {
  id: NodeId;
  type: string;
  name: string;
  title?: string;
  purpose?: string;
  variant?: string;
  layer: string;
  at?: NodeLocation;
  options: NodeOption[];
  data: Record<string, unknown>;
  /** How it is used: a snippet when one can be written from its options, and where it is used today. */
  example: { code?: string; seenAt: Array<{ id: NodeId; file: string; line: number }> };
  /** What it needs, and how many things depend on it (`resolveUses` lists them). */
  uses: NodeId[];
  usedBy: number;
}

/** How to use one node: its purpose, its options, an example and its neighbours. */
export function resolveShow(registry: Registry, ref: string): ShowResult | { id: null; candidates: NodeId[] } {
  const found = resolveNode(registry, ref);
  if (!found.node) return { id: null, candidates: found.candidates };
  const node = found.node;
  const incoming = registry.edges.filter((e) => e.to === node.id);
  const seenAt = incoming
    .filter((e): e is RegistryEdge & { via: { file: string; line: number } } => "file" in e.via)
    .sort((a, b) => Number(b.confidence === "exact") - Number(a.confidence === "exact") || a.via.file.localeCompare(b.via.file) || a.via.line - b.via.line)
    .slice(0, 5)
    .map((e) => ({ id: e.from, file: e.via.file, line: e.via.line }));
  const code = typeof node.data?.example === "string" ? node.data.example : exampleCode(node);
  return {
    id: node.id,
    type: node.type,
    name: node.name,
    ...(node.title ? { title: node.title } : {}),
    ...(node.purpose ? { purpose: node.purpose } : {}),
    ...(node.variant ? { variant: node.variant } : {}),
    layer: node.layer,
    ...(node.at ? { at: node.at } : {}),
    options: node.options ?? [],
    data: node.data ?? {},
    example: { ...(code ? { code } : {}), seenAt },
    uses: [...new Set(registry.edges.filter((e) => e.from === node.id).map((e) => e.to))].sort(),
    usedBy: new Set(incoming.map((e) => e.from)).size,
  };
}

/** A placeholder for a prop's value, from its type. */
function placeholder(option: NodeOption): string {
  const first = option.values?.[0];
  if (typeof first === "string") return JSON.stringify(first);
  if (typeof first === "number") return `{${first}}`;
  const type = option.type ?? "";
  if (/^\(|=>/.test(type)) return `{${option.name.startsWith("on") ? "(value) => {}" : "() => {}"}}`;
  if (type === "string") return `"…"`;
  return `{${option.name}}`;
}

/** Something to render for a required slot, never a name the snippet doesn't define. */
function slotValue(option: NodeOption): string {
  return /\bComponentType\b/.test(option.type ?? "") ? "{() => null}" : "{<>…</>}";
}

/** A snippet for a component (its import and its required props, variants and slots) or a setting (its key in the config). */
function exampleCode(node: RegistryNode): string | undefined {
  if (node.type === "component") {
    const at = node.at && "package" in node.at ? node.at.package : node.name.includes("/") ? node.name.slice(0, node.name.lastIndexOf("/")) : undefined;
    const from = typeof node.data?.import === "string" ? node.data.import : at;
    const tag = node.name.slice(node.name.lastIndexOf("/") + 1);
    const required = (node.options ?? []).filter((o) => o.required && (o.kind === "prop" || o.kind === "variant" || o.kind === "slot"));
    const props = required.filter((o) => o.name !== "children").map((o) => ` ${o.name}=${o.kind === "slot" ? slotValue(o) : placeholder(o)}`);
    const children = required.find((o) => o.name === "children");
    const element = children ? `<${tag}${props.join("")}>${/\bReactNode\b|^string$/.test(children.type ?? "") ? "…" : "<>…</>"}</${tag}>` : `<${tag}${props.join("")} />`;
    return `${from ? `import { ${tag} } from "${from}";\n\n` : ""}${element}`;
  }
  if (node.type === "setting") {
    // Where the settings collector writes it: the setting's option, or data.defaults by preset
    // (the standard one shown). data.default is a collector of another shape's.
    const option = (node.options ?? []).find((o) => o.kind === "setting" && o.name === node.name) ?? (node.options ?? []).find((o) => o.kind === "setting");
    const byPreset = node.data?.defaults && typeof node.data.defaults === "object" && !Array.isArray(node.data.defaults) ? (node.data.defaults as Record<string, unknown>) : undefined;
    const value =
      option?.default !== undefined
        ? option.default
        : byPreset
          ? ("standard" in byPreset ? byPreset.standard : Object.values(byPreset)[0])
          : node.data && "default" in node.data
            ? node.data.default
            : null;
    return `// genesis.config.json\n{ "settings": { ${JSON.stringify(node.name)}: ${JSON.stringify(value ?? null)} } }`;
  }
  return undefined;
}

export interface Dependent {
  id: NodeId;
  type: string;
  edge: EdgeType;
  confidence: "exact" | "heuristic";
  via: RegistryEdge["via"];
  /** For an indirect dependent: the node it depends on the target through. */
  through?: NodeId;
}

/** Edge types whose reverse is a dependency worth following past the first hop. */
const DEPENDS: ReadonlySet<EdgeType> = new Set(["uses", "opens", "actsOn"]);

/**
 * What depends on a node: every edge into it (direct), then what depends on those through `uses`,
 * `opens` and `actsOn`, up to `depth` hops (indirect). A table's views and actions are direct; the
 * routes that render those views, and the nav items that open those routes, are indirect.
 */
export function resolveUses(registry: Registry, ref: string, options: { depth?: number } = {}): { id: NodeId; direct: Dependent[]; indirect: Dependent[] } | { id: null; candidates: NodeId[] } {
  const found = resolveNode(registry, ref);
  // An id no node has can still be the target of edges (a dangling reference): answer for it.
  const id = found.node?.id ?? (registry.edges.some((e) => e.to === ref) ? (ref as NodeId) : null);
  if (!id) return { id: null, candidates: found.node ? [] : found.candidates };
  const typeOf = new Map(registry.nodes.map((n) => [n.id, n.type]));
  const into = new Map<NodeId, RegistryEdge[]>();
  for (const e of registry.edges) into.set(e.to, [...(into.get(e.to) ?? []), e]);
  const toDependent = (e: RegistryEdge, through?: NodeId): Dependent => ({
    id: e.from,
    type: typeOf.get(e.from) ?? e.from.slice(0, e.from.indexOf(":")),
    edge: e.type,
    confidence: e.confidence,
    via: e.via,
    ...(through ? { through } : {}),
  });
  const seen = new Set<NodeId>([id]);
  const direct: Dependent[] = [];
  for (const e of into.get(id) ?? []) {
    if (seen.has(e.from)) continue;
    seen.add(e.from);
    direct.push(toDependent(e));
  }
  const indirect: Dependent[] = [];
  // A table that references this one (a foreign key) is a dependent, but its own views and screens
  // aren't: the walk doesn't go on through tables and resources.
  const walks = (d: Dependent) => DEPENDS.has(d.edge) && d.type !== "table" && d.type !== "resource";
  let frontier = direct.filter(walks).map((d) => d.id);
  for (let hop = 1; hop < (options.depth ?? 5) && frontier.length; hop++) {
    const next: NodeId[] = [];
    for (const at of frontier) {
      for (const e of into.get(at) ?? []) {
        if (!DEPENDS.has(e.type) || seen.has(e.from)) continue;
        seen.add(e.from);
        const d = toDependent(e, at);
        indirect.push(d);
        if (walks(d)) next.push(e.from);
      }
    }
    frontier = next;
  }
  const order = (a: Dependent, b: Dependent) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id);
  return { id, direct: direct.sort(order), indirect: indirect.sort(order) };
}

/** How alike two nodes are, from 0 to 1, and why. Slice 6's similarity reader plugs in here. */
export type Similarity = (a: RegistryNode, b: RegistryNode, registry: Registry) => { score: number; reasons: string[] };

const jaccard = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
};

const family = (type: string) => (type === "resource" ? "table" : type);

/**
 * The placeholder similarity: shared option names (the shape) weigh most, then shared name words,
 * then shared purpose words. Only nodes of the same type are compared (a table and a resource count
 * as one: both are rows with columns).
 */
export const shapeSimilarity: Similarity = (a, b) => {
  if (family(a.type) !== family(b.type)) return { score: 0, reasons: [] };
  const optionsA = new Set((a.options ?? []).map((o) => o.name.toLowerCase()));
  const optionsB = new Set((b.options ?? []).map((o) => o.name.toLowerCase()));
  const shape = jaccard(optionsA, optionsB);
  const name = jaccard(new Set(toWords(`${a.name} ${a.title ?? ""}`)), new Set(toWords(`${b.name} ${b.title ?? ""}`)));
  const purposeWords = (n: RegistryNode) => new Set(toWords(n.purpose ?? "").filter((w) => !STOP.has(w)));
  const purpose = jaccard(purposeWords(a), purposeWords(b));
  const hasShape = optionsA.size > 0 && optionsB.size > 0;
  const score = hasShape ? 0.5 * shape + 0.3 * name + 0.2 * purpose : 0.6 * name + 0.4 * purpose;
  const reasons: string[] = [];
  const shared = [...optionsA].filter((o) => optionsB.has(o));
  if (shared.length) reasons.push(`shares ${shared.length} of its options: ${shared.slice(0, 8).join(", ")}${shared.length > 8 ? ", …" : ""}`);
  if (name > 0) reasons.push("a similar name");
  if (purpose > 0) reasons.push("a similar purpose");
  return { score: Math.round(score * 100) / 100, reasons };
};

/** Nodes that look like this one (the same shape under another name), most alike first. */
export function resolveSimilar(
  registry: Registry,
  ref: string,
  options: { similarity?: Similarity; limit?: number; min?: number } = {},
): { id: NodeId; results: Array<{ id: NodeId; type: string; score: number; reasons: string[] }> } | { id: null; candidates: NodeId[] } {
  const found = resolveNode(registry, ref);
  if (!found.node) return { id: null, candidates: found.candidates };
  const target = found.node;
  const similarity = options.similarity ?? shapeSimilarity;
  const min = options.min ?? 0.2;
  const results = registry.nodes
    .filter((n) => n.id !== target.id)
    .map((n) => ({ node: n, ...similarity(target, n, registry) }))
    .filter((r) => r.score >= min)
    .sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id))
    .slice(0, options.limit ?? 10)
    .map((r) => ({ id: r.node.id, type: r.node.type, score: r.score, reasons: r.reasons }));
  return { id: target.id, results };
}

/** One link of a chain: the node, and the edge that reached it. */
export interface MapLink {
  id: NodeId;
  type: string;
  title?: string;
  edge: EdgeType;
  confidence: "exact" | "heuristic";
  via: RegistryEdge["via"];
}

export interface MapView extends MapLink {
  /** The tables and resources it reads. */
  tables: MapLink[];
  /** The actions it offers. */
  actions: MapLink[];
  /** The routes and components that render it. */
  renderedBy: MapLink[];
}

export interface MapRoute extends MapLink {
  views: MapLink[];
  /** Components it uses, directly or through the app's own components (to three levels). */
  components: MapLink[];
}

export interface FeatureMap {
  id: NodeId;
  title?: string;
  purpose?: string;
  /** Everything that is part of it, by type. */
  parts: Record<string, MapLink[]>;
  routes: MapRoute[];
  views: MapView[];
  navItems: MapLink[];
  /** Database functions its tables' resources and its screens use. */
  functions: MapLink[];
}

/**
 * Mark's chain for one feature, read off the graph: what is part of it, its routes and the views
 * and components they use, each view's tables, actions and the screens that render it. A view is
 * the feature's when it is part of it or one of its routes or components uses it.
 */
export function resolveMap(registry: Registry, ref: string): FeatureMap | { id: null; candidates: NodeId[] } {
  const found = resolveNode(registry, ref.includes(":") ? ref : `feature:${ref}`);
  const lookup = found.node ? found : resolveNode(registry, ref);
  // A map is a feature's: another node (a table named like it) is not one.
  if (lookup.node?.type !== "feature") {
    const candidates = "candidates" in found ? found.candidates : "candidates" in lookup ? lookup.candidates : [];
    return { id: null, candidates: candidates.filter((c) => c.startsWith("feature:")) };
  }
  const feature = lookup.node;
  const byId = new Map(registry.nodes.map((n) => [n.id, n]));
  const from = new Map<NodeId, RegistryEdge[]>();
  const into = new Map<NodeId, RegistryEdge[]>();
  for (const e of registry.edges) {
    from.set(e.from, [...(from.get(e.from) ?? []), e]);
    into.set(e.to, [...(into.get(e.to) ?? []), e]);
  }
  const link = (id: NodeId, e: RegistryEdge): MapLink => {
    const n = byId.get(id);
    return { id, type: n?.type ?? id.slice(0, id.indexOf(":")), ...(n?.title ? { title: n.title } : {}), edge: e.type, confidence: e.confidence, via: e.via };
  };
  const order = (a: MapLink, b: MapLink) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id);
  const uniq = (links: MapLink[]) => [...new Map(links.map((l) => [l.id, l])).values()].sort(order);
  const typeOf = (id: NodeId) => byId.get(id)?.type;

  const partEdges = (into.get(feature.id) ?? []).filter((e) => e.type === "partOf");
  const parts: Record<string, MapLink[]> = {};
  for (const e of partEdges) (parts[typeOf(e.from) ?? "other"] ??= []).push(link(e.from, e));
  for (const k of Object.keys(parts)) parts[k] = uniq(parts[k]!);

  /** What a route or component uses, following the app's own components down to `depth`. */
  const reach = (id: NodeId, depth: number, seen = new Map<NodeId, number>()): MapLink[] => {
    // Reached again with more depth left (a shorter path), it is walked again, deeper.
    if (depth < 0 || (seen.get(id) ?? -1) >= depth) return [];
    seen.set(id, depth);
    const out: MapLink[] = [];
    for (const e of from.get(id) ?? []) {
      if (e.type !== "uses") continue;
      out.push(link(e.to, e));
      if (typeOf(e.to) === "component" && byId.get(e.to)?.layer === "app") out.push(...reach(e.to, depth - 1, seen));
    }
    return out;
  };
  const routes: MapRoute[] = [];
  const viewLinks: MapLink[] = [...(parts.view ?? [])];
  for (const r of parts.route ?? []) {
    const used = reach(r.id, 3);
    const views = uniq(used.filter((l) => l.type === "view" || l.type === "record-view" || l.type === "widget"));
    viewLinks.push(...views.filter((v) => v.type === "view"));
    routes.push({ ...r, views, components: uniq(used.filter((l) => l.type === "component")) });
  }
  for (const c of parts.component ?? []) viewLinks.push(...reach(c.id, 3).filter((l) => l.type === "view"));
  const views: MapView[] = uniq(viewLinks).map((v) => {
    const out = from.get(v.id) ?? [];
    return {
      ...v,
      tables: uniq(out.filter((e) => e.type === "uses" && (typeOf(e.to) === "table" || typeOf(e.to) === "resource")).map((e) => link(e.to, e))),
      actions: uniq(out.filter((e) => e.type === "uses" && typeOf(e.to) === "action").map((e) => link(e.to, e))),
      renderedBy: uniq((into.get(v.id) ?? []).filter((e) => e.type === "uses" && (typeOf(e.from) === "route" || typeOf(e.from) === "component")).map((e) => link(e.from, e))),
    };
  });
  const functions = uniq([...(parts.route ?? []), ...(parts.component ?? []), ...views.flatMap((v) => v.tables)].flatMap((l) => (from.get(l.id) ?? []).filter((e) => e.type === "uses" && typeOf(e.to) === "function").map((e) => link(e.to, e))));
  const navItems = uniq([...(parts["nav-item"] ?? []), ...(into.get(feature.id) ?? []).filter((e) => e.type === "gatedBy" && typeOf(e.from) === "nav-item").map((e) => link(e.from, e))]);
  return {
    id: feature.id,
    ...(feature.title ? { title: feature.title } : {}),
    ...(feature.purpose ? { purpose: feature.purpose } : {}),
    parts,
    routes,
    views,
    navItems,
    functions,
  };
}
