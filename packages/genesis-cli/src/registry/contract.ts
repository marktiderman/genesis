/**
 * The registry engine's contract, as the query readers need it: the schema types, where the built
 * registry is, and how to read or build it.
 *
 * This is the one seam between the readers (`query.ts`) and the engine (`genesis registry build`).
 * The types follow the engine's contract (schema 1); when the engine lands beside this module, this
 * file becomes a re-export of its `types.ts` and its `readRegistry`/`buildRegistry`, and nothing
 * else changes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";

export const REGISTRY_SCHEMA = 1;

/** `type:name`, always in full: `table:public.courses`, `view:coursesView`, `component:@scope/pkg/TimePicker`. */
export type NodeId = `${string}:${string}`;
export type Layer = "genesis" | `package:${string}` | "app";
export type EdgeType = "partOf" | "uses" | "actsOn" | "opens" | "gatedBy";
export type NoteCode = "unresolved-ref" | "duplicate-id" | "collector-failed" | "stale-contract" | "unreadable" | "time-budget";

export interface Registry {
  schema: typeof REGISTRY_SCHEMA;
  app: string | null;
  inputs: { hash: string; files: number };
  types: Record<string, NodeTypeInfo>;
  nodes: RegistryNode[];
  edges: RegistryEdge[];
  notes: RegistryNote[];
}

export interface NodeTypeInfo {
  title: string;
  layer: Layer;
}

export type Where = { file: string; line: number } | { package: string } | { contract: string };

export interface RegistryNode {
  id: NodeId;
  type: string;
  name: string;
  title?: string;
  /** One line: what it is for. */
  purpose?: string;
  /** How to configure it: props, variants, slots, columns, settings, actions. */
  options?: NodeOption[];
  variant?: string;
  at?: Where;
  layer: Layer;
  by: string;
  data: Record<string, unknown>;
}

export interface NodeOption {
  name: string;
  kind: "prop" | "variant" | "slot" | "column" | "setting" | "action" | "option";
  type?: string;
  required?: boolean;
  default?: unknown;
  values?: Array<string | number>;
  description?: string;
}

export interface RegistryEdge {
  from: NodeId;
  to: NodeId;
  type: EdgeType;
  confidence: "exact" | "heuristic";
  via: { file: string; line: number } | { package: string };
}

export interface RegistryNote {
  by: string;
  code: NoteCode;
  message: string;
  node?: NodeId;
  at?: { file: string; line: number };
}

/** The part of the engine's build result the readers use. */
export interface RegistryBuild {
  registry: Registry;
}

/** A registry with nothing in it, and a note saying why. */
export function emptyRegistry(note?: RegistryNote): Registry {
  return { schema: REGISTRY_SCHEMA, app: null, inputs: { hash: "", files: 0 }, types: {}, nodes: [], edges: [], notes: note ? [note] : [] };
}

const DEFAULT_OUT = "node_modules/.genesis/registry.json";

/** Where the built registry is: `genesis.config.json` → `registry.out`, else `node_modules/.genesis/registry.json`. */
export function registryPath(root: string, configPath?: string): string {
  const file = path.resolve(root, configPath ?? "genesis.config.json");
  try {
    const config = JSON.parse(readFileSync(file, "utf8")) as { registry?: { out?: unknown } };
    if (typeof config.registry?.out === "string" && config.registry.out) return path.resolve(root, config.registry.out);
  } catch {
    // No config, or one that doesn't parse: the default.
  }
  return path.resolve(root, DEFAULT_OUT);
}

/** The built registry, or null when there is none or it can't be read as schema 1. */
export function readRegistry(root: string, out?: string): Registry | null {
  const file = out ? path.resolve(root, out) : registryPath(root);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<Registry>;
    if (parsed.schema !== REGISTRY_SCHEMA || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null;
    return { ...emptyRegistry(), ...parsed } as Registry;
  } catch {
    return null;
  }
}

/** Write the registry, only when its bytes change. */
export function writeRegistry(root: string, registry: Registry, out?: string): { path: string; changed: boolean } {
  const file = out ? path.resolve(root, out) : registryPath(root);
  const text = `${JSON.stringify(registry, null, 2)}\n`;
  if (existsSync(file) && readFileSync(file, "utf8") === text) return { path: file, changed: false };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return { path: file, changed: true };
}

/**
 * Build the registry in memory. Stands in for the engine's `buildRegistry` until it lands here:
 * it never fails, and returns an empty registry with a note.
 */
export async function buildRegistry(_root: string, _options: { configPath?: string } = {}): Promise<RegistryBuild> {
  return {
    registry: emptyRegistry({ by: "registry", code: "collector-failed", message: "This CLI can't build the registry yet: run `genesis registry build` with a CLI that has it." }),
  };
}
