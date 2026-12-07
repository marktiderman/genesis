// The app's site, served by genesisRegistry() (vite.config.ts): the lists `genesis registry build`
// generated, the crafted layer (genesis.config.json's `site`), and, in `vite dev`, a way to save it.
declare module "virtual:genesis/site" {
  import type { SiteDefinition, SiteManifest } from "@marktiderman/genesis-core/resource-view";
  const site: SiteManifest;
  export default site;
  export const siteDefinition: SiteDefinition;
  export const setListsHidden: ((changes: Record<string, boolean | null>) => Promise<SiteDefinition>) | null;
}
