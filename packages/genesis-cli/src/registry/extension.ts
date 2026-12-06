/**
 * Collectors from packages and the app, loaded the way the doctor loads rules and plugins
 * (`doctor/plugins.ts`, the same loader):
 *
 * - a package declares one in its package.json: `"genesis": { "registry": { "plugin": "./dist/registry.js" } }`;
 * - an app lists its own in genesis.config.json: `"registry": { "plugins": ["./registry/app.collector.ts"] }`
 *   (a path from the app's folder or a package, alone or as `[path, options]`).
 *
 * A module default-exports a collector (`defineCollector`), an array of them, or a function of the
 * options returning either. They run after Genesis's own collectors, packages first and then the
 * app, and see the nodes found before them. Nothing here fails the build: a module that can't be
 * found or loaded, or a collector that throws, is a `collector-failed` note.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { inside } from "../blocks/files.js";
import { loadPluginModules, type PluginModuleKind } from "../doctor/plugins.js";
import type { DeclaringPackage, PluginSpec } from "../doctor/types.js";
import type { CollectContext, CollectOutput, Collector } from "./collector.js";
import type { Layer, NodeId, NodeTypeInfo, RegistryNode, RegistryNote } from "./types.js";

/** A node as a collector made with {@link defineCollector} hands it back: `id` defaults to `type:name`, `data` to `{}`. */
export type CollectorNode = Omit<RegistryNode, "id" | "by" | "layer" | "data"> & { id?: NodeId; data?: Record<string, unknown>; layer?: Layer };

/** What a collector made with {@link defineCollector} hands back through. */
export interface CollectorOutput extends Omit<CollectOutput, "node"> {
  node(node: CollectorNode): NodeId;
}

/**
 * A collector a package or an app adds. Name its types with a prefix (`app/menu`, `<package>/thing`):
 * unprefixed types are Genesis's own.
 */
export interface CollectorDefinition {
  name: string;
  /** The node types it adds, each with a title for people. Declared before `collect` runs. */
  types?: Record<string, { title: string }>;
  /** Who contributed it. Default: where it was loaded from (`package:<name>`, or `app`). */
  layer?: Layer;
  collect(ctx: CollectContext, out: CollectorOutput): void | Promise<void>;
}

/** Types a collector for `genesis.registry.plugin` or `registry.plugins`. */
export function defineCollector(definition: CollectorDefinition): CollectorDefinition {
  return definition;
}

/** A defined collector as the build runs it, its types declared and its nodes filled in. */
export function toCollector(definition: CollectorDefinition, layer: Layer = definition.layer ?? "app", name: string = definition.name): Collector {
  return {
    name,
    layer,
    collect(ctx, out) {
      for (const [type, info] of Object.entries(definition.types ?? {})) out.type(type, { title: info.title, layer } satisfies NodeTypeInfo);
      const node = (n: CollectorNode): NodeId => out.node({ ...n, id: n.id ?? (`${n.type}:${n.name}` as NodeId), data: n.data ?? {} });
      return definition.collect(ctx, { type: out.type, edge: out.edge, note: out.note, node });
    },
  };
}

const COLLECTOR: Omit<PluginModuleKind<CollectorDefinition>, "label"> = {
  shape: "a collector, { name, collect(ctx, out) } (defineCollector)",
  accept: (c): c is CollectorDefinition => !!c && typeof c === "object" && typeof (c as CollectorDefinition).name === "string" && typeof (c as CollectorDefinition).collect === "function",
};

const failed = (by: string, message: string): RegistryNote => ({ by, code: "collector-failed", message });

function readJson(file: string): Record<string, unknown> | null {
  try {
    const json = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isSpec = (s: unknown): s is PluginSpec => typeof s === "string" || (Array.isArray(s) && s.length === 2 && typeof s[0] === "string");

/** Load one spec; what goes wrong is a note, never a throw. */
async function load(spec: PluginSpec, dir: string, label: string, layer: Layer, prefix: string, notes: RegistryNote[]): Promise<Collector[]> {
  try {
    const defs = await loadPluginModules([spec], dir, { ...COLLECTOR, label });
    return defs.map((d) => toCollector(d, layer, `${prefix}${d.name}`));
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    notes.push(failed(label, message.startsWith(`${label}: `) ? message.slice(label.length + 2) : message));
    return [];
  }
}

/**
 * The collectors the installed packages declare (`genesis.registry.plugin`), then the app's
 * (genesis.config.json `registry.plugins`), in that order. What can't be loaded is a note in `notes`.
 */
export async function loadExtensionCollectors(root: string, packages: readonly DeclaringPackage[], notes: RegistryNote[]): Promise<Collector[]> {
  const out: Collector[] = [];
  for (const p of packages) {
    const registry = (readJson(path.join(p.dir, "package.json"))?.genesis as { registry?: { plugin?: unknown } } | undefined)?.registry;
    const plugin = registry?.plugin;
    if (plugin === undefined) continue;
    const label = `${p.name} genesis.registry.plugin`;
    if (typeof plugin !== "string" || !plugin.trim() || !inside(p.dir, path.resolve(p.dir, plugin))) {
      notes.push(failed(label, `must be a module path inside the package (got ${JSON.stringify(plugin)})`));
      continue;
    }
    out.push(...(await load(path.resolve(p.dir, plugin), p.dir, label, `package:${p.name}`, `${p.namespace}/`, notes)));
  }
  const config = readJson(path.join(root, "genesis.config.json"));
  const specs = (config?.registry as { plugins?: unknown } | undefined)?.plugins;
  if (specs !== undefined) {
    if (!Array.isArray(specs) || !specs.every(isSpec)) notes.push(failed("registry.plugins", `must be a list of module paths or [path, options] pairs`));
    else for (const spec of specs) out.push(...(await load(spec, root, "registry.plugins", "app", "", notes)));
  }
  return out;
}
