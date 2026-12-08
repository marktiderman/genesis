/**
 * Parsed edits to an app's own source: the bundler config's plugins, React Router's route config,
 * a menu list, imports. magicast parses the file and finds the place; the change is spliced into
 * the text at that place, so everything else in the file (comments, layout, quotes) stays exactly
 * as the app wrote it. An edit that can't find its place says why, and the installer turns that
 * into a step for the person instead of guessing.
 */
import { parseModule } from "magicast";

/* eslint-disable @typescript-eslint/no-explicit-any -- Babel AST nodes, read by shape */
type Node = any;

/** An edit's result: the new text (the same text when it was already there), or why it wasn't made. */
export type EditResult = { text: string; changed: boolean } | { why: string };

function parse(text: string): Node | string {
  try {
    return parseModule(text).$ast;
  } catch (err) {
    return `it doesn't parse (${(err as Error).message.split("\n")[0]})`;
  }
}

/** Through `x satisfies T`, `x as T`, `(x)` and `x!`. */
function unwrap(node: Node): Node {
  while (node && ["TSSatisfiesExpression", "TSAsExpression", "ParenthesizedExpression", "TSNonNullExpression", "TypeCastExpression"].includes(node.type)) node = node.expression;
  return node;
}

/** A top-level `const name = …`'s value. */
function variable(program: Node, name: string): Node | null {
  for (const stmt of program.body) {
    const decl = stmt.type === "ExportNamedDeclaration" ? stmt.declaration : stmt;
    if (decl?.type !== "VariableDeclaration") continue;
    for (const d of decl.declarations) if (d.id?.type === "Identifier" && d.id.name === name && d.init) return d.init;
  }
  return null;
}

/** What an expression comes to: a named constant's value, a function's returned object, a `defineConfig(…)`'s argument. */
function resolve(program: Node, node: Node, depth = 0): Node | null {
  node = unwrap(node);
  if (!node || depth > 6) return null;
  if (node.type === "Identifier") {
    const value = variable(program, node.name);
    return value ? resolve(program, value, depth + 1) : null;
  }
  if (node.type === "CallExpression" && node.arguments.length === 1) return resolve(program, node.arguments[0], depth + 1);
  if (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression") {
    if (node.body.type !== "BlockStatement") return resolve(program, node.body, depth + 1);
    const returns = node.body.body.filter((s: Node) => s.type === "ReturnStatement");
    return returns.length === 1 ? resolve(program, returns[0].argument, depth + 1) : null;
  }
  return node;
}

function defaultExport(program: Node): Node | null {
  const stmt = program.body.find((s: Node) => s.type === "ExportDefaultDeclaration");
  return stmt ? resolve(program, stmt.declaration) : null;
}

const keyName = (p: Node): string | null => (p.type === "ObjectProperty" && !p.computed ? (p.key.type === "Identifier" ? p.key.name : p.key.type === "StringLiteral" ? p.key.value : null) : null);
const prop = (object: Node, name: string): Node | null => object?.properties?.find((p: Node) => keyName(p) === name)?.value ?? null;

/** The line's indentation at a position. */
const indentAt = (text: string, at: number) => /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", at - 1) + 1))![0];

/**
 * Add `entry` at the end of an array literal, as the list is written: on its own line at the
 * entries' indentation (after a trailing comment on the last line, keeping a trailing comma), or
 * inline at the end of a one-line list.
 */
export function appendToArray(text: string, array: Node, entry: string): string {
  const close = array.end - 1;
  const last = array.elements.at(-1);
  const multiline = text.slice(array.start, array.end).includes("\n");
  if (!last) {
    if (!multiline) return `${text.slice(0, close)}${entry}${text.slice(close)}`;
    const indent = `${indentAt(text, array.start)}  `;
    return `${text.slice(0, array.start + 1)}\n${indent}${entry},${text.slice(array.start + 1, close).replace(/^[ \t]*\n?/, "\n")}${text.slice(close)}`;
  }
  // After the last entry: its comma, if it has one.
  let at = last.end;
  const between = text.slice(at, close);
  const comma = /^\s*,/.exec(between);
  if (!multiline) return comma ? `${text.slice(0, at + comma[0].length)} ${entry}${text.slice(at + comma[0].length)}` : `${text.slice(0, at)}, ${entry}${text.slice(at)}`;
  const indent = indentAt(text, last.start);
  let head = text.slice(0, at);
  if (comma) {
    head = text.slice(0, at + comma[0].length);
    at += comma[0].length;
  } else head += ",";
  // A comment on the rest of that line stays with the entry it was written beside.
  const eol = text.indexOf("\n", at);
  const rest = eol < 0 || eol > close ? "" : text.slice(at, eol);
  if (/^[ \t]*(\/\/.*|\/\*.*\*\/[ \t]*)$/.test(rest)) {
    head += rest;
    at = eol;
  }
  return `${head}\n${indent}${entry},${text.slice(at)}`;
}

/** `import { name } from "from"`, merged into an import from that module, else after the last import. */
export function addNamedImport(text: string, from: string, name: string): string {
  const program = parse(text);
  if (typeof program === "string") return text;
  const imports = program.body.filter((s: Node) => s.type === "ImportDeclaration");
  for (const decl of imports) {
    if (decl.source.value !== from || decl.importKind === "type") continue;
    const named = decl.specifiers.filter((s: Node) => s.type === "ImportSpecifier");
    if (named.some((s: Node) => s.local.name === name && s.importKind !== "type")) return text;
    if (decl.specifiers.some((s: Node) => s.type === "ImportNamespaceSpecifier")) continue;
    if (named.length) {
      const last = named.at(-1);
      return `${text.slice(0, last.end)}, ${name}${text.slice(last.end)}`;
    }
    // `import x from "m"`: add the braces after the default.
    const def = decl.specifiers[0];
    if (def) return `${text.slice(0, def.end)}, { ${name} }${text.slice(def.end)}`;
  }
  const line = `import { ${name} } from ${JSON.stringify(from)};`;
  const last = imports.at(-1);
  if (!last) {
    // After a leading comment block (a file header), else at the very top.
    const header = /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*\n/.exec(text)?.[0] ?? "";
    return `${header}${line}\n${header ? "" : "\n"}${text.slice(header.length)}`;
  }
  return `${text.slice(0, last.end)}\n${line}${text.slice(last.end)}`;
}

/** Whether a module imports `name` (as itself) and under which local name; null when it doesn't. */
export function importedAs(program: Node, from: string, name: string): string | null {
  for (const decl of program.body) {
    if (decl.type !== "ImportDeclaration" || decl.source.value !== from) continue;
    for (const s of decl.specifiers) if (s.type === "ImportSpecifier" && (s.imported.name ?? s.imported.value) === name) return s.local.name;
  }
  return null;
}

/** Every call in the tree, depth first. */
function* calls(node: Node): Generator<Node> {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) yield* calls(n);
    return;
  }
  if (node.type === "CallExpression") yield node;
  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "comments" || key === "leadingComments" || key === "trailingComments" || key === "tokens") continue;
    const value = node[key];
    if (value && typeof value === "object") yield* calls(value);
  }
}

const isCall = (node: Node, name: string) => node.callee?.type === "Identifier" && node.callee.name === name;
const stringValue = (node: Node): string | null => (node?.type === "StringLiteral" ? node.value : node?.type === "TemplateLiteral" && !node.expressions.length ? node.quasis[0].value.cooked : null);
const sameFile = (a: string, b: string) => a.replace(/^\.\//, "") === b.replace(/^\.\//, "");

export interface VitePluginEdit {
  from: string;
  name: string;
  call: string;
}

/**
 * Add a plugin to a Vite config: `plugins` in the default export's config (through
 * `defineConfig`, a function returning it, or a named constant), or `vite.plugins` for a
 * framework config that nests Vite's (TanStack Start's, say).
 */
export function addVitePlugin(text: string, plugin: VitePluginEdit): EditResult {
  const program = parse(text);
  if (typeof program === "string") return { why: program };
  const config = defaultExport(program);
  if (config?.type !== "ObjectExpression") return { why: "its default export isn't a config object Genesis can read" };
  const local = importedAs(program, plugin.from, plugin.name) ?? plugin.name;
  const plugins = prop(config, "plugins") ?? prop(prop(config, "vite"), "plugins");
  if (!plugins) return { why: "it has no plugins list" };
  const list = resolve(program, plugins);
  if (list?.type !== "ArrayExpression") return { why: "its plugins aren't a list Genesis can add to" };
  if ([...calls(list)].some((c) => isCall(c, local))) return { text, changed: false };
  const call = local === plugin.name ? plugin.call : plugin.call.replace(new RegExp(`^${plugin.name}\\b`), local);
  const next = appendToArray(text, list, call);
  return { text: local === plugin.name ? addNamedImport(next, plugin.from, plugin.name) : next, changed: true };
}

export interface RouteConfigEdit {
  /** The URL path without its leading slash (`site-contents/:id`). */
  path: string;
  /** The route module, relative to the config (`routes/site-contents.tsx`). */
  file: string;
  /** The layout module whose children it joins (`routes/_layout.tsx`); top level without. */
  layout?: string;
}

/** Whether React Router's route config registers a module. */
export function routeRegistered(text: string, file: string): boolean | string {
  const program = parse(text);
  if (typeof program === "string") return program;
  return [...calls(program)].some((c) => c.arguments.some((a: Node) => stringValue(a) !== null && sameFile(stringValue(a)!, file)));
}

/** Add `route(path, file)` to React Router's route config, inside a layout's children or at the top level. */
export function addReactRoute(text: string, edit: RouteConfigEdit): EditResult {
  const program = parse(text);
  if (typeof program === "string") return { why: program };
  if (routeRegistered(text, edit.file) === true) return { text, changed: false };
  const local = importedAs(program, "@react-router/dev/routes", "route");
  if (local && local !== "route") return { why: `it imports route as ${local}` };
  let list: Node | null;
  if (edit.layout) {
    const layout = [...calls(program)].find((c) => isCall(c, "layout") && stringValue(c.arguments[0]) !== null && sameFile(stringValue(c.arguments[0])!, edit.layout!));
    if (!layout) return { why: `it has no layout("${edit.layout}", [...])` };
    list = unwrap(layout.arguments[1]);
  } else list = defaultExport(program);
  if (list?.type !== "ArrayExpression") return { why: "its route list wasn't found" };
  const next = appendToArray(text, list, `route(${JSON.stringify(edit.path)}, ${JSON.stringify(edit.file)})`);
  return { text: local ? next : addNamedImport(next, "@react-router/dev/routes", "route"), changed: true };
}

/**
 * Add an entry to a list the app keeps in a constant (`const adminItems = [ … ]`, exported or
 * not), unless an entry already names `marker` (the entry's id).
 */
export function addToList(text: string, list: string, entry: string, marker: string): EditResult {
  const program = parse(text);
  if (typeof program === "string") return { why: program };
  const value = variable(program, list);
  const array = value ? unwrap(value) : null;
  if (array?.type !== "ArrayExpression") return { why: value ? `${list} isn't a list Genesis can add to` : `it has no ${list}` };
  const named = (n: Node): boolean => {
    if (!n || typeof n !== "object") return false;
    if (stringValue(n) === marker) return true;
    return Object.keys(n).some((k) => k !== "loc" && k !== "comments" && k !== "leadingComments" && k !== "trailingComments" && n[k] && typeof n[k] === "object" && (Array.isArray(n[k]) ? n[k].some(named) : named(n[k])));
  };
  if (array.elements.some(named)) return { text, changed: false };
  return { text: appendToArray(text, array, entry), changed: true };
}

/** A literal value in a config's default export (`ssr: false` in react-router.config.ts); undefined when it isn't a literal there. */
export function configLiteral(text: string, key: string): string | number | boolean | null | undefined {
  const program = parse(text);
  if (typeof program === "string") return undefined;
  const value = unwrap(prop(defaultExport(program), key));
  if (!value) return undefined;
  if (value.type === "BooleanLiteral" || value.type === "NumericLiteral") return value.value;
  if (value.type === "NullLiteral") return null;
  return stringValue(value) ?? undefined;
}
