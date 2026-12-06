/**
 * What the agent hooks need from the registry, in one place: read the built file, and ask the
 * `genesis registry` query commands. The registry's engine and its query commands are built
 * separately; this module is the seam where the hooks meet them, so pointing the hooks at the
 * engine's own `readRegistry` is a change to this file only.
 *
 * Nothing here throws: a missing or unreadable registry is `null`, a failed query is `null`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";

/** The fields of a registry node the hooks read (the registry's schema 1). */
export interface RegistryNodeLite {
  id: string;
  type: string;
  name: string;
  title?: string;
  purpose?: string;
  options?: { name: string; kind: string; type?: string; required?: boolean }[];
  at?: { file: string; line: number } | { package: string } | { contract: string };
  layer: string;
}

/** The fields of the registry the hooks read. */
export interface RegistryLite {
  schema: number;
  app: string | null;
  nodes: RegistryNodeLite[];
  notes?: unknown[];
}

/** Where `genesis registry build` writes by default: under node_modules, so no app ignores it by hand. */
export const DEFAULT_REGISTRY_OUT = "node_modules/.genesis/registry.json";

/** The registry's path: genesis.config.json `registry.out`, else the default. */
export function registryFilePath(root: string): string {
  try {
    const config = JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")) as { registry?: { out?: unknown } };
    if (typeof config.registry?.out === "string" && config.registry.out) return path.resolve(root, config.registry.out);
  } catch {
    /* no config, or not JSON: the default */
  }
  return path.join(root, DEFAULT_REGISTRY_OUT);
}

/** The built registry, or null when there is none or it can't be read. */
export function loadRegistry(root: string): RegistryLite | null {
  const file = registryFilePath(root);
  if (!existsSync(file)) return null;
  try {
    const r = JSON.parse(readFileSync(file, "utf8")) as RegistryLite;
    return r && typeof r === "object" && Array.isArray(r.nodes) ? r : null;
  } catch {
    return null;
  }
}

/** Runs `genesis registry <args> --json` and returns the parsed output, or null. */
export type RegistryQuery = (args: readonly string[]) => unknown;

/**
 * A query that runs this CLI's own `registry` command in a child process, with a time limit.
 * `cli` is the CLI's entry file (the running hook's own `process.argv[1]`).
 */
export function cliRegistryQuery(root: string, cli: string, timeoutMs = 4000): RegistryQuery {
  return (args) => {
    try {
      const r = spawnSync(process.execPath, [cli, "registry", ...args, "--json", "--dir", root], { cwd: root, encoding: "utf8", timeout: timeoutMs });
      if (r.status !== 0 || !r.stdout.trim()) return null;
      return JSON.parse(r.stdout) as unknown;
    } catch {
      return null;
    }
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The nodes in a query's JSON output. Accepts a list, or an object holding one under `results`,
 * `matches`, `hits` or `nodes`; each item a node or `{ node }`.
 */
export function queryHits(json: unknown): RegistryNodeLite[] {
  const list = Array.isArray(json)
    ? json
    : isObject(json)
      ? ([json.results, json.matches, json.hits, json.nodes].find(Array.isArray) ?? [])
      : [];
  return (list as unknown[])
    .map((item) => (isObject(item) && isObject(item.node) ? item.node : item))
    .filter((n): n is RegistryNodeLite => isObject(n) && typeof n.id === "string" && typeof n.name === "string");
}
