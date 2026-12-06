/**
 * `@marktiderman/genesis-cli/registry/opportunities`: consolidation opportunities read from a built
 * registry (the same shape under different names), and the reporter port they are sent through.
 */
export * from "./contract.js";
export * from "./resolve.js";
export * from "./reporter.js";
export { DEFAULT_REGISTRY_PATH, runOpportunitiesCommand, toReporterSpec, type OpportunitiesCommandOptions, type ReporterSpec } from "./command.js";
