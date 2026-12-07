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
import { defineSite, toDefaultView, type SiteManifest, type SiteVisibility } from "@marktiderman/genesis-core/resource-view";
import { defineResource } from "@marktiderman/genesis-core";
import { ListSettings, ResourceViewDefaultsProvider } from "../resource-view";
import { SiteContents, SiteSettings, toggleSiteVisibility } from "../site";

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

const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1]?.textContent ?? r.textContent);

describe("SiteContents", () => {
  it("lists the app's lists, with a tab for tables with no view, system tables and what's hidden", async () => {
    localStorage.clear();
    render(<SiteContents manifest={manifest} />, { wrapper: wrap });
    expect(await screen.findByText("Orders")).toBeTruthy();
    expect(screen.getByText("Tickets")).toBeTruthy();
    expect(screen.queryByText("Invoices")).toBeNull();
    expect(screen.getByTestId("site-contents-tab-lists").textContent).toBe("Lists2");
    expect(screen.getByTestId("site-contents-tab-defaults").textContent).toBe("No view yet1");
    expect(screen.getByTestId("site-contents-tab-system").textContent).toBe("System1");
    // A guessed feature says so.
    expect(screen.getByTitle("Guessed from the code").textContent).toBe("Support?");
    fireEvent.click(screen.getByTestId("site-contents-tab-defaults"));
    expect(await screen.findByText("Invoices")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-contents-tab-system"));
    expect(await screen.findByText("Order audit")).toBeTruthy();
  });

  it("hides a list from a row's menu, and shows it again from the Hidden tab", async () => {
    let saved: SiteVisibility = {};
    const onVisibilityChange = vi.fn((next: SiteVisibility) => void (saved = next));
    const { rerender } = render(<SiteContents manifest={manifest} visibility={saved} onVisibilityChange={onVisibilityChange} />, { wrapper: wrap });
    const row = (await screen.findByText("Tickets")).closest("tr")!;
    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hide from Site contents" }));
    await waitFor(() => expect(onVisibilityChange).toHaveBeenLastCalledWith({ ticketsView: true }));
    rerender(<SiteContents manifest={manifest} visibility={saved} onVisibilityChange={onVisibilityChange} />);
    await waitFor(() => expect(screen.queryByText("Tickets")).toBeNull());
    expect(screen.getByTestId("site-contents-tab-hidden").textContent).toBe("Hidden1");
    fireEvent.click(screen.getByTestId("site-contents-tab-hidden"));
    const hidden = (await screen.findByText("Tickets")).closest("tr")!;
    fireEvent.contextMenu(hidden);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show in Site contents" }));
    // Back to the code's own choice: no entry at all.
    await waitFor(() => expect(onVisibilityChange).toHaveBeenLastCalledWith({}));
  });

  it("starts with what the app's code hid under Hidden, and opens a list", async () => {
    localStorage.clear();
    const onOpen = vi.fn();
    render(<SiteContents manifest={manifest} site={defineSite({ hide: ["ordersView"] })} onOpen={onOpen} defaultTab="hidden" />, { wrapper: wrap });
    fireEvent.click(await screen.findByText("Orders"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "ordersView", visibilityBy: "code" }));
  });
});

describe("toggleSiteVisibility", () => {
  it("records an admin's choice only where it differs from the code's", () => {
    expect(toggleSiteVisibility({}, { id: "a" }, true, false)).toEqual({ a: true });
    expect(toggleSiteVisibility({ a: true }, { id: "a" }, false, false)).toEqual({});
    expect(toggleSiteVisibility({}, { id: "a" }, false, true)).toEqual({ a: false });
  });
});

describe("SiteSettings", () => {
  it("counts the site's lists, and shows them all again", () => {
    const onReset = vi.fn();
    render(<SiteSettings manifest={manifest} visibility={{ ticketsView: true }} onResetVisibility={onReset} features={<p>Feature switches</p>} />, { wrapper: wrap });
    const nav = screen.getByRole("navigation", { name: "On this page" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["General", "Site contents", "Features and navigation"]);
    expect(screen.getByText("1 hidden")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-settings-show-all"));
    expect(onReset).toHaveBeenCalled();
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
