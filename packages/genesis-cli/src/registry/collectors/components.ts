/**
 * Every component in the installed Genesis packages, used by the app or not, with its purpose and
 * its options. Read from each package's own type declarations (the `.d.ts` files its `exports`
 * name), so nothing is written for the registry:
 *
 * - a component is an exported value `Name` with an exported type `NameProps` (the convention the
 *   component reference reads, scripts/gen-component-reference.mjs);
 * - its purpose is the JSDoc above its declaration (else above its props type);
 * - its options are the props' members: a prop that takes a few named values is a `variant`, one
 *   that takes something to render is a `slot`, `@default` gives a default. `VariantProps<typeof x>`
 *   is read from `x`'s own declaration. Props a type `extends` from outside the file are named in
 *   `data.extends`, not expanded;
 * - the catalog (`genesis catalog`, each package's `genesis.doctor` catalog) gives its `needs`: the
 *   needs whose answer names it.
 *
 * A light reader of the emitted declarations, never the type checker: what it can't read is a note.
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { primitivesCatalog } from "../../doctor/primitives.js";
import { blankStrings } from "../../doctor/source.js";
import type { DeclaringPackage } from "../../doctor/types.js";
import type { Collector } from "../collector.js";
import { headerDoc, jsdocBody, leadingDoc, summaryOf, tagOf } from "../docs.js";
import type { NodeId, NodeOption } from "../types.js";
import { escapeRegExp } from "../../regexp.js";

/** One declaration file, read once. */
interface DtsFile {
  abs: string;
  text: string;
  /** Comments and strings blanked, offsets kept. */
  blank: string;
}

const cache = new Map<string, DtsFile | null>();
/** Each file's exports, once worked out (a barrel names one file many times). */
const exportsCache = new Map<string, Map<string, { file: string; local: string }>>();
/** How many reads a cycle or the depth limit cut short: a result that saw one isn't cached. */
let truncations = 0;

function readDts(abs: string): DtsFile | null {
  if (cache.has(abs)) return cache.get(abs)!;
  let file: DtsFile | null = null;
  try {
    const text = readFileSync(abs, "utf8");
    file = { abs, text, blank: blankStrings(text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, (c) => " ".repeat(c.length))) };
  } catch {
    file = null;
  }
  cache.set(abs, file);
  return file;
}

/** Each bundle's sources, from its source map (`x.d.ts` → `x.js.map`'s `sourcesContent`). */
const sourcesCache = new Map<string, string[]>();

/** Forget what was read (tests, and each build: packages change between builds). */
export function clearDeclarationCache(): void {
  cache.clear();
  exportsCache.clear();
  sourcesCache.clear();
}

function bundledSources(dts: string): string[] {
  const map = dts.replace(/\.d\.([cm]?)ts$/, ".$1js.map");
  if (sourcesCache.has(map)) return sourcesCache.get(map)!;
  let sources: string[] = [];
  try {
    const json = JSON.parse(readFileSync(map, "utf8")) as { sourcesContent?: unknown };
    if (Array.isArray(json.sourcesContent)) sources = json.sourcesContent.filter((x): x is string => typeof x === "string");
  } catch {
    sources = [];
  }
  sourcesCache.set(map, sources);
  return sources;
}

/**
 * A component's purpose from its package's source, when its declaration file carries none (a
 * bundler drops a module's header comment): the JSDoc above `export function Name` in the source
 * the source map ships, else that file's header when it is the file's first exported component.
 */
function sourcePurpose(dts: string, name: string): string | undefined {
  const decl = new RegExp(`^export\\s+(?:default\\s+)?(?:async\\s+)?(?:function|const|class)\\s+${escapeRegExp(name)}\\b`, "m");
  for (const text of bundledSources(dts)) {
    const m = decl.exec(text);
    if (!m) continue;
    const own = leadingDoc(text, text.slice(0, m.index).split("\n").length);
    if (own) return own;
    // The header describes the file's main component: its first exported one (not a CONSTANT).
    const first = [...text.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Z][\w$]*)/gm)].map((x) => x[1]!).find((x) => /[a-z]/.test(x));
    return first === name ? headerDoc(text) : undefined;
  }
  return undefined;
}

/** `./x.js` from `file` → the declaration file beside it. */
function resolveDts(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec).replace(/\.(?:[cm]?js|jsx)$/, "");
  for (const c of [`${base}.d.ts`, `${base}.d.mts`, `${base}.d.cts`, path.join(base, "index.d.ts")]) if (existsSync(c)) return c;
  return null;
}

/** `{ a, b as c, type d }` → [[exported, local]]. */
function clauseNames(list: string): Array<[string, string]> {
  return list
    .split(",")
    .map((e) => e.trim().replace(/^type\s+/, ""))
    .filter(Boolean)
    .map((e) => {
      const [local, exported] = e.split(/\s+as\s+/).map((x) => x.trim());
      return [exported ?? local!, local!] as [string, string];
    });
}

/**
 * Where an exported name is declared: its file and local name, following re-exports. `chain` is the
 * chain of files being read: a file already on it is a cycle and stops there, while one reached
 * again by another statement (a barrel's second `export { … } from "./x"`) is read again (from the
 * cache).
 */
function exportsOf(abs: string, depth = 0, chain: Set<string> = new Set()): Map<string, { file: string; local: string }> {
  const done = exportsCache.get(abs);
  if (done) return done;
  const out = new Map<string, { file: string; local: string }>();
  if (depth > 8 || chain.has(abs)) {
    truncations++;
    return out;
  }
  const f = readDts(abs);
  if (!f) return out;
  chain.add(abs);
  const before = truncations;
  const into = (target: string) => exportsOf(target, depth + 1, chain);
  // `export { a as A } from "./x.js"`
  for (const m of f.text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const target = resolveDts(abs, m[2]!);
    if (!target) continue;
    const there = into(target);
    for (const [exported, local] of clauseNames(m[1]!)) {
      const hit = there.get(local);
      if (hit && !out.has(exported)) out.set(exported, hit);
    }
  }
  // `export * from "./x.js"`
  for (const m of f.text.matchAll(/export\s+\*\s+from\s*["']([^"']+)["']/g)) {
    const target = resolveDts(abs, m[1]!);
    if (!target) continue;
    for (const [k, v] of into(target)) if (!out.has(k)) out.set(k, v);
  }
  // `export { a as A, type b as B };` (local, or imported then re-exported)
  const imports = new Map<string, { file: string; name: string }>();
  for (const m of f.text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const target = resolveDts(abs, m[2]!);
    if (!target) continue;
    for (const [local, imported] of clauseNames(m[1]!)) imports.set(local, { file: target, name: imported });
  }
  for (const m of f.text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*;/g)) {
    for (const [exported, local] of clauseNames(m[1]!)) {
      if (out.has(exported)) continue;
      const imp = imports.get(local);
      if (imp) {
        const hit = into(imp.file).get(imp.name) ?? { file: imp.file, local: imp.name };
        out.set(exported, hit);
      } else out.set(exported, { file: abs, local });
    }
  }
  // `export declare function A`, `export interface A`
  for (const m of f.blank.matchAll(/export\s+(?:declare\s+)?(?:function|const|class|interface|type)\s+([A-Za-z_$][\w$]*)/g)) {
    if (!out.has(m[1]!)) out.set(m[1]!, { file: abs, local: m[1]! });
  }
  chain.delete(abs);
  // A result cut short by a cycle or the depth limit isn't kept: read from elsewhere, it's whole.
  if (truncations === before) exportsCache.set(abs, out);
  return out;
}

/** The text between a bracket at `open` and its match, inclusive, in the blanked text. */
function balancedAt(blank: string, open: number): string {
  const pairs: Record<string, string> = { "{": "}", "(": ")", "[": "]" };
  const close = pairs[blank[open]!];
  if (!close) return "";
  let depth = 0;
  for (let i = open; i < blank.length; i++) {
    const ch = blank[i];
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") {
      depth--;
      if (depth === 0) return blank.slice(open, i + 1);
    }
  }
  return "";
}

/** The JSDoc block that ends right before `at` (whitespace and `export`/`declare` between), in the raw text. */
function docBefore(text: string, at: number): string | undefined {
  const before = text.slice(0, at).replace(/(?:\s|export|declare)*$/, "");
  if (!before.endsWith("*/")) return undefined;
  const start = before.lastIndexOf("/**");
  return start < 0 ? undefined : jsdocBody(before.slice(start));
}

interface Declared {
  kind: "function" | "const" | "class" | "interface" | "type";
  at: number;
  doc?: string;
}

function declaration(f: DtsFile, name: string): Declared | null {
  const re = new RegExp(`(?:^|[\\s;])(?:export\\s+)?(?:declare\\s+)?(function|const|class|interface|type)\\s+${escapeRegExp(name)}(?=\\s*[<({=:]|\\s+extends\\b)`, "g");
  const m = re.exec(f.blank);
  if (!m) return null;
  // At the keyword itself, past any `export`/`declare`: the readers parse from `interface …`.
  const at = (m.index ?? 0) + m[0].search(new RegExp(`\\b${m[1]}\\s`));
  const doc = docBefore(f.text, at);
  return { kind: m[1] as Declared["kind"], at, ...(doc ? { doc } : {}) };
}

interface Member {
  name: string;
  type: string;
  required: boolean;
  doc?: string;
}

/** The members of an object type's `{ … }` body: properties and methods, each with its JSDoc. */
function members(f: DtsFile, open: number): Member[] {
  const body = balancedAt(f.blank, open);
  if (!body) return [];
  const out: Member[] = [];
  let depth = 0;
  let start = 1;
  const flush = (end: number) => {
    const raw = f.text.slice(open + start, open + end);
    const blankSeg = f.blank.slice(open + start, open + end);
    start = end + 1;
    const lead = blankSeg.search(/\S/);
    if (lead < 0) return;
    // The name is read from the raw text: a quoted one ("aria-label") is blanked in `blankSeg`.
    const rawSig = raw.slice(lead).replace(/\s+/g, " ").trim();
    const m = /^(?:readonly\s+)?(["']?)([A-Za-z_$][\w$-]*)\1(\?)?\s*([:(<])/.exec(rawSig);
    if (!m) return; // an index signature or something unreadable
    const docMatch = /\/\*\*[\s\S]*?\*\//.exec(raw.slice(0, raw.length - (blankSeg.length - lead)));
    const type = m[4] === ":" ? rawSig.slice(rawSig.indexOf(":") + 1).trim() : rawSig.slice(m[0].length - 1).trim();
    out.push({ name: m[2]!, type, required: !m[3], ...(docMatch ? { doc: jsdocBody(docMatch[0]) } : {}) });
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    // Type arguments nest too (`Record<string, number>`); an arrow's `=>` isn't a bracket.
    if (ch === "{" || ch === "(" || ch === "[" || ch === "<") depth++;
    else if (ch === "}" || ch === ")" || ch === "]" || (ch === ">" && body[i - 1] !== "=")) {
      depth--;
      if (depth === 0) {
        flush(i);
        break;
      }
    } else if ((ch === ";" || ch === ",") && depth === 1) flush(i);
  }
  return out;
}

/** Literal string values of a union type (`"sm" | "md" | undefined`), or null when it isn't one. */
function literalUnion(type: string): string[] | null {
  const parts = type.split("|").map((p) => p.trim()).filter((p) => p && p !== "undefined" && p !== "null");
  if (!parts.length) return null;
  const values: string[] = [];
  for (const p of parts) {
    const m = /^(["'])(.*)\1$/.exec(p);
    if (!m) return null;
    values.push(m[2]!);
  }
  return values;
}

const SLOT = /\b(?:ReactNode|ReactElement|JSX\.Element|ComponentType)\b/;

function toOption(m: Member): NodeOption {
  const values = literalUnion(m.type);
  const kind: NodeOption["kind"] = values && values.length > 1 ? "variant" : SLOT.test(m.type) ? "slot" : "prop";
  const description = m.doc ? summaryOf(m.doc) : undefined;
  const def = m.doc ? (tagOf(m.doc, "default") ?? tagOf(m.doc, "defaultValue")) : undefined;
  return {
    name: m.name,
    kind,
    type: m.type,
    required: m.required,
    ...(def !== undefined ? { default: def.replace(/^(["'`])(.*)\1$/, "$2") } : {}),
    ...(values && values.length > 1 ? { values } : {}),
    ...(description ? { description } : {}),
  };
}

/**
 * A type's members, merged across `extends`, unions and intersections of local types. A member in
 * only some arms of a union is optional. Types from outside the file are returned in `external`.
 */
function propsOf(f: DtsFile, name: string, depth = 0): { members: Member[]; external: string[] } {
  const d = declaration(f, name);
  if (!d || depth > 6) return { members: [], external: [name] };
  const after = f.blank.slice(d.at);
  if (d.kind === "interface") {
    const head = /^interface\s+[\w$]+\s*(?:<[^{]*?>)?\s*(?:extends\s+([^{]+))?\{/.exec(after);
    if (!head) return { members: [], external: [] };
    const own = members(f, d.at + head[0].length - 1);
    const merged = mergeAll([{ members: own, external: [] }, ...splitTopLevel(head[1] ?? "", ",").map((t) => typeExpr(f, t, depth))], "and");
    return merged;
  }
  if (d.kind === "type") {
    const eq = /^type\s+[\w$]+\s*(?:<[^=]*?>)?\s*=\s*/.exec(after);
    if (!eq) return { members: [], external: [] };
    const start = d.at + eq[0].length;
    const end = typeEnd(f.blank, start);
    return typeExpr(f, f.blank.slice(start, end), depth, start);
  }
  return { members: [], external: [] };
}

/** Where a `type X = …;` expression ends: the `;` at depth 0. */
function typeEnd(blank: string, from: number): number {
  let depth = 0;
  for (let i = from; i < blank.length; i++) {
    const ch = blank[i];
    if (ch === "{" || ch === "(" || ch === "[" || ch === "<") depth++;
    else if (ch === "}" || ch === ")" || ch === "]" || (ch === ">" && blank[i - 1] !== "=")) depth--;
    else if (ch === ";" && depth === 0) return i;
  }
  return blank.length;
}

function splitTopLevel(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{" || ch === "(" || ch === "[" || ch === "<") depth++;
    else if (ch === "}" || ch === ")" || ch === "]" || (ch === ">" && text[i - 1] !== "=")) depth--;
    else if (ch === sep && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** One type expression: a name, an object literal, `VariantProps<typeof x>`, or a union or intersection of them. */
function typeExpr(f: DtsFile, expr: string, depth: number, offset?: number): { members: Member[]; external: string[] } {
  const t = expr.trim();
  const union = splitTopLevel(t, "|");
  if (union.length > 1) return mergeAll(union.map((u) => typeExpr(f, u, depth)), "or");
  const inter = splitTopLevel(t, "&");
  if (inter.length > 1) return mergeAll(inter.map((u) => typeExpr(f, u, depth)), "and");
  if (t.startsWith("(") && t.endsWith(")")) return typeExpr(f, t.slice(1, -1), depth);
  if (t.startsWith("{")) {
    const at = offset !== undefined ? offset + expr.indexOf("{") : f.blank.indexOf(t);
    return at < 0 ? { members: [], external: [] } : { members: members(f, at), external: [] };
  }
  const variantProps = /^(?:[\w$]+\.)?VariantProps\s*<\s*typeof\s+([\w$]+)\s*>$/.exec(t);
  if (variantProps) {
    const d = declaration(f, variantProps[1]!);
    if (d?.kind === "const") {
      const open = f.blank.indexOf("{", d.at);
      if (open >= 0) return { members: members(f, open).map((m) => ({ ...m, required: false })), external: [] };
    }
    return { members: [], external: [t] };
  }
  const local = /^([A-Za-z_$][\w$]*)$/.exec(t);
  if (local && declaration(f, local[1]!)) return propsOf(f, local[1]!, depth + 1);
  return { members: [], external: [t.replace(/\s+/g, " ")] };
}

function mergeAll(parts: Array<{ members: Member[]; external: string[] }>, how: "and" | "or"): { members: Member[]; external: string[] } {
  const byName = new Map<string, Member & { count: number }>();
  for (const p of parts) {
    for (const m of p.members) {
      const had = byName.get(m.name);
      if (!had) byName.set(m.name, { ...m, count: 1 });
      else {
        // An intersection's later member refines; a union's arms are joined.
        const arm = (t: string) => (t.includes("=>") && !/^\(.*\)$/.test(t) ? `(${t})` : t);
        const type = had.type === m.type ? had.type : how === "or" ? `${arm(had.type)} | ${arm(m.type)}` : m.type;
        byName.set(m.name, { ...had, type, required: how === "and" ? had.required || m.required : had.required && m.required, doc: had.doc ?? m.doc, count: had.count + 1 });
      }
    }
  }
  const arms = parts.filter((p) => p.members.length || !p.external.length).length;
  const members = [...byName.values()].map(({ count, ...m }) => (how === "or" && count < arms ? { ...m, required: false } : m));
  return { members, external: [...new Set(parts.flatMap((p) => p.external))] };
}

/** Each export subpath of a package and its declaration file. */
function typeEntries(pkg: DeclaringPackage): Array<{ subpath: string; file: string }> {
  let json: { exports?: unknown; types?: unknown; typings?: unknown };
  try {
    json = JSON.parse(readFileSync(path.join(pkg.dir, "package.json"), "utf8"));
  } catch {
    return [];
  }
  const typesOf = (v: unknown): string | null => {
    if (typeof v === "string") return /\.d\.[cm]?ts$/.test(v) ? v : null;
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.types === "string") return o.types;
      for (const k of ["import", "default", "require"]) {
        const t = typesOf(o[k]);
        if (t) return t;
      }
    }
    return null;
  };
  const out: Array<{ subpath: string; file: string }> = [];
  const exp = json.exports;
  if (exp && typeof exp === "object" && Object.keys(exp).some((k) => k.startsWith("."))) {
    for (const [sub, v] of Object.entries(exp as Record<string, unknown>)) {
      if (sub.includes("*")) continue;
      const t = typesOf(v);
      if (t) out.push({ subpath: sub === "." ? pkg.name : `${pkg.name}/${sub.replace(/^\.\//, "")}`, file: path.join(pkg.dir, t) });
    }
  } else {
    const t = typesOf(exp) ?? (typeof json.types === "string" ? json.types : typeof json.typings === "string" ? json.typings : null);
    if (t) out.push({ subpath: pkg.name, file: path.join(pkg.dir, t) });
  }
  return out;
}

/** Identifiers a catalog answer names (`<ResourceView>`, `TimePicker`, `` `DataStudio` ``). */
function namesIn(text: string): Set<string> {
  return new Set([...text.matchAll(/\b([A-Z][A-Za-z0-9]+)\b/g)].map((m) => m[1]!));
}

/** `const Name: React.ForwardRefExoticComponent<Props …>` and the like; group 1 is a plain props type name. */
const COMPONENT_TYPE = /^const\s+[\w$]+\s*:\s*(?:React\.)?(?:ForwardRefExoticComponent|FC|FunctionComponent|ComponentType|NamedExoticComponent|MemoExoticComponent)\s*<\s*(?:Omit\s*<\s*)?([A-Z][\w$]*(?![\w$.]))?/;

/** A return type of JSX: `React.JSX.Element`, `react_jsx_runtime.JSX.Element`, `ReactNode`, `ReactElement`. */
const RETURNS_JSX = /^\s*:\s*(?:(?:[\w$]+\.)*JSX\.Element|(?:React\.)?(?:ReactNode|ReactElement))\b/;

/** Whether the `function Name(…)` declared at `at` returns JSX; its parameters may hold an inline props type. */
function returnsJsx(blank: string, at: number): boolean {
  const head = /^function\s+[\w$]+\s*(?:<[^>]*>)?\s*\(/.exec(blank.slice(at));
  if (!head) return false;
  const open = at + head[0].length - 1;
  const params = balancedAt(blank, open);
  return !!params && RETURNS_JSX.test(blank.slice(open + params.length));
}

export const componentsCollector: Collector = {
  name: "components",
  layer: "genesis",
  collect(ctx, out) {
    clearDeclarationCache();
    out.type("component", { title: "Component", layer: "genesis" });
    const catalog = primitivesCatalog(ctx.packages);
    const byPackage = new Map<string, Map<string, NodeId>>();
    for (const pkg of ctx.packages) {
      if (!pkg.name.startsWith("@marktiderman/genesis")) continue;
      const entries = typeEntries(pkg);
      const found = entries.filter((e) => existsSync(e.file));
      if (entries.length && !found.length) {
        out.note({ code: "unreadable", message: `${pkg.name} has no type declarations on disk (not built?), so its components aren't listed` });
        continue;
      }
      const components = new Map<string, { file: string; local: string; props: { file: string; local: string } | null; subpaths: string[] }>();
      for (const e of found) {
        const exported = exportsOf(e.file);
        for (const [name, where] of exported) {
          if (!/^[A-Z]/.test(name) || name.endsWith("Props")) continue;
          const f = readDts(where.file);
          const d = f && declaration(f, where.local);
          if (!d || (d.kind !== "function" && d.kind !== "const" && d.kind !== "class")) continue;
          let props = exported.get(`${name}Props`) ?? null;
          if (!props) {
            // No `<Name>Props`: a const declared as a React component (`forwardRef`, `FC`, `memo`) is one,
            // with its options from its props type when that is exported here, else none; so is a
            // function declared to return JSX, with none.
            const typed = d.kind === "const" ? COMPONENT_TYPE.exec(f.blank.slice(d.at)) : d.kind === "function" && returnsJsx(f.blank, d.at) ? [""] : null;
            if (!typed) continue;
            props = (typed[1] && exported.get(typed[1])) || null;
          }
          const had = components.get(name);
          if (had) had.subpaths.push(e.subpath);
          else components.set(name, { file: where.file, local: where.local, props, subpaths: [e.subpath] });
        }
      }
      const ids = new Map<string, NodeId>();
      for (const [name, c] of [...components].sort(([a], [b]) => a.localeCompare(b))) {
        const f = readDts(c.file)!;
        const pf = c.props ? readDts(c.props.file) : null;
        const d = declaration(f, c.local)!;
        const propsDecl = pf && c.props ? declaration(pf, c.props.local) : null;
        const props = pf && c.props ? propsOf(pf, c.props.local) : { members: [], external: [] };
        const purpose = (d.doc && summaryOf(d.doc)) || (propsDecl?.doc && summaryOf(propsDecl.doc)) || sourcePurpose(c.file, c.local) || undefined;
        const stability = (d.doc && tagOf(d.doc, "stability")) || (propsDecl?.doc && tagOf(propsDecl.doc, "stability")) || undefined;
        const deprecated = (d.doc && /(^|\n)\s*@deprecated\b/.test(d.doc)) || undefined;
        const id = out.node({
          id: `component:${pkg.name}/${name}`,
          type: "component",
          name: `${pkg.name}/${name}`,
          title: name,
          ...(purpose ? { purpose } : {}),
          options: props.members.map(toOption).sort((a, b) => a.name.localeCompare(b.name)),
          at: { package: pkg.name },
          layer: `package:${pkg.name}`,
          data: {
            package: pkg.name,
            version: pkg.version,
            imports: c.subpaths.sort(),
            ...(props.external.length ? { extends: props.external } : {}),
            ...(stability ? { stability } : {}),
            ...(deprecated ? { deprecated: true } : {}),
          },
        });
        ids.set(name, id);
      }
      byPackage.set(pkg.name, ids);
    }

    // The catalog's needs, on the components their answers name: the row's own package first.
    const needs = new Map<NodeId, string[]>();
    for (const row of catalog) {
      const own = byPackage.get(row.from);
      for (const name of namesIn(`${row.use} ${row.import ?? ""}`)) {
        const id = own?.get(name) ?? [...byPackage.values()].map((m) => m.get(name)).find(Boolean);
        if (!id) continue;
        needs.set(id, [...new Set([...(needs.get(id) ?? []), row.need])]);
      }
    }
    // A second emit of a node fills only what it lacks: a JSDoc purpose wins over the need.
    for (const [id, list] of needs) out.node({ id, type: "component", name: id.slice("component:".length), purpose: list[0]!, data: { needs: list } });
  },
};
