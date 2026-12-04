// @feat:native-components
/**
 * NativeRecordView: one record's screen from a genesis-core page, natively.
 * - the title and the header menu come from getNativeRecordViewStackOptions;
 * - up to four sections are a segmented control, more are pushed rows;
 * - a list section is an embedded NativeResourceView filtered by the row;
 * - a settings section saves only its changed listed keys; a zero-row save is a refusal, inline;
 * - readiness is a group of checks with their tones.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataWriteError, defineResource, GenesisProvider, ViewerScope, type DataProvider, type ListParams, type Viewer } from "@marktiderman/genesis-core";
import { defineView, defineRecordView } from "@marktiderman/genesis-core/resource-view";
import { getNativeRecordViewStackOptions, NativeRecordView, NativeRecordViewMenu, parseSettingNumber } from "..";

type Brand = { id: string; name: string; website: string | null; public: boolean; is_default: boolean };
type Product = { id: string; brand_id: string; title: string };

const brands = defineResource<Brand>()({
  name: "brands",
  key: "id",
  labelField: "name",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "name", type: "string" },
    { name: "website", type: "string", widget: "url", nullable: true },
    { name: "public", type: "boolean", hasDefault: true },
    { name: "is_default", type: "boolean", hasDefault: true },
  ],
});
const products = defineResource<Product>()({
  name: "products",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "brand_id", type: "string" },
    { name: "title", type: "string" },
  ],
});

const brandsView = defineView(brands, {
  actions: [
    { name: "archive", label: "Archive", confirm: "Archive this brand?", can: (b) => (b.is_default ? "The default brand stays." : true) },
    { name: "publish", label: "Publish" },
    { name: "purge", label: "Purge", destructive: true },
  ],
});
const productsView = defineView(products);

const sections = [
  { id: "products", label: "Products", list: { view: productsView, filter: (b: Brand) => ({ brand_id: b.id }) } },
  { id: "settings", label: "Settings", settings: ["website", "public"] as const },
  { id: "activity", label: "Activity" },
];
const page = defineRecordView(brandsView, {
  sections,
  readiness: (b) => [
    { title: "Has a website", ok: !!b.website, reason: "Add the website.", tone: "danger" },
    { title: "Has a name", ok: !!b.name },
  ],
});

const brand: Brand = { id: "b1", name: "Northwind", website: null, public: false, is_default: true };

function provider(over: Partial<DataProvider> = {}): DataProvider {
  return {
    getList: vi.fn(async () => ({ data: [{ id: "p1", brand_id: "b1", title: "Kettle" }], total: 1 })) as DataProvider["getList"],
    getOne: vi.fn(async () => ({ data: brand })) as DataProvider["getOne"],
    getMany: vi.fn(async () => ({ data: [] })),
    create: vi.fn(async (_r, { data }) => ({ data: { id: "new", ...(data as object) } })) as DataProvider["create"],
    update: vi.fn(async (_r, { id, data }) => ({ data: { ...brand, id, ...(data as object) } })) as DataProvider["update"],
    deleteOne: vi.fn(async (_r, { id }) => ({ data: { id } })),
    runAction: vi.fn(async () => ({ data: brand })),
    ...over,
  };
}

function wrap(p: DataProvider) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return ({ children }: { children: ReactNode }) => (
    <GenesisProvider provider={p} queryClient={queryClient}>
      {children}
    </GenesisProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  // The react-native mock's Alert and ActionSheetIOS are module-level fns: start each test clean.
  (Alert.alert as unknown as { mockClear: () => void }).mockClear();
  (ActionSheetIOS.showActionSheetWithOptions as unknown as { mockClear: () => void }).mockClear();
});

describe("NativeRecordView", () => {
  it("puts the title in the navigation bar and the actions in the header menu", () => {
    const options = getNativeRecordViewStackOptions({ view: page, row: brand });
    expect(options.title).toBe("Northwind");
    expect(typeof options.headerRight).toBe("function");
    const none = defineRecordView(brandsView, { header: { actions: [] }, sections: [{ id: "a", label: "A" }] });
    expect(getNativeRecordViewStackOptions({ view: none, row: brand }).headerRight).toBeUndefined();
  });

  it("iOS: the menu is an action sheet; a refused action explains, a confirm asks, then the provider runs it", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    const p = provider();
    render(<NativeRecordViewMenu view={page} row={brand} />, { wrapper: wrap(p) });
    fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
    const [options, pick] = sheet.mock.calls[0]!;
    expect(options.options).toEqual(["Archive (The default brand stays.)", "Publish", "Purge", "Cancel"]);
    expect(options.cancelButtonIndex).toBe(3);
    expect(options.destructiveButtonIndex).toEqual([2]);
    pick(0);
    expect(alert).toHaveBeenLastCalledWith("Archive", "The default brand stays.");
    pick(1);
    await waitFor(() => expect(p.runAction).toHaveBeenCalledWith("brands", { id: "b1", action: "publish" }));

    alert.mockClear();
    const onAction = vi.fn();
    render(<NativeRecordViewMenu view={page} row={{ ...brand, is_default: false }} onAction={onAction} testID="menu2" />, {
      wrapper: wrap(provider()),
    });
    fireEvent.click(screen.getByTestId("menu2"));
    sheet.mock.calls.at(-1)![1](0);
    // The runner asks on its next tick, with the system alert.
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, , confirm] = alert.mock.calls[0]!;
    expect(title).toBe("Archive this brand?");
    expect(confirm!.length).toBe(2);
    expect(onAction).not.toHaveBeenCalled();
    confirm![1]!.onPress!();
    await waitFor(() => expect(onAction).toHaveBeenCalledWith("archive", { ...brand, is_default: false }));
  });

  it("runs an action at the version the record was read at", async () => {
    // @feat:declared-data-access
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    const p = provider({ capabilities: vi.fn(async () => ({ search: true, sort: true, filterOperators: [], bulkWrites: false, versionedWrites: true, compositeKeys: false, actions: true, version: { field: "name", kind: "timestamp" as const } })), });
    render(<NativeRecordViewMenu view={page} row={brand} />, { wrapper: wrap(p) });
    await waitFor(() => expect(p.capabilities).toHaveBeenCalled());
    // Let the capabilities answer land before the click, as a person's would.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
    sheet.mock.calls[0]![1](1);
    await waitFor(() => expect(p.runAction).toHaveBeenCalledWith("brands", { id: "b1", action: "publish", expectedVersion: "Northwind" }));
    sheet.mockRestore();
  });

  it("Android: the menu is a sheet of rows, never an alert with too many buttons", async () => {
    const os = Platform.OS;
    Platform.OS = "android";
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      const p = provider();
      render(<NativeRecordViewMenu view={page} row={{ ...brand, is_default: false }} />, { wrapper: wrap(p) });
      fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
      expect(alert).not.toHaveBeenCalled();
      expect((await screen.findByTestId("native-resource-workspace-menu-purge")).textContent).toContain("Purge");
      fireEvent.click(screen.getByTestId("native-resource-workspace-menu-publish"));
      await waitFor(() => expect(p.runAction).toHaveBeenCalledTimes(1));
    } finally {
      Platform.OS = os;
    }
  });

  it("runs one action at a time", async () => {
    let finish!: () => void;
    const runAction = vi.fn(() => new Promise<{ data: null }>((resolve) => (finish = () => resolve({ data: null }))));
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    render(<NativeRecordViewMenu view={page} row={brand} />, { wrapper: wrap(provider({ runAction: runAction as never })) });
    fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
    const pick = sheet.mock.calls[0]![1];
    pick(1);
    pick(1);
    await waitFor(() => expect(runAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("native-resource-workspace-menu").getAttribute("aria-disabled")).toBe("true"));
    finish();
    await waitFor(() => expect(screen.getByTestId("native-resource-workspace-menu").getAttribute("aria-disabled")).not.toBe("true"));
  });

  it("names accessibility actions with a prefix, so 'activate' can't take over the button", async () => {
    const view = defineView(brands, { actions: [{ name: "activate", label: "Activate" }] });
    const ws = defineRecordView(view, { sections: [{ id: "a", label: "A" }] });
    const p = provider();
    render(<NativeRecordViewMenu view={ws} row={brand} />, { wrapper: wrap(p) });
    const button = screen.getByTestId("native-resource-workspace-menu");
    expect(button.getAttribute("data-a11y-actions")).toBe("action:activate");
    // The platform's own "activate" does nothing here; the prefixed one runs the action.
    button.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "activate" }));
    expect(p.runAction).not.toHaveBeenCalled();
    button.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "action:activate" }));
    await waitFor(() => expect(p.runAction).toHaveBeenCalledWith("brands", { id: "b1", action: "activate" }));
  });

  it("offers no provider action until the provider's capabilities arrive", async () => {
    // @feat:declared-data-access
    let answer: (c: Awaited<ReturnType<NonNullable<DataProvider["capabilities"]>>>) => void = () => {};
    const p = provider({ capabilities: vi.fn(() => new Promise((resolve) => (answer = resolve))) as DataProvider["capabilities"] });
    render(<NativeRecordViewMenu view={page} row={brand} testID="late" />, { wrapper: wrap(p) });
    expect(screen.queryByTestId("late")).toBeNull();
    answer({ search: true, sort: true, filterOperators: [], bulkWrites: false, versionedWrites: false, compositeKeys: false, actions: true });
    expect(await screen.findByTestId("late")).toBeTruthy();
  });

  it("hides actions when nothing can run them, or the screen turns them off", () => {
    render(<NativeRecordViewMenu view={page} row={brand} testID="none" />, { wrapper: wrap(provider({ runAction: undefined })) });
    expect(screen.queryByTestId("none")).toBeNull();
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    render(<NativeRecordViewMenu view={page} row={brand} can={(name) => name !== "publish"} />, { wrapper: wrap(provider()) });
    fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
    expect(sheet.mock.calls.at(-1)![0].options).not.toContain("Publish");
  });

  it("shows up to four sections as a segmented control, and the readiness checks", () => {
    render(<NativeRecordView view={page} row={brand} section="activity" slots={{ activity: <></> }} switcher={<></>} />, {
      wrapper: wrap(provider()),
    });
    const control = screen.getByTestId("native-resource-workspace-sections");
    expect(within(control).getByTestId("native-resource-workspace-sections-option-settings")).toBeTruthy();
    expect(screen.getByTestId("native-resource-workspace-readiness").textContent).toBe("1 problem to fix");
    expect(screen.getByTestId("native-resource-workspace-check-0-chip").textContent).toBe("To do");
    expect(screen.getByText("Add the website.")).toBeTruthy();
    expect(screen.getByTestId("native-resource-workspace-check-1-chip").textContent).toBe("Done");
  });

  it("shows the summary chip alone once every check is met", () => {
    render(<NativeRecordView view={page} row={{ ...brand, website: "https://x.example" }} section="activity" messages={{ ready: "Ready to go" }} />, {
      wrapper: wrap(provider()),
    });
    expect(screen.getByTestId("native-resource-workspace-readiness").textContent).toBe("Ready to go");
    expect(screen.queryByTestId("native-resource-workspace-checks")).toBeNull();
  });

  it("pushes sections when there are more than four", () => {
    const wide = defineRecordView(brandsView, {
      sections: ["a", "b", "c", "d", "e"].map((id) => ({ id, label: id.toUpperCase() })),
    });
    const onOpenSection = vi.fn();
    render(<NativeRecordView view={wide} row={brand} onOpenSection={onOpenSection} />, { wrapper: wrap(provider()) });
    expect(screen.queryByTestId("native-resource-workspace-sections-option-a")).toBeNull();
    fireEvent.click(screen.getByTestId("native-resource-workspace-section-e"));
    expect(onOpenSection).toHaveBeenCalledWith("e");
  });

  it("draws a list section as an embedded NativeResourceView filtered by the row", async () => {
    const p = provider();
    render(<NativeRecordView view={page} row={brand} />, { wrapper: wrap(p) });
    expect(await screen.findByText("Kettle")).toBeTruthy();
    const params = (p.getList as ReturnType<typeof vi.fn>).mock.calls[0]![1] as ListParams;
    expect(params.filters).toContainEqual({ field: "brand_id", operator: "eq", value: "b1" });
  });

  it("switches sections and saves only the changed listed keys", async () => {
    const p = provider();
    const onSaved = vi.fn();
    render(<NativeRecordView view={page} row={brand} onSaved={onSaved} />, { wrapper: wrap(p) });
    fireEvent.click(screen.getByTestId("native-resource-workspace-sections-option-settings"));
    const input = screen.getByTestId("native-resource-workspace-settings-website-input");
    fireEvent.change(input, { target: { value: "https://northwind.example" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalledWith("brands", { id: "b1", data: { website: "https://northwind.example" } }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("keeps the whole screen, the top included, in a scroll view iOS insets below the navigation bar", async () => {
    const { unmount } = render(<NativeRecordView view={page} row={brand} section="settings" />, { wrapper: wrap(provider()) });
    const scroll = screen.getByTestId("native-resource-workspace-scroll");
    expect(scroll.getAttribute("contentInsetAdjustmentBehavior")).toBe("automatic");
    expect(within(scroll).getByTestId("native-resource-workspace-sections")).toBeTruthy();
    expect(within(scroll).getByTestId("native-resource-workspace-settings-website-input")).toBeTruthy();
    unmount();

    // A list section is its own (inset) list, with the top as its header.
    render(<NativeRecordView view={page} row={brand} lists={{ products: { header: <span data-testid="extra-header" /> } }} />, {
      wrapper: wrap(provider()),
    });
    expect(await screen.findByText("Kettle")).toBeTruthy();
    expect(screen.queryByTestId("native-resource-workspace-scroll")).toBeNull();
    const list = screen.getByTestId("native-resource-workspace-list");
    expect(within(list).getByTestId("native-resource-workspace-sections")).toBeTruthy();
    expect(within(list).getByTestId("extra-header")).toBeTruthy();
  });

  it("lets taps through to a section's buttons while the keyboard is up, and lets a slot own its scroll view", () => {
    const { unmount } = render(<NativeRecordView view={page} row={brand} section="activity" slots={{ activity: <span data-testid="feed" /> }} />, {
      wrapper: wrap(provider()),
    });
    const scroll = screen.getByTestId("native-resource-workspace-scroll");
    expect(scroll.getAttribute("keyboardShouldPersistTaps")).toBe("handled");
    expect(within(scroll).getByTestId("feed")).toBeTruthy();
    unmount();

    // A function slot gets the top for its own list's header; no outer scroll view to nest it in.
    render(
      <NativeRecordView
        view={page}
        row={brand}
        section="activity"
        slots={{ activity: (top) => <div data-testid="own-list">{top}</div> }}
      />,
      { wrapper: wrap(provider()) },
    );
    expect(screen.queryByTestId("native-resource-workspace-scroll")).toBeNull();
    expect(within(screen.getByTestId("own-list")).getByTestId("native-resource-workspace-sections")).toBeTruthy();
  });

  it("a conflict opens the conflict sheet: theirs above mine, then keep mine at the new version", async () => {
    let calls = 0;
    const update = vi.fn(async (_r: string, params: { id: unknown; data: unknown; expectedVersion?: string }) => {
      calls += 1;
      if (calls === 1) {
        throw new DataWriteError("conflict", "Someone else changed this brand after you opened it.", {
          current: { ...brand, website: "https://theirs.example" },
          currentVersion: "7",
        });
      }
      return { data: { ...brand, ...(params.data as object) } };
    });
    const p = provider({ update: update as unknown as DataProvider["update"] });
    render(<NativeRecordView view={page} row={brand} section="settings" />, { wrapper: wrap(p) });
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://mine.example" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    const field = await screen.findByTestId("native-resource-workspace-settings-conflict-field-website");
    expect(field.textContent).toMatch(/Theirs.*theirs\.example.*Yours.*mine\.example/);
    expect(screen.queryByTestId("native-resource-workspace-settings-refusal")).toBeNull();
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-conflict-keep-mine"));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls[1]![1]).toMatchObject({ data: { website: "https://mine.example" }, expectedVersion: "7" });
  });

  it("take theirs drops the section's edits", async () => {
    const update = vi.fn(async () => {
      throw new DataWriteError("conflict", "x", { current: { ...brand, website: "https://theirs.example" }, currentVersion: "7" });
    });
    const p = provider({ update: update as unknown as DataProvider["update"] });
    render(<NativeRecordView view={page} row={brand} section="settings" />, { wrapper: wrap(p) });
    const input = screen.getByTestId("native-resource-workspace-settings-website-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "https://mine.example" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    fireEvent.click(await screen.findByTestId("native-resource-workspace-settings-conflict-take-theirs"));
    await waitFor(() => expect(screen.queryByTestId("native-resource-workspace-settings-conflict-field-website")).toBeNull());
    // Their value at once, before the record refetches.
    expect((screen.getByTestId("native-resource-workspace-settings-website-input") as HTMLInputElement).value).toBe("https://theirs.example");
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("checks a settings save against the row the edit started on, not one that refreshed meanwhile", async () => {
    const p = provider({
      capabilities: vi.fn(async () => ({
        search: false,
        sort: false,
        filterOperators: [],
        bulkWrites: false,
        versionedWrites: true,
        compositeKeys: false,
        version: { field: "version", kind: "integer" as const },
      })),
    });
    const start = { ...brand, is_default: false, version: 1 };
    const { rerender } = render(<NativeRecordView view={page} row={start} section="settings" />, { wrapper: wrap(p) });
    await waitFor(() => expect(p.capabilities).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://mine.example" } });
    rerender(<NativeRecordView view={page} row={{ ...start, public: true, version: 2 }} section="settings" />);
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalledTimes(1));
    expect((p.update as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toMatchObject({ expectedVersion: "1" });
  });

  it("saves settings through the resource's write path: the version it commits reaches every cached copy", async () => {
    const p = provider({
      capabilities: vi.fn(async () => ({
        search: false,
        sort: false,
        filterOperators: [],
        bulkWrites: false,
        versionedWrites: true,
        compositeKeys: false,
        version: { field: "version", kind: "integer" as const },
      })),
      update: vi.fn(async (_r: string, params: { data: unknown }) => ({ data: { ...brand, is_default: false, ...(params.data as object), version: 2 } })) as unknown as DataProvider["update"],
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    // Another screen's list of brands, read at version 1.
    const listKey = ["brands", "list", { pagination: { page: 1, perPage: 25 } }];
    queryClient.setQueryData(listKey, { data: [{ ...brand, is_default: false, version: 1 }], total: 1 });
    render(
      <GenesisProvider provider={p} queryClient={queryClient}>
        <NativeRecordView view={page} row={{ ...brand, is_default: false, version: 1 }} section="settings" />
      </GenesisProvider>,
    );
    await waitFor(() => expect(p.capabilities).toHaveBeenCalled());
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://mine.example" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalledTimes(1));
    expect((p.update as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toMatchObject({ expectedVersion: "1" });
    // The list's copy carries the version this save left, so the next write of the row from that
    // list is checked against it, not a false conflict with this save.
    await waitFor(() => expect((queryClient.getQueryData(listKey) as { data: { version: unknown }[] }).data[0]!.version).toBe(2));
  });

  it("shows a zero-row save as a refusal, inline", async () => {
    const p = provider({ update: vi.fn(async () => ({ data: null })) as unknown as DataProvider["update"] });
    render(<NativeRecordView view={page} row={brand} section="settings" />, { wrapper: wrap(p) });
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://x.example" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    expect((await screen.findByTestId("native-resource-workspace-settings-refusal")).textContent).toContain("This brand was not changed.");
  });

  it("sends only the fields edited, so a refreshed row's other values aren't overwritten", async () => {
    const p = provider();
    const editable = { ...brand, is_default: false };
    const { rerender } = render(<NativeRecordView view={page} row={editable} section="settings" />, { wrapper: wrap(p) });
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://mine.example" } });
    // Someone else turns public on meanwhile; the refreshed row carries it.
    rerender(<NativeRecordView view={page} row={{ ...editable, public: true }} section="settings" />);
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalledWith("brands", { id: "b1", data: { website: "https://mine.example" } }));
  });
});

describe("NativeRecordView review fixes", () => {
  const locking = defineRecordView(
    defineView(brands, {
      fields: { website: { visible: (v) => v["public"] === true } },
      can: { update: (b) => (b.is_default ? "Locked." : true) },
    }),
    { sections: [{ id: "settings", label: "Settings", settings: ["public", "website", "name"] }] },
  );

  it("shows settings read-only with the reason when the view refuses update", () => {
    render(<NativeRecordView view={locking} row={brand} />, { wrapper: wrap(provider()) });
    expect(screen.getByTestId("native-resource-workspace-settings-locked").textContent).toContain("Locked.");
    expect(screen.queryByTestId("native-resource-workspace-settings-save")).toBeNull();
  });

  it("leaves a field hidden by `visible` out of the save", async () => {
    const p = provider();
    render(<NativeRecordView view={locking} row={{ ...brand, is_default: false, public: true }} />, { wrapper: wrap(p) });
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-website-input"), { target: { value: "https://x.example" } });
    fireEvent.change(screen.getByTestId("native-resource-workspace-settings-name-input"), { target: { value: "Southwind" } });
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-public-input"));
    expect(screen.queryByTestId("native-resource-workspace-settings-website-input")).toBeNull();
    fireEvent.click(screen.getByTestId("native-resource-workspace-settings-save"));
    await waitFor(() => expect(p.update).toHaveBeenCalledWith("brands", { id: "b1", data: { public: false, name: "Southwind" } }));
  });

  it("opens a section in place with a way back when there are more than four and no onOpenSection", () => {
    const wide = defineRecordView(brandsView, { sections: ["a", "b", "c", "d", "e"].map((id) => ({ id, label: id.toUpperCase() })) });
    render(<NativeRecordView view={wide} row={brand} slots={{ e: <p>Section E</p> }} />, { wrapper: wrap(provider()) });
    fireEvent.click(screen.getByTestId("native-resource-workspace-section-e"));
    expect(screen.getByText("Section E")).toBeTruthy();
    fireEvent.click(screen.getByTestId("native-resource-workspace-all-sections"));
    expect(screen.getByTestId("native-resource-workspace-section-a")).toBeTruthy();
  });

  it("parses a number as typed, comma decimals too, never NaN", () => {
    expect(parseSettingNumber("1.5")).toBe(1.5);
    expect(parseSettingNumber("1,50")).toBe(1.5);
    expect(parseSettingNumber(" -2 ")).toBe(-2);
    expect(parseSettingNumber("1,5,0")).toBeNull();
    expect(parseSettingNumber("abc")).toBeNull();
    expect(parseSettingNumber("")).toBeNull();
  });
});

describe("NativeRecordView when only the viewer's roles change", () => {
  const isEditor = (v?: Viewer) => ((v?.roles as { teamRoles?: readonly string[] } | undefined)?.teamRoles ?? []).includes("editor");
  const guarded = defineRecordView(
    defineView(brands, {
      can: { update: (_b, v) => (isEditor(v) ? true : "Only editors change brands.") },
      actions: [{ name: "publish", label: "Publish", can: (_b, v) => (isEditor(v) ? true : "Only editors publish.") }],
    }),
    { sections: [{ id: "settings", label: "Settings", settings: ["name"] }] },
  );

  // ViewerScope keeps the same viewer's screen mounted when the roles change, so the menu's action
  // guards and the settings' update guard must be asked again with the new viewer.
  it("asks the action and settings guards again, without remounting", async () => {
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    let mounts = 0;
    function Mounts() {
      useState(() => (mounts += 1));
      return null;
    }
    const Base = wrap(provider());
    const at = (roles?: { teamRoles: string[] }) => (
      <Base>
        <ViewerScope viewer="ann" roles={roles as never}>
          <Mounts />
          <NativeRecordViewMenu view={guarded} row={brand} />
          <NativeRecordView view={guarded} row={brand} />
        </ViewerScope>
      </Base>
    );
    const menu = () => {
      fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
      return sheet.mock.calls.at(-1)![0].options;
    };
    const locked = () => screen.queryByTestId("native-resource-workspace-settings-locked")?.textContent ?? null;
    const name = () => screen.getByTestId("native-resource-workspace-settings-name-input") as HTMLInputElement;
    const save = () => screen.queryByTestId("native-resource-workspace-settings-save");

    // Roles not known yet: the action is refused with its reason, the settings are read-only.
    const { rerender } = render(at(undefined));
    expect(menu()).toEqual(["Publish (Only editors publish.)", "Cancel"]);
    expect(locked()).toContain("Only editors change brands.");
    expect(name().disabled).toBe(true);
    expect(save()).toBeNull();

    // Roles arrive (undefined → editor): the same mounted screen allows both.
    rerender(at({ teamRoles: ["editor"] }));
    await waitFor(() => expect(locked()).toBeNull());
    expect(menu()).toEqual(["Publish", "Cancel"]);
    expect(name().disabled).toBe(false);
    expect(save()).toBeTruthy();

    // Roles change (editor → reader): refused and read-only again, still the same mount.
    rerender(at({ teamRoles: ["reader"] }));
    await waitFor(() => expect(locked()).toContain("Only editors change brands."));
    expect(menu()).toEqual(["Publish (Only editors publish.)", "Cancel"]);
    expect(name().disabled).toBe(true);
    expect(save()).toBeNull();
    expect(mounts).toBe(1);
  });
});
