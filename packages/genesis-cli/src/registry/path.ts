/**
 * Where the registry is, in one place: the engine writes there, and the readers (the query
 * commands, the agent hooks, `registry opportunities`) and the autorun (the Vite plugin's watcher)
 * read there. Kept apart from the engine so the Vite plugin can name the path without loading it.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";

/** Where the registry is written when nothing says otherwise: inside node_modules, which every app ignores. */
export const DEFAULT_REGISTRY_OUT = "node_modules/.genesis/registry.json";

/** The engine's time budget, in milliseconds: collectors past it are skipped with a note. */
export const DEFAULT_BUDGET_MS = 20_000;

/** genesis.config.json's `registry.out`, from the file's text; undefined when it sets none or isn't JSON. */
export function configuredRegistryOut(configText: string | null): string | undefined {
  if (configText === null) return undefined;
  try {
    const out = (JSON.parse(configText) as { registry?: { out?: unknown } }).registry?.out;
    return typeof out === "string" && out.trim() ? out.trim() : undefined;
  } catch {
    return undefined; // not JSON: the doctor reports it
  }
}

/** The output path, app-relative: `--out`, then genesis.config.json `registry.out`, then the default. */
export function registryPath(root: string, out?: string): string {
  if (out) return out;
  let text: string | null = null;
  try {
    text = readFileSync(path.join(root, "genesis.config.json"), "utf8");
  } catch {
    /* no config: the default */
  }
  return configuredRegistryOut(text) ?? DEFAULT_REGISTRY_OUT;
}
