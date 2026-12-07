/**
 * Loads app rule modules listed in config `plugins`, and (through the same loader) registry
 * collectors listed in `registry.plugins` or a package's `genesis.registry`.
 *
 * A module default-exports a plugin, an array of plugins, or a function that
 * takes the options from `["./path.mjs", options]` and returns either.
 *
 * A TypeScript plugin loads through jiti under Node, as features.ts and blocks are: Node's own
 * type stripping can't take parameter properties, namespaces or extensionless relative imports.
 * Under Bun it loads natively. The runtime a plugin runs in is runtime.ts's.
 */
import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { DoctorConfigError } from "./config.js";
import { pluginId, resolvePlugin, TYPESCRIPT_PLUGIN } from "./plugin-files.js";
import { bunLoadHint, underBun } from "./runtime.js";
import type { DoctorPlugin, PluginSpec } from "./types.js";

/** Identity helper that types a plugin. */
export function defineDoctorPlugin(plugin: DoctorPlugin): DoctorPlugin {
  return plugin;
}

export async function loadPlugins(specs: PluginSpec[] | undefined, configDir: string): Promise<DoctorPlugin[]> {
  return loadPluginModules(specs, configDir, {
    label: "doctor.plugins",
    shape: "{ name, check(context) }",
    accept: (p): p is DoctorPlugin => !!p && typeof p === "object" && typeof (p as DoctorPlugin).check === "function" && typeof (p as DoctorPlugin).name === "string",
  });
}

/** What {@link loadPluginModules} loads: where it is configured (for messages), and the export it takes. */
export interface PluginModuleKind<T> {
  /** The config key, for messages: `doctor.plugins`, `registry.plugins`. */
  label: string;
  /** The export it wants, for messages: `{ name, check(context) }`. */
  shape: string;
  accept(value: unknown): value is T;
}

/**
 * The one loader behind doctor plugins and registry collectors: each spec (a path relative to
 * `configDir`, or a package, alone or as `[id, options]`) is imported, a default-exported function
 * is called with the options, and each item of the result (one, or an array) must be what `kind`
 * accepts. Throws a DoctorConfigError naming the spec when one can't be found, loaded or read.
 */
export async function loadPluginModules<T>(specs: readonly PluginSpec[] | undefined, configDir: string, kind: PluginModuleKind<T>): Promise<T[]> {
  const loaded: T[] = [];
  for (const spec of specs ?? []) {
    const id = pluginId(spec);
    const options = typeof spec === "string" ? undefined : spec[1];
    const file = resolvePlugin(id, configDir, kind.label);
    let mod: { default?: unknown };
    try {
      mod = await importPlugin(file);
    } catch (err) {
      const message = (err as Error).message;
      throw new DoctorConfigError(`${kind.label}: could not load ${id}: ${message}${bunLoadHint(configDir, message)}`);
    }
    let value = mod.default;
    if (typeof value === "function") value = await (value as (o: unknown) => unknown)(options);
    const list = Array.isArray(value) ? value : [value];
    for (const p of list) {
      if (!kind.accept(p)) throw new DoctorConfigError(`${kind.label}: ${id} must default-export ${kind.shape} (or an array, or a factory returning one)`);
      loaded.push(p);
    }
  }
  return loaded;
}

/** Imports a plugin fresh each time, so a long-lived dev server picks up an edit. */
async function importPlugin(file: string): Promise<{ default?: unknown }> {
  if (TYPESCRIPT_PLUGIN.test(file) && !underBun()) {
    // jsx: a .tsx plugin may hold JSX (jiti leaves it off by default).
    const jiti = createJiti(file, { moduleCache: false, jsx: true });
    return (await jiti.import(file)) as { default?: unknown };
  }
  // The mtime query is what re-imports an edited module natively.
  return (await import(`${pathToFileURL(file).href}?mtime=${statSync(file).mtimeMs}`)) as { default?: unknown };
}
