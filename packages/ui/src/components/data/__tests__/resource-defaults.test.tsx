// @feat:resource-defaults
/**
 * Free by default: a contract with no view written still gets a working list, a record page with
 * its display and edit forms, and the standard settings page.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createMemoryStorageAdapter, defineResource, GenesisProvider, type DataProvider } from "@marktiderman/genesis-core";
import { createLocalSavedViewStore, toDefaultRecordView, toDefaultView, type SavedViewStore } from "@marktiderman/genesis-core/resource-view";
import { RecordView, ListSettings, ResourceView, ResourceViewDefaultsProvider } from "../resource-view";

type Article = { id: string; title: string; status: "draft" | "live"; pinned: boolean; author_id: string | null; created_at: string };

const articles = defineResource<Article>()({
  name: "articles",
  key: "id",
  labelField: "title",
  description: "Pieces people read.",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "title", type: "string" },
    { name: "status", type: "string", enumValues: ["draft", "live"], hasDefault: true },
    { name: "pinned", type: "boolean", hasDefault: true },
    { name: "author_id", type: "string", nullable: true, references: { resource: "people", field: "id" } },
    { name: "created_at", type: "datetime", generated: true },
  ],
});

const ROWS: Article[] = [
  { id: "a1", title: "Getting started", status: "live", pinned: true, author_id: null, created_at: "2026-01-02T10:00:00Z" },
  { id: "a2", title: "Release notes", status: "draft", pinned: false, author_id: null, created_at: "2026-01-03T10:00:00Z" },
];

function provider(): DataProvider {
  return {
    getList: vi.fn(async () => ({ data: ROWS, total: ROWS.length })) as DataProvider["getList"],
    getOne: vi.fn(async (_r, { id }) => ({ data: ROWS.find((r) => r.id === id)! })) as DataProvider["getOne"],
    getMany: vi.fn(async () => ({ data: [] })),
    create: vi.fn(async (_r, { data }) => ({ data: { id: "new", ...(data as object) } })) as DataProvider["create"],
    update: vi.fn(async (_r, { id, data }) => ({ data: { ...ROWS[0]!, id, ...(data as object) } })) as DataProvider["update"],
    deleteOne: vi.fn(async (_r, { id }) => ({ data: { id } })),
  };
}

function wrap(p: DataProvider, savedViews?: SavedViewStore) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return ({ children }: { children: ReactNode }) => (
    <GenesisProvider provider={p} queryClient={queryClient}>
      <ResourceViewDefaultsProvider savedViews={savedViews ?? null}>{children}</ResourceViewDefaultsProvider>
    </GenesisProvider>
  );
}

const view = toDefaultView(articles);

describe("a contract with no view written", () => {
  it("is a list: its rows, a tab per status and a filter for the yes/no field", async () => {
    localStorage.clear();
    render(<ResourceView view={view} mode="table" detail="none" />, { wrapper: wrap(provider()) });
    const row = (await screen.findByText("Getting started")).closest("tr")!;
    expect(within(row).getByText("Live")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Status/ })).toBeTruthy();
    expect(screen.getByTestId("view-segment-all")).toBeTruthy();
    expect(screen.getByTestId("view-segment-draft")).toBeTruthy();
    // The yes/no field's filter, outside the table's own headers.
    expect(screen.getAllByRole("button", { name: /Pinned/ }).some((b) => !b.closest("table"))).toBe(true);
  });

  it("has a record page: its fields to read, and the editable ones in a form that saves", async () => {
    const p = provider();
    render(<RecordView view={toDefaultRecordView(articles) as never} row={ROWS[0]!} presentation="peek" />, { wrapper: wrap(p) });
    const properties = document.querySelector('[data-slot="record-page-properties"]') as HTMLElement;
    expect(within(properties).getByText("Status")).toBeTruthy();
    expect(within(properties).getByText("Created At")).toBeTruthy();
    const title = (await screen.findByTestId("resource-workspace-settings-title-input")) as HTMLInputElement;
    expect(title.value).toBe("Getting started");
    fireEvent.change(title, { target: { value: "Start here" } });
    expect(screen.getByTestId("resource-workspace-settings-status")).toBeTruthy();
    fireEvent.click(screen.getByTestId("resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalled());
    const [resource, { data }] = (p.update as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(resource).toBe("articles");
    expect(data).toEqual({ title: "Start here" });
  });

  it("has the standard settings page, with the app's sections where it gives them", async () => {
    const store = createLocalSavedViewStore({ storage: createMemoryStorageAdapter() });
    await store.forViewer!(null).save({ name: "Pinned only", scope: "personal", resource: "articles", version: 1, state: {} });
    const onOpenGrid = vi.fn();
    render(
      <ListSettings
        view={view}
        recordView={toDefaultRecordView(view)}
        navigation={<p>Shown in Content</p>}
        describeAccess={(v) => <p>Staff of the workspace see every {v.noun}.</p>}
        recycleBin={<p>Deleted articles</p>}
        history={<p>Audit trail</p>}
        onOpenGrid={onOpenGrid}
      />,
      { wrapper: wrap(provider(), store) },
    );
    const nav = screen.getByRole("navigation", { name: "On this page" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "General",
      "Columns",
      "Kinds",
      "Views",
      "Navigation",
      "Who can see and edit",
      "Recycle bin",
      "History",
      "Data",
    ]);
    expect(screen.getByText("Pieces people read.")).toBeTruthy();
    expect(screen.getByText("article, articles")).toBeTruthy();
    // Each column with its field type and rules.
    const status = screen.getByTestId("resource-settings-column-status");
    expect(within(status).getByText("Choice")).toBeTruthy();
    const author = screen.getByTestId("resource-settings-column-author_id");
    expect(within(author).getByText("Links to people")).toBeTruthy();
    expect(within(screen.getByTestId("resource-settings-column-title")).getByText("Required")).toBeTruthy();
    expect(within(screen.getByTestId("resource-settings-column-created_at")).getByText("Read-only")).toBeTruthy();
    // Kinds from the enum; the saved view from the store.
    expect(within(screen.getByTestId("resource-settings-kind-status")).getByText("Draft")).toBeTruthy();
    expect(await within(screen.getByTestId("resource-settings-saved-views")).findByText("Pinned only")).toBeTruthy();
    expect(screen.getByText("Staff of the workspace see every article.")).toBeTruthy();
    fireEvent.click(screen.getByTestId("resource-settings-open-grid"));
    expect(onOpenGrid).toHaveBeenCalled();
  });

  it("says when the saved views couldn't be read, rather than that there are none", async () => {
    const failing = { list: vi.fn(async () => { throw new Error("offline"); }), save: vi.fn(), remove: vi.fn() } as unknown as SavedViewStore;
    render(<ListSettings view={view} />, { wrapper: wrap(provider(), failing) });
    const row = screen.getByTestId("resource-settings-saved-views");
    expect(within(row).getByText("Loading saved views…")).toBeTruthy();
    expect(await within(row).findByText("The saved views couldn't be loaded.")).toBeTruthy();
    expect(within(row).queryByText("No saved views yet.")).toBeNull();
  });

  it("leaves out the sections the app gives nothing for", () => {
    render(<ListSettings view={view} />, { wrapper: wrap(provider()) });
    const nav = screen.getByRole("navigation", { name: "On this page" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["General", "Columns", "Kinds", "Views", "Data"]);
    expect(screen.getByText("This app doesn't keep saved views.")).toBeTruthy();
    expect(screen.queryByTestId("resource-settings-open-grid")).toBeNull();
  });
});
