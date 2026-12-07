/**
 * The registry (`genesis registry build`): every piece an app has, generated from its code each
 * time as nodes and edges, with each node's purpose and options. A build output and a report,
 * never a gate. See docs/REGISTRY.md and ADR 0032.
 */
export * from "./types.js";
export type { Collector, CollectContext, CollectOutput } from "./collector.js";
export {
  buildRegistry,
  runRegistryBuild,
  readRegistry,
  writeRegistry,
  serializeRegistry,
  registryPath,
  emptyRegistry,
  formatRegistrySummary,
  CORE_COLLECTORS,
  DEFAULT_REGISTRY_OUT,
  DEFAULT_BUDGET_MS,
  type BuildRegistryOptions,
  type RegistryBuild,
  type RunRegistryBuildResult,
} from "./build.js";
export { defineCollector, toCollector, loadExtensionCollectors, type CollectorDefinition, type CollectorOutput, type CollectorNode } from "./extension.js";
export { toSiteManifest, writeSiteManifest, sitePath, humanTable, type SiteManifest, type SiteListEntry, type SiteListFeature } from "./site.js";
export { readSiteDefinition, siteConfigFile, withListsHidden as withSiteListsHidden, writeListsHidden, isSiteHiddenChanges, type SiteDefinitionJson, type SiteHiddenChanges } from "./site-config.js";
export { inventoryCollector } from "./collectors/inventory.js";
export { featuresCollector } from "./collectors/features.js";
export { settingsCollector } from "./collectors/settings.js";
export { componentsCollector } from "./collectors/components.js";
export { routesCollector, declarationsCollector, navigationCollector, usageCollector, attributionCollector, SCREEN_COLLECTORS } from "./collectors/screens.js";
