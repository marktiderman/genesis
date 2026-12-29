/**
 * `@marktiderman/genesis-cli/registry/opportunities`: consolidation opportunities read from a built
 * registry (the same shape under different names), and the reporter port they are sent through.
 */
export type { NodeId, NodeLocation, NodeOption, Layer, Registry, RegistryNode, RegistryEdge } from "../types.js";
export * from "./resolve.js";
export * from "./reporter.js";
export { runOpportunitiesCommand, toReporterSpec, type OpportunitiesCommandOptions, type ReporterSpec } from "./command.js";
