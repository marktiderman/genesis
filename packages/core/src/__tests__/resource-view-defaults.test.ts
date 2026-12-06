// @feat:resource-defaults
/**
 * Free by default: toDefaultView and toDefaultRecordView make a working list and record page from
 * a contract alone, and an app's own words win.
 */
import { describe, expect, it } from "vitest";

import { defineView, toDefaultRecordView, toDefaultView } from "../resource-view";
import { defineResource } from "../schema/types";

type Course = {
  id: string;
  org_id: string;
  title: string;
  status: "draft" | "live" | "retired";
  level: "intro" | "advanced";
  featured: boolean;
  summary: string | null;
  notes: string | null;
  owner_id: string | null;
  meta: unknown;
  created_at: string;
};

const courses = defineResource<Course>()({
  name: "courses",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "org_id", type: "string" },
    { name: "title", type: "string" },
    { name: "status", type: "string", enumValues: ["draft", "live", "retired"], hasDefault: true },
    { name: "level", type: "string", enumValues: ["intro", "advanced"] },
    { name: "featured", type: "boolean", hasDefault: true },
    { name: "summary", type: "string", nullable: true, control: "textarea" },
    { name: "notes", type: "string", nullable: true, sensitive: true },
    { name: "owner_id", type: "string", nullable: true, references: { resource: "people", field: "id" } },
    { name: "meta", type: "json", nullable: true },
    { name: "created_at", type: "datetime", generated: true },
  ],
});

describe("toDefaultView", () => {
  it("lists every field but the key, sensitive values and links, with tabs, filters and export", () => {
    const view = toDefaultView(courses);
    expect(view.columns().map((c) => c.key)).toEqual(["org_id", "title", "status", "level", "featured", "summary", "meta", "created_at"]);
    expect(view.segments().map((s) => [s.id, s.label])).toEqual([
      ["all", "All"],
      ["draft", "Draft"],
      ["live", "Live"],
      ["retired", "Retired"],
    ]);
    expect(view.segmentFilters("live")).toEqual([{ field: "status", operator: "eq", value: "live" }]);
    // The tab field isn't a filter too; the other enum and the yes/no field are.
    expect(view.filters().map((f) => [f.field, f.kind])).toEqual([
      ["level", "choice"],
      ["featured", "choice"],
    ]);
    expect(view.exportPlan()).toBeDefined();
    // The edit form: every writable field, never the generated one or the key.
    expect(view.form("edit").map((f) => f.field.name)).not.toContain("created_at");
    expect(view.writable("edit")).toContain("title");
  });

  it("keeps scope out of tabs and filters, and lets the app's definition win key by key", () => {
    const view = toDefaultView(courses, {
      scope: ["org_id"],
      fields: { status: { labels: { live: "Published" } } },
      export: false,
    });
    expect(view.segments().find((s) => s.id === "live")?.label).toBe("Published");
    expect(view.columns().map((c) => c.key)).not.toContain("org_id");
    expect(view.exportPlan()).toBeUndefined();
    const own = toDefaultView(courses, { segments: [], filters: [] });
    expect(own.segments()).toEqual([]);
    expect(own.filters()).toEqual([]);
  });

  it("makes no tabs when a value can't be a tab's id, and none from a field with too many values", () => {
    const odd = defineResource<{ id: string; status: string }>()({
      name: "odd",
      key: "id",
      fields: [
        { name: "id", type: "string" },
        { name: "status", type: "string", enumValues: ["Needs review", "ok"] },
      ],
    });
    expect(toDefaultView(odd).segments()).toEqual([]);
    expect(toDefaultView(odd).filters().map((f) => f.field)).toEqual(["status"]);
    const many = defineResource<{ id: string; size: string }>()({
      name: "many",
      key: "id",
      fields: [
        { name: "id", type: "string" },
        { name: "size", type: "string", enumValues: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] },
      ],
    });
    expect(toDefaultView(many).segments()).toEqual([]);
  });
});

describe("toDefaultRecordView", () => {
  it("shows every readable field and edits every field a settings section can", () => {
    const page = toDefaultRecordView(courses);
    expect(page.template).toBe("document");
    expect(page.document.properties).toEqual(["org_id", "status", "level", "featured", "summary", "owner_id", "meta", "created_at"]);
    expect(page.sections.map((s) => [s.id, s.kind])).toEqual([["details", "settings"]]);
    expect(page.settingsFields().map((f) => f.field.name)).toEqual(["org_id", "title", "status", "level", "featured", "summary"]);
  });

  it("uses an app's own view when given one", () => {
    const own = defineView(courses, { scope: ["org_id"], form: ["title", "status"] });
    const page = toDefaultRecordView(own);
    expect(page.view).toBe(own);
    expect(page.document.properties).not.toContain("org_id");
    expect(page.settingsFields().map((f) => f.field.name)).toEqual(["title", "status"]);
  });

  it("has no sections when nothing can be edited in place", () => {
    const log = defineResource<{ id: string; at: string }>()({
      name: "log",
      key: "id",
      fields: [
        { name: "id", type: "string" },
        { name: "at", type: "datetime", generated: true },
      ],
    });
    const page = toDefaultRecordView(log);
    expect(page.sections).toEqual([]);
    expect(page.document.properties).toEqual(["at"]);
  });

  it("shows a readable list field as a property, though a list can't narrow or be edited in place", () => {
    const tagged = defineResource<{ id: string; title: string; tags: string[]; secrets: string[] }>()({
      name: "tagged",
      key: "id",
      labelField: "title",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "tags", type: "string", array: true },
        { name: "secrets", type: "string", array: true, sensitive: true },
      ],
    });
    const page = toDefaultRecordView(tagged);
    expect(page.document.properties).toEqual(["tags"]);
    expect(page.settingsFields().map((f) => f.field.name)).toEqual(["title"]);
  });

  it("drops the derived document when the app picks another template", () => {
    const page = toDefaultRecordView(courses, { template: "standard", sections: [{ id: "main", label: "Main", settings: ["title"] }] });
    expect(page.template).toBe("standard");
    expect(page.sections.map((s) => s.id)).toEqual(["main"]);
  });
});
