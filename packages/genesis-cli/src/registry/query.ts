/**
 * Pure readers over a built registry, for agents and people asking "does this exist?", "how do I
 * use it?", "what depends on it?" and "what looks like it?". No I/O: `genesis registry
 * find|show|uses|similar` and the MCP tools load the registry and call these.
 */
import type { EdgeType, NodeId, NodeLocation, NodeOption, Registry, RegistryEdge, RegistryNode } from "./types.js";

/** Words that say nothing about a need. */
const STOP = new Set(["a", "an", "the", "of", "for", "to", "in", "on", "and", "or", "with", "that", "this", "it", "is", "be", "i", "we", "my", "our", "some", "something", "thing", "need", "want", "like", "use", "using", "how", "do", "does", "can", "from", "by", "as", "at"]);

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

/** The text fields a node is found by, from strongest to weakest. */
function searchFields(node: RegistryNode): Array<{ weight: number; words: string[] }> {
  const data = node.data ?? {};
  const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return [
    { weight: 3, words: toWords(`${node.name} ${node.title ?? ""}`) },
    { weight: 2, words: toWords([node.purpose ?? "", ...strings(data.keywords), ...strings(data.need), ...strings(data.needs)].join(" ")) },
    { weight: 1, words: toWords([node.type, node.variant ?? "", ...(node.options ?? []).map((o) => `${o.name} ${o.description ?? ""}`)].join(" ")) },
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
}

/**
 * The nodes that answer a need ("a time of day picker"), best first, each with its options.
 * A node's score sums, for each word of the need, the strongest field it appears in (name or title
 * 3, purpose or keywords 2, type or options 1); a node that matches every word scores a bonus.
 */
export function resolveFind(registry: Registry, need: string, options: FindOptions = {}): { results: FindResult[]; more?: number } {
  const words = [...new Set(toWords(need).filter((w) => !STOP.has(w)))];
  if (!words.length) return { results: [] };
  const scored: Array<{ node: RegistryNode; score: number }> = [];
  for (const node of registry.nodes) {
    if (options.type && node.type !== options.type) continue;
    const fields = searchFields(node);
    let score = 0;
    let matched = 0;
    for (const word of words) {
      const best = fields.find((f) => hit(word, f.words))?.weight ?? 0;
      score += best;
      if (best) matched++;
    }
    if (!score) continue;
    if (matched === words.length && words.length > 1) score += 2;
    scored.push({ node, score });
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
    score,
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
  let frontier = direct.filter((d) => DEPENDS.has(d.edge)).map((d) => d.id);
  for (let hop = 1; hop < (options.depth ?? 3) && frontier.length; hop++) {
    const next: NodeId[] = [];
    for (const at of frontier) {
      for (const e of into.get(at) ?? []) {
        if (!DEPENDS.has(e.type) || seen.has(e.from)) continue;
        seen.add(e.from);
        indirect.push(toDependent(e, at));
        next.push(e.from);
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
