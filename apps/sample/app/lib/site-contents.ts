// Site contents' two layers in the sample: the lists `genesis registry build` finds in the code, and
// the crafted layer (genesis.config.json's `site`: names, groups, what's on). Both arrive through
// `virtual:genesis/site` (vite.config.ts, genesisRegistry()); in `vite dev` the switches save to
// genesis.config.json, and a build shows them read-only.
import { siteDefinition, setListsHidden } from "virtual:genesis/site";
import { createSiteStore } from "@marktiderman/genesis-ui/data";
import type { ResourceView, SiteList } from "@marktiderman/genesis-core/resource-view";
import { bookingsView } from "../demo/views/bookings.view";
import { clientsView } from "../demo/views/clients.view";
import { itemsView } from "./views/items.view";
import { ticketsView } from "./views/tickets.view";

/** The crafted layer, and a save in `vite dev` (null in a build), shared by every page. */
export const useSite = createSiteStore(siteDefinition, setListsHidden);

/** The sample's views by list id: a list's settings page shows its own. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views of any contract
export const viewsById: Record<string, ResourceView<any, any>> = { itemsView, ticketsView, clientsView, bookingsView };

/** Where a list opens: its menu entry, else the first route that renders it, with the demo's first workspace. */
export function listPath(list: SiteList): string | null {
  const to = list.menu?.[0]?.path ?? list.routes?.[0];
  return to ? to.replace(/\/:ws\b/, "/harbor").replace(/\/:\w+\??/g, "") || "/" : null;
}
