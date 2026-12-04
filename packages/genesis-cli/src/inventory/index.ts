/**
 * `genesis inventory` (ADR 0030, point 7): the app's own map of what it writes and how, generated
 * from its code with no registry file. For every resource (a migration's table, a contract, a view,
 * a provider resource) and every action (`defineAction`, the defaults `resourceActions` gives a
 * view, a view's named actions), a status: declared, written around, without an access-rule test,
 * or (with `--check`) not served.
 *
 * A report, not a gate: it never fails for what it finds. The setup wizard renders it as a tab, the
 * MCP server serves it as the `inventory` tool, and the doctor's recommendation rules read the same
 * scan (doctor/recommend.ts).
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { loadConfig } from "../doctor/config.js";
import { scanFiles } from "../doctor/scan.js";
import type { DoctorConfig, SourceFile } from "../doctor/types.js";
import { declaredFunctionsOf, scanApp, unqualified, type AppScan } from "./scan.js";
import {
  INVENTORY_SCHEMA,
  INVENTORY_STATUSES,
  type Inventory,
  type InventoryAction,
  type InventoryFunction,
  type InventoryResource,
  type InventoryStatus,
  type ResourceOrigin,
} from "./types.js";

export * from "./types.js";
export { scanApp, handWrites, declaredFunctionsOf, isActionModule, unqualified, type AppScan, type HandWrite } from "./scan.js";

export interface BuildInventoryOptions {
  /** The doctor config to scan with (its `src`, `ignore`, `supabase.migrations`). Default: the app's, or the defaults when it has none. */
  config?: DoctorConfig;
  /** Explicit config file, as `genesis doctor -c`. */
  configPath?: string;
  /** Files already scanned (the doctor's), instead of scanning again. */
  files?: readonly SourceFile[];
}

/** The statuses in order, worst first, and the worst one. */
function rank(set: ReadonlySet<InventoryStatus>): { status: InventoryStatus; statuses: InventoryStatus[] } {
  const statuses = INVENTORY_STATUSES.filter((s) => set.has(s));
  return { status: statuses[0] ?? "undeclared", statuses: statuses.length ? statuses : ["undeclared"] };
}

function counts(items: ReadonlyArray<{ status: InventoryStatus }>): Record<InventoryStatus, number> {
  const out = Object.fromEntries(INVENTORY_STATUSES.map((s) => [s, 0])) as Record<InventoryStatus, number>;
  for (const i of items) out[i.status]++;
  return out;
}

function readConfig(root: string, options: BuildInventoryOptions): DoctorConfig {
  if (options.config) return options.config;
  try {
    return loadConfig(root, options.configPath).config;
  } catch {
    // A config the doctor can't read is the doctor's to report; the inventory scans with the defaults.
    return {};
  }
}

function appName(root: string): string | null {
  try {
    return (JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { name?: string }).name ?? null;
  } catch {
    return null;
  }
}

/** The inventory from a scan already made. Pure: no file is read. */
export function inventoryFromScan(scan: AppScan, app: string | null = null): Inventory {
  const tested = scan.testedFunctions;
  const declared = declaredFunctionsOf(scan.providers);
  const providerByName = new Map(scan.providers.map((p) => [p.name, p]));
  const fnResource = new Map(declared.map((d) => [unqualified(d.fn), d.resource]));

  // Write-arounds, each with its resource.
  const writesAround = scan.writesAround.map((w) => ({ ...w, resource: w.kind === "table-write" ? unqualified(w.target) : (fnResource.get(unqualified(w.target)) ?? null) }));
  const aroundResources = new Set(writesAround.filter((w) => w.resource).map((w) => w.resource!));
  const aroundFunctions = new Set(writesAround.filter((w) => w.kind === "rpc").map((w) => unqualified(w.target)));

  // Actions.
  const actions: InventoryAction[] = [];
  const eventIds = new Map(scan.events.filter((e) => e.constName).map((e) => [e.constName!, e.id]));
  for (const a of scan.actions) {
    const set = new Set<InventoryStatus>(["declared"]);
    if (a.rpcs.some((f) => !tested.has(f))) set.add("no-access-rule-test");
    actions.push({
      id: a.id,
      kind: "defined",
      resource: a.resource,
      target: a.target,
      executor: { kind: "run", functions: a.rpcs },
      emits: a.emits.map((e) => eventIds.get(e) ?? e.replace(/^["'`]|["'`]$/g, "")),
      file: a.file,
      line: a.line,
      ...rank(set),
    });
  }
  const own = new Set(actions.map((a) => a.id));
  const withFunctions = (fn: string | undefined): InventoryAction["executor"] => ({ kind: "provider", functions: fn ? [fn] : [] });
  const statusOf = (fns: readonly string[]) => rank(new Set<InventoryStatus>(["declared", ...(fns.some((f) => !tested.has(unqualified(f))) ? (["no-access-rule-test"] as const) : [])]));
  for (const d of scan.defaults) {
    if (!d.resource) continue;
    const p = providerByName.get(d.resource);
    for (const verb of d.verbs) {
      const id = `${idPrefix(d.resource)}.${verb}`;
      // An own defineAction with the same id replaces the default (withActions).
      if (own.has(id)) continue;
      const executor = withFunctions(p?.writes[verb]);
      actions.push({ id, kind: "default", resource: d.resource, target: verb === "create" ? "none" : "one", executor, emits: [], file: d.file, line: d.line, ...statusOf(executor.functions) });
    }
  }
  for (const v of scan.views) {
    if (!v.resource) continue;
    const p = providerByName.get(v.resource);
    for (const name of v.actions) {
      const id = `${idPrefix(v.resource)}.${idSegment(name)}`;
      if (own.has(id) || actions.some((a) => a.id === id)) continue;
      const executor = withFunctions(p?.actions[name]);
      actions.push({ id, kind: "view", resource: v.resource, target: "one", executor, emits: [], file: v.file, line: v.line, ...statusOf(executor.functions) });
    }
  }

  // Functions the provider declares.
  const functions: InventoryFunction[] = declared.map((d) => {
    const bare = unqualified(d.fn);
    const set = new Set<InventoryStatus>(["declared"]);
    if (!tested.has(bare)) set.add("no-access-rule-test");
    if (aroundFunctions.has(bare)) set.add("written-around");
    return { name: d.fn, resource: d.resource, use: d.use, accessRuleTest: tested.has(bare), inMigrations: scan.migrationFunctions ? scan.migrationFunctions.has(bare) : null, ...rank(set) };
  });

  // Resources: every name any source gives.
  const names = new Map<string, Set<ResourceOrigin>>();
  const origin = (name: string | null, o: ResourceOrigin) => {
    if (!name) return;
    const set = names.get(name) ?? new Set<ResourceOrigin>();
    set.add(o);
    names.set(name, set);
  };
  for (const t of scan.tables.keys()) origin(t, "migration");
  for (const c of scan.contracts) origin(c.resource, "contract");
  for (const v of scan.views) origin(v.resource, "view");
  for (const p of scan.providers) origin(p.name, "provider");
  for (const a of actions) origin(a.resource, "action");
  for (const w of writesAround) origin(w.resource, "write");

  const resources: InventoryResource[] = [...names.keys()].sort().map((name) => {
    const table = scan.tables.get(name);
    const contract = scan.contracts.find((c) => c.resource === name);
    const p = providerByName.get(name) ?? null;
    const own = actions.filter((a) => a.resource === name);
    const set = new Set<InventoryStatus>();
    if (aroundResources.has(name)) set.add("written-around");
    const providerWrites = p ? Object.keys(p.writes).length > 0 || Object.keys(p.actions).length > 0 || p.table?.write === true : false;
    if (providerWrites || own.length) set.add("declared");
    if (functions.some((f) => f.resource === name && !f.accessRuleTest)) set.add("no-access-rule-test");
    return {
      name,
      schema: table?.schema ?? null,
      origins: [...names.get(name)!].sort(),
      table: table ? { file: table.file, line: table.line } : null,
      contract: contract ? { file: contract.file, line: contract.line } : null,
      views: scan.views.filter((v) => v.resource === name).map((v) => ({ name: v.name, actions: v.actions, file: v.file, line: v.line })),
      provider: p ? { file: p.file, line: p.line, access: p.access, source: p.source, writes: p.writes, actions: p.actions, table: p.table } : null,
      actions: own.map((a) => a.id),
      defaults: scan.defaults.some((d) => d.resource === name),
      ...rank(set),
    };
  });

  const notes: string[] = [];
  const unresolved = scan.views.filter((v) => !v.resource);
  if (unresolved.length) notes.push(`${unresolved.length} view(s) whose contract couldn't be traced to a resource: ${unresolved.map((v) => `${v.file}:${v.line} (${v.contract})`).join(", ")}`);
  const unresolvedDefaults = scan.defaults.filter((d) => !d.resource);
  if (unresolvedDefaults.length) notes.push(`${unresolvedDefaults.length} resourceActions call(s) whose view couldn't be traced: ${unresolvedDefaults.map((d) => `${d.file}:${d.line} (${d.view})`).join(", ")}`);

  return {
    schema: INVENTORY_SCHEMA,
    app,
    served: "unchecked",
    scanned: { files: scan.fileCount, migrations: scan.migrationCount, testFiles: scan.testFileCount },
    resources,
    actions: actions.sort((a, b) => a.id.localeCompare(b.id)),
    functions: functions.sort((a, b) => a.name.localeCompare(b.name) || a.resource.localeCompare(b.resource)),
    writesAround: writesAround.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
    events: scan.events.map((e) => ({ id: e.id, resource: e.resource, file: e.file, line: e.line })),
    summary: { resources: counts(resources), actions: counts(actions), functions: counts(functions), writesAround: writesAround.length },
    notes,
  };
}

/**
 * The inventory of the app at `root`: its files (the doctor's scan, with the app's doctor config),
 * its migrations and its tests. Reads files, writes nothing, never throws for what it finds.
 */
export function buildInventory(root: string, options: BuildInventoryOptions = {}): Inventory {
  const abs = path.resolve(root);
  const config = readConfig(abs, options);
  const files = options.files ?? scanFiles(abs, config);
  return inventoryFromScan(scanApp(abs, files, config), appName(abs));
}

/** A provider whose `describe()` answers for a resource (genesis-core's `DataProvider.describe`). */
export interface DescribingProvider {
  describe?(resource: string): Promise<unknown>;
}

/**
 * `--check`: asks the provider's `describe()` for each resource the provider declares (and each
 * resource an action names). A refusal marks the resource, its actions and its functions
 * `not-served`. Without `describe`, the inventory comes back unchanged with a note.
 */
export async function checkServed(inventory: Inventory, provider: DescribingProvider | null | undefined): Promise<Inventory> {
  if (!provider || typeof provider.describe !== "function") {
    return { ...inventory, notes: [...inventory.notes, "--check: no provider with describe() to ask, so nothing is marked not-served"] };
  }
  const asked = inventory.resources.filter((r) => r.provider || r.actions.length);
  const refused = new Map<string, string>();
  for (const r of asked) {
    try {
      await provider.describe(r.name);
    } catch (err) {
      refused.set(r.name, (err as Error)?.message ?? String(err));
    }
  }
  const mark = <T extends { status: InventoryStatus; statuses: InventoryStatus[] }>(item: T, on: boolean): T => (on ? { ...item, ...rank(new Set([...item.statuses.filter((s) => s !== "undeclared"), "not-served"])) } : item);
  const resources = inventory.resources.map((r) => mark(r, refused.has(r.name)));
  const actions = inventory.actions.map((a) => mark(a, a.resource !== null && refused.has(a.resource)));
  const functions = inventory.functions.map((f) => mark(f, refused.has(f.resource)));
  return {
    ...inventory,
    served: "checked",
    resources,
    actions,
    functions,
    summary: { ...inventory.summary, resources: counts(resources), actions: counts(actions), functions: counts(functions) },
    notes: [...inventory.notes, ...[...refused].map(([name, why]) => `--check: describe("${name}") refused: ${why}`)],
  };
}

/** An action id's first part for a resource, as genesis-core's `resourceActions` makes it. */
function idPrefix(resource: string): string {
  return idSegment(unqualified(resource), "resource");
}

/** A name as a camelCase id segment, as genesis-core's `actionsOfView` makes it. */
function idSegment(name: string, lead = "action"): string {
  if (/^[a-z][a-zA-Z0-9_-]*$/.test(name)) return name;
  const lowered = name.charAt(0).toLowerCase() + name.slice(1);
  if (/^[a-z][a-zA-Z0-9_-]*$/.test(lowered)) return lowered;
  if (/^[a-zA-Z0-9_-]+$/.test(name)) return `${lead}${name}`;
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return `${lead}${[...name.trim()].map((c) => `U${c.codePointAt(0)!.toString(16)}`).join("_")}`;
  const joined = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join("");
  return /^[a-z]/.test(joined) ? joined : `${lead}${joined}`;
}

const at = (l: { file: string; line: number } | null) => (l ? `${l.file}${l.line ? `:${l.line}` : ""}` : "");
/** A Markdown table cell: backslashes first, then pipes, so neither can end the cell early. */
const cell = (s: string) => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

/** The Markdown report (`genesis inventory`, the default). */
export function formatInventory(inv: Inventory): string {
  const tally = (c: Record<InventoryStatus, number>) => INVENTORY_STATUSES.filter((s) => c[s]).map((s) => `${c[s]} ${s}`).join(", ") || "none";
  const lines = [
    `# Inventory${inv.app ? `: ${inv.app}` : ""}`,
    "",
    `Generated from the code (${inv.scanned.files} files, ${inv.scanned.migrations} migrations, ${inv.scanned.testFiles} test files); no registry. A report, not a gate.` +
      (inv.served === "unchecked" ? " Served: unchecked (run with --check and a provider to ask describe())." : " Served: checked with describe()."),
    "",
    `- Resources (${inv.resources.length}): ${tally(inv.summary.resources)}`,
    `- Actions (${inv.actions.length}): ${tally(inv.summary.actions)}`,
    `- Declared functions (${inv.functions.length}): ${tally(inv.summary.functions)}`,
    `- Written around: ${inv.summary.writesAround}`,
    "",
    "## Resources",
    "",
    "| resource | status | from | views | provider | actions |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of inv.resources) {
    const provider = r.provider ? [r.provider.access, r.provider.source ? `read ${r.provider.source}` : "", Object.keys(r.provider.writes).length ? `writes ${Object.values(r.provider.writes).join(", ")}` : "", r.provider.table?.write ? "table write" : ""].filter(Boolean).join("; ") : "";
    lines.push(`| ${cell(r.schema && r.schema !== "public" ? `${r.schema}.${r.name}` : r.name)} | ${r.statuses.join(", ")} | ${r.origins.join(", ")} | ${r.views.map((v) => v.name ?? "?").join(", ")} | ${cell(provider)} | ${r.actions.length}${r.defaults ? " (defaults)" : ""} |`);
  }
  lines.push("", "## Actions", "");
  if (inv.actions.length) {
    lines.push("| action | kind | status | target | runs | where |", "| --- | --- | --- | --- | --- | --- |");
    for (const a of inv.actions) lines.push(`| \`${a.id}\` | ${a.kind} | ${a.statuses.join(", ")} | ${a.target ?? ""} | ${a.executor.kind}${a.executor.functions.length ? `: ${a.executor.functions.join(", ")}` : ""} | ${at(a)} |`);
  } else lines.push("None.");
  lines.push("", "## Declared functions", "");
  if (inv.functions.length) {
    lines.push("| function | resource | use | status | access-rule test | in migrations |", "| --- | --- | --- | --- | --- | --- |");
    for (const f of inv.functions) lines.push(`| \`${f.name}\` | ${f.resource} | ${f.use} | ${f.statuses.join(", ")} | ${f.accessRuleTest ? "yes" : "no"} | ${f.inMigrations === null ? "unknown" : f.inMigrations ? "yes" : "no"} |`);
  } else lines.push("None.");
  lines.push("", "## Written around", "");
  if (inv.writesAround.length) {
    lines.push("| where | kind | target | verb | resource |", "| --- | --- | --- | --- | --- |");
    for (const w of inv.writesAround) lines.push(`| ${at(w)} | ${w.kind} | \`${w.target}\` | ${w.verb} | ${w.resource ?? ""} |`);
  } else lines.push("None.");
  if (inv.events.length) {
    lines.push("", "## Events", "");
    for (const e of inv.events) lines.push(`- \`${e.id}\`${e.resource ? ` (${e.resource})` : ""}: ${at(e)}`);
  }
  if (inv.notes.length) {
    lines.push("", "## Notes", "");
    for (const n of inv.notes) lines.push(`- ${n}`);
  }
  return `${lines.join("\n")}\n`;
}
