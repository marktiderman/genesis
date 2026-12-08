// The types of the modules genesisRegistry() (`@marktiderman/genesis-cli/vite`) serves. Neither holds
// the inventory in a client bundle: the browser loads it (ADR 0032, "Site contents is for admins").
// An app adds them once, in any .d.ts it compiles:
//
//   /// <reference types="@marktiderman/genesis-cli/site" />
declare module "virtual:genesis/site" {
  import type { SiteBundle, SiteDefinition } from "@marktiderman/genesis-core/resource-view";
  /** Where `loadSite` reads: this dev server, the app's admin route, or the bundle (`publicSite`). */
  export const siteMode: "dev" | "route" | "public";
  /**
   * The generated manifest and the crafted layer (genesis.config.json's `site`). In a build it asks
   * the app's admin-only route (`genesisRegistry({ siteRoute })`); pass a `fetch` that adds the
   * app's credentials when they aren't cookies (a bearer token).
   */
  export function loadSite(init?: { fetch?: typeof fetch }): Promise<SiteBundle>;
  /** In `vite dev`: turn lists off (`true`), on (`false`) or back to their default (`null`); answers with the new crafted layer. `null` in a build. */
  export const setListsHidden: ((changes: Record<string, boolean | null>) => Promise<SiteDefinition>) | null;
}

declare module "virtual:genesis/site/server" {
  import type { SiteBundle } from "@marktiderman/genesis-core/resource-view";
  /** The live copy of the site (no source paths, nothing outside `public`), for `createSiteHandler`. Server code only. */
  export const serverSite: SiteBundle;
  export default serverSite;
}
