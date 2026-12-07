/**
 * The install API a block's installer runs against, and the adapters behind it: one per setup
 * Genesis supports (React Router's route config, TanStack Router's file routes, Vite's config).
 * Every call plans a change against an in-memory view of the app, so later calls see earlier ones;
 * `genesis add` prints the plan and writes it after the plan is accepted (installer/run.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import type { AppSetup, InstallApp, InstallImport, InstallRoute, InstallVitePlugin } from "./types.js";

/** A planned change: a new file (owned by the block, or a merge file), an edit, or a step for the person. */
export type InstallOp =
  | { kind: "create"; path: string; content: string; owned: boolean; note?: string }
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

export interface PlannedInstall {
  ops: InstallOp[];
  api: InstallApp;
}

export function createInstallContext(root: string, block: string, setup: AppSetup, config: InstallConfig = readInstallConfig(root)): PlannedInstall {
  const ops: InstallOp[] = [];
  const view = new Map<string, string | null>();
  const read = (p: string): string | null => {
    if (view.has(p)) return view.get(p)!;
    const file = path.join(root, p);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const header = (what: string) => `// Written by \`genesis add ${block}\`: ${what}. It's the app's to change.\n`;
  const create = (p: string, content: string, owned: boolean, note?: string) => {
    view.set(p, content);
    ops.push({ kind: "create", path: p, content, owned, ...(note ? { note } : {}) });
  };
  const edit = (p: string, content: string, note: string) => {
    view.set(p, content);
    const at = ops.findIndex((o) => o.kind !== "step" && o.path === p);
    const earlier = at >= 0 ? ops[at]! : undefined;
    // A file planned earlier in this run takes the change into its own entry.
    if (earlier && earlier.kind === "create") ops[at] = { ...earlier, content };
    else if (earlier && earlier.kind === "edit") ops[at] = { ...earlier, content, note: `${earlier.note}; ${note}` };
    else ops.push({ kind: "edit", path: p, content, note });
  };
  const step = (text: string) => void ops.push({ kind: "step", text });

  const addRoute = (route: InstallRoute) => {
    const segments = segmentsOf(route.path);
    if (!segments.length || segments.some((s) => !/^[A-Za-z0-9_-]+$/.test(s))) throw new Error(`${block}: addRoute takes a path of plain segments, not ${JSON.stringify(route.path)}`);
    const name = `${pascal(route.title)}Page`;
    const signedIn = route.signedIn ? config.signedIn?.replace(/^\/+|\/+$/g, "") : undefined;
    if (route.signedIn && !signedIn) step(`${route.path} is for signed-in people: move it under your signed-in layout, or say where those screens go in genesis.config.json ("install": { "signedIn": … }) before adding blocks.`);
    if (setup.router === "react-router") {
      const file = `${setup.routesDir}/${segments.join(".")}.tsx`;
      const body = [header(`the block's ${route.path} screen`), ...importLines(route.imports ?? [], file, setup.sourceDir), "", `export default function ${name}() {`, route.body.replace(/^/gm, "  "), "}", ""].join("\n");
      const config_ = setup.routesConfig!;
      const text = read(config_) ?? "";
      const target = posix(path.relative(path.dirname(config_), file));
      if (read(file) !== null || text.includes(JSON.stringify(target))) return step(`${route.path}: ${file} or its route is already there; left alone.`);
      create(file, body, true, "screen");
      const entry = `route(${JSON.stringify(segments.join("/"))}, ${JSON.stringify(target)}),`;
      // `route` from @react-router/dev/routes, if the config doesn't import it yet.
      const head = text.slice(0, Math.max(0, text.search(/export\s+default/)));
      const next = /\broute\b/.test(head) ? text : text.replace(/import\s*\{(?=[^}]*\}\s*from\s*["']@react-router\/dev\/routes["'])/, "import { route,");
      // Into the signed-in layout's children, else the top-level list.
      const layoutAt = signedIn ? next.search(new RegExp(`layout\\(\\s*["']${signedIn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']\\s*,\\s*\\[`)) : -1;
      const listAt = next.search(/export\s+default\s*\[/);
      const anchor = layoutAt >= 0 ? next.indexOf("[", layoutAt) : listAt >= 0 ? next.indexOf("[", listAt) : -1;
      if (anchor < 0) {
        step(`Add ${entry} to ${config_} (its route list wasn't found).`);
        return;
      }
      if (signedIn && layoutAt < 0) step(`${config_} has no layout("${signedIn}", [...]); ${route.path} was added at the top level.`);
      const indent = layoutAt >= 0 ? "    " : "  ";
      edit(config_, `${next.slice(0, anchor + 1)}\n${indent}${entry}${next.slice(anchor + 1)}`, `adds ${route.path}`);
      return;
    }
    if (setup.router === "tanstack-router") {
      const folder = signedIn ? `${setup.routesDir}/${signedIn}` : setup.routesDir!;
      const file = `${folder}/${segments.join(".")}.tsx`;
      const id = `/${[...(signedIn ? signedIn.split("/") : []), ...segments].join("/")}`;
      if (read(file) !== null) return step(`${route.path}: ${file} is already there; left alone.`);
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
      create(file, body, true, "screen");
      return;
    }
    step(`Add a ${route.path} screen (${route.title})${route.signedIn ? ", for signed-in people only" : ""}: Genesis doesn't install screens into this app's router${setup.router ? ` (${setup.router})` : ""}.`);
  };

  const addVitePlugin = (plugin: InstallVitePlugin) => {
    const call = plugin.call ?? `${plugin.name}()`;
    const file = setup.bundlerConfig;
    if (setup.bundler !== "vite" || !file) return step(`Add ${call} (from ${plugin.from}) to the bundler's plugins.`);
    let text = read(file) ?? "";
    if (new RegExp(`\\b${plugin.name}\\s*\\(`).test(text.replace(/^\s*import[\s\S]*?from\s*["'][^"']+["'];?/gm, ""))) return;
    const plugins = text.search(/plugins\s*:\s*\[/);
    if (plugins < 0) return step(`Add ${call} (import { ${plugin.name} } from "${plugin.from}") to ${file}'s plugins (no plugins list was found).`);
    const fromRe = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']${plugin.from.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}["']`);
    const existing = fromRe.exec(text);
    if (existing) {
      if (!existing[1]!.split(",").map((s) => s.trim()).includes(plugin.name)) text = text.replace(fromRe, (m, names: string) => m.replace(`{${names}}`, `{ ${[...names.split(",").map((s) => s.trim()).filter(Boolean), plugin.name].join(", ")} }`));
    } else text = afterImports(text, `import { ${plugin.name} } from ${JSON.stringify(plugin.from)};`);
    const at = text.indexOf("[", text.search(/plugins\s*:\s*\[/));
    // A list on its own lines gets a line; a one-line list gets the call first, on that line.
    const multiline = /^[ \t]*\r?\n/.test(text.slice(at + 1));
    // The list's own indentation: its first entry's.
    const indent = /^[ \t]*\r?\n([ \t]*)/.exec(text.slice(at + 1))?.[1] || "    ";
    edit(file, `${text.slice(0, at + 1)}${multiline ? `\n${indent}${call},` : `${call}, `}${text.slice(at + 1)}`, `adds ${call}`);
  };

  const typesFile = `${setup.sourceDir}/genesis-env.d.ts`;
  const addTypes = (reference: string) => {
    const line = `/// <reference types=${JSON.stringify(reference)} />`;
    const text = read(typesFile);
    if (text === null) return create(typesFile, `// The types of the modules Genesis blocks add, written by \`genesis add\`.\n${line}\n`, false, "types");
    if (!text.includes(line)) edit(typesFile, `${text.replace(/\s*$/, "\n")}${line}\n`, `adds ${reference}`);
  };

  const addFile = (p: string, content: string) => {
    const existing = read(p);
    if (existing === null) create(p, content, true);
    else if (existing !== content) step(`${p} is already there with other text; the block's version wasn't written.`);
  };

  const api: InstallApp = {
    setup,
    block,
    addRoute,
    addVitePlugin,
    addTypes,
    addFile,
    source: (p) => `${setup.sourceDir}/${p.replace(/^\/+/, "")}`,
    step,
  };
  return { ops, api };
}
