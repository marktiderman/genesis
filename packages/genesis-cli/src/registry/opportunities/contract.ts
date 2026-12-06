/**
 * The part of the registry (schema 1) the opportunities reader needs, as the registry build writes
 * it. This is the one local copy: when the registry engine's own types land (`../types.ts`), these
 * become re-exports of them and nothing else here changes.
 */

export type NodeId = `${string}:${string}`;

export type Layer = "genesis" | `package:${string}` | "app";

export type NodeAt = { file: string; line: number } | { package: string } | { contract: string };

export interface NodeOption {
  name: string;
  kind: "prop" | "variant" | "slot" | "column" | "setting" | "action" | "option";
  type?: string;
  required?: boolean;
  default?: unknown;
  /** A variant's or enum column's values. */
  values?: Array<string | number>;
  description?: string;
}

export interface RegistryNode {
  id: NodeId;
  type: string;
  name: string;
  title?: string;
  purpose?: string;
  options?: NodeOption[];
  variant?: string;
  at?: NodeAt;
  layer: Layer;
  by: string;
  data: Record<string, unknown>;
}

export interface RegistryEdge {
  from: NodeId;
  to: NodeId;
  type: "partOf" | "uses" | "actsOn" | "opens" | "gatedBy";
  confidence: "exact" | "heuristic";
  via: { file: string; line: number } | { package: string };
}

/** A built registry, as far as this reader goes: its nodes and edges. */
export interface RegistryLike {
  app?: string | null;
  inputs?: { hash: string; files: number };
  nodes: RegistryNode[];
  edges?: RegistryEdge[];
}
