/**
 * @feat:sites-editor
 * The second walk through the editor, pinned: a release keeps its brand,
 * uploads from a local stack load, and the editor's own fixes.
 */
import { describe, expect, it } from "vitest";
import "../sections/index";
import { exampleBrands, isSafeImageSrc, type BrandInput } from "../index";
import { handleSiteRequest } from "../web/index";
import { seededStore } from "./fixtures";
import { getSection, listSections } from "../core/registry";
import { nodeToItem, presetComponentName } from "../editor/data";

const ORIGIN = "https://riverside.example";

describe("a release's brand", () => {
  it("is the one it was published with: a rollback brings back the old look", async () => {
    const store = await seededStore();
    const render = async (brand: BrandInput) =>
      (await handleSiteRequest(new Request(`${ORIGIN}/`), { store, brand: { getBrand: () => brand }, siteId: "starter", origin: ORIGIN }))!.text();
    const first = await store.publish("starter", { brand: exampleBrands.hilltop });
    const before = await render(exampleBrands.riverside);
    await store.publish("starter", { brand: exampleBrands.riverside });
    const after = await render(exampleBrands.hilltop);
    expect(after).not.toBe(before);
    await store.rollback("starter", first.id);
    expect(await render(exampleBrands.riverside)).toBe(before);
  });
});

describe("an image's address", () => {
  it("may be http on this computer (a local stack's storage), never elsewhere", () => {
    expect(isSafeImageSrc("http://127.0.0.1:54321/storage/v1/object/public/site-assets/a.jpg")).toBe(true);
    expect(isSafeImageSrc("http://app.localhost:3000/a.jpg")).toBe(true);
    expect(isSafeImageSrc("http://cdn.example/a.jpg")).toBe(false);
    expect(isSafeImageSrc("https://cdn.example/a.jpg")).toBe(true);
  });
});

describe("a section opened in the editor", () => {
  it("opens as its variant's preset, so the Outline keeps its layout's name after a reload", () => {
    const def = listSections().find((d) => d.presets.findIndex((p, i) => i > 0 && p.variant !== d.presets[0]!.variant) > 0)!;
    const index = def.presets.findIndex((p, i) => i > 0 && p.variant !== def.presets[0]!.variant);
    const preset = def.presets[index]!;
    const node = { id: "n", type: def.type, v: def.version, variant: preset.variant, props: preset.props as Record<string, unknown> };
    expect(nodeToItem(node).type).toBe(presetComponentName(def.type, index));
    expect(nodeToItem({ ...node, variant: def.presets[0]!.variant }).type).toBe(def.type);
    expect(getSection(def.type)).toBe(def);
  });

  it("unsets every key of any preset the node lacks, so a cleared field doesn't show its preset's sample", () => {
    for (const def of listSections()) {
      def.presets.forEach((preset, index) => {
        const node = { id: "n", type: def.type, v: def.version, variant: preset.variant, props: {} };
        const item = nodeToItem(node);
        for (const key of Object.keys(preset.props ?? {})) {
          expect(key in item.props, `${def.type} preset ${index}: ${key}`).toBe(true);
          expect((item.props as Record<string, unknown>)[key]).toBeUndefined();
        }
      });
    }
  });
});

describe("the editor's preview", () => {
  it("draws the page's draft: the editor is the viewer", async () => {
    const { renderPreview } = await import("../editor/preview");
    const store = await seededStore();
    const result = await renderPreview({ store, siteId: "starter", brand: exampleBrands.riverside, path: "/", mode: "preview" });
    expect(result.status).toBe(200);
    expect(result.html).toContain("<html");
  });
});
