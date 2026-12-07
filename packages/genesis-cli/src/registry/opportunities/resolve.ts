/**
 * `resolveOpportunities(registry)`: the same shape under different names. A pure reading of a
 * built registry that proposes merges for a person to decide; it never changes anything.
 *
 * Five heuristics, each simple enough to explain in one line:
 *
 * - `same-columns`: two tables (or resources) sharing most of their columns, ignoring the
 *   bookkeeping ones (`id`, `created_at`…).
 * - `same-props`: two components sharing most of their props, ignoring the ones every component has
 *   (`className`, `children`…).
 * - `same-fields`: any other two nodes (views, `define*` declarations, registry-shaped modules)
 *   declaring most of the same fields. Two nodes over the same table are expected and skipped.
 * - `same-values`: two lists of the same labels or ids (a column's enum, a variant's values, a
 *   node's `data.values`) kept in two places.
 * - `similar-names`: two nodes of one type whose names are the same words (`course_lessons`,
 *   `courseLesson`), a one-letter spelling apart, or synonyms (`client`, `customer`).
 *
 * "Most" is a Jaccard overlap (shared ÷ all) of at least {@link SHAPE_THRESHOLD} with at least
 * {@link MIN_SHARED} shared, and the overlap is the confidence. Every opportunity has a stable id, a hash of its
 * kind and its nodes, so a tracker can tell one it has already filed. A pair is only reported
 * once: a shape match hides that pair's value-list and name matches.
 */
import type { NodeId, NodeLocation, Registry, RegistryNode } from "../types.js";

/** What the opportunities are read from: a built registry, of which only the nodes are required. */
export type RegistryLike = Pick<Registry, "nodes"> & Partial<Pick<Registry, "app" | "inputs" | "edges">>;

export type OpportunityKind = "same-columns" | "same-props" | "same-fields" | "same-values" | "similar-names";

export const OPPORTUNITY_KINDS: readonly OpportunityKind[] = ["same-columns", "same-props", "same-fields", "same-values", "similar-names"];

/** Where an opportunity was seen: one node, the file (or package, or contract) it was read from, and what matched. */
export interface OpportunityEvidence {
  node: NodeId;
  /** `file:line`, `package <name>` or `contract <name>`; empty when the registry doesn't say. */
  at: string;
  detail: string;
}

/** One proposal to merge two pieces. Data for a person to decide on, never an instruction. */
export interface Opportunity {
  /** `<kind>:<hash>`, the same for the same kind and nodes on every build. */
  id: string;
  kind: OpportunityKind;
  /** The nodes involved, sorted. */
  nodes: NodeId[];
  /** 0–1: the overlap for shape matches, a fixed level for name matches. */
  confidence: number;
  /** The columns, props, fields, values or name words the nodes share. */
  shared: string[];
  evidence: OpportunityEvidence[];
  /** In plain words: what looks the same, and what merging would remove. */
  proposal: string;
}

export interface ResolveOpportunitiesOptions {
  /**
   * `app` (the default): only pairs with at least one of the app's own nodes, so the installed
   * packages' own likenesses (every component's `size` variant) aren't reported to every app.
   * `all`: every pair, for a report on Genesis itself.
   */
  scope?: "app" | "all";
  /** More synonym groups, added to {@link SYNONYMS}: words that name one concept. */
  synonyms?: ReadonlyArray<readonly string[]>;
}

/** The overlap (shared ÷ all) at or above which two sets count as one shape. */
export const SHAPE_THRESHOLD = 0.75;
/** The fewest shared names for a shape match, so two tiny sets don't match by chance. */
export const MIN_SHARED = 3;

/** Words that name one concept. Kept short on purpose: each group is a merge a person would make. */
export const SYNONYMS: ReadonlyArray<readonly string[]> = [
  ["client", "customer"],
  ["person", "people", "contact"],
  ["organization", "organisation", "org", "company"],
  ["task", "todo"],
  ["article", "post"],
  ["note", "memo"],
  ["image", "photo", "picture"],
  ["doc", "document"],
  ["setting", "preference"],
];

/** Columns every table has: they say nothing about what the table is. */
const BOOKKEEPING_COLUMNS = new Set(["id", "created_at", "updated_at", "deleted_at", "created_by", "updated_by"]);
/** Props every component has. */
const COMMON_PROPS = new Set(["className", "children", "style", "ref", "key", "id", "asChild"].map((p) => normal(p)));
/** Words in a name that say what type it is, not what it is about. */
const TYPE_WORDS = new Set(["view", "views", "list", "table", "resource", "page", "screen", "props"]);

const DATA_TYPES = new Set(["table", "resource"]);

export function resolveOpportunities(registry: RegistryLike, options: ResolveOpportunitiesOptions = {}): Opportunity[] {
  const scope = options.scope ?? "app";
  const nodes = [...registry.nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const inScope = (a: RegistryNode, b: RegistryNode) => scope === "all" || a.layer === "app" || b.layer === "app";
  const targets = dataTargets(registry);
  const found = new Map<string, Opportunity>();
  const shaped = new Set<string>();
  const add = (o: Opportunity) => {
    if (!found.has(o.id)) found.set(o.id, o);
    if (o.kind !== "similar-names" && o.kind !== "same-values") shaped.add(pairKey(o.nodes[0]!, o.nodes[1]!));
  };

  const tables = nodes.filter((n) => DATA_TYPES.has(n.type)).map((n) => ({ node: n, names: namesOf(n, ["column"], BOOKKEEPING_COLUMNS) }));
  const components = nodes.filter((n) => n.type === "component").map((n) => ({ node: n, names: namesOf(n, ["prop"], COMMON_PROPS) }));
  const others = nodes
    .filter((n) => !DATA_TYPES.has(n.type) && n.type !== "component")
    .map((n) => ({ node: n, names: namesOf(n, null, new Set()) }));

  for (const [kind, group] of [["same-columns", tables], ["same-props", components], ["same-fields", others]] as const) {
    const sized = group.filter((g) => g.names.size >= MIN_SHARED);
    for (let i = 0; i < sized.length; i++) {
      for (let j = i + 1; j < sized.length; j++) {
        const a = sized[i]!;
        const b = sized[j]!;
        if (!inScope(a.node, b.node)) continue;
        if (kind === "same-fields" && sharesTarget(targets, a.node.id, b.node.id)) continue;
        const m = overlap(a.names, b.names);
        if (!m) continue;
        add(shapeOpportunity(kind, a.node, b.node, a.names, b.names, m.shared, m.score));
      }
    }
  }

  const lists = nodes.flatMap((n) => valueListsOf(n).map((l) => ({ node: n, ...l })));
  for (let i = 0; i < lists.length; i++) {
    for (let j = i + 1; j < lists.length; j++) {
      const a = lists[i]!;
      const b = lists[j]!;
      if (a.node.id === b.node.id || !inScope(a.node, b.node) || shaped.has(pairKey(a.node.id, b.node.id))) continue;
      const m = overlap(a.values, b.values);
      if (!m) continue;
      add(valuesOpportunity(a, b, m.shared, m.score));
    }
  }

  const synonyms = synonymIndex([...SYNONYMS, ...(options.synonyms ?? [])]);
  const named = nodes.map((n) => ({ node: n, family: DATA_TYPES.has(n.type) ? "data" : n.type, words: nameWords(n.name) }));
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      const a = named[i]!;
      const b = named[j]!;
      if (a.family !== b.family || !inScope(a.node, b.node) || a.words.length === 0 || b.words.length === 0) continue;
      if (shaped.has(pairKey(a.node.id, b.node.id))) continue;
      const why = nameLikeness(a.words, b.words, synonyms);
      if (why) add(nameOpportunity(a.node, b.node, a.words, b.words, why));
    }
  }

  return [...found.values()].sort((a, b) => b.confidence - a.confidence || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The stable id: the kind and a hash of the sorted node ids (and, for value lists, which lists). */
export function toOpportunityId(kind: OpportunityKind, parts: readonly string[]): string {
  return `${kind}:${hash([kind, ...[...parts].sort()].join("\n"))}`;
}

// ---------------------------------------------------------------------------------------------

function namesOf(node: RegistryNode, kinds: ReadonlyArray<string> | null, ignore: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const o of node.options ?? []) if (!kinds || kinds.includes(o.kind)) out.add(normal(o.name));
  // A collector that keeps them in data instead of options (columns, fields, props).
  if (out.size === 0) {
    for (const key of kinds?.includes("column") ? ["columns"] : kinds?.includes("prop") ? ["props"] : ["fields", "columns", "props"]) {
      for (const v of asList(node.data?.[key])) out.add(normal(v));
    }
  }
  for (const i of ignore) out.delete(i);
  out.delete("");
  return out;
}

function valueListsOf(node: RegistryNode): Array<{ label: string; values: Set<string> }> {
  const out: Array<{ label: string; values: Set<string> }> = [];
  for (const o of node.options ?? []) {
    if (o.values && o.values.length >= MIN_SHARED) out.push({ label: o.name, values: new Set(o.values.map((v) => normal(String(v)))) });
  }
  const own = asList(node.data?.values);
  if (own.length >= MIN_SHARED) out.push({ label: "values", values: new Set(own.map(normal)) });
  return out;
}

function asList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) =>
    typeof x === "string" || typeof x === "number" ? [String(x)] : x && typeof x === "object" && typeof (x as { name?: unknown }).name === "string" ? [(x as { name: string }).name] : [],
  );
}

function normal(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): { shared: string[]; score: number } | null {
  const shared = [...a].filter((x) => b.has(x)).sort();
  if (shared.length < MIN_SHARED) return null;
  const score = shared.length / (a.size + b.size - shared.length);
  return score >= SHAPE_THRESHOLD ? { shared, score: Math.round(score * 100) / 100 } : null;
}

/** Each node's table or resource targets, so two views of one table aren't called duplicates. */
function dataTargets(registry: RegistryLike): Map<NodeId, Set<NodeId>> {
  const isData = new Set(registry.nodes.filter((n) => DATA_TYPES.has(n.type)).map((n) => n.id));
  const out = new Map<NodeId, Set<NodeId>>();
  for (const e of registry.edges ?? []) {
    if (!isData.has(e.to)) continue;
    if (!out.has(e.from)) out.set(e.from, new Set());
    out.get(e.from)!.add(e.to);
  }
  return out;
}

function sharesTarget(targets: Map<NodeId, Set<NodeId>>, a: NodeId, b: NodeId): boolean {
  const ta = targets.get(a);
  const tb = targets.get(b);
  return !!ta && !!tb && [...ta].some((t) => tb.has(t));
}

function nameWords(name: string): string[] {
  // public.courses → courses; @scope/pkg/TimePicker → TimePicker
  const bare = (name.split("/").pop() ?? name).replace(/^[a-z_]+\./, "");
  return normal(bare)
    .split("_")
    .filter((w) => w && !TYPE_WORDS.has(w))
    .map(singular);
}

function singular(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/**
 * Each word's canonical word: groups that share a word are one class (`[client, customer]` and an
 * app's `[customer, buyer]` make client, customer and buyer one).
 */
function synonymIndex(groups: ReadonlyArray<readonly string[]>): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (w: string): string => {
    let root = w;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(w, root);
    return root;
  };
  for (const g of groups) {
    const words = g.map((w) => singular(w.toLowerCase()));
    for (const w of words) if (!parent.has(w)) parent.set(w, w);
    for (const w of words.slice(1)) {
      const a = find(words[0]!);
      const b = find(w);
      if (a !== b) parent.set(b, a);
    }
  }
  return new Map([...parent.keys()].map((w) => [w, find(w)]));
}

type NameReason = { confidence: number; because: string };

function nameLikeness(a: string[], b: string[], synonyms: Map<string, string>): NameReason | null {
  const ka = [...a].sort().join(" ");
  const kb = [...b].sort().join(" ");
  if (ka === kb) return { confidence: 0.9, because: `the same words (${ka})` };
  const sa = a.map((w) => synonyms.get(w) ?? w).sort().join(" ");
  const sb = b.map((w) => synonyms.get(w) ?? w).sort().join(" ");
  if (sa === sb) {
    const pairs = a.filter((w) => !b.includes(w)).map((w) => `"${w}"`);
    const others = b.filter((w) => !a.includes(w)).map((w) => `"${w}"`);
    return { confidence: 0.6, because: `synonyms (${pairs.join(", ")} and ${others.join(", ")})` };
  }
  const ja = a.join("");
  const jb = b.join("");
  if (Math.min(ja.length, jb.length) >= 6 && editDistanceAtMostOne(ja, jb)) return { confidence: 0.7, because: `a one-letter spelling apart (${ja}, ${jb})` };
  return null;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// ---------------------------------------------------------------------------------------------

const NOUN: Record<string, [one: string, many: string, part: string]> = {
  "same-columns": ["table", "tables", "columns"],
  "same-props": ["component", "components", "props"],
  "same-fields": ["declaration", "declarations", "fields"],
};

const REMOVES: Record<string, string> = {
  "same-columns": "one table, and the views, actions and settings kept for it twice",
  "same-props": "one component (or make one wrap the other), and leave one set of props to learn",
  "same-fields": "one declaration, and the code that keeps the two in step",
};

function shapeOpportunity(
  kind: "same-columns" | "same-props" | "same-fields",
  a: RegistryNode,
  b: RegistryNode,
  an: ReadonlySet<string>,
  bn: ReadonlySet<string>,
  shared: string[],
  score: number,
): Opportunity {
  const [, , part] = NOUN[kind]!;
  const all = new Set([...an, ...bn]).size;
  const onlyA = [...an].filter((x) => !bn.has(x)).sort();
  const onlyB = [...bn].filter((x) => !an.has(x)).sort();
  const differ = [onlyA.length ? `only ${a.name} has ${list(onlyA)}` : "", onlyB.length ? `only ${b.name} has ${list(onlyB)}` : ""].filter(Boolean);
  return {
    id: toOpportunityId(kind, [a.id, b.id]),
    kind,
    nodes: [a.id, b.id].sort() as NodeId[],
    confidence: score,
    shared,
    evidence: [a, b].map((n) => ({ node: n.id, at: atText(n.at), detail: `${part}: ${list([...(n === a ? an : bn)].sort())}` })),
    proposal:
      `${a.name} and ${b.name} look like one concept: they share ${shared.length} of ${all} ${part} (${list(shared)}). ` +
      `Merging them would remove ${REMOVES[kind]}.${differ.length ? ` To keep: ${differ.join("; ")}.` : ""}`,
  };
}

function valuesOpportunity(
  a: { node: RegistryNode; label: string; values: Set<string> },
  b: { node: RegistryNode; label: string; values: Set<string> },
  shared: string[],
  score: number,
): Opportunity {
  const where = (x: typeof a) => `${x.node.name}'s ${x.label}`;
  return {
    id: toOpportunityId("same-values", [`${a.node.id}#${a.label}`, `${b.node.id}#${b.label}`]),
    kind: "same-values",
    nodes: [a.node.id, b.node.id].sort() as NodeId[],
    confidence: score,
    shared,
    evidence: [a, b].map((x) => ({ node: x.node.id, at: atText(x.node.at), detail: `${x.label}: ${list([...x.values].sort())}` })),
    proposal:
      `${where(a)} and ${where(b)} list the same values (${list(shared)}). ` +
      `One list, read in both places, would remove the copy that has to be kept in step by hand.`,
  };
}

function nameOpportunity(a: RegistryNode, b: RegistryNode, aw: string[], bw: string[], why: NameReason): Opportunity {
  return {
    id: toOpportunityId("similar-names", [a.id, b.id]),
    kind: "similar-names",
    nodes: [a.id, b.id].sort() as NodeId[],
    confidence: why.confidence,
    shared: [...new Set([...aw, ...bw])].filter((w) => aw.includes(w) && bw.includes(w)).sort(),
    evidence: [a, b].map((n) => ({ node: n.id, at: atText(n.at), detail: `named ${n.name}` })),
    proposal:
      `${a.name} and ${b.name} are two ${typeName(a)}s whose names are ${why.because}. ` +
      `If they are one concept, merging would remove one of them; if not, a clearer name would stop the next person mixing them up.`,
  };
}

function typeName(n: RegistryNode): string {
  return DATA_TYPES.has(n.type) ? "table" : n.type;
}

function list(xs: string[], max = 8): string {
  return xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} and ${xs.length - max} more`;
}

function atText(at: NodeLocation | undefined): string {
  if (!at) return "";
  if ("file" in at) return `${at.file}:${at.line}`;
  if ("package" in at) return `package ${at.package}`;
  return `contract ${at.contract}`;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\n${b}` : `${b}\n${a}`;
}

/** Two FNV-1a passes: a short, stable, platform-neutral hash (no crypto needed for an id). */
function hash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h2 >>> 15);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0").slice(0, 4);
}
