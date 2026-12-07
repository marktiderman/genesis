/**
 * The app's screens and how they connect, read once from the doctor's scan and shared by the
 * routes, declarations, navigation, usage and attribution collectors (one analysis per build, kept
 * on the build's context). A light reader of the source text, never the type checker:
 *
 * - routes: TanStack file routes (`createFileRoute("/path")`, `createRootRoute`), a React Router
 *   config (`route("path", "file")`, `index`, `layout`), and Expo Router's `app/` folder;
 * - record views (`defineRecordView(view, …)`) and widgets (`defineWidget({ id, view })`);
 * - the app's own components: an exported PascalCase function or component const in a `.tsx` or
 *   `.jsx` file that isn't a route;
 * - imports, resolved to the file and declaration they name (relative paths, tsconfig `paths`,
 *   re-exports followed), and installed Genesis packages' components;
 * - navigation items: an object with a `label` and a `to`, `path`, `route` or `href` that starts
 *   with `/`, in a navigation file (named for nav, menus or destinations, or importing the shell's
 *   navigation types);
 * - feature references: Genesis's gates (`useFeature`, `featureOn`, `requireFeature`,
 *   `<FeatureGate feature>`) and a nav item's `feature` or `access.feature`.
 *
 * An edge read from an import that resolves to its declaration, or from a declared argument, is
 * `exact`; one matched by name only (an import path it couldn't resolve) is `heuristic`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { balanced, initializer, SCRIPT_EXTS } from "../../doctor/data-access.js";
import { lineAt } from "../../doctor/scan.js";
import { blankStrings } from "../../doctor/source.js";
import type { SourceFile } from "../../doctor/types.js";
import { assignedName, calls, entries, idPrefix, idSegment, splitTop } from "../../inventory/scan.js";
import { viewIds } from "./inventory.js";
import type { CollectContext } from "../collector.js";
import { appOf, nestedApps } from "../apps.js";
import { leadingDoc } from "../docs.js";
import type { NodeId, RegistryEdge, RegistryNode } from "../types.js";
import { escapeRegExp } from "../../regexp.js";

type Via = { file: string; line: number };

export interface ScreenNode {
  id: NodeId;
  type: string;
  name: string;
  title?: string;
  purpose?: string;
  variant?: string;
  at: Via;
  data: Record<string, unknown>;
}

export interface ScreenEdge {
  from: NodeId;
  type: RegistryEdge["type"];
  to: NodeId;
  confidence: RegistryEdge["confidence"];
  via: Via;
}

/** What the analysis found, grouped by the collector that hands it back. */
export interface AppScreens {
  routes: ScreenNode[];
  /** `unresolved`: the views whose contract couldn't be traced to a table or resource, as one note. */
  declarations: { nodes: ScreenNode[]; edges: ScreenEdge[]; unresolved: string[] };
  navigation: { nodes: ScreenNode[]; edges: ScreenEdge[]; unresolved: Array<{ message: string; at: Via }> };
  usage: { components: ScreenNode[]; edges: ScreenEdge[] };
  /** Gate references, read with the usage pass; links and reach are added by the attribution collector. */
  gates: ScreenEdge[];
}

const cache = new WeakMap<CollectContext, AppScreens>();

/** The app's screens, analysed once per build (the context is one object for the whole build). */
export function appScreens(ctx: CollectContext): AppScreens {
  let found = cache.get(ctx);
  if (!found) {
    found = analyse(ctx);
    cache.set(ctx, found);
  }
  return found;
}

/** A string literal's contents, `$` allowed (route params, `$org`); a template with `${` isn't one. */
function textLiteral(text: string): string | null {
  const m = /^\s*(["'`])((?:(?!\1)[^\\]|\\.)*)\1\s*$/.exec(text);
  if (!m || (m[1] === "`" && m[2]!.includes("${"))) return null;
  return m[2]!;
}

const sortNodes = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// ---------------------------------------------------------------------------
// Module resolution: relative paths, tsconfig paths, index files, re-exports.
// ---------------------------------------------------------------------------

const RESOLVE_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs"];

interface Alias {
  prefix: string;
  suffix: string;
  wildcard: boolean;
  targets: string[];
}

/**
 * tsconfig.json `compilerOptions.paths` (and `baseUrl`) of the app in `dir` (root-relative, "" for
 * the root app), targets root-relative; comments and trailing commas allowed.
 */
function readAliases(root: string, dir = ""): Alias[] {
  let text: string;
  try {
    text = readFileSync(path.join(root, dir, "tsconfig.json"), "utf8");
  } catch {
    return [];
  }
  let json: { compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> } };
  try {
    const clean = text
      .replace(/("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str: string | undefined) => str ?? "")
      .replace(/,(\s*[}\]])/g, "$1");
    json = JSON.parse(clean);
  } catch {
    return [];
  }
  const base = json.compilerOptions?.baseUrl ?? ".";
  const out: Alias[] = [];
  for (const [pattern, targets] of Object.entries(json.compilerOptions?.paths ?? {})) {
    if (!Array.isArray(targets)) continue;
    const star = pattern.indexOf("*");
    out.push({
      prefix: star < 0 ? pattern : pattern.slice(0, star),
      suffix: star < 0 ? "" : pattern.slice(star + 1),
      wildcard: star >= 0,
      targets: targets.filter((t): t is string => typeof t === "string").map((t) => path.posix.normalize(path.posix.join(dir, base, t))),
    });
  }
  // Longest prefix first, as TypeScript matches.
  return out.sort((a, b) => b.prefix.length - a.prefix.length);
}

/** A workspace package of the repo (`packages/*` by default): its name, folder and entry points. */
interface WorkspacePackage {
  name: string;
  /** Root-relative folder. */
  dir: string;
  /** `exports` subpath (`.`, `./views`) → root-relative file stem; else `main`/`module`, else `src/index`. */
  entries: Map<string, string>;
}

/** The repo's workspace packages, from the root package.json `workspaces` (`dir/*` or `dir`), else `packages/*`. */
function readWorkspaces(root: string): WorkspacePackage[] {
  let globs: string[] = ["packages/*"];
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { workspaces?: string[] | { packages?: string[] } };
    const listed = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages;
    if (Array.isArray(listed)) globs = listed.filter((g): g is string => typeof g === "string");
  } catch {
    // No root package.json: the default folder.
  }
  const dirs: string[] = [];
  for (const g of globs) {
    const clean = g.replace(/^\.\//, "").replace(/\/$/, "");
    if (clean.endsWith("/*")) {
      const parent = clean.slice(0, -2);
      try {
        for (const e of readdirSync(path.join(root, parent), { withFileTypes: true })) if (e.isDirectory()) dirs.push(`${parent}/${e.name}`);
      } catch {
        // A folder that isn't there has no packages.
      }
    } else if (!clean.includes("*")) dirs.push(clean);
  }
  const out: WorkspacePackage[] = [];
  for (const dir of dirs.sort()) {
    let pkg: { name?: unknown; exports?: unknown; main?: unknown; module?: unknown };
    try {
      pkg = JSON.parse(readFileSync(path.join(root, dir, "package.json"), "utf8"));
    } catch {
      continue;
    }
    if (typeof pkg.name !== "string") continue;
    const target = (v: unknown): string | null => {
      if (typeof v === "string") return v;
      if (v && typeof v === "object") for (const k of ["import", "default", "types", "require"]) {
        const t = target((v as Record<string, unknown>)[k]);
        if (t) return t;
      }
      return null;
    };
    const entries = new Map<string, string>();
    const exp = pkg.exports;
    if (typeof exp === "string") entries.set(".", exp);
    else if (exp && typeof exp === "object") {
      const keys = Object.keys(exp);
      if (keys.some((k) => k.startsWith("."))) {
        for (const k of keys) {
          const t = target((exp as Record<string, unknown>)[k]);
          if (t) entries.set(k, t);
        }
      } else {
        const t = target(exp);
        if (t) entries.set(".", t);
      }
    }
    if (!entries.has(".")) {
      const main = typeof pkg.module === "string" ? pkg.module : typeof pkg.main === "string" ? pkg.main : "src/index";
      entries.set(".", main);
    }
    out.push({ name: pkg.name, dir, entries: new Map([...entries].map(([k, v]) => [k, path.posix.join(dir, v)])) });
  }
  return out;
}

interface Resolver {
  /** The scanned file an import names, app-relative, or null (a package, or a path it can't find). */
  file(from: string, spec: string): string | null;
  /** Whether a specifier in a file is the app's own (relative or an alias), not a package. */
  local(from: string, spec: string): boolean;
}

/** Each file resolves with its own app's tsconfig paths: the root app's, or a nested app's (`apps/x/`). */
function makeResolver(root: string, files: ReadonlyMap<string, SourceFile>, apps: readonly string[]): Resolver {
  const aliasesOf = new Map([["", readAliases(root)], ...apps.map((a) => [a, readAliases(root, a)] as const)]);
  const tryPath = (p: string): string | null => {
    const clean = path.posix.normalize(p).replace(/^\.\//, "");
    const stem = clean.replace(/\.(?:[cm]?js|jsx)$/, "");
    for (const c of [clean, ...RESOLVE_EXTS.map((e) => `${stem}${e}`), ...RESOLVE_EXTS.map((e) => `${clean}/index${e}`)]) if (files.has(c)) return c;
    return null;
  };
  const aliasTargets = (from: string, spec: string): string[] | null => {
    for (const a of aliasesOf.get(appOf(from, apps))!) {
      if (a.wildcard) {
        if (spec.startsWith(a.prefix) && spec.endsWith(a.suffix) && spec.length >= a.prefix.length + a.suffix.length) {
          const mid = spec.slice(a.prefix.length, spec.length - a.suffix.length);
          return a.targets.map((t) => t.split("*").join(mid));
        }
      } else if (spec === a.prefix) return a.targets;
    }
    return null;
  };
  const workspaces = readWorkspaces(root);
  /** A workspace package's file for `name` or `name/sub`: its `exports` entry, else the path in its folder. */
  const workspaceTargets = (spec: string): string[] | null => {
    const w = workspaces.find((p) => spec === p.name || spec.startsWith(`${p.name}/`));
    if (!w) return null;
    const sub = spec === w.name ? "." : `.${spec.slice(w.name.length)}`;
    const entry = w.entries.get(sub);
    return entry ? [entry] : [path.posix.join(w.dir, sub)];
  };
  return {
    local: (from, spec) => spec.startsWith(".") || spec.startsWith("/") || aliasTargets(from, spec) !== null || workspaceTargets(spec) !== null,
    file(from, spec) {
      if (spec.startsWith(".")) return tryPath(path.posix.join(path.posix.dirname(from), spec));
      const targets = aliasTargets(from, spec) ?? workspaceTargets(spec);
      if (!targets) return null;
      for (const t of targets) {
        const hit = tryPath(t);
        if (hit) return hit;
      }
      return null;
    },
  };
}

/** One import binding: `import { a as b } from "x"` gives local b, imported a. A default import's name is "default". */
interface ImportBinding {
  local: string;
  imported: string;
  spec: string;
  line: number;
  /** The import statement's span, which doesn't count as a use. */
  start: number;
  end: number;
}

function importsOf(file: SourceFile): ImportBinding[] {
  const out: ImportBinding[] = [];
  for (const m of file.code.matchAll(/\bimport\s+(type\s+)?([^;"'`]*?)\s+from\s*(["'])([^"']+)\3/g)) {
    if (m[1]) continue; // `import type …` names no value
    const clause = m[2]!.trim();
    const spec = m[4]!;
    const line = lineAt(file.code, m.index ?? 0);
    const span = { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length };
    const named = /\{([\s\S]*)\}/.exec(clause);
    const def = /^([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause);
    if (def) out.push({ local: def[1]!, imported: "default", spec, line, ...span });
    if (named) {
      for (const part of named[1]!.split(",")) {
        const p = part.trim();
        if (!p || p.startsWith("type ")) continue;
        const [imported, local] = p.split(/\s+as\s+/).map((x) => x.trim());
        if (imported && /^[A-Za-z_$][\w$]*$/.test(imported)) out.push({ local: local ?? imported, imported, spec, line, ...span });
      }
    }
  }
  return out;
}

/** Where each name a file exports is declared: its file and local name, following re-exports (up to 8 deep). */
function makeExports(files: ReadonlyMap<string, SourceFile>, resolver: Resolver) {
  const memo = new Map<string, Map<string, { file: string; local: string }>>();
  const exportsOf = (file: string, depth = 0, seen = new Set<string>()): Map<string, { file: string; local: string }> => {
    const had = memo.get(file);
    if (had) return had;
    const out = new Map<string, { file: string; local: string }>();
    const f = files.get(file);
    if (!f || depth > 8 || seen.has(file)) return out;
    seen.add(file);
    const code = f.code;
    // Declared here.
    for (const m of code.matchAll(/\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) out.set(m[1]!, { file, local: m[1]! });
    const def = /\bexport\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/.exec(code);
    if (def) out.set("default", { file, local: def[1]! });
    else {
      const defName = /\bexport\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*(?:\n|$)/.exec(code);
      if (defName) out.set("default", { file, local: defName[1]! });
    }
    // `export { a as b } from "./x"` and `export * from "./x"`.
    for (const m of code.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}\s*from\s*(["'])([^"']+)\3/g)) {
      if (m[1]) continue;
      const target = resolver.file(file, m[4]!);
      if (!target) continue;
      const there = exportsOf(target, depth + 1, seen);
      for (const part of m[2]!.split(",")) {
        const p = part.trim();
        if (!p || p.startsWith("type ")) continue;
        const [local, exported] = p.split(/\s+as\s+/).map((x) => x.trim());
        const hit = there.get(local!);
        if (hit && !out.has(exported ?? local!)) out.set(exported ?? local!, hit);
      }
    }
    for (const m of code.matchAll(/\bexport\s+\*\s+from\s*(["'])([^"']+)\1/g)) {
      const target = resolver.file(file, m[2]!);
      if (!target) continue;
      for (const [k, v] of exportsOf(target, depth + 1, seen)) if (!out.has(k) && k !== "default") out.set(k, v);
    }
    // `export { a as b };` of a local or an imported binding.
    const imported = new Map(importsOf(f).map((b) => [b.local, b]));
    for (const m of code.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}\s*;?(?!\s*from)/g)) {
      if (m[1]) continue;
      for (const part of m[2]!.split(",")) {
        const p = part.trim();
        if (!p || p.startsWith("type ")) continue;
        const [local, exported] = p.split(/\s+as\s+/).map((x) => x.trim());
        const name = exported ?? local!;
        if (out.has(name)) continue;
        const imp = imported.get(local!);
        if (imp) {
          const target = resolver.file(file, imp.spec);
          const hit = target ? exportsOf(target, depth + 1, seen).get(imp.imported) : undefined;
          if (hit) out.set(name, hit);
        } else out.set(name, { file, local: local! });
      }
    }
    memo.set(file, out);
    return out;
  };
  return exportsOf;
}

// ---------------------------------------------------------------------------
// Routes.
// ---------------------------------------------------------------------------

interface RouteFound {
  id: NodeId;
  /** The URL path, pathless segments and groups left out; an index route keeps its trailing `/`. */
  path: string;
  /** The route module. */
  file: string;
  /** Where it is declared (the module, or the router config line). */
  at: Via;
  router: "tanstack" | "react-router" | "expo-router";
  routeId?: string;
}

/** A TanStack route id's URL path: `_pathless` and `(group)` segments dropped. */
function tanstackPath(routeId: string): string {
  const index = routeId.endsWith("/") && routeId !== "/";
  // `$id_` un-nests a segment without changing the URL.
  const segs = routeId.split("/").filter((s) => s && !s.startsWith("_") && !/^\(.*\)$/.test(s)).map((s) => s.replace(/_$/, ""));
  const p = `/${segs.join("/")}`;
  return index && p !== "/" ? `${p}/` : p;
}

function tanstackRoutes(files: readonly SourceFile[]): RouteFound[] {
  const out: RouteFound[] = [];
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file.path)) continue;
    const blank = blankStrings(file.code);
    for (const m of blank.matchAll(/\bcreate(?:Lazy)?FileRoute\s*\(/g)) {
      const open = (m.index ?? 0) + m[0].length - 1;
      const args = balanced(file.code, open);
      const id = textLiteral(splitTop(args)[0]?.text ?? "");
      if (id === null) continue;
      const p = tanstackPath(id);
      // A pathless layout (`/_authenticated`) shares its parent's URL: it is named by its route id.
      const last = id.replace(/\/$/, "").split("/").pop() ?? "";
      const pathless = last.startsWith("_") || /^\(.*\)$/.test(last);
      out.push({ id: `route:${pathless ? id : p}`, path: p, file: file.path, at: { file: file.path, line: lineAt(file.code, m.index ?? 0) }, router: "tanstack", routeId: id });
    }
    // Its declaration (`= createRootRoute…`), not the import, is where it is.
    const root = /=\s*createRootRoute/.exec(blank);
    if (root) out.push({ id: "route:__root__", path: "/", file: file.path, at: { file: file.path, line: lineAt(file.code, root.index) }, router: "tanstack", routeId: "__root__" });
  }
  return out;
}

/** A React Router config (`@react-router/dev/routes`): `route(path, file, children?)`, `index(file)`, `layout(file, children)`, `prefix(path, children)`. */
function reactRouterRoutes(files: readonly SourceFile[]): RouteFound[] {
  const out: RouteFound[] = [];
  for (const file of files) {
    if (!/["']@react-router\/dev\/routes["']/.test(file.code)) continue;
    const dir = path.posix.dirname(file.path);
    const moduleOf = (rel: string) => path.posix.normalize(path.posix.join(dir, rel));
    const join = (base: string, seg: string) => {
      const s = seg.replace(/^\/+|\/+$/g, "");
      if (!s) return base;
      return base === "/" ? `/${s}` : `${base}/${s}`;
    };
    const walk = (list: string, listAt: number, base: string) => {
      for (const item of splitTop(list)) {
        const text = item.text;
        const lead = text.search(/\S/);
        const m = /^(route|index|layout|prefix)\s*\(/.exec(text.slice(lead));
        if (!m) continue;
        const callAt = listAt + item.at + lead;
        const open = text.indexOf("(", lead);
        const args = splitTop(balanced(text, open));
        const line = lineAt(file.code, callAt);
        let nextBase = base;
        const childList = (i: number) => {
          const a = args[i];
          if (!a) return;
          const t = a.text;
          const k = t.search(/\S/);
          if (k >= 0 && t[k] === "[") walk(balanced(t, k), callAt + (open - lead) + a.at + k, nextBase);
        };
        if (m[1] === "index") {
          const mod = textLiteral(args[0]?.text ?? "");
          if (!mod) continue;
          const p = base === "/" ? "/" : `${base}/`;
          out.push({ id: `route:${p}`, path: p, file: moduleOf(mod), at: { file: file.path, line }, router: "react-router" });
        } else if (m[1] === "route") {
          const seg = textLiteral(args[0]?.text ?? "");
          const mod = textLiteral(args[1]?.text ?? "");
          if (seg === null || !mod) continue;
          const p = join(base, seg);
          out.push({ id: `route:${p}`, path: p, file: moduleOf(mod), at: { file: file.path, line }, router: "react-router" });
          nextBase = p;
          childList(2);
        } else if (m[1] === "layout") {
          const mod = textLiteral(args[0]?.text ?? "");
          if (!mod) continue;
          out.push({ id: `route:layout:${moduleOf(mod)}`, path: base, file: moduleOf(mod), at: { file: file.path, line }, router: "react-router" });
          childList(1);
        } else {
          const seg = textLiteral(args[0]?.text ?? "");
          if (seg === null) continue;
          nextBase = join(base, seg);
          childList(1);
        }
      }
    };
    const blank = blankStrings(file.code);
    const def = /\bexport\s+default\s+(?:\(\s*)?\[/.exec(blank);
    if (!def) continue;
    const open = blank.indexOf("[", def.index);
    walk(balanced(file.code, open), open, "/");
  }
  return out;
}

/**
 * Expo Router: every module under `app/` is a route; `(group)` folders and `index` drop out, `_layout`
 * is its folder's layout. `dir` is the app's folder, root-relative ("" for the root app); a nested
 * app's route ids name it (`route:apps/mobile:/settings`), so they never meet the root app's.
 */
function expoRoutes(root: string, files: readonly SourceFile[], dir = "", apps: readonly string[] = []): RouteFound[] {
  let deps: Record<string, unknown> = {};
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, dir, "package.json"), "utf8")) as { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> };
    deps = { ...pkg.devDependencies, ...pkg.dependencies };
  } catch {
    return [];
  }
  if (!("expo-router" in deps)) return [];
  const out: RouteFound[] = [];
  const idPrefix = dir ? `${dir.replace(/\/$/, "")}:` : "";
  for (const file of files) {
    if (appOf(file.path, apps) !== dir) continue;
    const m = /^(?:src\/)?app\/(.+)\.[jt]sx?$/.exec(file.path.slice(dir.length));
    if (!m || /(^|\/)\+(?:html|native-intent)$/.test(m[1]!) || /(^|\/)\+api$/.test(m[1]!)) continue;
    const segs = m[1]!.split("/").filter((s) => !/^\(.*\)$/.test(s));
    const last = segs[segs.length - 1] ?? "";
    let p: string;
    if (last === "_layout") p = `layout:/${segs.slice(0, -1).join("/")}`;
    else if (last === "index") p = segs.length > 1 ? `/${segs.slice(0, -1).join("/")}/` : "/";
    else p = `/${segs.join("/")}`;
    const url = p.startsWith("layout:") ? p.slice("layout:".length) : p;
    out.push({ id: `route:${idPrefix}${p}`, path: url, file: file.path, at: { file: file.path, line: 1 }, router: "expo-router" });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The analysis.
// ---------------------------------------------------------------------------

/** A declaration's node, by `file#local`. */
type DeclIndex = Map<string, NodeId>;

/** A file a component or route is declared in, with each owner's range of the file. */
interface Owners {
  ids: NodeId[];
  /** For a file of several components: each one's span, so a reference is given to the one it sits in. */
  ranges?: Array<{ id: NodeId; start: number; end: number }>;
}

const COMPONENT_FILE = /\.[jt]sx$/;
const NOT_COMPONENTS = /(^|\/)(?:__tests__|__mocks__|stories|test|tests)\/|\.(?:stories|test|spec)\.[jt]sx?$/;
/** A navigation file by its name, or a folder named for it. */
const NAV_FILE = /(?:^|\/)(?:nav|navigation|menus?|destinations|sidebar)(?:[./-][^/]*)?\.[cm]?[jt]sx?$|(?:^|\/)(?:nav|navigation|menus)\//i;
const NAV_TYPES = new Set(["NavItem", "NavigationNode", "NavigationZone", "AppShell"]);

function analyse(ctx: CollectContext): AppScreens {
  // Generated files (the contract) are read for what they declare, never as screens.
  const allScripts = ctx.files.filter((f) => SCRIPT_EXTS.has(f.ext));
  const scripts = allScripts.filter((f) => !f.text.startsWith("// Generated by"));
  const byPath = new Map(allScripts.map((f) => [f.path, f]));
  const apps = nestedApps(ctx.root);
  const resolver = makeResolver(ctx.root, byPath, apps);
  const exportsOf = makeExports(byPath, resolver);
  const imports = new Map(allScripts.map((f) => [f.path, importsOf(f)]));
  const packages = [...ctx.packages].map((p) => p.name).sort((a, b) => b.length - a.length);
  const packageOf = (spec: string) => packages.find((p) => spec === p || spec.startsWith(`${p}/`)) ?? null;

  // Routes.
  const routesFound = [...tanstackRoutes(scripts), ...reactRouterRoutes(scripts), ...["", ...apps].flatMap((dir) => expoRoutes(ctx.root, scripts, dir, apps))];
  const routes: ScreenNode[] = [];
  const owners = new Map<string, Owners>();
  const addOwner = (file: string, id: NodeId) => {
    const o = owners.get(file) ?? { ids: [] };
    if (!o.ids.includes(id)) o.ids.push(id);
    owners.set(file, o);
  };
  const seenRoute = new Set<NodeId>();
  for (const found of routesFound) {
    // Two routes with one URL (under different pathless layouts): the second is named by its route id.
    const r = seenRoute.has(found.id) && found.routeId && !seenRoute.has(`route:${found.routeId}`) ? { ...found, id: `route:${found.routeId}` as NodeId } : found;
    if (seenRoute.has(r.id)) continue;
    seenRoute.add(r.id);
    const f = byPath.get(r.file);
    const purpose = f && r.router === "tanstack" ? leadingDoc(f.text, r.at.line) : undefined;
    routes.push({
      id: r.id,
      type: "route",
      name: r.id.slice("route:".length),
      ...(purpose ? { purpose } : {}),
      at: r.at,
      data: { path: r.path, file: r.file, router: r.router, ...(r.routeId && r.routeId !== r.path ? { routeId: r.routeId } : {}) },
    });
    addOwner(r.file, r.id);
  }
  const routeFiles = new Set(routesFound.map((r) => r.file));

  // The declarations edges point at, by file and local name.
  const decls: DeclIndex = new Map();
  const nodeAt = new Map<string, NodeId[]>(); // `file:line` → nodes already found there (inventory's views and actions)
  for (const n of ctx.nodes.values()) {
    if (n.at && "file" in n.at) nodeAt.set(`${n.at.file}:${n.at.line}`, [...(nodeAt.get(`${n.at.file}:${n.at.line}`) ?? []), n.id]);
  }
  // Only the declaration its node is at: a second view of the same name (left out as a duplicate) is no one's.
  const isAt = (id: NodeId, file: string, line: number) => {
    const at = ctx.nodes.get(id)?.at;
    return !!at && "file" in at && at.file === file && at.line === line;
  };
  const viewIdOf = viewIds(ctx.scan.views);
  const viewAt = new Map<string, NodeId>(); // `file:line` → the view node declared there
  for (const v of ctx.scan.views) {
    const id = viewIdOf.get(v)!;
    if (!isAt(id, v.file, v.line)) continue;
    viewAt.set(`${v.file}:${v.line}`, id);
    const name = v.name ?? v.factory;
    if (name) decls.set(`${v.file}#${name}`, id);
  }
  for (const a of ctx.scan.actions) if (a.constName && isAt(`action:${a.id}`, a.file, a.line)) decls.set(`${a.file}#${a.constName}`, `action:${a.id}`);
  for (const e of ctx.scan.events) if (e.constName && isAt(`event:${e.id}`, e.file, e.line)) decls.set(`${e.file}#${e.constName}`, `event:${e.id}`);

  // Record views and widgets.
  const declNodes: ScreenNode[] = [];
  const declEdges: ScreenEdge[] = [];
  const pendingRefs: Array<{ from: NodeId; type: RegistryEdge["type"]; file: string; ident: string; at: Via }> = [];
  for (const file of scripts) {
    const blank = blankStrings(file.code);
    for (const c of calls(file, "defineRecordView")) {
      const [viewArg, defArg] = splitTop(c.args);
      if (!viewArg) continue;
      const name = assignedName(blank, c.at);
      const line = lineAt(file.code, c.at);
      const id: NodeId = name ? `record-view:${name}` : `record-view:${file.path}:${line}`;
      const def = defArg?.text.trim().startsWith("{") ? entries(balanced(defArg.text.trim(), 0)) : new Map();
      const sections: string[] = [];
      const secSeg = def.get("sections");
      if (secSeg) {
        const k = secSeg.text.search(/\S/);
        const arr = k >= 0 && secSeg.text[k] === "[" ? balanced(secSeg.text, k) : "";
        for (const s of arr ? splitTop(arr) : []) {
          const t = s.text.trim();
          if (!t.startsWith("{")) continue;
          const sid = textLiteral(entries(balanced(t, 0)).get("id")?.text ?? "");
          if (sid) sections.push(sid);
        }
      }
      const purpose = leadingDoc(file.text, line);
      const template = textLiteral(def.get("template")?.text ?? "");
      declNodes.push({
        id,
        type: "record-view",
        name: id.slice("record-view:".length),
        ...(purpose ? { purpose } : {}),
        ...(template ? { variant: template } : {}),
        at: { file: file.path, line },
        data: { view: viewArg.text.trim(), ...(sections.length ? { sections } : {}), options: [...def.keys()] },
      });
      if (name) decls.set(`${file.path}#${name}`, id);
      const ident = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(viewArg.text)?.[1];
      if (ident) pendingRefs.push({ from: id, type: "uses", file: file.path, ident, at: { file: file.path, line } });
    }
    for (const c of calls(file, "defineWidget")) {
      const obj = splitTop(c.args)[0]?.text.trim() ?? "";
      if (!obj.startsWith("{")) continue;
      const e = entries(balanced(obj, 0));
      const name = assignedName(blank, c.at);
      const line = lineAt(file.code, c.at);
      const wid = textLiteral(e.get("id")?.text ?? "") ?? name ?? `${file.path}:${line}`;
      const id: NodeId = `widget:${wid}`;
      const kind = textLiteral(e.get("kind")?.text ?? "");
      const label = textLiteral(e.get("label")?.text ?? "");
      const purpose = leadingDoc(file.text, line);
      declNodes.push({
        id,
        type: "widget",
        name: wid,
        ...(label ? { title: label } : {}),
        ...(purpose ? { purpose } : {}),
        ...(kind ? { variant: kind } : {}),
        at: { file: file.path, line },
        data: { options: [...e.keys()] },
      });
      if (name) decls.set(`${file.path}#${name}`, id);
      const ident = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(e.get("view")?.text ?? "")?.[1];
      if (ident) pendingRefs.push({ from: id, type: "uses", file: file.path, ident, at: { file: file.path, line } });
    }
    // A view's record view: `recordView: () => brandRecordView`, in its options or a constant they are or spread.
    for (const c of calls(file, "defineView")) {
      const line = lineAt(file.code, c.at);
      const viewId = viewAt.get(`${file.path}:${line}`);
      if (!viewId) continue;
      const objectOf = (text: string): string => {
        const t = text.trim();
        if (t.startsWith("{")) return balanced(t, 0);
        return /^[A-Za-z_$][\w$]*$/.test(t) ? (initializer(file.code, blank, t)?.text ?? "") : "";
      };
      const opts = objectOf(splitTop(c.args)[1]?.text ?? "");
      if (!opts) continue;
      let rv = entries(opts).get("recordView");
      for (const seg of rv ? [] : splitTop(opts)) {
        const spread = /^\s*\.\.\.\s*([A-Za-z_$][\w$]*)\s*$/.exec(seg.text);
        const inner = spread ? objectOf(spread[1]!) : "";
        rv ??= inner ? entries(inner).get("recordView") : undefined;
      }
      const ident = rv ? /^\s*(?:\(\s*\)\s*(?::[^=]+)?=>\s*)?([A-Za-z_$][\w$]*)\s*$/.exec(rv.text)?.[1] : undefined;
      if (ident) pendingRefs.push({ from: viewId, type: "opens", file: file.path, ident, at: { file: file.path, line } });
    }
  }

  // The app's own components.
  const components: ScreenNode[] = [];
  for (const file of scripts) {
    if (!COMPONENT_FILE.test(file.path) || routeFiles.has(file.path) || NOT_COMPONENTS.test(file.path)) continue;
    const blank = blankStrings(file.code);
    const found: Array<{ name: string; at: number }> = [];
    for (const m of blank.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*[(<]/g)) found.push({ name: m[1]!, at: m.index ?? 0 });
    for (const m of blank.matchAll(/\bexport\s+const\s+([A-Z][A-Za-z0-9_]*)\s*(?::[^=]+)?=\s*(?:(?:React\.)?(?:memo|forwardRef)\s*(?:<[^>]*>)?\s*\(|\(|async\s*\(|function\b|<[A-Za-z])/g)) found.push({ name: m[1]!, at: m.index ?? 0 });
    found.sort((a, b) => a.at - b.at);
    const stem = file.path.replace(/\.[jt]sx$/, "");
    const ranges: Array<{ id: NodeId; start: number; end: number }> = [];
    found.forEach((c, i) => {
      const id: NodeId = `component:${stem}/${c.name}`;
      const line = lineAt(file.code, c.at);
      const purpose = leadingDoc(file.text, line);
      components.push({ id, type: "component", name: `${stem}/${c.name}`, title: c.name, ...(purpose ? { purpose } : {}), at: { file: file.path, line }, data: { file: file.path, import: stem } });
      decls.set(`${file.path}#${c.name}`, id);
      ranges.push({ id, start: i === 0 ? 0 : c.at, end: found[i + 1]?.at ?? file.code.length });
      addOwner(file.path, id);
    });
    if (ranges.length > 1) owners.get(file.path)!.ranges = ranges;
  }
  const declNames = new Map<string, NodeId[]>(); // local name → declarations of it, for unresolved imports
  for (const [key, id] of decls) {
    const name = key.slice(key.lastIndexOf("#") + 1);
    declNames.set(name, [...(declNames.get(name) ?? []), id]);
  }

  /** What an identifier in a file names: a declaration there, or one an import resolves to. */
  const resolveIdent = (file: string, ident: string): { id: NodeId; confidence: "exact" | "heuristic"; line?: number } | null => {
    const here = decls.get(`${file}#${ident}`);
    if (here) return { id: here, confidence: "exact" };
    const b = imports.get(file)?.find((i) => i.local === ident);
    if (!b) return null;
    return resolveBinding(file, b);
  };
  const resolveBinding = (file: string, b: ImportBinding): { id: NodeId; confidence: "exact" | "heuristic"; line: number } | null => {
    const pkg = packageOf(b.spec);
    if (pkg) {
      const id: NodeId = `component:${pkg}/${b.imported}`;
      return ctx.nodes.has(id) ? { id, confidence: "exact", line: b.line } : null;
    }
    const target = resolver.file(file, b.spec);
    if (target) {
      const where = exportsOf(target).get(b.imported);
      const id = where ? decls.get(`${where.file}#${where.local}`) : undefined;
      return id ? { id, confidence: "exact", line: b.line } : null;
    }
    // The app's own path it couldn't follow: matched by name, when only one declaration has it.
    // Another package's import (react, the router) is never matched.
    if (b.imported === "default" || !resolver.local(file, b.spec)) return null;
    const same = declNames.get(b.imported) ?? [];
    return same.length === 1 ? { id: same[0]!, confidence: "heuristic", line: b.line } : null;
  };

  for (const r of pendingRefs) {
    const hit = resolveIdent(r.file, r.ident);
    if (hit) declEdges.push({ from: r.from, type: r.type, to: hit.id, confidence: hit.confidence, via: r.at });
  }

  // A view whose contract the inventory couldn't trace (`defineResource({ ...publicEntries, label })`):
  // follow the contract's declaration, through spreads, aliases, wrapper calls and imports (the
  // repo's workspace packages too), to the `name` it ends at.
  const resourceCalls = new Map<string, string>(); // `file#const` → the defineResource object
  for (const file of allScripts) {
    const blank = blankStrings(file.code);
    for (const c of calls(file, "defineResource")) {
      const name = assignedName(blank, c.at);
      const obj = splitTop(c.args)[0]?.text.trim() ?? "";
      if (name && obj.startsWith("{")) resourceCalls.set(`${file.path}#${name}`, balanced(obj, 0));
    }
  }
  const IDENT = /^\s*([A-Za-z_$][\w$]*)\s*$/;
  /** The first argument of a call written at the start of `text` (`wrap(publicX, …)`, `a(b(publicX))`), when it ends at a plain name. */
  const callArg = (text: string, depth = 0): string | null => {
    const m = /^\s*[A-Za-z_$][\w$.]*\s*(?:<[^();]*?>)?\s*\(/.exec(text);
    if (!m || depth > 4) return null;
    const args = balanced(text, m[0].length - 1);
    const first = args ? (splitTop(args)[0]?.text ?? "") : "";
    return IDENT.exec(first)?.[1] ?? (first ? callArg(first, depth + 1) : null);
  };
  type Traced = { name: string; heuristic: boolean };
  /** Whether `ident` is declared more than once in the file (two factories' own `const resource`): which one a view means is a guess. */
  const declaredTwice = (file: string, ident: string): boolean => {
    const code = byPath.get(file)?.code;
    if (!code) return false;
    const re = new RegExp(`\\b(?:const|let|var)\\s+${escapeRegExp(ident)}\\b`, "g");
    return (blankStrings(code).match(re) ?? []).length > 1;
  };
  const contractName = (file: string, ident: string, depth = 0): Traced | null => {
    const found = traceContract(file, ident, depth);
    return found && !found.heuristic && declaredTwice(file, ident) ? { name: found.name, heuristic: true } : found;
  };
  const traceContract = (file: string, ident: string, depth = 0): Traced | null => {
    if (depth >= 8) return null;
    const obj = resourceCalls.get(`${file}#${ident}`);
    if (!obj) {
      const code = byPath.get(file)?.code;
      if (!code) return null;
      const declared = new RegExp(`\\b(?:const|let|var)\\s+${escapeRegExp(ident)}\\s*(?::[^=;]+)?=\\s*`).exec(blankStrings(code));
      if (declared) {
        const rest = code.slice(declared.index + declared[0].length);
        // `const saves: Omit<…> = publicMyLibrary;`: an alias, followed.
        const alias = /^([A-Za-z_$][\w$]*)\s*(?:;|\n|$)/.exec(rest);
        if (alias) return contractName(file, alias[1]!, depth + 1);
        // `const mine = assigned(publicMyLessons, …)`: a helper's result, read as its first argument's (heuristic).
        const arg = callArg(rest);
        const found = arg ? contractName(file, arg, depth + 1) : null;
        return found ? { name: found.name, heuristic: true } : null;
      }
      const b = imports.get(file)?.find((i) => i.local === ident);
      const target = b ? resolver.file(file, b.spec) : null;
      const where = target && b ? exportsOf(target).get(b.imported) : undefined;
      return where ? contractName(where.file, where.local, depth + 1) : null;
    }
    const named = textLiteral(entries(obj).get("name")?.text ?? "");
    if (named) return { name: named, heuristic: false };
    for (const seg of splitTop(obj)) {
      const spread = /^\s*\.\.\.\s*([\s\S]*)$/.exec(seg.text);
      if (!spread) continue;
      const plain = IDENT.exec(spread[1]!)?.[1];
      // `...withChoices(publicX, …)`: a helper's result, read as its first argument's (heuristic).
      const arg = plain ? null : callArg(spread[1]!);
      const found = plain ? contractName(file, plain, depth + 1) : arg ? contractName(file, arg, depth + 1) : null;
      if (found) return { name: found.name, heuristic: found.heuristic || !plain };
    }
    return null;
  };
  const tableNode = (name: string): NodeId | null => {
    const bare = name.slice(name.lastIndexOf(".") + 1);
    const schema = name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : "public";
    for (const id of [`table:${schema}.${bare}`, `resource:${bare}`] as NodeId[]) if (ctx.nodes.has(id)) return id;
    return null;
  };
  // The node the inventory already joined a view to (inventory collector: a table or resource there is).
  const tableIdByBare = new Map<string, NodeId>();
  const schemaCount = new Map<string, number>();
  for (const id of [...ctx.nodes.keys()].filter((k) => k.startsWith("table:")).sort((a, b) => Number(!a.startsWith("table:public.")) - Number(!b.startsWith("table:public.")) || (a < b ? -1 : 1))) {
    const bare = id.slice(id.lastIndexOf(".") + 1);
    if (!tableIdByBare.has(bare)) tableIdByBare.set(bare, id);
    schemaCount.set(bare, (schemaCount.get(bare) ?? 0) + 1);
  }
  /** A bare name that more than one schema has a table of: which one is meant is a guess. */
  const ambiguous = (name: string): boolean => !name.includes(".") && (schemaCount.get(name) ?? 0) > 1;
  const inventoryTarget = (resource: string | null): NodeId | null => (!resource ? null : (tableIdByBare.get(resource) ?? (ctx.nodes.has(`resource:${resource}`) ? (`resource:${resource}` as NodeId) : null)));
  const untraced: string[] = [];
  const actionNodes = new Set<NodeId>();
  const tested = ctx.scan.testedFunctions;
  const providerOf = new Map(ctx.scan.providers.map((p) => [p.name, p]));
  for (const v of ctx.scan.views) {
    const viewId = viewAt.get(`${v.file}:${v.line}`);
    if (!viewId) continue;
    const named = v.table && ctx.nodes.has(`table:${v.table}`) ? (`table:${v.table}` as NodeId) : null;
    let target = named ?? inventoryTarget(v.resource);
    let guessed = !named && !!v.resource && ambiguous(v.resource);
    if (!target) {
      const traced = IDENT.test(v.contract) ? contractName(v.file, v.contract.trim()) : null;
      target = traced ? tableNode(traced.name) : null;
      guessed = !!traced && (traced.heuristic || ambiguous(traced.name));
      if (target) declEdges.push({ from: viewId, type: "uses", to: target, confidence: guessed ? "heuristic" : "exact", via: { file: v.file, line: v.line } });
      else untraced.push(`${v.file}:${v.line} (${v.contract})`);
    }
    // Its named actions: the inventory's (at the view), and those it couldn't place (named the way
    // genesis-core's actionsOfView names them: the resource, else the view, then the action).
    for (const id of nodeAt.get(`${v.file}:${v.line}`) ?? []) {
      const n = ctx.nodes.get(id);
      if (n?.type === "action" && n.variant === "view") declEdges.push({ from: viewId, type: "uses", to: id, confidence: "exact", via: { file: v.file, line: v.line } });
    }
    const resource = target ? target.slice(target.lastIndexOf(target.startsWith("table:") ? "." : ":") + 1) : null;
    for (const name of v.actions) {
      const id: NodeId = `action:${resource ? idPrefix(resource) : (v.name ?? v.factory ?? viewId.slice("view:".length))}.${idSegment(name)}`;
      if (ctx.nodes.has(id) || actionNodes.has(id)) continue;
      actionNodes.add(id);
      const fn = resource ? providerOf.get(resource)?.actions[name] : undefined;
      // As the inventory ranks them: the worst first.
      const statuses = [...(fn && !tested.has(fn.slice(fn.lastIndexOf(".") + 1)) ? ["no-access-rule-test"] : []), "declared"];
      declNodes.push({
        id,
        type: "action",
        name: id.slice("action:".length),
        variant: "view",
        at: { file: v.file, line: v.line },
        data: { target: "one", resource, executor: { kind: "provider", functions: fn ? [fn] : [] }, emits: [], status: statuses[0], statuses },
      });
      declEdges.push({ from: viewId, type: "uses", to: id, confidence: "exact", via: { file: v.file, line: v.line } });
      if (target) declEdges.push({ from: id, type: "actsOn", to: target, confidence: guessed ? "heuristic" : "exact", via: { file: v.file, line: v.line } });
    }
  }
  const unresolvedViews = untraced.length ? [`${untraced.length} view(s) whose contract couldn't be traced to a resource: ${untraced.join(", ")}`] : [];
  for (const d of ctx.scan.defaults) {
    if (!ctx.nodes.has(`view:${d.view}`)) continue;
    for (const id of nodeAt.get(`${d.file}:${d.line}`) ?? []) {
      const n = ctx.nodes.get(id);
      if (n?.type === "action" && n.variant === "default" && (n.data as { resource?: unknown }).resource === d.resource) declEdges.push({ from: `view:${d.view}`, type: "uses", to: id, confidence: "exact", via: { file: d.file, line: d.line } });
    }
  }

  // The views (record views, widgets) a module's export reads, following the module's own imports `depth` deep.
  const THROUGH = /^(?:view|record-view|widget):/;
  const throughMemo = new Map<string, NodeId[]>();
  const viewsThrough = (file: string, exported: string, depth: number): NodeId[] => {
    const key = `${file}#${exported}#${depth}`;
    const had = throughMemo.get(key);
    if (had) return had;
    throughMemo.set(key, []);
    const where = exportsOf(file).get(exported);
    const f = where ? byPath.get(where.file) : undefined;
    const out = new Set<NodeId>();
    if (where && f && !decls.has(`${where.file}#${where.local}`)) {
      const blank = blankStrings(f.code);
      const decl = new RegExp(`\\b(?:function\\*?|const|let|var|class)\\s+${escapeRegExp(where.local)}\\b`).exec(blank);
      if (decl) {
        const rest = blank.slice(decl.index + decl[0].length);
        const next = /\n(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s/.exec(rest);
        const body = rest.slice(0, next ? next.index : rest.length);
        const refs = (name: string) => new RegExp(`(?<![\\w$])(?<![^.]\\.)${escapeRegExp(name)}(?![\\w$])`).test(body);
        for (const [k, id] of decls) if (THROUGH.test(id) && k.startsWith(`${where.file}#`) && k !== `${where.file}#${where.local}` && refs(k.slice(k.lastIndexOf("#") + 1))) out.add(id);
        for (const b of imports.get(where.file) ?? []) {
          if (!refs(b.local)) continue;
          const hit = resolveBinding(where.file, b);
          if (hit && THROUGH.test(hit.id)) out.add(hit.id);
          else if (!hit && depth > 0) {
            const next = resolver.file(where.file, b.spec);
            if (next) for (const id of viewsThrough(next, b.imported, depth - 1)) out.add(id);
          }
        }
      }
    }
    const list = [...out].sort();
    throughMemo.set(key, list);
    return list;
  };

  // Usage: what each route and component file imports and references.
  const usageEdges: ScreenEdge[] = [];
  // Function nodes by their qualified and bare names (a bare name public's first).
  const functionIds = new Map<string, NodeId>();
  for (const n of [...ctx.nodes.values()].filter((x) => x.type === "function").sort((a, b) => Number(!a.name.startsWith("public.")) - Number(!b.name.startsWith("public.")) || (a.id < b.id ? -1 : 1))) {
    functionIds.set(n.name, n.id);
    const bare = n.name.slice(n.name.lastIndexOf(".") + 1);
    if (!functionIds.has(bare)) functionIds.set(bare, n.id);
  }
  const gates: ScreenEdge[] = [];
  const feature = (id: string): NodeId | null => (ctx.nodes.has(`feature:${id}`) ? `feature:${id}` : null);
  for (const [file, own] of [...owners].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const f = byPath.get(file);
    if (!f) continue;
    const blank = blankStrings(f.code);
    // Who in the file references something at `at`: the owner whose span holds it (exact), else every owner.
    const whoAt = (at: number): { ids: NodeId[]; confidence: "exact" | "heuristic" } => {
      if (!own.ranges) return { ids: own.ids, confidence: "exact" };
      const hit = own.ranges.find((r) => at >= r.start && at < r.end);
      return hit ? { ids: [hit.id], confidence: "exact" } : { ids: own.ids, confidence: "heuristic" };
    };
    for (const b of imports.get(file) ?? []) {
      const direct = resolveBinding(file, b);
      // A helper of the app's (a hook, a list function) that reads a view: the view, through it (heuristic).
      const throughFile = direct ? null : resolver.file(file, b.spec);
      const through = throughFile ? viewsThrough(throughFile, b.imported, 2) : [];
      const targets = direct ? [direct] : through.map((id) => ({ id, confidence: "heuristic" as const, line: b.line }));
      for (const target of targets) {
      if (own.ids.includes(target.id)) continue;
      // Where the binding is used, past its import: who uses it.
      const users = new Map<NodeId, "exact" | "heuristic">();
      const re = new RegExp(`(?<![\\w$])(?<![^.]\\.)${escapeRegExp(b.local)}(?![\\w$])`, "g");
      for (const m of blank.matchAll(re)) {
        const at = m.index ?? 0;
        if (at >= b.start && at < b.end) continue;
        const who = whoAt(at);
        for (const id of who.ids) if (users.get(id) !== "exact") users.set(id, who.confidence);
      }
      for (const [from, how] of users) {
        const confidence = target.confidence === "exact" && how === "exact" ? "exact" : "heuristic";
        usageEdges.push({ from, type: "uses", to: target.id, confidence, via: { file, line: b.line } });
      }
      }
    }
    // Database functions it calls by name: `.rpc("save_task")`.
    for (const m of f.code.matchAll(/\.rpc\(\s*(["'`])([\w.$]+)\1/g)) {
      const at = m.index ?? 0;
      if (blank[at] !== ".") continue;
      const to = functionIds.get(m[2]!) ?? functionIds.get(m[2]!.slice(m[2]!.lastIndexOf(".") + 1));
      if (!to) continue;
      const who = whoAt(at);
      for (const from of who.ids) usageEdges.push({ from, type: "uses", to, confidence: who.confidence, via: { file, line: lineAt(f.code, at) } });
    }
    // Genesis's feature gates, naming a feature by its id.
    const gate = (at: number, id: string | null) => {
      const fid = id ? feature(id) : null;
      if (!fid) return;
      const who = whoAt(at);
      for (const from of who.ids) {
        gates.push({ from, type: "gatedBy", to: fid, confidence: who.confidence, via: { file, line: lineAt(f.code, at) } });
        gates.push({ from, type: "partOf", to: fid, confidence: who.confidence, via: { file, line: lineAt(f.code, at) } });
      }
    };
    for (const name of ["useFeature", "featureOn", "requireFeature"]) {
      for (const c of calls(f, name)) {
        const args = splitTop(c.args);
        const arg = name === "useFeature" ? args[0] : args[args.length - 1];
        gate(c.at, textLiteral(arg?.text ?? ""));
      }
    }
    for (const m of blank.matchAll(/<FeatureGate\b[^>]*?\bfeature\s*=\s*(["'])/g)) {
      const q = (m.index ?? 0) + m[0].length - 1;
      const end = f.code.indexOf(m[1]!, q + 1);
      gate(m.index ?? 0, end > q ? f.code.slice(q + 1, end) : null);
    }
  }

  // Navigation items.
  const navNodes: ScreenNode[] = [];
  const navEdges: ScreenEdge[] = [];
  const unresolved: AppScreens["navigation"]["unresolved"] = [];
  // Keyed by app and path: a nav item opens a route of its own app (the root app, or a nested one).
  const routeByPath = new Map<string, NodeId>();
  const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p).replace(/\?.*$|#.*$/, "") || "/";
  // An index route wins over its layout for the same path: it is the page shown.
  for (const r of [...routes].sort((a, b) => Number(String(a.data.path).endsWith("/")) - Number(String(b.data.path).endsWith("/")))) {
    if (!/^route:(?:[^:]+:)?layout:/.test(r.id) && r.id !== "route:__root__") routeByPath.set(`${appOf(String(r.data.file), apps)}\0${norm(String(r.data.path))}`, r.id);
  }
  // A path no route has as written: the route whose params match it (`/settings/profile` is `/settings/$section`), when one fits best.
  const patterns = [...routeByPath].map(([key, rid]) => {
    const [app, p] = key.split("\0") as [string, string];
    return { app, segs: p.split("/").filter(Boolean), id: rid };
  });
  const patternRoute = (app: string, target: string): NodeId | null => {
    const want = target.split("/").filter(Boolean);
    let best: NodeId | null = null;
    let bestScore = -1;
    let tie = false;
    for (const r of patterns) {
      if (r.app !== app || r.segs.length !== want.length) continue;
      let score = 0;
      let fits = true;
      for (let i = 0; i < want.length && fits; i++) {
        if (r.segs[i] === want[i]) score++;
        else if (!r.segs[i]!.startsWith("$")) fits = false;
      }
      if (!fits) continue;
      if (score > bestScore) [best, bestScore, tie] = [r.id, score, false];
      else if (score === bestScore) tie = true;
    }
    return tie ? null : best;
  };
  const navFiles = scripts.filter((f) => !routeFiles.has(f.path) && (NAV_FILE.test(f.path) || (imports.get(f.path) ?? []).some((b) => NAV_TYPES.has(b.imported) && packageOf(b.spec)) || /\b(?:NavItem|NavigationNode)\b/.test(f.code) && /@marktiderman\/genesis-(?:ui|core)/.test(f.code)));
  for (const f of navFiles) {
    const blank = blankStrings(f.code);
    const starts = new Set<number>();
    for (const m of blank.matchAll(/(?<![\w$.])(?:to|path|route|href)\s*:\s*["'`]/g)) {
      // The object literal around the key.
      let depth = 0;
      let start = -1;
      for (let i = (m.index ?? 0) - 1; i >= 0; i--) {
        const ch = blank[i];
        if (ch === "}" || ch === ")" || ch === "]") depth++;
        else if (ch === "(" || ch === "[") {
          if (depth === 0) break;
          depth--;
        } else if (ch === "{") {
          if (depth === 0) {
            start = i;
            break;
          }
          depth--;
        }
      }
      if (start >= 0) starts.add(start);
    }
    for (const start of [...starts].sort((a, b) => a - b)) {
      const obj = balanced(f.code, start);
      if (!obj) continue;
      const e = entries(obj);
      const label = textLiteral(e.get("label")?.text ?? "") ?? textLiteral(e.get("title")?.text ?? "");
      const target = ["to", "route", "path", "href"].map((k) => textLiteral(e.get(k)?.text ?? "")).find((v): v is string => v !== null && v.startsWith("/"));
      if (!label || !target) continue;
      const own = textLiteral(e.get("id")?.text ?? "");
      const id: NodeId = `nav-item:${own ?? target}`;
      const line = lineAt(f.code, start);
      let featureId = textLiteral(e.get("feature")?.text ?? "");
      let featureAt = e.get("feature") ? lineAt(f.code, start + e.get("feature")!.at) : line;
      const access = e.get("access");
      if (!featureId && access) {
        const k = access.text.search(/\S/);
        if (k >= 0 && access.text[k] === "{") {
          const inner = entries(balanced(access.text, k)).get("feature");
          featureId = textLiteral(inner?.text ?? "");
          if (inner) featureAt = lineAt(f.code, start + access.at + k + inner.at);
        }
      }
      navNodes.push({ id, type: "nav-item", name: own ?? target, title: label, at: { file: f.path, line }, data: { path: target, ...(featureId ? { feature: featureId } : {}) } });
      const routeKey = ["to", "route", "path", "href"].find((k) => textLiteral(e.get(k)?.text ?? "") === target)!;
      const targetLine = lineAt(f.code, start + e.get(routeKey)!.at);
      const navApp = appOf(f.path, apps);
      const exactRoute = routeByPath.get(`${navApp}\0${norm(target)}`);
      const routeId = exactRoute ?? patternRoute(navApp, norm(target));
      if (routeId) navEdges.push({ from: id, type: "opens", to: routeId, confidence: exactRoute ? "exact" : "heuristic", via: { file: f.path, line: targetLine } });
      else if (routes.length) unresolved.push({ message: `${id} opens ${target}, and no route has that path`, at: { file: f.path, line: targetLine } });
      if (featureId) {
        navEdges.push({ from: id, type: "gatedBy", to: `feature:${featureId}`, confidence: "exact", via: { file: f.path, line: featureAt } });
        navEdges.push({ from: id, type: "partOf", to: `feature:${featureId}`, confidence: "exact", via: { file: f.path, line: featureAt } });
      }
    }
  }

  return {
    routes: routes.sort(sortNodes),
    declarations: { nodes: declNodes.sort(sortNodes), edges: declEdges, unresolved: unresolvedViews },
    navigation: { nodes: navNodes, edges: navEdges, unresolved },
    usage: { components: components.sort(sortNodes), edges: usageEdges },
    gates,
  };
}

/** A node's file, when it has one (migrations and generated files are left out of attribution). */
export function attributable(node: RegistryNode): string | null {
  if (!node.at || !("file" in node.at)) return null;
  const file = node.at.file;
  if (/\.sql$/.test(file) || /(^|\/)supabase\/migrations\//.test(file) || /\.gen\./.test(file)) return null;
  return file;
}

/** The repo root above the app (the nearest folder with `.git`), for `links.code` paths written from it. */
export function repoPrefix(root: string): string {
  let dir = path.resolve(root);
  for (let i = 0; i < 20; i++) {
    if (existsSync(path.join(dir, ".git"))) {
      const rel = path.relative(dir, path.resolve(root)).split(path.sep).join("/");
      return rel ? `${rel}/` : "";
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return "";
}
