/**
 * A collector reads one part of the app and returns nodes and edges. Genesis ships the core
 * collectors (this folder); packages and apps add their own (extension.ts, `defineCollector`), the
 * way doctor rules come from Genesis, packages and the app.
 */
import type { DoctorConfig, DeclaringPackage, SourceFile } from "../doctor/types.js";
import type { Inventory } from "../inventory/types.js";
import type { AppScan } from "../inventory/scan.js";
import type { EdgeType, Layer, NodeId, NodeTypeInfo, RegistryEdge, RegistryNode, RegistryNote } from "./types.js";

/** What every collector gets: the one scan of the app, read once and shared. */
export interface CollectContext {
  root: string;
  config: DoctorConfig;
  /** The doctor's scanned files (comment-blanked `code`, raw `text`). */
  files: readonly SourceFile[];
  /** The inventory's scan of those files and the migrations. */
  scan: AppScan;
  /** The inventory, from that scan. */
  inventory: Inventory;
  /** Every installed Genesis package (the doctor's and the catalog's list). */
  packages: readonly DeclaringPackage[];
  /** The nodes earlier collectors found, read-only. */
  nodes: ReadonlyMap<NodeId, RegistryNode>;
}

/** How a collector hands back what it found. */
export interface CollectOutput {
  /** Declare a node type (its title and layer). */
  type(type: string, info: NodeTypeInfo): void;
  node(node: Omit<RegistryNode, "by" | "layer"> & { layer?: Layer }): NodeId;
  edge(from: NodeId, type: EdgeType, to: NodeId, confidence: RegistryEdge["confidence"], via: RegistryEdge["via"]): void;
  note(note: Omit<RegistryNote, "by">): void;
}

export interface Collector {
  name: string;
  layer: Layer;
  collect(ctx: CollectContext, out: CollectOutput): void | Promise<void>;
}
