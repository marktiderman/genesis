// @feat: site-contents
import { describe, expect, it } from "vitest";
import { defineResource } from "../schema/types";
import { defaultColumns, toDefaultView } from "../resource-view/defaults";
import { defineSite, isSiteManifest, listHiddenChange, plainDescription, resolveSiteLists, siteCounts, withListsHidden, type SiteManifest } from "../resource-view/site";

const manifest: SiteManifest = {
  schema: 1,
  app: "sample-app",
  lists: [
    { id: "ordersView", title: "Orders", kind: "list", table: "public.orders", view: "ordersView", feature: { id: "orders", title: "Orders" } },
    { id: "calendarView", title: "Calendar", kind: "list", table: "public.calendar_events", feature: { id: "calendar-sync", title: "Calendar sync" } },
    { id: "bookingsCalendarView", title: "Calendar", kind: "list", table: "public.bookings", feature: { id: "bookings", title: "Bookings" } },
    { id: "table:public.invoices", title: "Invoices", kind: "default", table: "public.invoices", description: "What a customer owes (docs/adr/0009). Paid ones stay." },
    { id: "table:public.order_audit", title: "Order audit", kind: "default", table: "public.order_audit" },
    { id: "table:public.push_receipts", title: "Push receipts", kind: "default", table: "public.push_receipts" },
    { id: "table:private.jobs", title: "Jobs", kind: "default", table: "private.jobs" },
  ],
};

describe("resolveSiteLists", () => {
  it("keeps the generated lists, and files plumbing and other schemas as system", () => {
    const lists = resolveSiteLists(manifest);
    const kind = Object.fromEntries(lists.map((l) => [l.id, l.kind]));
    expect(kind).toEqual({
      ordersView: "list",
      calendarView: "list",
      bookingsCalendarView: "list",
      "table:public.invoices": "default",
      "table:public.order_audit": "system",
      "table:public.push_receipts": "system",
      "table:private.jobs": "system",
    });
    // System tables are off until the app turns one on.
    expect(lists.filter((l) => l.hidden).map((l) => l.id).sort()).toEqual(["table:private.jobs", "table:public.order_audit", "table:public.push_receipts"]);
    expect(siteCounts(lists)).toEqual({ active: 4, hidden: 3, lists: 3, defaults: 1, system: 0 });
  });

  it("tells two lists with one title apart by their feature", () => {
    const titles = resolveSiteLists(manifest).filter((l) => l.kind === "list").map((l) => l.title);
    expect(titles).toEqual(["Calendar (Bookings)", "Calendar (Calendar sync)", "Orders"]);
  });

  it("cleans a generated description to its first sentence, without file references", () => {
    const invoices = resolveSiteLists(manifest).find((l) => l.id === "table:public.invoices")!;
    expect(invoices.description).toBe("What a customer owes.");
    expect(plainDescription("Uses `orders` rows. More.")).toBe("Uses orders rows.");
  });

  it("lets the app's crafted layer name, group, hide and reclassify", () => {
    const site = defineSite({
      lists: {
        calendarView: { title: "Team calendar", group: "Team" },
        "table:public.invoices": { description: "Bills sent to customers.", hidden: true },
        "table:public.order_audit": { kind: "default" },
      },
      hide: ["ordersView"],
    });
    const lists = resolveSiteLists(manifest, site);
    const by = (id: string) => lists.find((l) => l.id === id)!;
    expect(by("calendarView")).toMatchObject({ title: "Team calendar", group: "Team" });
    // The other Calendar is the only one left with that title, so it keeps it.
    expect(by("bookingsCalendarView").title).toBe("Calendar");
    expect(by("table:public.invoices")).toMatchObject({ description: "Bills sent to customers.", hidden: true, hiddenByDefault: false });
    expect(by("ordersView")).toMatchObject({ hidden: true, hiddenByDefault: true });
    expect(by("table:public.order_audit")).toMatchObject({ kind: "default", hidden: false });
  });

  it("turns a system table on, and a list off, from the crafted layer", () => {
    const lists = resolveSiteLists(manifest, defineSite({ lists: { "table:public.push_receipts": { hidden: false }, calendarView: { hidden: true } } }));
    const by = (id: string) => lists.find((l) => l.id === id)!;
    expect(by("table:public.push_receipts")).toMatchObject({ kind: "system", hidden: false, hiddenByDefault: true });
    expect(by("calendarView")).toMatchObject({ hidden: true, hiddenByDefault: false });
    expect(siteCounts(lists)).toEqual({ active: 4, hidden: 3, lists: 2, defaults: 1, system: 1 });
  });

  it("adds the app's system patterns to Genesis's, or replaces them", () => {
    const mine = resolveSiteLists(manifest, defineSite({ system: ["invoices"] }));
    expect(mine.find((l) => l.id === "table:public.invoices")!.kind).toBe("system");
    const none = resolveSiteLists(manifest, defineSite({ systemPatterns: false }));
    expect(none.find((l) => l.id === "table:public.order_audit")!.kind).toBe("default");
    // Another schema is plumbing whatever the patterns say.
    expect(none.find((l) => l.id === "table:private.jobs")!.kind).toBe("system");
  });

  it("reads a manifest only of this shape", () => {
    expect(isSiteManifest(manifest)).toBe(true);
    expect(isSiteManifest({ schema: 2, lists: [] })).toBe(false);
    expect(isSiteManifest({ schema: 1, lists: [{ id: "x", title: "X", kind: "other" }] })).toBe(false);
  });
});

describe("withListsHidden", () => {
  it("writes a switch only where it differs from the default, and keeps the rest of the layer", () => {
    const site = defineSite({ title: "Acme", lists: { ordersView: { title: "Sales", hidden: true }, calendarView: { hidden: true } } });
    expect(withListsHidden(site, { ordersView: null, calendarView: null, "table:public.push_receipts": false })).toEqual({
      title: "Acme",
      lists: { ordersView: { title: "Sales" }, "table:public.push_receipts": { hidden: false } },
    });
    expect(withListsHidden({ lists: { a: { hidden: true } } }, { a: null })).toEqual({});
  });

  it("says no entry when a switch goes back to the list's default", () => {
    expect(listHiddenChange({ hiddenByDefault: true }, true)).toBeNull();
    expect(listHiddenChange({ hiddenByDefault: true }, false)).toBe(false);
    expect(listHiddenChange({ hiddenByDefault: false }, true)).toBe(true);
  });
});

describe("defaultColumns", () => {
  const goals = defineResource<Record<string, unknown>>()({
    name: "goals",
    key: "id",
    labelField: "title",
    fields: [
      { name: "id", type: "string", hasDefault: true },
      { name: "person_id", type: "string", references: { resource: "people" } },
      { name: "group_id", type: "string", nullable: true },
      { name: "title", type: "string" },
      { name: "description", type: "string", nullable: true },
      { name: "due_on", type: "datetime", dbType: "date", nullable: true },
      { name: "status", type: "string", enumValues: ["active", "achieved", "abandoned"] },
      { name: "health", type: "string", enumValues: ["on_track", "off_track"], nullable: true },
      { name: "created_by", type: "string", nullable: true },
      { name: "legacy_source", type: "string", nullable: true },
      { name: "success_measures", type: "json", nullable: true },
      { name: "deleted_at", type: "datetime", nullable: true },
      { name: "created_at", type: "datetime", hasDefault: true },
      { name: "updated_at", type: "datetime", hasDefault: true },
    ],
  } as never);

  it("shows what a row is called, its lifecycle, its date and when it changed", () => {
    expect(defaultColumns((goals as { fields: never[] }).fields, new Set(["id"]), "title")).toEqual(["title", "status", "health", "due_on", "updated_at"]);
    expect(toDefaultView(goals as never).columns().map((c) => c.key)).toEqual(["title", "status", "health", "due_on", "updated_at"]);
  });

  it("leaves the columns to the app when it names them", () => {
    const view = toDefaultView(goals as never, { columns: { default: ["title", "created_at"] } } as never);
    expect(view.columns().map((c) => c.key)).toEqual(["title", "created_at"]);
  });

  it("falls back to every field when nothing reads as a column", () => {
    expect(defaultColumns([{ name: "id", type: "string" }, { name: "payload", type: "json" }], new Set(["id"]))).toEqual([]);
  });
});
