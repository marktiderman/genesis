/**
 * @feat:sites-editor
 * Sample content, from the editor to the live page: a section added from a
 * preset of made-up content is held by the publish check until it's edited;
 * its text shows as hints; the canvas draws only what the document holds
 * (never a preset's copy the page doesn't have); the starter's header shows
 * its menu; and a landing page's sample content says how to let the rest of
 * the site go.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import "../sections/index";
import { ReleaseSnapshot, getSection, landingPage, listSections, migrateNode, nodeFromPreset, onePageSite, type PageDoc, type SectionNode } from "../index";
import { checkRelease } from "../core/a11y";
import { createEditorConfig } from "../editor/config";
import { fromEditorData, isUneditedSample, itemToNode, nodeToItem, toEditorData, type PuckItem } from "../editor/data";
import { sectionFields } from "../editor/fields";
import { sampleHint } from "../editor/sample-hint";
import { brand, testCtx } from "./fixtures";

const { config } = createEditorConfig();

/** What Puck's insert does: the component's defaultProps, and an id. */
function inserted(componentName: string, id = "added1"): PuckItem {
  const defaults = config.components[componentName]!.defaultProps as Record<string, unknown>;
  return { type: componentName, props: { ...defaults, id } };
}

/** What Puck draws on the canvas for an item: its component's defaultProps under the item's own props. */
function drawn(item: PuckItem): SectionNode {
  const defaults = config.components[item.type]!.defaultProps as Record<string, unknown>;
  return itemToNode({ type: item.type, props: { ...defaults, ...item.props } as PuckItem["props"] });
}

const page = (content: SectionNode[], path = "/", kind: "page" | "landing" = "page") => ({ id: `p${path}`, path, kind, doc: { schemaVersion: 1 as const, root: { props: { title: "Home" } }, content } });
const snapshot = (pages: ReturnType<typeof page>[]) => ReleaseSnapshot.parse({ schemaVersion: 1, site: { schemaVersion: 1, name: "Example Works" }, pages });

describe("sample presets", () => {
  it("mark the presets of made-up content (times, prices, people, an address, files), and not the ones ready to publish", () => {
    const sample = (type: string) => getSection(type)!.presets.map((p) => p.sample === true);
    for (const type of ["schedule", "map", "pricing", "team", "file", "testimonials", "stats", "faq", "hero", "features", "timeline", "rich-text"]) {
      expect(sample(type).every(Boolean), type).toBe(true);
    }
    for (const type of ["nav", "footer", "blog-list", "post-body", "form-embed", "cta"]) expect(sample(type).some(Boolean), type).toBe(false);
  });

  it("give nodeFromPreset a placeholder", () => {
    expect(nodeFromPreset("schedule").placeholder).toBe(true);
    expect(nodeFromPreset("nav").placeholder).toBeUndefined();
  });

  it("start an added section as a placeholder, which the publish check holds until it's edited", () => {
    for (const name of ["schedule", "map", "pricing__1", "team", "file"]) {
      const node = itemToNode(inserted(name));
      expect(node.placeholder, name).toBe(true);
      const issues = checkRelease(snapshot([page([node])]));
      expect(issues.some((i) => i.code === "placeholder" && i.severity === "error"), name).toBe(true);
    }
    const team = inserted("team");
    const edited = itemToNode({ ...team, props: { ...team.props, heading: "The people you'll meet" } });
    expect(edited.placeholder).toBeUndefined();
    expect(checkRelease(snapshot([page([edited])])).some((i) => i.code === "placeholder")).toBe(false);
  });

  it("stay placeholders through a save and a reopen, with no snapshot, until they change", () => {
    const saved = itemToNode(inserted("map"));
    const reopened = nodeToItem(saved);
    expect(itemToNode(reopened).placeholder).toBe(true);
    expect(itemToNode({ ...reopened, props: { ...reopened.props, heading: "Where we are" } }).placeholder).toBeUndefined();
    // A duplicate of a sample section is sample too.
    expect(itemToNode({ ...reopened, props: { ...reopened.props, id: "copy1" } }).placeholder).toBe(true);
  });

  it("keep a template's placeholders as they were: flagged until edited", () => {
    const doc = landingPage({ brand, message: { headline: "Spring offer" } }).pages[0]!.doc;
    const data = toEditorData(doc, { header: [], footer: [] });
    const back = fromEditorData(data);
    expect(back.page.content.filter((n) => n.placeholder).map((n) => n.id)).toEqual(["features", "testimonials"]);
  });
});

describe("the canvas draws what the document holds", () => {
  it("leaves out a hero's subtitle the page doesn't have, as the live page does", () => {
    const site = onePageSite({ name: "Example Works", message: { headline: "Make things here" }, colors: { primary: "#b45309" } });
    const hero = site.pages[0]!.doc.content.find((n) => n.type === "hero")!;
    expect(hero.props.body).toBeUndefined();
    const node = drawn(nodeToItem(hero));
    expect(node.props.body).toBeUndefined();
    expect(node.placeholder).toBeUndefined();
    expect(node.variant).toBe("centered");
  });

  it("leaves out the footer links the site doesn't have", () => {
    const site = onePageSite({ name: "Example Works", message: { headline: "Make things here" }, colors: { primary: "#b45309" } });
    const footer = site.site.footer![0]!;
    expect(footer.props.links).toBeUndefined();
    expect(drawn(nodeToItem(footer)).props.links).toBeUndefined();
  });

  it("still draws a freshly added section with its preset's content", () => {
    const node = drawn(inserted("hero"));
    expect(node.props.body).toBe("One or two sentences on why it matters.");
    expect(node.placeholder).toBe(true);
  });

  it("saves only what the item holds", () => {
    const doc: PageDoc = { schemaVersion: 1, root: { props: { title: "Home" } }, content: [{ id: "h", type: "hero", v: getSection("hero")!.version, variant: "centered", props: { heading: "Make things here" } }] };
    const back = fromEditorData(toEditorData(doc, { header: [], footer: [] }));
    expect(back.page.content[0]).toEqual(doc.content[0]);
  });
});

describe("sample text as a hint", () => {
  it("shows an unedited sample section's text as the field's hint, and real text as itself", () => {
    expect(isUneditedSample(inserted("faq"))).toBe(true);
    expect(sampleHint("Questions", true)).toBe("Questions");
    expect(sampleHint("", true)).toBeUndefined();
    expect(sampleHint(3, true)).toBeUndefined();
    expect(sampleHint("Questions", false)).toBeUndefined();
  });

  it("ends once anything in the section is typed", () => {
    const faq = inserted("faq");
    expect(isUneditedSample({ ...faq, props: { ...faq.props, heading: "Q" } })).toBe(false);
    const hero = nodeToItem({ id: "h", type: "hero", v: 1, variant: "centered", props: { heading: "Make things here" } });
    expect(isUneditedSample(hero)).toBe(false);
  });

  it("asks for a photo's alt text with a hint, not a value", () => {
    const preset = getSection("gallery")!.presets[0]!.props as { images: { alt?: string }[] };
    expect(preset.images.every((i) => i.alt === undefined)).toBe(true);
    const fields = sectionFields(getSection("gallery")!).fields as Record<string, { arrayFields?: Record<string, { placeholder?: string }> }>;
    expect(fields.images!.arrayFields!.alt!.placeholder).toBe("Describe what the photo shows");
  });
});

describe("the one-page starter's header", () => {
  it("shows the menu, so a page added to it appears", () => {
    const site = onePageSite({ name: "Example Works", message: { headline: "Make things here" }, colors: { primary: "#b45309" } });
    const nav = site.site.header![0]!;
    expect(nav.variant).toBe("simple");
    const migrated = migrateNode(nav).node!;
    const html = renderToStaticMarkup(
      getSection("nav")!.render({ props: migrated.props, variant: migrated.variant!, node: migrated, ctx: testCtx({ site: { name: "Example Works", lang: "en", nav: [{ label: "About", href: "/about" }] } }) }),
    );
    expect(html).toContain('href="/about"');
  });
});

describe("a landing page's sample content", () => {
  it("says the landing page can be deleted to publish the rest of the site", () => {
    const doc = landingPage({ brand, message: { headline: "Spring offer" } }).pages[0]!.doc;
    const issues = checkRelease(snapshot([page([]), { ...page(doc.content, "/go/spring", "landing") }])).filter((i) => i.code === "placeholder");
    expect(issues.length).toBeGreaterThan(0);
    for (const i of issues) expect(i.message).toContain("delete it under Landing pages");
  });

  it("says nothing of the kind on an ordinary page", () => {
    const issues = checkRelease(snapshot([page([nodeFromPreset("team", undefined, "t1")])])).filter((i) => i.code === "placeholder");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).not.toContain("Landing pages");
  });
});

it("registers every built-in section with a preset the editor can add", () => {
  for (const def of listSections()) expect(config.components[def.type], def.type).toBeDefined();
});
