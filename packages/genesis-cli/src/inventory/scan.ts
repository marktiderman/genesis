/**
 * What the inventory reads from an app's code: a light scan of the doctor's files (the same
 * comment-blanked text every doctor rule reads), never a type checker and never a registry file.
 *
 * It reads `defineResource` contracts (and the generated contract), `defineView` and its named
 * actions, `resourceActions` and `actionsOfView`, `defineAction` and `defineEvent`, the Supabase
 * provider's `resources`, the migrations' tables and functions, the tests' `accessRules` specs,
 * and the places app code writes a table or calls a function itself. The doctor's recommendation
 * rules (doctor/recommend.ts) read the same facts.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { stripBlockComments } from "../../../../scripts/lib/color-literals.mjs";
import { balanced, initializer, objectDeclares, SCRIPT_EXTS, STORAGE_BEFORE, TABLE_WRITE, testFiles } from "../doctor/data-access.js";
import { DEFAULT_MIGRATIONS } from "../doctor/supabase.js";
import { lineAt } from "../doctor/scan.js";
import { blankStrings } from "../doctor/source.js";
import type { DoctorConfig, SourceFile } from "../doctor/types.js";
import type { InventoryFunctionUse, InventoryLocation, InventoryProviderResource, InventoryWriteAround } from "./types.js";

/** A resource's name without its schema (`public.tasks` → `tasks`). */
export function unqualified(name: string): string {
  const clean = name.replace(/"/g, "");
  return clean.slice(clean.lastIndexOf(".") + 1);
}

/** A string literal's contents, when `text` (trimmed) is one with no interpolation. */
export function literal(text: string): string | null {
  const m = /^\s*(["'`])((?:(?!\1)[^\\$]|\\.)*)\1\s*$/.exec(text);
  return m ? m[2]! : null;
}

/** One segment of a bracketed text, split at its top level. */
export interface Segment {
  text: string;
  /** Offset of the segment's first character inside the bracketed text. */
  at: number;
}

/** The comma-separated parts of a `{…}`, `(…)` or `[…]` text at its own top level. */
export function splitTop(bracketed: string): Segment[] {
  const blank = blankStrings(bracketed);
  const out: Segment[] = [];
  let depth = 0;
  let start = 1;
  for (let i = 0; i < blank.length; i++) {
    const ch = blank[i];
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") {
      depth--;
      if (depth === 0) {
        if (bracketed.slice(start, i).trim()) out.push({ text: bracketed.slice(start, i), at: start });
        break;
      }
    } else if (ch === "," && depth === 1) {
      if (bracketed.slice(start, i).trim()) out.push({ text: bracketed.slice(start, i), at: start });
      start = i + 1;
    }
  }
  return out;
}

/** An object literal's own `key: value` entries (spreads and shorthand left out). */
export function entries(object: string): Map<string, Segment> {
  const out = new Map<string, Segment>();
  for (const seg of splitTop(object)) {
    const m = /^\s*(?:(["'`])([^"'`]*)\1|([A-Za-z_$][\w$]*))\s*:/.exec(seg.text);
    if (!m) continue;
    out.set(m[2] ?? m[3]!, { text: seg.text.slice(m[0].length), at: seg.at + m[0].length });
  }
  return out;
}

/** The value of an entry as an object literal, when it is one. */
function objectValue(seg: Segment | undefined): string | null {
  if (!seg) return null;
  const i = seg.text.search(/\S/);
  if (i < 0 || seg.text[i] !== "{") return null;
  return balanced(seg.text, i) || null;
}

/** A function reference in a provider declaration: `"fn"` or `{ fn: "fn", args }`. */
function fnOf(seg: Segment | undefined): string | null {
  if (!seg) return null;
  const plain = literal(seg.text);
  if (plain !== null) return plain;
  const obj = objectValue(seg);
  return obj ? literal(entries(obj).get("fn")?.text ?? "") : null;
}

/** The name a call's result is assigned to (`const x = call(`), from the text before the call. */
export function assignedName(blank: string, at: number): string | null {
  const before = blank.slice(Math.max(0, at - 300), at);
  const m = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*(?:await\s+)?$/.exec(before);
  return m ? m[1]! : null;
}

/** Each call of `name(…)` in the file: where it starts and its (last) argument list. Generics and `f()(…)` chains are skipped through. */
export function calls(file: SourceFile, name: string): Array<{ at: number; args: string; argsAt: number; end: number }> {
  const blank = blankStrings(file.code);
  const out: Array<{ at: number; args: string; argsAt: number; end: number }> = [];
  const re = new RegExp(`(?<![\\w$.])${name}\\s*(?:<[^()]*?>)?\\s*\\(`, "g");
  for (const m of blank.matchAll(re)) {
    let open = (m.index ?? 0) + m[0].length - 1;
    let args = balanced(file.code, open);
    if (!args) continue;
    // defineResource<Row>()({ … }): the empty first call, then the real one.
    if (!args.slice(1, -1).trim()) {
      const next = open + args.length;
      const k = blank.slice(next).search(/\S/);
      if (k >= 0 && blank[next + k] === "(") {
        open = next + k;
        args = balanced(file.code, open) || args;
      }
    }
    out.push({ at: m.index ?? 0, args, argsAt: open, end: open + args.length });
  }
  return out;
}

/** The local names a file imports, mapped to the names they're exported as (`import { a as b }` → b → a). */
function importedNames(file: SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of file.code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'][^"']+["']/g)) {
    for (const part of m[1]!.split(",")) {
      const spec = part.trim().replace(/^type\s+/, "");
      if (!spec) continue;
      const [imported, local] = spec.split(/\s+as\s+/).map((x) => x.trim());
      out.set(local ?? imported!, imported!);
    }
  }
  return out;
}

/** A file whose purpose is actions: `actions.ts` (the client layer's), or anything in an `actions/` folder. */
export function isActionModule(file: string): boolean {
  return /(^|\/)actions\.[cm]?[jt]sx?$/.test(file) || /(^|\/)actions\//.test(file);
}

export interface ScannedContract extends InventoryLocation {
  resource: string;
  constName: string | null;
}

export interface ScannedView extends InventoryLocation {
  name: string | null;
  /** The resource, unqualified, when the contract argument resolves to one. */
  resource: string | null;
  /** The contract argument as written. */
  contract: string;
  actions: string[];
  /** The keys its options object sets (`segments`, `filters`, `open`…), in order. */
  keys: string[];
}

export interface ScannedDefaults extends InventoryLocation {
  view: string;
  resource: string | null;
  /** The verbs it leaves on (`create: false` turns one off). */
  verbs: Array<"create" | "update" | "delete">;
}

export interface ScannedAction extends InventoryLocation {
  id: string;
  constName: string | null;
  target: "none" | "one" | "many" | null;
  resource: string | null;
  emits: string[];
  /** Database functions its `run` calls (`.rpc("fn")`). */
  rpcs: string[];
}

export interface ScannedEvent extends InventoryLocation {
  id: string;
  constName: string | null;
  resource: string | null;
}

export interface ScannedProviderResource extends InventoryProviderResource {
  name: string;
}

/** A write by hand outside an action: a table write, a provider write naming a resource, or an rpc. */
export interface HandWrite extends InventoryLocation {
  /** The table, provider resource, or function as written. */
  target: string;
  via: "table" | "provider" | "rpc";
  /** create, update or delete as far as it can tell (`upsert` counts as update); `call` for an rpc of unknown use. */
  verb: "create" | "update" | "delete" | "call";
}

/** Everything the scan read. */
export interface AppScan {
  contracts: ScannedContract[];
  views: ScannedView[];
  defaults: ScannedDefaults[];
  /** Views turned into actions with `actionsOfView(view)`: the view constants named. */
  actionsOfView: Array<InventoryLocation & { view: string }>;
  actions: ScannedAction[];
  events: ScannedEvent[];
  providers: ScannedProviderResource[];
  /** Migration tables by unqualified name. */
  tables: Map<string, InventoryLocation & { schema: string }>;
  /** Functions a migration creates, unqualified; null when there is no migrations folder. */
  migrationFunctions: Set<string> | null;
  /** Database views a migration creates (and doesn't drop later), by unqualified name. */
  migrationViews: Map<string, InventoryLocation & { schema: string }>;
  migrationCount: number;
  /** Function names an `accessRules` spec in a test names. */
  testedFunctions: Set<string>;
  testFileCount: number;
  /** Table writes and rpcs in app code outside actions. */
  writesAround: Array<Omit<InventoryWriteAround, "resource">>;
  /** Provider writes (`provider.create("tasks", …)`) outside actions. */
  providerWrites: HandWrite[];
  fileCount: number;
}

const TARGETS = new Set(["none", "one", "many"]);

/** The migrations' tables (created and not dropped later) and functions. */
function readMigrations(root: string, config: DoctorConfig): Pick<AppScan, "tables" | "migrationFunctions" | "migrationViews" | "migrationCount"> {
  const dir = path.join(root, config.supabase?.migrations ?? DEFAULT_MIGRATIONS);
  const tables = new Map<string, InventoryLocation & { schema: string }>();
  const views = new Map<string, InventoryLocation & { schema: string }>();
  if (!existsSync(dir)) return { tables, migrationFunctions: null, migrationViews: views, migrationCount: 0 };
  const functions = new Set<string>();
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const name = String.raw`((?:"?[\w$]+"?\s*\.\s*)?"?[\w$]+"?)`;
  for (const f of files) {
    const rel = path.relative(root, path.join(dir, f)).split(path.sep).join("/");
    // `--` comments blanked to spaces, line numbers kept.
    const sql = readFileSync(path.join(dir, f), "utf8").replace(/--[^\n]*/g, (c) => " ".repeat(c.length));
    const events: Array<{ at: number; kind: "create" | "drop" | "fn" | "view" | "dropView"; name: string }> = [];
    for (const m of sql.matchAll(new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\s+(?:if\s+not\s+exists\s+)?${name}`, "gi"))) events.push({ at: m.index ?? 0, kind: "view", name: m[1]!.replace(/\s/g, "") });
    // `drop view a, b;` drops each name it lists.
    const list = String.raw`(${name.slice(1, -1)}(?:\s*,\s*${name.slice(1, -1)})*)`;
    const names = (text: string) => text.split(",").map((n) => n.replace(/\s/g, "")).filter(Boolean);
    for (const m of sql.matchAll(new RegExp(String.raw`\bdrop\s+(?:materialized\s+)?view\s+(?:if\s+exists\s+)?${list}`, "gi"))) for (const n of names(m[1]!)) events.push({ at: m.index ?? 0, kind: "dropView", name: n });
    for (const m of sql.matchAll(new RegExp(String.raw`\bcreate\s+(?:(?:global\s+|local\s+)?(?:temp|temporary)\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?${name}`, "gi"))) {
      if (/\b(?:temp|temporary)\b/i.test(m[0])) continue;
      events.push({ at: m.index ?? 0, kind: "create", name: m[1]!.replace(/\s/g, "") });
    }
    for (const m of sql.matchAll(new RegExp(String.raw`\bdrop\s+table\s+(?:if\s+exists\s+)?${list}`, "gi"))) for (const n of names(m[1]!)) events.push({ at: m.index ?? 0, kind: "drop", name: n });
    for (const m of sql.matchAll(new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?function\s+${name}\s*\(`, "gi"))) events.push({ at: m.index ?? 0, kind: "fn", name: m[1]!.replace(/\s/g, "") });
    for (const e of events.sort((a, b) => a.at - b.at)) {
      const clean = e.name.replace(/"/g, "");
      const bare = unqualified(clean);
      if (e.kind === "fn") functions.add(bare);
      else if (e.kind === "drop") tables.delete(bare);
      else if (e.kind === "dropView") views.delete(bare);
      else if (e.kind === "view") views.set(bare, { file: rel, line: lineAt(sql, e.at), schema: clean.includes(".") ? clean.slice(0, clean.lastIndexOf(".")) : "public" });
      else tables.set(bare, { file: rel, line: lineAt(sql, e.at), schema: clean.includes(".") ? clean.slice(0, clean.lastIndexOf(".")) : "public" });
    }
  }
  return { tables, migrationFunctions: functions, migrationViews: views, migrationCount: files.length };
}

/** The function names `accessRules` specs in the app's tests name. */
function readTests(root: string): { tested: Set<string>; count: number } {
  const tested = new Set<string>();
  const files = testFiles(root);
  for (const abs of files) {
    let code: string;
    try {
      code = stripBlockComments(readFileSync(abs, "utf8"), true);
    } catch {
      continue;
    }
    if (!/\b(accessRules|AccessRuleSpec)\b/.test(code)) continue;
    for (const m of code.matchAll(/\bfn\s*:\s*(["'`])([\w.$]+)\1/g)) tested.add(unqualified(m[2]!));
  }
  return { tested, count: files.length };
}

/** The provider resources a `createSupabaseProvider(…)` call declares. */
function providerResources(file: SourceFile, call: { at: number; args: string }): ScannedProviderResource[] {
  const args = splitTop(call.args);
  if (args.length < 2) return [];
  const second = args[1]!.text.trim();
  let options: string | null = null;
  if (second.startsWith("{")) options = balanced(second, 0) || null;
  else if (/^[A-Za-z_$][\w$]*$/.test(second)) options = initializer(file.code, blankStrings(file.code), second)?.text ?? null;
  if (!options) return [];
  const access = objectDeclares(options) ? "declared" : "open";
  const resources = objectValue(entries(options).get("resources"));
  if (!resources) return [];
  const line = lineAt(file.code, call.at);
  const out: ScannedProviderResource[] = [];
  for (const [key, seg] of entries(resources)) {
    const config = objectValue(seg);
    if (!config) continue;
    const e = entries(config);
    const src = e.get("source");
    let source: string | null = null;
    if (src) {
      const plain = literal(src.text);
      const rpc = objectValue(src);
      source = plain ?? (rpc ? (() => {
        const fn = literal(entries(rpc).get("rpc")?.text ?? "");
        return fn ? `rpc:${fn}` : null;
      })() : null);
    }
    const writesObj = objectValue(e.get("writes"));
    const writes: InventoryProviderResource["writes"] = {};
    if (writesObj) {
      const w = entries(writesObj);
      for (const verb of ["create", "update", "delete"] as const) {
        const fn = fnOf(w.get(verb));
        if (fn) writes[verb] = fn;
      }
    }
    const actionsObj = objectValue(e.get("actions"));
    const actions: Record<string, string> = {};
    if (actionsObj) for (const [name, aseg] of entries(actionsObj)) {
      const fn = fnOf(aseg);
      if (fn) actions[name] = fn;
    }
    const tableObj = objectValue(e.get("table"));
    let table: InventoryProviderResource["table"] = null;
    if (tableObj) {
      const t = entries(tableObj);
      const write = t.get("write")?.text.trim() ?? "";
      table = { read: /^true\b/.test(t.get("read")?.text.trim() ?? ""), write: write !== "" && !/^false\b/.test(write), why: literal(t.get("why")?.text ?? "") };
    }
    out.push({ name: unqualified(key), file: file.path, line, access, source, writes, actions, table });
  }
  return out;
}

/** Ranges of `defineAction(…)` calls in a file: code inside one is an action's own. */
function actionRanges(file: SourceFile): Array<[number, number]> {
  return calls(file, "defineAction").map((c) => [c.at, c.end]);
}

/** Read everything the inventory and the recommendation rules need. */
export function scanApp(root: string, files: readonly SourceFile[], config: DoctorConfig): AppScan {
  const scripts = files.filter((f) => SCRIPT_EXTS.has(f.ext));
  const contracts: ScannedContract[] = [];
  const views: ScannedView[] = [];
  const defaults: ScannedDefaults[] = [];
  const ofView: AppScan["actionsOfView"] = [];
  const actions: ScannedAction[] = [];
  const events: ScannedEvent[] = [];
  const providers: ScannedProviderResource[] = [];
  const writesAround: AppScan["writesAround"] = [];
  const providerWrites: HandWrite[] = [];

  // Contracts first: views name them.
  for (const file of scripts) {
    const blank = blankStrings(file.code);
    for (const c of calls(file, "defineResource")) {
      const obj = splitTop(c.args)[0]?.text.trim() ?? "";
      const name = obj.startsWith("{") ? literal(entries(balanced(obj, 0)).get("name")?.text ?? "") : null;
      if (!name) continue;
      contracts.push({ resource: unqualified(name), constName: assignedName(blank, c.at), file: file.path, line: lineAt(file.code, c.at) });
    }
  }
  const contractByConst = new Map(contracts.filter((c) => c.constName).map((c) => [c.constName!, c.resource]));
  const resourceOfContract = (arg: string): string | null => {
    const a = arg.trim();
    const keyed = /\[\s*(["'`])([^"'`]+)\1\s*\]$/.exec(a);
    if (keyed) return unqualified(keyed[2]!);
    const last = a.slice(a.lastIndexOf(".") + 1);
    if (contractByConst.has(last)) return contractByConst.get(last)!;
    if (a.includes(".") && /^[A-Za-z_$][\w$]*$/.test(last)) return unqualified(last);
    return null;
  };

  for (const file of scripts) {
    const blank = blankStrings(file.code);
    const imports = importedNames(file);
    // Views.
    for (const c of calls(file, "defineView")) {
      const [first, second] = splitTop(c.args);
      if (!first) continue;
      const options = second?.text.trim().startsWith("{") ? balanced(second.text.trim(), 0) : "";
      const actionList = options ? entries(options).get("actions") : undefined;
      const names: string[] = [];
      if (actionList) {
        const i = actionList.text.search(/\S/);
        const arr = i >= 0 && actionList.text[i] === "[" ? balanced(actionList.text, i) : "";
        for (const item of arr ? splitTop(arr) : []) {
          const t = item.text.trim();
          if (!t.startsWith("{")) continue;
          const n = literal(entries(balanced(t, 0)).get("name")?.text ?? "");
          if (n) names.push(n);
        }
      }
      views.push({ name: assignedName(blank, c.at), resource: resourceOfContract(first.text), contract: first.text.trim(), actions: names, keys: options ? [...entries(options).keys()] : [], file: file.path, line: lineAt(file.code, c.at) });
    }
    // resourceActions(view, options?) and actionsOfView(view).
    for (const c of calls(file, "resourceActions")) {
      const [first, second] = splitTop(c.args);
      if (!first) continue;
      const opts = second?.text.trim().startsWith("{") ? entries(balanced(second.text.trim(), 0)) : new Map<string, Segment>();
      const verbs = (["create", "update", "delete"] as const).filter((v) => !/^\s*false\b/.test(opts.get(v)?.text ?? ""));
      const local = first.text.trim();
      defaults.push({ view: imports.get(local) ?? local, resource: null, verbs, file: file.path, line: lineAt(file.code, c.at) });
    }
    for (const c of calls(file, "actionsOfView")) {
      const first = splitTop(c.args)[0];
      if (!first) continue;
      const local = first.text.trim();
      ofView.push({ view: imports.get(local) ?? local, file: file.path, line: lineAt(file.code, c.at) });
    }
    // Actions and events.
    for (const c of calls(file, "defineAction")) {
      const obj = splitTop(c.args)[0]?.text.trim() ?? "";
      if (!obj.startsWith("{")) continue;
      const body = balanced(obj, 0);
      const e = entries(body);
      const constName = assignedName(blank, c.at);
      const id = literal(e.get("id")?.text ?? "") ?? `?${constName ?? "action"}`;
      const target = literal(e.get("target")?.text ?? "");
      const resource = literal(e.get("resource")?.text ?? "");
      const emitsSeg = e.get("emits");
      const emits: string[] = [];
      if (emitsSeg) {
        const i = emitsSeg.text.search(/\S/);
        const arr = i >= 0 && emitsSeg.text[i] === "[" ? balanced(emitsSeg.text, i) : "";
        for (const item of arr ? splitTop(arr) : []) emits.push(item.text.trim());
      }
      const rpcs = [...new Set([...body.matchAll(/\.rpc\(\s*(["'`])([\w.$]+)\1/g)].map((m) => unqualified(m[2]!)))];
      actions.push({ id, constName, target: target && TARGETS.has(target) ? (target as ScannedAction["target"]) : null, resource: resource ? unqualified(resource) : null, emits, rpcs, file: file.path, line: lineAt(file.code, c.at) });
    }
    for (const c of calls(file, "defineEvent")) {
      const obj = splitTop(c.args)[0]?.text.trim() ?? "";
      if (!obj.startsWith("{")) continue;
      const e = entries(balanced(obj, 0));
      const id = literal(e.get("id")?.text ?? "");
      if (!id) continue;
      const resource = literal(e.get("resource")?.text ?? "");
      events.push({ id, constName: assignedName(blank, c.at), resource: resource ? unqualified(resource) : null, file: file.path, line: lineAt(file.code, c.at) });
    }
    // The provider.
    for (const c of calls(file, "createSupabaseProvider")) providers.push(...providerResources(file, c));

    // Writes past the declared path: outside supabase/ (the database's own code) and outside actions.
    if (file.path.startsWith("supabase/") || file.path.includes("/supabase/functions/")) continue;
    const inAction = isActionModule(file.path);
    const ranges = inAction ? [] : actionRanges(file);
    const outside = (at: number) => !inAction && !ranges.some(([a, b]) => at >= a && at < b);
    for (const m of file.code.matchAll(TABLE_WRITE)) {
      const at = m.index ?? 0;
      if (blank[at] !== "." || !outside(at)) continue;
      if (STORAGE_BEFORE.test(blank.slice(Math.max(0, at - 40), at))) continue;
      writesAround.push({ kind: "table-write", target: m[2]!, verb: m[3] as InventoryWriteAround["verb"], file: file.path, line: lineAt(file.code, at) });
    }
    for (const m of file.code.matchAll(/\.rpc\(\s*(["'`])([\w.$]+)\1/g)) {
      const at = m.index ?? 0;
      if (blank[at] !== "." || !outside(at)) continue;
      writesAround.push({ kind: "rpc", target: m[2]!, verb: "call", file: file.path, line: lineAt(file.code, at) });
    }
    // A provider's write names its resource first: `provider.update("tasks", …)` (a receiver named for a provider, so `hash.update("…")` isn't one).
    for (const m of file.code.matchAll(/([A-Za-z_$][\w$]*)\s*\??\.\s*(create|update|deleteOne|deleteMany|updateMany)\(\s*(["'`])([\w.$]+)\3/g)) {
      const at = m.index ?? 0;
      if (blank[at] !== m[1]![0] || !/provider/i.test(m[1]!) || !outside(at)) continue;
      const verb = m[2]!.startsWith("delete") ? "delete" : m[2]!.startsWith("update") ? "update" : "create";
      providerWrites.push({ target: unqualified(m[4]!), via: "provider", verb, file: file.path, line: lineAt(file.code, at) });
    }
  }

  // A view's resource for resourceActions/actionsOfView: by the view's constant.
  const viewResource = new Map(views.filter((v) => v.name).map((v) => [v.name!, v.resource]));
  for (const d of defaults) d.resource = viewResource.get(d.view) ?? null;

  const migrations = readMigrations(root, config);
  const tests = readTests(root);
  return {
    contracts,
    views,
    defaults,
    actionsOfView: ofView,
    actions,
    events,
    providers,
    ...migrations,
    testedFunctions: tests.tested,
    testFileCount: tests.count,
    writesAround,
    providerWrites,
    fileCount: files.length,
  };
}

/** The provider's declared functions, as `declaredFunctions` (genesis-core/testing) reads them from the options. */
export function declaredFunctionsOf(providers: readonly ScannedProviderResource[]): Array<{ resource: string; use: InventoryFunctionUse; fn: string }> {
  const out: Array<{ resource: string; use: InventoryFunctionUse; fn: string }> = [];
  for (const p of providers) {
    for (const use of ["create", "update", "delete"] as const) if (p.writes[use]) out.push({ resource: p.name, use, fn: p.writes[use]! });
    for (const [name, fn] of Object.entries(p.actions)) out.push({ resource: p.name, use: `action:${name}`, fn });
    if (p.source?.startsWith("rpc:")) out.push({ resource: p.name, use: "source", fn: p.source.slice(4) });
  }
  return out;
}

/**
 * Hand-written writes by resource: table writes, rpcs to a function the provider declares for a
 * write, and provider writes naming the resource, all outside actions.
 */
export function handWrites(scan: AppScan): Map<string, HandWrite[]> {
  const byFn = new Map(declaredFunctionsOf(scan.providers).map((d) => [unqualified(d.fn), d]));
  const out = new Map<string, HandWrite[]>();
  const add = (resource: string, w: HandWrite) => {
    const list = out.get(resource) ?? [];
    list.push(w);
    out.set(resource, list);
  };
  for (const w of scan.writesAround) {
    if (w.kind === "table-write") {
      const verb = w.verb === "insert" ? "create" : w.verb === "delete" ? "delete" : "update";
      add(unqualified(w.target), { target: w.target, via: "table", verb, file: w.file, line: w.line });
    } else {
      const d = byFn.get(unqualified(w.target));
      if (!d || d.use === "source") continue;
      add(d.resource, { target: w.target, via: "rpc", verb: d.use === "create" || d.use === "update" || d.use === "delete" ? d.use : "update", file: w.file, line: w.line });
    }
  }
  for (const w of scan.providerWrites) add(w.target, w);
  return out;
}
