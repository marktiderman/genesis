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
import { SiteContents, SiteSettings } from "../site";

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
  it("shows what's on under Active, system tables under Hidden, and filters by type", async () => {
    render(<SiteContents manifest={manifest} />, { wrapper: wrap });
    expect(await screen.findByText("Orders")).toBeTruthy();
    expect(screen.getByText("Tickets")).toBeTruthy();
    expect(screen.getByText("Invoices")).toBeTruthy();
    expect(screen.queryByText("Order audit")).toBeNull();
    expect(screen.getByTestId("site-contents-tab-active").textContent).toBe("Active3");
    expect(screen.getByTestId("site-contents-tab-hidden").textContent).toBe("Hidden1");
    // A guessed feature says so.
    expect(screen.getByTitle("Guessed from the code").textContent).toBe("Support?");
    fireEvent.click(screen.getByTestId("site-contents-kind-default"));
    await waitFor(() => expect(screen.queryByText("Orders")).toBeNull());
    expect(screen.getByText("Invoices")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-contents-kind-all"));
    fireEvent.click(screen.getByTestId("site-contents-tab-hidden"));
    expect(await screen.findByText("Order audit")).toBeTruthy();
    expect(screen.getByText("Off by default")).toBeTruthy();
    // Without a way to save, the switches are read-only.
    expect((screen.getByTestId("site-contents-switch-table:public.order_audit") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/switches save it from the dev server/)).toBeTruthy();
  });

  it("turns a list off with its switch, at once, and saves only what differs from the default", async () => {
    let site: SiteDefinition = {};
    const onHiddenChange = vi.fn(async (changes: Record<string, boolean | null>) => {
      site = { lists: Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== null).map(([id, hidden]) => [id, { hidden: hidden! }])) };
      return site;
    });
    const { rerender } = render(<SiteContents manifest={manifest} site={site} onHiddenChange={onHiddenChange} />, { wrapper: wrap });
    fireEvent.click(await screen.findByTestId("site-contents-switch-ticketsView"));
    expect(onHiddenChange).toHaveBeenLastCalledWith({ ticketsView: true });
    await waitFor(() => expect(screen.queryByText("Tickets")).toBeNull());
    rerender(<SiteContents manifest={manifest} site={site} onHiddenChange={onHiddenChange} />);
    expect(screen.getByTestId("site-contents-tab-hidden").textContent).toBe("Hidden2");
    // A system table turned on is written; turned off again, its entry goes.
    fireEvent.click(screen.getByTestId("site-contents-tab-hidden"));
    fireEvent.click(await screen.findByTestId("site-contents-switch-table:public.order_audit"));
    expect(onHiddenChange).toHaveBeenLastCalledWith({ "table:public.order_audit": false });
  });

  it("turns a list on from a row's menu, and says when the save fails", async () => {
    const onHiddenChange = vi.fn(async () => {
      throw new Error("disk full");
    });
    render(<SiteContents manifest={manifest} site={defineSite({ hide: ["ordersView"] })} onHiddenChange={onHiddenChange} defaultTab="hidden" />, { wrapper: wrap });
    fireEvent.contextMenu((await screen.findByText("Orders")).closest("tr")!);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Turn on" }));
    await waitFor(() => expect(onHiddenChange).toHaveBeenCalledWith({ ordersView: false }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not saved: disk full");
    // Back where it was.
    expect(screen.getByText("Orders")).toBeTruthy();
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
    expect(screen.getByText("2 off")).toBeTruthy();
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
