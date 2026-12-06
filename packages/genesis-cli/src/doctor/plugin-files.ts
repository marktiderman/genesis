/**
 * Where a `doctor.plugins` entry's file is, and whether it is TypeScript: what plugins.ts loads,
 * and what runtime.ts decides the runtime by.
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { DoctorConfigError } from "./config.js";
import type { PluginSpec } from "./types.js";

export const TYPESCRIPT_PLUGIN = /\.(?:[cm]?ts|tsx)$/;

/** A plugin entry's id: the string, or the first item of `[id, options]`. */
export function pluginId(spec: PluginSpec): string {
  return typeof spec === "string" ? spec : spec[0];
}

/** The file a plugin id names: a path relative to the config's folder, or a package. */
export function resolvePlugin(id: string, configDir: string, label = "doctor.plugins"): string {
  try {
    if (id.startsWith(".") || path.isAbsolute(id)) return resolveFrom(path.resolve(configDir, id), configDir);
    return resolveFrom(id, configDir);
  } catch {
    throw new DoctorConfigError(`${label}: cannot find ${id} (relative paths resolve from ${configDir})`);
  }
}

/** The declared plugins whose file is TypeScript. One that can't be found isn't: loading it says so. */
export function typescriptPlugins(specs: readonly PluginSpec[] | undefined, configDir: string): string[] {
  const found: string[] = [];
  for (const spec of specs ?? []) {
    const id = pluginId(spec);
    try {
      if (TYPESCRIPT_PLUGIN.test(resolvePlugin(id, configDir))) found.push(id);
    } catch {
      // Not found: loadPlugins reports it.
    }
  }
  return found;
}

function resolveFrom(id: string, from: string): string {
  return createRequire(path.join(from, "noop.js")).resolve(id);
}
