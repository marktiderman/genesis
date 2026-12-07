/**
 * The install API a block's installer runs against, and the adapters behind it: one per setup
 * Genesis supports (React Router's route config, TanStack Router's file routes, Vite's config).
 * Every call plans a change against an in-memory view of the app, so later calls see earlier ones;
 * `genesis add` prints the plan and writes it after the plan is accepted (installer/run.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { safeRelative } from "../manifest.js";
import type { AppSetup, InstallApp, InstallImport, InstallRoute, InstallVitePlugin } from "./types.js";

/** A planned change: a new file, an edit, or a step for the person. */
export type InstallOp =
  | { kind: "create"; path: string; content: string; note?: string }
  | { kind: "edit"; path: string; content: string; note: string }
  | { kind: "step"; text: string };

/** How the app wants blocks installed: genesis.config.json `install`. */
export interface InstallConfig {
  /**
   * Where signed-in screens go. TanStack Router: the folder under the routes folder
   * (`_authenticated/_shell`). React Router: the layout file whose children they join
   * (`routes/_layout.tsx`).
   */
  signedIn?: string;
}

export function readInstallConfig(root: string): InstallConfig {
  try {
    const install = (JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")) as { install?: InstallConfig }).install;
    return install && typeof install === "object" ? install : {};
  } catch {
    return {};
  }
}

const pascal = (text: string) => text.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : "")).replace(/^./, (c) => c.toUpperCase());
const segmentsOf = (url: string) => url.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
const posix = (p: string) => p.split(path.sep).join("/");

function importLines(imports: InstallImport[], fromFile: string, sourceDir: string, already: InstallImport[] = []): string[] {
  // One line per module: the router's own import and the block's merge.
  const byModule = new Map<string, { names: Set<string>; default?: string }>();
  for (const i of [...already, ...imports]) {
    let from = i.from;
    if (from.startsWith("~/")) {
      const rel = posix(path.relative(path.dirname(fromFile), path.join(sourceDir, from.slice(2))));
      from = rel.startsWith(".") ? rel : `./${rel}`;
    }
    const entry = byModule.get(from) ?? { names: new Set<string>() };
    for (const n of i.names ?? []) entry.names.add(n);
    if (i.default) entry.default = i.default;
    byModule.set(from, entry);
  }
  return [...byModule].map(([from, e]) => {
    const parts = [e.default, e.names.size ? `{ ${[...e.names].join(", ")} }` : undefined].filter(Boolean).join(", ");
    return `import ${parts} from ${JSON.stringify(from)};`;
  });
}

/** Insert a line after the last import, or at the top. */
function afterImports(text: string, line: string): string {
  const re = /^import\b[\s\S]*?(?:from\s*)?["'][^"']+["'];?[ \t]*$/gm;
  let end = -1;
  for (let m = re.exec(text); m; m = re.exec(text)) end = m.index + m[0].length;
  return end < 0 ? `${line}\n${text}` : `${text.slice(0, end)}\n${line}${text.slice(end)}`;
}

/**
 * The text with comments blanked, and with `strings` the insides of string literals too: the same
 * length and line breaks, so a search over it finds positions in the text itself, never in a comment.
 */
export function blankComments(text: string, strings = false): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const n = text[i + 1];
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && !(c !== "`" && text[j] === "\n")) j += text[j] === "\\" ? 2 : 1;
      const inner = text.slice(i + 1, Math.min(j, text.length));
      out += c + (strings ? inner.replace(/[^\n]/g, " ") : inner) + (j < text.length ? text[j] : "");
      i = j + 1;
      continue;
    }
    if (c === "/" && n === "/") {
      const j = text.indexOf("\n", i);
      const stop = j < 0 ? text.length : j;
      out += " ".repeat(stop - i);
      i = stop;
      continue;
    }
    if (c === "/" && n === "*") {
      const j = text.indexOf("*/", i + 2);
      const stop = j < 0 ? text.length : j + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** The object keys a position sits inside, innermost first: at the `[` of `{ worker: { plugins: [`, `["worker"]`. */
function enclosingKeys(code: string, index: number): string[] {
  const keys: string[] = [];
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const c = code[i]!;
    if (c === "}" || c === "]" || c === ")") depth++;
    else if (c === "{" || c === "[" || c === "(") {
      if (depth > 0) {
        depth--;
        continue;
      }
      const key = /([A-Za-z_$][\w$]*)\s*:\s*$/.exec(code.slice(Math.max(0, i - 80), i))?.[1];
      if (key) keys.push(key);
    }
  }
  return keys;
}

/** `plugins` lists that aren't the app's own: a worker's, the dependency optimizer's, Rollup's. */
const NOT_APP_PLUGINS = new Set(["worker", "optimizeDeps", "esbuildOptions", "rollupOptions", "rolldownOptions"]);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const ROUTES_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["']@react-router\/dev\/routes["']/;

export interface PlannedInstall {
  ops: InstallOp[];
  api: InstallApp;
}

export function createInstallContext(root: string, block: string, setup: AppSetup, config: InstallConfig = readInstallConfig(root)): PlannedInstall {
  const ops: InstallOp[] = [];
  const view = new Map<string, string | null>();
  /** Every path an installer touches stays inside the app: refused before anything is planned. */
  const inside = (p: string): string => {
    if (!safeRelative(p)) throw new Error(`${block}: ${JSON.stringify(p)} isn't a plain path inside the app`);
    return p;
  };
  const read = (p: string): string | null => {
    inside(p);
    if (view.has(p)) return view.get(p)!;
    const file = path.join(root, p);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const header = (what: string) => `// Written by \`genesis add ${block}\`: ${what}. It's the app's to change.\n`;
  const create = (p: string, content: string, note?: string) => {
    view.set(inside(p), content);
    ops.push({ kind: "create", path: p, content, ...(note ? { note } : {}) });
  };
  const edit = (p: string, content: string, note: string) => {
    view.set(inside(p), content);
    const at = ops.findIndex((o) => o.kind !== "step" && o.path === p);
    const earlier = at >= 0 ? ops[at]! : undefined;
    // A file planned earlier in this run takes the change into its own entry.
    if (earlier && earlier.kind === "create") ops[at] = { ...earlier, content };
    else if (earlier && earlier.kind === "edit") ops[at] = { ...earlier, content, note: `${earlier.note}; ${note}` };
    else ops.push({ kind: "edit", path: p, content, note });
  };
  const step = (text: string) => void ops.push({ kind: "step", text });
  // Where signed-in screens go: a plain path inside the app, or nothing.
  const signedInPlace = config.signedIn?.replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");
  if (signedInPlace !== undefined && !safeRelative(signedInPlace)) throw new Error(`genesis.config.json install.signedIn: ${JSON.stringify(config.signedIn)} isn't a plain path inside the app`);

  const addRoute = (route: InstallRoute) => {
    const segments = segmentsOf(route.path);
    if (!segments.length || segments.some((s) => !/^[A-Za-z0-9_-]+$/.test(s))) throw new Error(`${block}: addRoute takes a path of plain segments, not ${JSON.stringify(route.path)}`);
    const ident = pascal(route.title);
    const name = `${/^[A-Za-z_$]/.test(ident) ? ident : `Screen${ident}`}Page`;
    const signedIn = route.signedIn ? signedInPlace : undefined;
    // A signed-in screen is never put where anyone can open it: without a place for it, a step.
    const nowhere = `${route.path} (${route.title}) is for signed-in people, so it wasn't added: say where signed-in screens go in genesis.config.json ("install": { "signedIn": … }) and run genesis add ${block} again, or add it under your signed-in layout yourself.`;
    if (route.signedIn && !signedIn) return step(nowhere);
    if (setup.router === "react-router") {
      const file = `${setup.routesDir}/${segments.join(".")}.tsx`;
      const config_ = setup.routesConfig!;
      const text = read(config_) ?? "";
      const comments = blankComments(text);
      const code = blankComments(text, true);
      const target = posix(path.relative(path.dirname(config_), file));
      const registered = new RegExp(`["'](?:\\./)?${escapeRe(target)}["']`).test(comments);
      const exists = read(file) !== null;
      if (registered && exists) return;
      if (registered || exists) return step(`${route.path}: ${exists ? file : `its route in ${config_}`} is already there and the other half isn't; left alone.`);
      const entry = `route(${JSON.stringify(segments.join("/"))}, ${JSON.stringify(target)}),`;
      // Into the signed-in layout's children, else (a public screen) the top-level list.
      let anchor = -1;
      if (signedIn) {
        const layout = new RegExp(`layout\\(\\s*(["'])(?:\\./)?${escapeRe(signedIn)}\\1\\s*,\\s*\\[`).exec(comments);
        if (!layout) return step(`${nowhere} (${config_} has no layout("${signedIn}", [...]).)`);
        anchor = layout.index + layout[0].length - 1;
      } else {
        const list = /export\s+default\s*\[/.exec(code);
        anchor = list ? list.index + list[0].length - 1 : -1;
      }
      if (anchor < 0) return step(`Add ${route.path} yourself: ${config_}'s route list wasn't found (add ${entry}).`);
      // `route` must be imported as itself from @react-router/dev/routes.
      const imported = ROUTES_IMPORT.exec(comments);
      const names = imported ? imported[1]!.split(",").map((n) => n.trim().replace(/^type\s+/, "")).filter(Boolean) : [];
      if (names.some((n) => /^route\s+as\s+/.test(n))) return step(`Add ${route.path} yourself: ${config_} imports route under another name (add ${entry} with it).`);
      const indent = /\n([ \t]*)\S/.exec(text.slice(anchor + 1))?.[1] ?? "  ";
      let next = `${text.slice(0, anchor + 1)}\n${indent}${entry}${text.slice(anchor + 1)}`;
      if (!names.includes("route")) {
        if (imported) {
          const brace = imported.index + imported[0].indexOf("{") + 1;
          next = `${next.slice(0, brace)} route,${next.slice(brace)}`;
        } else next = afterImports(next, `import { route } from "@react-router/dev/routes";`);
      }
      const body = [header(`the block's ${route.path} screen`), ...importLines(route.imports ?? [], file, setup.sourceDir), "", `export default function ${name}() {`, route.body.replace(/^/gm, "  "), "}", ""].join("\n");
      create(file, body, "screen");
      edit(config_, next, `adds ${route.path}`);
      return;
    }
    if (setup.router === "tanstack-router") {
      const folder = signedIn ? `${setup.routesDir}/${signedIn}` : setup.routesDir!;
      const file = `${folder}/${segments.join(".")}.tsx`;
      const id = `/${[...(signedIn ? signedIn.split("/") : []), ...segments].join("/")}`;
      // A file route is its own registration: there already, nothing to do.
      if (read(file) !== null) return;
      const body = [
        header(`the block's ${route.path} screen`),
        ...importLines(route.imports ?? [], file, setup.sourceDir, [{ from: "@tanstack/react-router", names: ["createFileRoute"] }]),
        "",
        `export const Route = createFileRoute(${JSON.stringify(id)})({ component: ${name} });`,
        "",
        `function ${name}() {`,
        route.body.replace(/^/gm, "  "),
        "}",
        "",
      ].join("\n");
      create(file, body, "screen");
      return;
    }
    step(`Add a ${route.path} screen (${route.title})${route.signedIn ? ", for signed-in people only" : ""}: Genesis doesn't install screens into this app's router${setup.router ? ` (${setup.router})` : ""}.`);
  };

  const addVitePlugin = (plugin: InstallVitePlugin) => {
    const call = plugin.call ?? `${plugin.name}()`;
    const file = setup.bundlerConfig;
    const yourself = (why: string) => step(`Add ${call} (import { ${plugin.name} } from "${plugin.from}") to ${file ?? "the bundler config"}'s plugins: ${why}.`);
    if (setup.bundler !== "vite" || !file) return yourself("Genesis doesn't edit this app's bundler config");
    const text = read(file) ?? "";
    const code = blankComments(text, true);
    if (new RegExp(`\\b${escapeRe(plugin.name)}\\s*\\(`).test(code)) return;
    // The app's own plugins list: exactly one, not a worker's, the optimizer's or Rollup's.
    const lists = [...code.matchAll(/\bplugins\s*:\s*\[/g)].filter((m) => !enclosingKeys(code, m.index).some((k) => NOT_APP_PLUGINS.has(k)));
    if (lists.length !== 1) return yourself(lists.length ? "it has more than one plugins list" : "no plugins list was found");
    const at = lists[0]!.index + lists[0]![0].length - 1;
    // A list on its own lines gets a line at its own indentation; a one-line list gets the call first.
    const multiline = /^[ \t]*\r?\n/.test(text.slice(at + 1));
    const indent = /^[ \t]*\r?\n([ \t]*)/.exec(text.slice(at + 1))?.[1] || "    ";
    let next = `${text.slice(0, at + 1)}${multiline ? `\n${indent}${call},` : `${call}, `}${text.slice(at + 1)}`;
    // The import, merged into one from the same module (above the list, so the list's place holds).
    const fromRe = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']${escapeRe(plugin.from)}["']`);
    const existing = fromRe.exec(blankComments(next));
    if (existing) {
      const names = existing[1]!.split(",").map((n) => n.trim()).filter(Boolean);
      const close = existing.index + existing[0].indexOf("}");
      if (!names.includes(plugin.name)) next = `${next.slice(0, close).replace(/\s*$/, "")}${names.length ? "," : ""} ${plugin.name} ${next.slice(close)}`;
    } else next = afterImports(next, `import { ${plugin.name} } from ${JSON.stringify(plugin.from)};`);
    edit(file, next, `adds ${call}`);
  };

  const typesFile = `${setup.sourceDir}/genesis-env.d.ts`;
  const addTypes = (reference: string) => {
    const line = `/// <reference types=${JSON.stringify(reference)} />`;
    const text = read(typesFile);
    if (text === null) return create(typesFile, `// The types of the modules Genesis blocks add, written by \`genesis add\`.\n${line}\n`, "types");
    if (!text.includes(line)) edit(typesFile, `${text.replace(/\s*$/, "\n")}${line}\n`, `adds ${reference}`);
  };

  const addFile = (p: string, content: string) => {
    inside(p);
    const existing = read(p);
    if (existing === null) create(p, content);
    else if (existing !== content) step(`${p} is already there with other text; the block's version wasn't written.`);
  };

  const api: InstallApp = {
    setup,
    block,
    addRoute,
    addVitePlugin,
    addTypes,
    addFile,
    source: (p) => inside(`${setup.sourceDir}/${p.replace(/^\/+/, "")}`),
    step,
  };
  return { ops, api };
}
