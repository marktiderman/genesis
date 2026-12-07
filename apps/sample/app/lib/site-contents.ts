// Site contents' crafted layer: what the generated manifest can't say well (names, groups, what an
// admin sees first). The lists themselves come from the code: `genesis registry build` finds every
// view and table, and `virtual:genesis/site` serves them (vite.config.ts, genesisRegistry()).
import type { ResourceView } from "@marktiderman/genesis-core/resource-view";
import { defineSite, type SiteList } from "@marktiderman/genesis-core/resource-view";
import { bookingsView } from "../demo/views/bookings.view";
import { clientsView } from "../demo/views/clients.view";
import { itemsView } from "./views/items.view";
import { ticketsView } from "./views/tickets.view";

export const site = defineSite({
  title: "Genesis sample",
  lists: {
    itemsView: { group: "Store", description: "The store's catalog: every item, its stock and price." },
    ticketsView: { title: "Support tickets", group: "Support" },
    clientsView: { group: "Live demo" },
    bookingsView: { group: "Live demo" },
  },
});

/** The sample's views by list id: a list's settings page shows its own. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views of any contract
export const viewsById: Record<string, ResourceView<any, any>> = { itemsView, ticketsView, clientsView, bookingsView };

/** Where a list opens: its menu entry, else the first route that renders it, with the demo's first workspace. */
export function listPath(list: SiteList): string | null {
  const to = list.menu?.[0]?.path ?? list.routes?.[0];
  return to ? to.replace(/\/:ws\b/, "/harbor").replace(/\/:\w+\??/g, "") || "/" : null;
}
