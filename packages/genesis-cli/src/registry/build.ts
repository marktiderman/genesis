/**
 * `genesis registry build`: run the collectors over one scan of the app, link what they found into
 * nodes and edges, and write the registry as JSON. A build output, like a compiler's: generated
 * from the code each time, never kept by hand, never committed.
 *
 * It never fails. A collector that throws becomes a `collector-failed` note; past the time budget
 * the collectors left are skipped with a `time-budget` note; and when the whole build throws, the
 * last good registry is kept (or an empty one written) with a note. The command exits 0.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
import { settingsCollector } from "./collectors/settings.js";
import { REGISTRY_SCHEMA, type NodeId, type NodeTypeInfo, type Registry, type RegistryEdge, type RegistryNode, type RegistryNote } from "./types.js";

/** Genesis's own collectors, in order: later ones see earlier nodes. */
export const CORE_COLLECTORS: readonly Collector[] = [inventoryCollector, featuresCollector, settingsCollector, componentsCollector];

/** Where the registry is written when nothing says otherwise: inside node_modules, which every app ignores. */
export const DEFAULT_REGISTRY_OUT = "node_modules/.genesis/registry.json";

/** How long a build may take before the collectors left are skipped. */
export const DEFAULT_BUDGET_MS = 20_000;

export interface BuildRegistryOptions {
  /** The doctor config to scan with. Default: the app's. */
  config?: DoctorConfig;
  /** Explicit config file, as `genesis doctor -c`. */
  configPath?: string;
  /** The time budget, in milliseconds. */
  budgetMs?: number;
  /** The collectors to run. Default {@link CORE_COLLECTORS}. */
  collectors?: readonly Collector[];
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

/** The output path, app-relative: `--out`, then genesis.config.json `registry.out`, then the default. */
export function registryPath(root: string, out?: string): string {
  if (out) return out;
  try {
    const raw = JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")) as { registry?: { out?: unknown } };
    if (typeof raw.registry?.out === "string" && raw.registry.out) return raw.registry.out;
  } catch {
    /* no config, or not JSON: the default */
  }
  return DEFAULT_REGISTRY_OUT;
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
 * Build the registry of the app at `root`. Reads files, writes nothing. A collector's failure is a
 * note; this throws only when the app's files can't be scanned at all.
 */
export async function buildRegistry(root: string, options: BuildRegistryOptions = {}): Promise<RegistryBuild> {
  const abs = path.resolve(root);
  const started = Date.now();
  const budget = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const config = readConfig(abs, options);
  const files = scanFiles(abs, config);
  const scan = scanApp(abs, files, config);
  const app = appName(abs);
  const inventory = inventoryFromScan(scan, app);
  let packages: CollectContext["packages"] = [];
  const notes: RegistryNote[] = [];
  try {
    packages = discoverPackages(abs);
  } catch (err) {
    notes.push({ by: "packages", code: "unreadable", message: `the installed Genesis packages couldn't be read: ${(err as Error).message}` });
  }

  const nodes = new Map<NodeId, RegistryNode>();
  const owner = new Map<NodeId, string>();
  const types: Record<string, NodeTypeInfo> = {};
  const edges: RegistryEdge[] = [];
  const ctx: CollectContext = { root: abs, config, files, scan, inventory, packages, nodes };

  for (const collector of options.collectors ?? CORE_COLLECTORS) {
    const left = budget - (Date.now() - started);
    if (left <= 0) {
      notes.push({ by: collector.name, code: "time-budget", message: `skipped: the build used its ${budget} ms budget before this collector ran` });
      continue;
    }
    const mine: RegistryNote[] = [];
    const out: CollectOutput = {
      type(type, info) {
        if (!types[type]) types[type] = info;
      },
      node(n) {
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
        edges.push({ from, to, type, confidence, via });
      },
      note(n) {
        mine.push({ ...n, by: collector.name });
      },
    };
    try {
      const result = await withTimeout(Promise.resolve().then(() => collector.collect(ctx, out)), left);
      if (result === "timeout") mine.push({ by: collector.name, code: "time-budget", message: `stopped at the ${budget} ms budget; what it found by then is kept` });
    } catch (err) {
      mine.push({ by: collector.name, code: "collector-failed", message: (err as Error)?.message ?? String(err) });
    }
    notes.push(...mine.map((m) => ({ ...m, by: collector.name })));
  }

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

/** The registry last written, or null when there is none or it can't be read. */
export function readRegistry(root: string, out?: string): Registry | null {
  try {
    const r = JSON.parse(readFileSync(path.join(path.resolve(root), registryPath(root, out)), "utf8")) as Registry;
    return r && r.schema === REGISTRY_SCHEMA && Array.isArray(r.nodes) ? r : null;
  } catch {
    return null;
  }
}

/** Write the registry, only when its bytes change (so a watcher isn't woken for nothing). */
export function writeRegistry(root: string, registry: Registry, out?: string): { path: string; changed: boolean } {
  const rel = registryPath(root, out);
  const file = path.join(path.resolve(root), rel);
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
 * last good registry is kept with a `collector-failed` note added (or an empty one is written).
 */
export async function runRegistryBuild(root: string, options: BuildRegistryOptions & { out?: string } = {}): Promise<RunRegistryBuildResult> {
  const abs = path.resolve(root);
  let registry: Registry;
  let kept = false;
  try {
    registry = (await buildRegistry(abs, options)).registry;
  } catch (err) {
    kept = true;
    const note: RegistryNote = { by: "registry", code: "collector-failed", message: `the build failed, so the last good registry is kept: ${(err as Error)?.message ?? String(err)}` };
    const last = readRegistry(abs, options.out);
    registry = last ? { ...last, notes: [...last.notes.filter((n) => n.by !== "registry"), note] } : emptyRegistry(appName(abs), [note]);
  }
  try {
    const written = writeRegistry(abs, registry, options.out);
    return { registry, path: written.path, changed: written.changed, kept };
  } catch (err) {
    return { registry: { ...registry, notes: [...registry.notes, { by: "registry", code: "unreadable", message: `couldn't write ${registryPath(abs, options.out)}: ${(err as Error).message}` }] }, path: registryPath(abs, options.out), changed: false, kept };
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
