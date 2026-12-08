// @feat:site-contents
/**
 * Site contents: every list the app has, from the generated manifest, the app's crafted layer and
 * an admin's hide and show; Site settings' counts; ListSettings' "Show in Site contents" switch.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { GenesisProvider, type DataProvider } from "@marktiderman/genesis-core";
import { defineSite, toDefaultView, type SiteDefinition, type SiteManifest } from "@marktiderman/genesis-core/resource-view";
import { defineResource } from "@marktiderman/genesis-core";
import { ListSettings, ResourceViewDefaultsProvider } from "../resource-view";
import { SiteContents, SiteListPage, SiteSettings, siteListPath } from "../site";

const manifest: SiteManifest = {
  schema: 1,
  app: "acme-app",
  lists: [
    { id: "ordersView", title: "Orders", kind: "list", table: "public.orders", menu: [{ title: "Orders", path: "/orders" }], feature: { id: "sales", title: "Sales", confidence: "exact" } },
    { id: "ticketsView", title: "Tickets", kind: "list", table: "public.tickets", feature: { id: "support", title: "Support", status: "beta", confidence: "heuristic" } },
    { id: "table:public.invoices", title: "Invoices", kind: "default", table: "public.invoices" },
    { id: "table:public.order_audit", title: "Order audit", kind: "default", table: "public.order_audit" },
  ],
};

const noData: DataProvider = {
  getList: vi.fn(async () => ({ data: [], total: 0 })),
  getOne: vi.fn(),
  getMany: vi.fn(async () => ({ data: [] })),
  create: vi.fn(),
  update: vi.fn(),
  deleteOne: vi.fn(),
} as unknown as DataProvider;

function wrap({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <GenesisProvider provider={noData} queryClient={queryClient}>
      <ResourceViewDefaultsProvider savedViews={null}>{children}</ResourceViewDefaultsProvider>
    </GenesisProvider>
  );
}


describe("SiteContents", () => {
  it("shows the lists that are shown, with nothing to change, and filters by type", async () => {
    render(<SiteContents manifest={manifest} />, { wrapper: wrap });
    expect(await screen.findByText("Orders")).toBeTruthy();
    expect(screen.getByText("Tickets")).toBeTruthy();
    expect(screen.getByText("Invoices")).toBeTruthy();
    // A system table is hidden by default.
    expect(screen.queryByText("Order audit")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByTestId("site-contents-tab-hidden")).toBeNull();
    // Nowhere to save: no editor.
    expect(screen.queryByTestId("site-contents-edit-visibility")).toBeNull();
    expect(screen.getByText(/set in genesis.config.json's site block/)).toBeTruthy();
    // A guessed feature says so.
    expect(screen.getByTitle("Guessed from the code").textContent).toBe("Support?");
    fireEvent.click(screen.getByTestId("site-contents-kind-default"));
    await waitFor(() => expect(screen.queryByText("Orders")).toBeNull());
    expect(screen.getByText("Invoices")).toBeTruthy();
  });

  it("edits visibility in a second step: every list with a switch, saved together, then back", async () => {
    let site: SiteDefinition = {};
    const onHiddenChange = vi.fn(async (changes: Record<string, boolean | null>) => {
      site = { lists: Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== null).map(([id, hidden]) => [id, { hidden: hidden! }])) };
      return site;
    });
    const { rerender } = render(<SiteContents manifest={manifest} site={site} onHiddenChange={onHiddenChange} />, { wrapper: wrap });
    fireEvent.click(await screen.findByTestId("site-contents-edit-visibility"));
    // Every list, hidden ones too.
    expect(await screen.findByText("Order audit")).toBeTruthy();
    expect(screen.getByTestId("site-contents-tab-all").textContent).toBe("All4");
    fireEvent.click(screen.getByTestId("site-contents-switch-ticketsView"));
    fireEvent.click(screen.getByTestId("site-contents-switch-table:public.order_audit"));
    expect(screen.getAllByText("Unsaved")).toHaveLength(2);
    expect(screen.getByText(/2 unsaved changes/)).toBeTruthy();
    // Nothing saved until Save.
    expect(onHiddenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("site-contents-save"));
    await waitFor(() => expect(onHiddenChange).toHaveBeenCalledWith({ ticketsView: true, "table:public.order_audit": false }));
    rerender(<SiteContents manifest={manifest} site={site} onHiddenChange={onHiddenChange} />);
    // Back to the lists, as saved.
    await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
    expect(screen.queryByText("Tickets")).toBeNull();
    expect(screen.getByText("Order audit")).toBeTruthy();
    expect(onHiddenChange).toHaveBeenCalledTimes(1);
  });

  it("cancels without saving, and says when a save fails", async () => {
    const onHiddenChange = vi.fn(async () => {
      throw new Error("disk full");
    });
    render(<SiteContents manifest={manifest} site={defineSite({ hide: ["ordersView"] })} onHiddenChange={onHiddenChange} defaultEditing="hidden" />, { wrapper: wrap });
    // Opened on the editor's Hidden tab.
    fireEvent.contextMenu((await screen.findByText("Orders")).closest("tr")!);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show" }));
    expect(await screen.findByText("Unsaved")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-contents-save"));
    await waitFor(() => expect(onHiddenChange).toHaveBeenCalledWith({ ordersView: false }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not saved: disk full");
    // Still editing, change kept; Cancel drops it.
    expect(screen.getByText("Unsaved")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-contents-cancel"));
    await waitFor(() => expect(screen.queryByRole("switch")).toBeNull());
    expect(screen.queryByText("Orders")).toBeNull();
  });

  it("opens a list", async () => {
    const onOpen = vi.fn();
    render(<SiteContents manifest={manifest} onOpen={onOpen} />, { wrapper: wrap });
    fireEvent.click(await screen.findByTestId("site-contents-open-ordersView"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "ordersView", hidden: false }));
  });
});

describe("SiteSettings", () => {
  it("counts what's on and off, and opens the hidden lists", () => {
    const onOpenContents = vi.fn();
    render(<SiteSettings manifest={manifest} site={defineSite({ lists: { ticketsView: { hidden: true } } })} onOpenContents={onOpenContents} features={<p>Feature switches</p>} />, { wrapper: wrap });
    const nav = screen.getByRole("navigation", { name: "On this page" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["General", "Site contents", "Features and navigation"]);
    expect(screen.getByText("2 hidden")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-settings-show-hidden"));
    expect(onOpenContents).toHaveBeenCalledWith("hidden");
  });
});

describe("ListSettings' Site contents switch", () => {
  it("shows and hides the list under Navigation", () => {
    const view = toDefaultView(defineResource<{ id: string; title: string }>()({ name: "notes", key: "id", fields: [{ name: "id", type: "string" }, { name: "title", type: "string" }] }));
    const onChange = vi.fn();
    render(<ListSettings view={view} siteVisibility={{ hidden: false, onChange }} />, { wrapper: wrap });
    const toggle = screen.getByTestId("list-settings-show-in-site");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe("SiteContents while the site loads", () => {
  it("says it's loading, then shows the load's error", () => {
    const { rerender } = render(<SiteContents manifest={null} />, { wrapper: wrap });
    expect(screen.getAllByText("Loading the site's lists…")[0]).toBeTruthy();
    rerender(<SiteContents manifest={null} error="Not allowed." />);
    expect(screen.getByText("Not allowed.")).toBeTruthy();
  });
});

describe("SiteListPage", () => {
  it("shows what the manifest knows, opens the list and hides it", async () => {
    const onHiddenChange = vi.fn(async () => {});
    const onOpenList = vi.fn();
    const onOpenContents = vi.fn();
    render(<SiteListPage id="ordersView" manifest={manifest} onHiddenChange={onHiddenChange} onOpenList={onOpenList} onOpenContents={onOpenContents} />, { wrapper: wrap });
    expect(screen.getByText("Orders settings")).toBeTruthy();
    expect(screen.getByText("public.orders")).toBeTruthy();
    expect(screen.getByText("Orders · /orders")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-list-open"));
    expect(onOpenList).toHaveBeenCalledWith("/orders", expect.objectContaining({ id: "ordersView" }));
    fireEvent.click(screen.getByTestId("site-list-contents"));
    expect(onOpenContents).toHaveBeenCalled();
    const toggle = screen.getByTestId("site-list-visibility");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(onHiddenChange).toHaveBeenCalledWith({ ordersView: true }));
  });

  it("is read-only with nowhere to save, and says when the list isn't there", () => {
    const { rerender } = render(<SiteListPage id="ticketsView" manifest={manifest} />, { wrapper: wrap });
    expect((screen.getByTestId("site-list-visibility") as HTMLButtonElement).disabled).toBe(true);
    // No menu entry or plain route: nowhere to open.
    expect(screen.queryByTestId("site-list-open")).toBeNull();
    rerender(<SiteListPage id="nope" manifest={manifest} />);
    expect(screen.getAllByText("List not found").length).toBeGreaterThan(0);
    rerender(<SiteListPage id="ordersView" manifest={null} />);
    expect(screen.getAllByText("Loading the site's lists…")[0]).toBeTruthy();
  });

  it("opens a list at its menu entry, else a route with no parameters", () => {
    expect(siteListPath({ ...manifest.lists[1]!, routes: ["/t/:id", "/tickets"] } as never)).toBe("/tickets");
    expect(siteListPath({ ...manifest.lists[1]!, routes: ["/t/$id"] } as never)).toBeNull();
  });
});
