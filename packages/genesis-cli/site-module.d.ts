// The types of `virtual:genesis/site`, the module genesisRegistry() (`@marktiderman/genesis-cli/vite`)
// serves: the lists `genesis registry build` generated, the crafted layer (genesis.config.json's
// `site`), and, in `vite dev`, a save for Site contents' visibility editor (null in a build).
// An app adds them once, in any .d.ts it compiles:
//
//   /// <reference types="@marktiderman/genesis-cli/site" />
declare module "virtual:genesis/site" {
  import type { SiteDefinition, SiteManifest } from "@marktiderman/genesis-core/resource-view";
  const site: SiteManifest;
  export default site;
  export const siteDefinition: SiteDefinition;
  /** Turn lists off (`true`), on (`false`) or back to their default (`null`); answers with the new crafted layer. */
  export const setListsHidden: ((changes: Record<string, boolean | null>) => Promise<SiteDefinition>) | null;
}
