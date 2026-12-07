/**
 * The registry's JSON shape (schema 1): every piece an app has, generated from the code each time,
 * as nodes and the edges between them. Stable the way the inventory's shape is: a field is only
 * ever added, and `schema` goes up if one changes meaning.
 *
 * A build output and a report, never a gate: nothing here fails a run.
 */

/** The version of this shape. */
export const REGISTRY_SCHEMA = 1;

/** `type:name`, always in full: `table:public.orders`, `view:ordersView`, `component:@marktiderman/genesis-ui/TimePicker`. */
export type NodeId = `${string}:${string}`;

/** Who contributed a node: Genesis itself, an installed package, or the app. */
export type Layer = "genesis" | `package:${string}` | "app";

/** The five relations, and only these. */
export type EdgeType = "partOf" | "uses" | "actsOn" | "opens" | "gatedBy";

/** Why a collector couldn't read something. A note is data, never a failure. */
export type NoteCode = "unresolved-ref" | "duplicate-id" | "collector-failed" | "stale-contract" | "unreadable" | "time-budget";

/** Where a fact was read: an app-relative file and 1-based line, an installed package, or the generated contract. */
export type NodeLocation = { file: string; line: number } | { package: string } | { contract: string };

/** One node type present in the registry. */
export interface NodeTypeInfo {
  /** For people: "Table", "Component". */
  title: string;
  layer: Layer;
}

/**
 * One way to configure a node, read from what already defines it: a component's props (with its
 * variants and slots), a table's columns, a setting's value, a view's named actions and options.
 */
export interface NodeOption {
  name: string;
  /**
   * - `prop`: a component prop.
   * - `variant`: a prop that takes one of a few named values (`values`).
   * - `slot`: a prop that takes content to render (a React node or a render function).
   * - `column`: a table column (`type` is its field type).
   * - `setting`: a setting's value (`defineSettings`).
   * - `action`: a view's named action.
   * - `option`: a key a declaration sets (a view's `segments`, `filters`, `open`…).
   * - `param`: a database function's parameter (`type` is its SQL type).
   */
  kind: "prop" | "variant" | "slot" | "column" | "setting" | "action" | "option" | "param";
  /** As written in the declaration (a TypeScript type, a field type, a setting type). */
  type?: string;
  required?: boolean;
  default?: unknown;
  /** A variant's values, or a column's or setting's allowed values. */
  values?: Array<string | number>;
  description?: string;
}

/** One piece the app has. */
export interface RegistryNode {
  id: NodeId;
  type: string;
  /** Stable key within its type. */
  name: string;
  /** For people. */
  title?: string;
  /** One line on what it is for, from its own JSDoc, summary or description. */
  purpose?: string;
  /** How to configure it. */
  options?: NodeOption[];
  /** A subtype: a view's `calendar`, an action's `default`. */
  variant?: string;
  at?: NodeLocation;
  layer: Layer;
  /** The collector that found it. */
  by: string;
  /** Type-specific facts. */
  data: Record<string, unknown>;
}

/** A relation between two nodes, with the code that made it. Reverse edges are computed when read, never stored. */
export interface RegistryEdge {
  from: NodeId;
  to: NodeId;
  type: EdgeType;
  /** `exact`: read from a declared argument or a loaded module; `heuristic`: inferred from text. */
  confidence: "exact" | "heuristic";
  via: { file: string; line: number } | { package: string } | { contract: string };
}

/** What a collector couldn't read or decide. */
export interface RegistryNote {
  by: string;
  code: NoteCode;
  message: string;
  node?: NodeId;
  at?: { file: string; line: number };
}

/** The registry: `genesis registry build` writes it as JSON. */
export interface Registry {
  schema: typeof REGISTRY_SCHEMA;
  /** The app's package.json name, when it has one. */
  app: string | null;
  /** A hash of what was read (the cache key) and how many source files; no timestamps. */
  inputs: { hash: string; files: number };
  /** Every node type present. */
  types: Record<string, NodeTypeInfo>;
  /** Sorted by id. */
  nodes: RegistryNode[];
  /** Sorted by from, type, to. */
  edges: RegistryEdge[];
  /** Sorted by collector, then as found. */
  notes: RegistryNote[];
}
