// Site contents' two layers in the sample: the lists `genesis registry build` finds in the code, and
// the crafted layer (genesis.config.json's `site`: names, groups, what's on). Both are loaded through
// `virtual:genesis/site` (vite.config.ts, genesisRegistry()): from the dev server in `vite dev`,
// where the switches save to genesis.config.json, and from the bundle in a build (the sample's
// inventory is public: `publicSite`), read-only.
import { loadSite, setListsHidden } from "virtual:genesis/site";
import { createSiteStore, siteListPath } from "@marktiderman/genesis-ui/data";
import type { ResourceView, SiteList } from "@marktiderman/genesis-core/resource-view";
import { bookingsView } from "../demo/views/bookings.view";
import { clientsView } from "../demo/views/clients.view";
import { itemsView } from "./views/items.view";
import { ticketsView } from "./views/tickets.view";

/** The site, loaded once, and a save in `vite dev` (null in a build), shared by every page. */
export const useSite = createSiteStore(loadSite, setListsHidden);

/** The sample's views by list id: a list's settings page shows its own. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views of any contract
export const viewsById: Record<string, ResourceView<any, any>> = { itemsView, ticketsView, clientsView, bookingsView };

/** Where a list opens: Genesis's default, else a route under the demo's first workspace. */
export function listPath(list: SiteList): string | null {
  const ws = list.routes?.find((r) => /\/:ws\b/.test(r));
  return siteListPath(list) ?? (ws ? ws.replace(/\/:ws\b/, "/harbor").replace(/\/:\w+\??/g, "") || "/" : null);
}
