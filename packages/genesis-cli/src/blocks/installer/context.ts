/**
 * The install API a block's installer runs against, and the adapters behind it: one per setup
 * Genesis supports (React Router's route config, TanStack Router's file routes, Vite's config).
 * Every call plans a change against an in-memory view of the app, so later calls see earlier ones;
 * `genesis add` prints the plan and writes it after the plan is accepted (installer/run.ts).
 *
 * Edits to the app's own files are parsed (installer/edit.ts): one that can't find its place
 * becomes a step. Where screens go, how they're guarded and where their menu entries go is the
 * app's install profile (genesis.config.json `install`); a screen with no place or guard there is
 * never written where anyone could open it.
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { safeRelative } from "../manifest.js";
import { addReactRoute, addToList, addVitePlugin as addVitePluginEdit, configLiteral, routeRegistered } from "./edit.js";
import type { AppSetup, InstallApp, InstallFetch, InstallImport, InstallMenuItem, InstallRoute, InstallServerRoute, InstallVitePlugin } from "./types.js";

/** A planned change: a new file, an edit, or a step for the person. */
export type InstallOp =
  | { kind: "create"; path: string; content: string; note?: string }
  | { kind: "edit"; path: string; content: string; note: string }
  | { kind: "step"; text: string };

/** A guard: what a screen file imports and the code that guards it. `{feature}`, `{path}` and `{title}` are filled in. */
export interface InstallGuard {
  imports?: InstallImport[];
  /**
   * TanStack Router: route options, written into `createFileRoute(id)({ …, component })`
   * (`beforeLoad: requireAccess("{feature}")`). React Router: module statements, written after
   * the imports (`export const clientLoader = requireAdmin("{feature}");`).
   */
  route: string;
  /** The same check on the server, for the routes that answer requests. */
  server?: {
    imports?: InstallImport[];
    /** An expression of a `(request: Request) => boolean | Response | Promise<boolean | Response>`. */
    authorize: string;
    /** How screens call those routes as the signed-in person, when cookies don't carry the session. */
    fetch?: InstallFetch;
  };
}

/** How the app wants blocks installed: genesis.config.json `install`. */
export interface InstallConfig {
  /**
   * Where signed-in screens go. TanStack Router: the folder under the routes folder
   * (`_authenticated/_shell`). React Router: the layout file whose children they join
   * (`routes/_layout.tsx`).
   */
  signedIn?: string;
  /** Where admin screens go, the same way; default `signedIn`. */
  admin?: string;
  /** The feature registry's owner for a block's entry; default the app's most common owner. */
  owner?: string;
  guard?: { admin?: InstallGuard };
  /** The app's menu: the file, the list a block's entries join, and how an entry is written. */
  menu?: {
    file: string;
    list: string;
    /** The admins' list, for admin entries. */
    adminList?: string;
    /** An entry, with `{id}`, `{title}`, `{path}` and `{feature}` filled in. */
    entry: string;
  };
}

export const CONFIG_FILE = "genesis.config.json";

/** The app's install profile; null when it has none. */
export function readInstallConfig(root: string): InstallConfig | null {
  try {
    const install = (JSON.parse(readFileSync(path.join(root, CONFIG_FILE), "utf8")) as { install?: InstallConfig }).install;
    return install && typeof install === "object" ? install : null;
  } catch {
    return null;
  }
}

const pascal = (text: string) => text.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : "")).replace(/^./, (c) => c.toUpperCase());
const segmentsOf = (url: string) => url.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
const posix = (p: string) => p.split(path.sep).join("/");
const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

/** A module id as a file imports it: `~/x` is under the source folder, relative to the file. */
function moduleId(from: string, fromFile: string, sourceDir: string): string {
  if (!from.startsWith("~/")) return from;
  const rel = posix(path.relative(path.dirname(fromFile), path.join(sourceDir, from.slice(2))));
  return rel.startsWith(".") ? rel : `./${rel}`;
}

/** Imports merged by module: `{ from, names, default }` per module, in first-seen order. */
function mergeImports(imports: InstallImport[], fromFile: string, sourceDir: string): { from: string; names: string[]; default?: string }[] {
  const byModule = new Map<string, { names: Set<string>; default?: string }>();
  for (const i of imports) {
    const from = moduleId(i.from, fromFile, sourceDir);
    const entry = byModule.get(from) ?? { names: new Set<string>() };
    for (const n of i.names ?? []) entry.names.add(n);
    if (i.default) entry.default = i.default;
    byModule.set(from, entry);
  }
  return [...byModule].map(([from, e]) => ({ from, names: [...e.names], ...(e.default ? { default: e.default } : {}) }));
}

function importLines(imports: InstallImport[], fromFile: string, sourceDir: string): string[] {
  return mergeImports(imports, fromFile, sourceDir).map((e) => {
    const parts = [e.default, e.names.length ? `{ ${e.names.join(", ")} }` : undefined].filter(Boolean).join(", ");
    return `import ${parts} from ${JSON.stringify(e.from)};`;
  });
}

/** The same imports, loaded on first use: `const [{ a }, { default: b }] = await Promise.all([import("x"), import("y")]);`. */
function lazyImports(imports: InstallImport[], fromFile: string, sourceDir: string): string | null {
  const merged = mergeImports(imports, fromFile, sourceDir);
  if (!merged.length) return null;
  const patterns = merged.map((e) => `{ ${[e.default ? `default: ${e.default}` : undefined, ...e.names].filter(Boolean).join(", ")} }`);
  return `const [${patterns.join(", ")}] = await Promise.all([${merged.map((e) => `import(${JSON.stringify(e.from)})`).join(", ")}]);`;
}

/** A place the profile names: a plain path inside the app, or nothing. */
function place(value: string | undefined, key: string): string | undefined {
  const p = value?.replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");
  if (p !== undefined && !safeRelative(p)) throw new Error(`${CONFIG_FILE} install.${key}: ${JSON.stringify(value)} isn't a plain path inside the app`);
  return p;
}

export interface PlannedInstall {
  ops: InstallOp[];
  api: InstallApp;
}

export function createInstallContext(root: string, block: string, setup: AppSetup, profile: InstallConfig | null = readInstallConfig(root)): PlannedInstall {
  const config = profile ?? {};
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
  const signedInPlace = place(config.signedIn, "signedIn");
  const adminPlace = place(config.admin, "admin") ?? signedInPlace;
  const adminGuard = config.guard?.admin;
  const profileStep = profile ? `say where in ${CONFIG_FILE} ("install")` : `run genesis install init to write this app's install profile (${CONFIG_FILE} "install")`;
  const again = `then run genesis add ${block} again`;

  /** A route's files: one name per segment, `:name` as `$name`, and a parent route of the same block un-nested. */
  const routeName = (segments: string[], folder: string): string[] =>
    segments.map((s, i) => {
      const name = s.startsWith(":") ? `$${s.slice(1)}` : s;
      // TanStack nests `a.$id.tsx` inside `a.tsx`, which would then have to render an outlet: `a_` doesn't.
      const parent = `${folder}/${segments.slice(0, i + 1).map((x) => (x.startsWith(":") ? `$${x.slice(1)}` : x)).join(".")}.tsx`;
      return setup.router === "tanstack-router" && i < segments.length - 1 && read(parent) !== null ? `${name}_` : name;
    });

  const addRoute = (route: InstallRoute) => {
    const segments = segmentsOf(route.path);
    if (!segments.length || segments.some((s) => !/^:?[A-Za-z0-9_-]+$/.test(s))) throw new Error(`${block}: addRoute takes a path of plain or :parameter segments, not ${JSON.stringify(route.path)}`);
    const ident = pascal(route.title);
    const name = `${/^[A-Za-z_$]/.test(ident) ? ident : `Screen${ident}`}Page`;
    const signedIn = route.admin ? adminPlace : route.signedIn ? signedInPlace : undefined;
    const who = route.admin ? "for the app's admins" : "for signed-in people";
    // Never put where anyone can open it: without a place or a guard, a step.
    if ((route.signedIn || route.admin) && !signedIn) return step(`${route.path} (${route.title}) is ${who}, so it wasn't added: ${profileStep} signed-in screens go ("signedIn"), ${again}. Or add it under your signed-in layout yourself.`);
    if (route.admin && !adminGuard) return step(`${route.path} (${route.title}) is ${who}, so it wasn't added: ${profileStep} how admin screens are guarded ("guard": { "admin": … }), ${again}.`);
    const values = { feature: route.feature ?? block, path: route.path, title: route.title };
    const guard = route.admin ? adminGuard : undefined;
    const imports = [...(guard?.imports ?? []), ...(route.imports ?? [])];
    if (setup.router === "react-router") {
      const folder = setup.routesDir!;
      const file = `${folder}/${routeName(segments, folder).join(".")}.tsx`;
      const routes = setup.routesConfig!;
      const text = read(routes) ?? "";
      const target = posix(path.relative(path.dirname(routes), file));
      const registered = routeRegistered(text, target);
      if (typeof registered === "string") return step(`Add ${route.path} yourself: ${routes} ${registered}.`);
      const exists = read(file) !== null;
      if (registered && exists) return;
      if (registered || exists) return step(`${route.path}: ${exists ? file : `its route in ${routes}`} is already there and the other half isn't; left alone.`);
      // React Router: the place is the layout module as the route config names it.
      const result = addReactRoute(text, { path: segments.join("/"), file: target, ...(signedIn ? { layout: signedIn } : {}) });
      if ("why" in result) return step(`Add ${route.path} (${route.title}) yourself: ${routes} ${result.why}.${signedIn ? ` (${CONFIG_FILE} install.${route.admin && config.admin ? "admin" : "signedIn"} names ${signedIn}.)` : ""}`);
      const body = [
        header(`the block's ${route.path} screen`),
        ...importLines(imports, file, setup.sourceDir),
        ...(guard ? ["", fill(guard.route, values)] : []),
        "",
        `export default function ${name}() {`,
        route.body.replace(/^(?=.)/gm, "  "),
        "}",
        "",
      ].join("\n");
      create(file, body, guard ? "screen, behind the admin guard" : "screen");
      edit(routes, result.text, `adds ${route.path}`);
      return;
    }
    if (setup.router === "tanstack-router") {
      const folder = signedIn ? `${setup.routesDir}/${signedIn}` : setup.routesDir!;
      const names = routeName(segments, folder);
      const file = `${folder}/${names.join(".")}.tsx`;
      const id = `/${[...(signedIn ? signedIn.split("/") : []), ...names].join("/")}`;
      // A file route is its own registration: there already, nothing to do.
      if (read(file) !== null) return;
      const options = [...(guard ? [fill(guard.route, values).trim().replace(/,$/, "")] : []), `component: ${name}`];
      const body = [
        header(`the block's ${route.path} screen`),
        ...importLines([{ from: "@tanstack/react-router", names: ["createFileRoute"] }, ...imports], file, setup.sourceDir),
        "",
        options.length === 1 ? `export const Route = createFileRoute(${JSON.stringify(id)})({ ${options[0]} });` : `export const Route = createFileRoute(${JSON.stringify(id)})({\n${options.map((o) => `  ${o.replace(/\n/g, "\n  ")},`).join("\n")}\n});`,
        "",
        `function ${name}() {`,
        route.body.replace(/^(?=.)/gm, "  "),
        "}",
        "",
      ].join("\n");
      create(file, body, guard ? "screen, behind the admin guard" : "screen");
      return;
    }
    step(`Add a ${route.path} screen (${route.title})${route.admin ? ", for the app's admins only" : route.signedIn ? ", for signed-in people only" : ""}: Genesis doesn't install screens into this app's router${setup.router ? ` (${setup.router})` : ""}.`);
  };

  const addServerRoute = (route: InstallServerRoute) => {
    const segments = segmentsOf(route.path);
    if (!segments.length || segments.some((s) => !/^[A-Za-z0-9_-]+$/.test(s))) throw new Error(`${block}: addServerRoute takes a path of plain segments, not ${JSON.stringify(route.path)}`);
    const server = route.admin ? adminGuard?.server : undefined;
    if (route.admin && !server) return step(`${route.path} (${route.title}) answers only the app's admins, so it wasn't added: ${profileStep} how the server checks an admin ("guard": { "admin": { "server": { "authorize": … } } }), ${again}.`);
    const imports = [...(server?.imports ?? []), ...(route.imports ?? [])];
    const handler = fill(route.handler, { authorize: server?.authorize ?? "() => false" });
    const methods = route.methods ?? ["GET", "HEAD"];
    const lazy = (file: string) =>
      [
        `let handler: ((request: Request) => Response | Promise<Response>) | undefined;`,
        "",
        `// Loaded on the first request, so none of it reaches the browser.`,
        `async function handle(request: Request): Promise<Response> {`,
        `  if (!handler) {`,
        ...(lazyImports(imports, file, setup.sourceDir) ? [`    ${lazyImports(imports, file, setup.sourceDir)}`] : []),
        `    handler = ${handler.replace(/\n/g, "\n    ")};`,
        `  }`,
        `  return handler(request);`,
        `}`,
      ].join("\n");
    if (setup.router === "react-router") {
      const ssr = ["react-router.config.ts", "react-router.config.js", "react-router.config.mjs"].map((f) => read(f)).find((t) => t !== null);
      if (ssr && configLiteral(ssr, "ssr") === false) return step(`${route.path} (${route.title}) needs a server, and this app is built without one (react-router.config: ssr: false): serve it from your API, or turn SSR on and run genesis add ${block} again.`);
      const file = `${setup.routesDir}/${segments.join(".")}.ts`;
      const routes = setup.routesConfig!;
      const target = posix(path.relative(path.dirname(routes), file));
      if (read(file) !== null) return void (routeRegistered(read(routes) ?? "", target) === true || step(`${route.path}: ${file} is there and isn't in ${routes}; left alone.`));
      const result = addReactRoute(read(routes) ?? "", { path: segments.join("/"), file: target });
      if ("why" in result) return step(`Add ${route.path} (${route.title}) yourself: ${routes} ${result.why}.`);
      if (!result.changed) return step(`${route.path}: ${routes} has it and ${file} isn't there; left alone.`);
      const exports = methods.includes("GET") || methods.includes("HEAD") ? [`export const loader = ({ request }: { request: Request }) => handle(request);`] : [];
      if (methods.some((m) => m !== "GET" && m !== "HEAD")) exports.push(`export const action = ({ request }: { request: Request }) => handle(request);`);
      create(file, [header(`the block's ${route.path} route`), lazy(file), "", ...exports, ""].join("\n"), route.admin ? "server route, admins only" : "server route");
      edit(routes, result.text, `adds ${route.path}`);
      return;
    }
    if (setup.router === "tanstack-router") {
      const deps = appDependencies(root);
      if (!deps["@tanstack/react-start"] && !deps["@tanstack/start"]) return step(`${route.path} (${route.title}) needs a server, and this app isn't on TanStack Start: serve it from your API.`);
      const file = `${setup.routesDir}/${segments.join("/")}.ts`;
      if (read(file) !== null) return;
      create(
        file,
        [
          header(`the block's ${route.path} route`),
          `import { createFileRoute } from "@tanstack/react-router";`,
          "",
          lazy(file),
          "",
          `export const Route = createFileRoute(${JSON.stringify(`/${segments.join("/")}`)})({`,
          `  server: { handlers: { ${methods.map((m) => `${m}: ({ request }) => handle(request)`).join(", ")} } },`,
          `});`,
          "",
        ].join("\n"),
        route.admin ? "server route, admins only" : "server route",
      );
      return;
    }
    step(`Add a ${route.path} route on your server (${route.title}): Genesis doesn't install server routes into this app${setup.router ? ` (${setup.router})` : ""}.`);
  };

  const addMenuItem = (item: InstallMenuItem) => {
    const menu = config.menu;
    const list = item.admin ? menu?.adminList : menu?.list;
    if (!menu || !list) return step(`Add ${item.title} (${item.path}) to your ${item.admin ? "admins' " : ""}menu: ${profileStep} the menu is ("menu": { "file", "list"${item.admin ? ', "adminList"' : ""}, "entry" }).`);
    const text = read(inside(menu.file));
    if (text === null) return step(`Add ${item.title} (${item.path}) to your menu: ${menu.file} (${CONFIG_FILE} install.menu.file) isn't there.`);
    const entry = fill(menu.entry, { id: item.id, title: item.title, path: item.path, feature: item.id });
    const result = addToList(text, list, entry, item.id);
    if ("why" in result) return step(`Add ${item.title} (${item.path}) to ${menu.file} yourself: ${result.why}. The entry: ${entry}`);
    if (result.changed) edit(menu.file, result.text, `adds ${item.title} to ${list}`);
  };

  const addVitePlugin = (plugin: InstallVitePlugin) => {
    const call = plugin.call ?? `${plugin.name}()`;
    const file = setup.bundlerConfig;
    const yourself = (why: string) => step(`Add ${call} (import { ${plugin.name} } from "${plugin.from}") to ${file ?? "the bundler config"}'s plugins: ${why}.`);
    if (setup.bundler !== "vite" || !file) return yourself("Genesis doesn't edit this app's bundler config");
    const result = addVitePluginEdit(read(file) ?? "", { from: plugin.from, name: plugin.name, call });
    if ("why" in result) return yourself(result.why);
    if (result.changed) edit(file, result.text, `adds ${call}`);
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
    fetch: adminGuard?.server?.fetch ?? null,
    addRoute,
    addServerRoute,
    addMenuItem,
    addVitePlugin,
    addTypes,
    addFile,
    source: (p) => inside(`${setup.sourceDir}/${p.replace(/^\/+/, "")}`),
    step,
  };
  return { ops, api };
}

function appDependencies(root: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    return { ...pkg.dependencies, ...pkg.devDependencies };
  } catch {
    return {};
  }
}
