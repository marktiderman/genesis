import { describe, expect, it } from "@jest/globals";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { WORKBENCH_SECTIONS, workbenchScreen, workbenchScreens } from "@/workbench/registry";
import { exitName } from "@/workbench/screens/place-exit";
import { SECTION_ROUTE } from "@/workbench/section-index";

describe("the showcase registry", () => {
  it("gives every screen a unique, URL-safe id", () => {
    const ids = workbenchScreens.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it("has a tab for every section, and every screen is in one", () => {
    for (const section of WORKBENCH_SECTIONS) expect(existsSync(join(__dirname, "../../src/app/(app)", SECTION_ROUTE[section], "[id].tsx"))).toBe(true);
    for (const s of workbenchScreens) expect(WORKBENCH_SECTIONS).toContain(s.section);
  });

  it("says what each screen shows: a summary and the exports it covers", () => {
    for (const s of workbenchScreens) {
      expect(s.summary.length).toBeGreaterThan(10);
      expect(s.covers.length).toBeGreaterThan(0);
    }
  });

  it("tells a person what to try in a short plain line, with no component or prop names", () => {
    for (const s of workbenchScreens) {
      expect(s.summary.length).toBeLessThanOrEqual(80);
      // camelCase and PascalCase API names (NativeListItem, tabBar), props and package ids.
      expect(s.summary).not.toMatch(/[a-z][A-Z]|=|genesis-/);
      for (const name of s.covers) expect(s.summary).not.toContain(name);
    }
  });

  it("names Place exit's way back by its screen, not its path", () => {
    const title = (id: string) => workbenchScreen(id)?.title;
    expect(exitName("/standards", title)).toBe("Standards");
    expect(exitName("/messages/bubbles", title)).toBe("Message bubbles");
    expect(exitName("/", title)).toBe("Standards");
  });
});
