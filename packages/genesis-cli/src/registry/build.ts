/**
 * `genesis registry build`: run the collectors over one scan of the app, link what they found into
 * nodes and edges, and write the registry as JSON. A build output, like a compiler's: generated
 * from the code each time, never kept by hand, never committed.
 *
 * It never fails. A collector that throws becomes a `collector-failed` note; past the time budget
 * the collectors left are skipped with a `time-budget` note; and when the whole build throws, the
 * last good registry is kept (or an empty one written) with a note. The command exits 0.
 *
 * The budget in process: an async collector is stopped at it, and one past it isn't started. A
 * collector's synchronous work can't be interrupted, so one that runs past the budget finishes and
 * is noted. Where a hang matters (vite dev, builds, `genesis upgrade`), the engine runs in a child
 * process that is killed past the budget (`spawnRegistryBuild`, registry-autorun.ts).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { toSiteManifest, writeSiteManifest } from "./site.js";
import * as path from "node:path";
import { loadConfig } from "../doctor/config.js";
import { discoverPackages } from "../doctor/package-rules.js";
import { scanFiles } from "../doctor/scan.js";
import type { DoctorConfig } from "../doctor/types.js";
import { inventoryFromScan } from "../inventory/index.js";
import { scanApp } from "../inventory/scan.js";
import type { Inventory } from "../inventory/types.js";
import type { Collector, CollectContext, CollectOutput } from "./collector.js";
import { componentsCollector } from "./collectors/components.js";
import { featuresCollector } from "./collectors/features.js";
import { inventoryCollector } from "./collectors/inventory.js";
import { SCREEN_COLLECTORS } from "./collectors/screens.js";
import { settingsCollector } from "./collectors/settings.js";
import { loadExtensionCollectors } from "./extension.js";
import { nestedApps } from "./apps.js";
import { DEFAULT_BUDGET_MS, DEFAULT_REGISTRY_OUT, registryPath } from "./path.js";
import { REGISTRY_SCHEMA, type NodeId, type NodeTypeInfo, type Registry, type RegistryEdge, type RegistryNode, type RegistryNote } from "./types.js";

/** Genesis's own collectors, in order: later ones see earlier nodes. */
export const CORE_COLLECTORS: readonly Collector[] = [inventoryCollector, featuresCollector, settingsCollector, componentsCollector, ...SCREEN_COLLECTORS];

export { DEFAULT_REGISTRY_OUT, DEFAULT_BUDGET_MS, registryPath };

export interface BuildRegistryOptions {
  /** The doctor config to scan with. Default: the app's. */
  config?: DoctorConfig;
  /** Explicit config file, as `genesis doctor -c`. */
  configPath?: string;
  /** The time budget, in milliseconds. */
  budgetMs?: number;
  /**
   * The collectors to run. Default: {@link CORE_COLLECTORS}, then the installed packages'
   * (`genesis.registry.plugin`) and the app's (genesis.config.json `registry.plugins`).
   */
  collectors?: readonly Collector[];
  /** The last registry: the nodes a collector that fails this time had in it are carried in. */
  last?: Registry;
}

/** One build: the registry, and the inventory read from the same scan (`genesis inventory` prints it). */
export interface RegistryBuild {
  registry: Registry;
  inventory: Inventory;
}

function readConfig(root: string, options: BuildRegistryOptions): DoctorConfig {
  if (options.config) return options.config;
  try {
    return loadConfig(root, options.configPath).config;
  } catch {
    // A config the doctor can't read is the doctor's to report; the build scans with the defaults.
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

/** An empty registry, for an app the build couldn't read at all. */
export function emptyRegistry(app: string | null, notes: RegistryNote[] = []): Registry {
  return { schema: REGISTRY_SCHEMA, app, inputs: { hash: "", files: 0 }, types: {}, nodes: [], edges: [], notes };
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Fill what `into` lacks from `from`; `data` keys too. The first value found wins. */
function merge(into: RegistryNode, from: Partial<RegistryNode>): void {
  for (const k of ["title", "purpose", "options", "variant", "at"] as const) {
    if (into[k] === undefined && from[k] !== undefined) (into as unknown as Record<string, unknown>)[k] = from[k];
  }
  for (const [k, v] of Object.entries(from.data ?? {})) if (!(k in into.data)) into.data[k] = v;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | "timeout"> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), Math.max(0, ms));
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Into this build, before it links: the nodes each collector that failed or ran out of time had in
 * `last` (from its last good build, or carried from it), their edges whose target is there, and a
 * note per collector naming what was carried. Linked after, other collectors' edges into them hold.
 */
function carryForward(last: Registry, notes: RegistryNote[], nodes: Map<NodeId, RegistryNode>, owner: Map<NodeId, string>, types: Record<string, NodeTypeInfo>, edges: RegistryEdge[]): void {
  const failed = new Map<string, RegistryNote["code"]>();
  for (const n of notes) if (n.code === "collector-failed" || n.code === "time-budget") failed.set(n.by, n.code);
  const carried = last.nodes.filter((n) => n.by !== undefined && failed.has(n.by) && !nodes.has(n.id));
  for (const n of carried) {
    nodes.set(n.id, n);
    owner.set(n.id, n.by!);
    if (!types[n.type] && last.types[n.type]) types[n.type] = last.types[n.type]!;
  }
  const from = new Set(carried.map((n) => n.id));
  for (const e of last.edges) if (from.has(e.from) && nodes.has(e.to)) edges.push(e);
  for (const [by, code] of failed) {
    const count = carried.filter((n) => n.by === by).length;
    if (count) notes.push({ by, code, message: `${count} of its nodes are from the last good build` });
  }
}

/**
 * Build the registry of the app at `root`. Reads files, writes nothing. A collector's failure is a
 * note; this throws only when the app's files can't be scanned at all.
 */
export async function buildRegistry(root: string, options: BuildRegistryOptions = {}): Promise<RegistryBuild> {
  const abs = path.resolve(root);
  const started = Date.now();
  const budget = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const config = readConfig(abs, options);
  const rootFiles = scanFiles(abs, config);
  const scan = scanApp(abs, rootFiles, config);
  const app = appName(abs);
  const inventory = inventoryFromScan(scan, app);
  let packages: CollectContext["packages"] = [];
  const notes: RegistryNote[] = [];
  try {
    packages = discoverPackages(abs);
  } catch (err) {
    notes.push({ by: "packages", code: "unreadable", message: `the installed Genesis packages couldn't be read: ${(err as Error).message}` });
  }
  // A nested app (apps/<name> with its own package.json) is read with its own config and packages,
  // its files named from the root. The inventory stays the root app's.
  const files = [...rootFiles];
  const nestedFiles: typeof rootFiles = [];
  const seenFiles = new Set(rootFiles.map((f) => f.path));
  for (const nested of nestedApps(abs)) {
    const dir = path.join(abs, nested);
    try {
      for (const f of scanFiles(dir, readConfig(dir, {}))) {
        const rel = path.relative(abs, f.absolutePath).split(path.sep).join("/");
        if (rel.startsWith("../") || seenFiles.has(rel)) continue;
        seenFiles.add(rel);
        files.push({ ...f, path: rel });
        nestedFiles.push({ ...f, path: rel });
      }
      // A package the root app also has keeps the root's copy: a component's id names its package.
      const have = new Set(packages.map((p) => p.name));
      const more = discoverPackages(dir).filter((p) => !have.has(p.name));
      if (more.length) packages = [...packages, ...more].sort((a, b) => cmp(a.name, b.name));
    } catch (err) {
      notes.push({ by: "packages", code: "unreadable", message: `${nested} couldn't be read: ${(err as Error).message}` });
    }
  }

  const collectors = options.collectors ?? [...CORE_COLLECTORS, ...(await loadExtensionCollectors(abs, packages, notes))];

  const nodes = new Map<NodeId, RegistryNode>();
  const owner = new Map<NodeId, string>();
  const types: Record<string, NodeTypeInfo> = {};
  const edges: RegistryEdge[] = [];
  // The collectors read the nested apps' declarations too (their views, actions, events): scanned
  // the same way, added to the root app's scan. The inventory above stays the root app's.
  let appScan = scan;
  if (nestedFiles.length) {
    try {
      const more = scanApp(abs, nestedFiles, config);
      appScan = {
        ...scan,
        contracts: [...scan.contracts, ...more.contracts],
        views: [...scan.views, ...more.views],
        defaults: [...scan.defaults, ...more.defaults],
        actionsOfView: [...scan.actionsOfView, ...more.actionsOfView],
        actions: [...scan.actions, ...more.actions],
        events: [...scan.events, ...more.events],
      };
    } catch (err) {
      notes.push({ by: "packages", code: "unreadable", message: `the nested apps' declarations couldn't be read: ${(err as Error).message}` });
    }
  }
  const ctx: CollectContext = { root: abs, config, files, scan: appScan, inventory, packages, nodes };

  for (const collector of collectors) {
    const left = budget - (Date.now() - started);
    if (left <= 0) {
      notes.push({ by: collector.name, code: "time-budget", message: `skipped: the build used its ${budget} ms budget before this collector ran` });
      continue;
    }
    const mine: RegistryNote[] = [];
    // Closed once the collector settles or runs out of time: what it hands back later is dropped,
    // so the registry returned never changes after the build.
    let open = true;
    const out: CollectOutput = {
      type(type, info) {
        if (open && !types[type]) types[type] = info;
      },
      node(n) {
        if (!open) return n.id;
        const node: RegistryNode = { ...n, layer: n.layer ?? collector.layer, by: collector.name, data: { ...n.data } };
        const had = nodes.get(n.id);
        if (had) {
          if (owner.get(n.id) === collector.name) merge(had, node);
          else mine.push({ code: "duplicate-id", message: `${n.id} was already found by ${owner.get(n.id)}; this one is left out`, node: n.id, by: collector.name });
          return n.id;
        }
        nodes.set(n.id, node);
        owner.set(n.id, collector.name);
        return n.id;
      },
      edge(from, type, to, confidence, via) {
        if (open) edges.push({ from, to, type, confidence, via });
      },
      note(n) {
        if (open) mine.push({ ...n, by: collector.name });
      },
    };
    try {
      const result = await withTimeout(Promise.resolve().then(() => collector.collect(ctx, out)), left);
      open = false;
      if (result === "timeout") mine.push({ by: collector.name, code: "time-budget", message: `stopped at the ${budget} ms budget; what it found by then is kept` });
      // Synchronous work can't be interrupted in process: the budget is checked between
      // collectors, and one that ran past it is said so. (Dev and builds run the engine in a child
      // process that is killed past the budget: registry-autorun.ts.)
      else if (Date.now() - started > budget) mine.push({ by: collector.name, code: "time-budget", message: `ran past the ${budget} ms budget (${Date.now() - started} ms in all); what it found is kept` });
    } catch (err) {
      open = false;
      mine.push({ by: collector.name, code: "collector-failed", message: err instanceof Error ? err.message : String(err) });
    }
    notes.push(...mine.map((m) => ({ ...m, by: collector.name })));
  }

  if (options.last) carryForward(options.last, notes, nodes, owner, types, edges);

  // Link: an edge to a node no collector found is a note, not an edge.
  const seen = new Set<string>();
  const linked: RegistryEdge[] = [];
  for (const e of edges) {
    const key = `${e.from}\n${e.type}\n${e.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!nodes.has(e.from) || !nodes.has(e.to)) {
      const missing = nodes.has(e.from) ? e.to : e.from;
      notes.push({ by: owner.get(e.from) ?? owner.get(e.to) ?? "link", code: "unresolved-ref", message: `${e.from} ${e.type} ${e.to}: nothing found ${missing}`, node: nodes.has(e.from) ? e.from : e.to, ...("file" in e.via ? { at: e.via } : {}) });
      continue;
    }
    linked.push(e);
  }
  linked.sort((a, b) => cmp(a.from, b.from) || cmp(a.type, b.type) || cmp(a.to, b.to));

  const hash = createHash("sha256");
  for (const f of [...files].sort((a, b) => cmp(a.path, b.path))) hash.update(`${f.path}\0${f.text}\0`);
  for (const p of packages) hash.update(`${p.name}@${p.version}\0`);
  for (const [name, t] of [...scan.tables].sort(([a], [b]) => cmp(a, b))) hash.update(`${t.schema}.${name}@${t.file}\0`);

  const sortedTypes = Object.fromEntries(Object.keys(types).sort().filter((t) => [...nodes.values()].some((n) => n.type === t)).map((t) => [t, types[t]!]));
  return {
    registry: {
      schema: REGISTRY_SCHEMA,
      app,
      inputs: { hash: hash.digest("hex"), files: files.length },
      types: sortedTypes,
      nodes: [...nodes.values()].sort(byId),
      edges: linked,
      notes,
    },
    inventory,
  };
}

/** The registry as written: two-space JSON and a final newline, so the same app gives the same bytes. */
export function serializeRegistry(registry: Registry): string {
  return `${JSON.stringify(registry, null, 2)}\n`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Whether a parsed file is a registry its readers can use: this schema, and the nodes, edges and
 * notes they read, each of the shape they dereference.
 */
export function isRegistry(value: unknown): value is Registry {
  if (!isObject(value) || value.schema !== REGISTRY_SCHEMA) return false;
  const { nodes, edges, notes, types } = value;
  if (!Array.isArray(nodes) || !Array.isArray(edges) || !Array.isArray(notes) || !isObject(types)) return false;
  return (
    nodes.every((n) => isObject(n) && typeof n.id === "string" && typeof n.type === "string" && typeof n.name === "string" && (n.options === undefined || Array.isArray(n.options))) &&
    edges.every((e) => isObject(e) && typeof e.from === "string" && typeof e.to === "string" && typeof e.type === "string" && isObject(e.via)) &&
    notes.every((n) => isObject(n) && typeof n.by === "string" && typeof n.code === "string")
  );
}

/**
 * Whether every collector ran to the end: no `collector-failed` or `time-budget` note. One that
 * isn't complete is still written; what a failed collector found last time is carried into it
 * (`runRegistryBuild`), and its notes say so.
 */
export function isCompleteRegistry(registry: Registry): boolean {
  return !registry.notes.some((n) => n.code === "collector-failed" || n.code === "time-budget");
}

/** The registry last written, or null when there is none, or it can't be read or isn't whole. */
export function readRegistry(root: string, out?: string, configPath?: string): Registry | null {
  try {
    const r: unknown = JSON.parse(readFileSync(path.resolve(root, registryPath(root, out, configPath)), "utf8"));
    return isRegistry(r) ? r : null;
  } catch {
    return null;
  }
}

/** Write the registry, only when its bytes change (so a watcher isn't woken for nothing). */
export function writeRegistry(root: string, registry: Registry, out?: string, configPath?: string): { path: string; changed: boolean } {
  const rel = registryPath(root, out, configPath);
  const file = path.resolve(root, rel);
  const text = serializeRegistry(registry);
  if (existsSync(file) && readFileSync(file, "utf8") === text) return { path: rel, changed: false };
  mkdirSync(path.dirname(file), { recursive: true });
  // Write beside it, then move: a reader never sees half a file.
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
  return { path: rel, changed: true };
}

export interface RunRegistryBuildResult {
  registry: Registry;
  /** Where it is, app-relative. */
  path: string;
  /** Whether the file changed. */
  changed: boolean;
  /** True when the build failed and the last good registry (or an empty one) was kept. */
  kept: boolean;
}

/**
 * What `genesis registry build` runs: build and write, and never throw. When the build fails, the
 * last good registry is kept with a `collector-failed` note added (or an empty one is written). When
 * a collector fails or runs out of time, the build is written all the same, with the nodes that
 * collector had in the last registry (and their edges) carried into it and a note saying so: the
 * rest stays current, and the gap is visible.
 */
export async function runRegistryBuild(root: string, options: BuildRegistryOptions & { out?: string } = {}): Promise<RunRegistryBuildResult> {
  const abs = path.resolve(root);
  let registry: Registry;
  let kept = false;
  try {
    const last = readRegistry(abs, options.out, options.configPath);
    registry = (await buildRegistry(abs, { ...options, ...(last ? { last } : {}) })).registry;
  } catch (err) {
    kept = true;
    const note: RegistryNote = { by: "registry", code: "collector-failed", message: `the build failed, so the last good registry is kept: ${err instanceof Error ? err.message : String(err)}` };
    const last = readRegistry(abs, options.out, options.configPath);
    registry = last ? { ...last, notes: [...last.notes.filter((n) => n.by !== "registry"), note] } : emptyRegistry(appName(abs), [note]);
  }
  try {
    const written = writeRegistry(abs, registry, options.out, options.configPath);
    // The app's lists, beside it (site.ts): what Site contents reads.
    writeSiteManifest(path.resolve(abs, written.path), toSiteManifest(registry));
    return { registry, path: written.path, changed: written.changed, kept };
  } catch (err) {
    const where = registryPath(abs, options.out, options.configPath);
    return { registry: { ...registry, notes: [...registry.notes, { by: "registry", code: "unreadable", message: `couldn't write ${where}: ${err instanceof Error ? err.message : String(err)}` }] }, path: where, changed: false, kept };
  }
}

/** The registry in a few lines: node counts by type, and the notes. */
export function formatRegistrySummary(registry: Registry, where?: string): string {
  const counts = new Map<string, number>();
  for (const n of registry.nodes) counts.set(n.type, (counts.get(n.type) ?? 0) + 1);
  const lines = [
    `Registry${registry.app ? `: ${registry.app}` : ""}${where ? ` (${where})` : ""}`,
    `${registry.nodes.length} nodes, ${registry.edges.length} edges, ${registry.notes.length} notes. Generated from the code; a report, not a gate.`,
    "",
    ...[...counts].sort(([a], [b]) => cmp(a, b)).map(([t, c]) => `- ${registry.types[t]?.title ?? t} (${t}): ${c}`),
  ];
  if (registry.notes.length) {
    lines.push("", "Notes:");
    for (const n of registry.notes) lines.push(`- [${n.by}] ${n.code}: ${n.message}${n.at ? ` (${n.at.file}:${n.at.line})` : ""}`);
  }
  return lines.join("\n");
}
