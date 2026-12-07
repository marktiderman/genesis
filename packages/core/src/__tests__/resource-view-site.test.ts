// @feat: site-contents
import { describe, expect, it } from "vitest";
import { defineResource } from "../schema/types";
import { defaultColumns, toDefaultView } from "../resource-view/defaults";
import { defineSite, isSiteManifest, plainDescription, resolveSiteLists, siteCounts, type SiteManifest } from "../resource-view/site";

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
    expect(siteCounts(lists)).toEqual({ lists: 3, defaults: 1, system: 3, hidden: 0 });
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
    expect(by("table:public.invoices")).toMatchObject({ description: "Bills sent to customers.", hidden: true, visibilityBy: "code" });
    expect(by("ordersView")).toMatchObject({ hidden: true, visibilityBy: "code" });
    expect(by("table:public.order_audit").kind).toBe("default");
  });

  it("applies an admin's choices over the code's, both ways", () => {
    const site = defineSite({ hide: ["ordersView"] });
    const lists = resolveSiteLists(manifest, site, { ordersView: false, calendarView: true });
    const by = (id: string) => lists.find((l) => l.id === id)!;
    expect(by("ordersView")).toMatchObject({ hidden: false, visibilityBy: "admin" });
    expect(by("calendarView")).toMatchObject({ hidden: true, visibilityBy: "admin" });
    expect(siteCounts(lists).hidden).toBe(1);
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
