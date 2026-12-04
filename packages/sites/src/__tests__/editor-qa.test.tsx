/**
 * @feat:sites-editor
 * What a walk through the editor found, pinned: sample pictures that draw
 * (and are flagged, as the app chooses), a list item still being filled in, checks in plain
 * words, a form that must exist, the blog page, and forms framed from a
 * local stack.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import "../sections/index";
import { PublishBlockedError, SiteDoc, createMemorySiteStore, getSection, landingPage, sectionJsonSchema, type FormsResolver } from "../index";
import { friendlyIssue, withoutUnfinishedItems } from "../editor/config";
import { sectionFields } from "../editor/fields";
import { checkSite, pageTemplates } from "../editor/site-actions";
import { checkRelease } from "../core/a11y";
import { isSampleImage, sampleImage, samplePath } from "../core/sample-images";
import { isLocalDevUrl } from "../core/urls";
import { handleSiteRequest } from "../web/handler";
import { answerToRichText } from "../sections/faq";
import { brand, testCtx } from "./fixtures";

describe("sample pictures", () => {
  it("are what the photo grid and logo row start with, and draw inline, never as a broken image", () => {
    const gallery = getSection("gallery")!;
    const preset = gallery.presets!.find((p) => p.name === "Photo grid")!;
    const images = (preset.props as { images: { src: string }[] }).images;
    expect(images.every((i) => isSampleImage(i.src))).toBe(true);
    const logos = getSection("logos")!.presets![0]!.props as { items: { image: { src: string } }[] };
    expect(isSampleImage(logos.items[0]!.image.src)).toBe(true);

    const props = gallery.schema.parse(preset.props);
    const html = renderToStaticMarkup(<>{gallery.render({ props, variant: "grid", node: { id: "g", type: "gallery", v: gallery.version, variant: "grid", props: props as Record<string, unknown> }, ctx: testCtx() })}</>);
    expect(html).toContain('src="data:image/svg+xml,');
    expect(html).not.toContain("/_gs/sample/");
  });

  it("include the old presets' paths, which no site ever had", () => {
    for (const src of ["/photo-1.jpg", "/photo-2.jpg", "/photo-3.jpg", "/logo-partner.svg", samplePath("photo"), samplePath("logo")]) expect(sampleImage(src)).not.toBeNull();
    for (const src of ["/photo-4.jpg", "/_gs/sample/other.svg", "https://cdn.example/photo-1.jpg", "/sites/x/photo-1.jpg"]) expect(sampleImage(src)).toBeNull();
  });

  it("are flagged, naming the section and which picture, counting from 1; the app chooses block, warn or off", () => {
    const t = landingPage({ brand, message: { headline: "Hello" } });
    const page = t.pages[0]!;
    const gallery = { id: "g", type: "gallery", v: 1, variant: "grid", props: { heading: "Inside", images: [{ src: "/sites/s/real.jpg", alt: "The room" }, { src: samplePath("photo"), alt: "Describe the photo" }] } };
    const snapshot = { site: SiteDoc.parse(t.site), pages: [{ id: "p", path: "/", kind: "page", doc: { ...page.doc, content: [gallery] } }] } as never;
    const issues = checkRelease(snapshot).filter((i) => i.code === "sample-image");
    expect(issues).toHaveLength(1);
    // Left to the default, a warning: the site still publishes.
    expect(issues[0]!.severity).toBe("warning");
    expect(checkRelease(snapshot, { checks: { sampleImages: "block" } }).find((i) => i.code === "sample-image")?.severity).toBe("error");
    expect(checkRelease(snapshot, { checks: { sampleImages: "off" } }).some((i) => i.code === "sample-image")).toBe(false);
    expect(issues[0]!.message).toContain("Gallery");
    expect(issues[0]!.message).toContain("images › 2");
    expect(issues[0]!.message).not.toMatch(/images\.\d/);
  });

  it("publish from a store unless the app makes the check block", async () => {
    const store = createMemorySiteStore();
    const t = landingPage({ brand, message: { headline: "Hello" } });
    const gallery = { id: "g", type: "gallery", v: 1, variant: "grid", props: { heading: "Inside", images: [{ src: samplePath("photo"), alt: "Describe the photo" }] } };
    const pages = t.pages.map((p) => ({ ...p, doc: { ...p.doc, content: [...p.doc.content.filter((n) => !n.placeholder), gallery] } }));
    const { siteId } = await store.createSite({ site: t.site, pages });
    await expect(store.publish(siteId, { brand, checks: { sampleImages: "block" } })).rejects.toBeInstanceOf(PublishBlockedError);
    await expect(store.publish(siteId, { brand })).resolves.toMatchObject({ number: 1 });
    await expect(store.publish(siteId, { brand, checks: { sampleImages: "off" } })).resolves.toMatchObject({ number: 2 });
  });
});

describe("a list item still being filled in", () => {
  const faq = getSection("faq")!;
  const node = (items: unknown[]) => ({ id: "f", type: "faq", v: faq.version, variant: faq.defaultVariant, props: { heading: "Questions", items } });

  it("is left out of the canvas, and the rest of the section still draws", () => {
    const partial = withoutUnfinishedItems(faq, node([{ question: "Is parking free?", answer: answerToRichText("Yes.") }, {}]));
    expect(partial).not.toBeNull();
    expect((partial!.node.props.items as unknown[]).length).toBe(1);
    expect(partial!.unfinished).toEqual(["Items › 2"]);
  });

  it("isn't how a section with a real problem is drawn", () => {
    // The only item is unfinished: without it the list is below its minimum, so the section says what's wrong.
    expect(withoutUnfinishedItems(faq, node([{}]))).toBeNull();
    // A problem outside a list item.
    expect(withoutUnfinishedItems(faq, { ...node([{ question: "Q?", answer: answerToRichText("A.") }]), props: { heading: 7, items: [{ question: "Q?", answer: answerToRichText("A.") }] } })).toBeNull();
    // Nothing wrong at all.
    expect(withoutUnfinishedItems(faq, node([{ question: "Q?", answer: answerToRichText("A.") }]))).toBeNull();
  });

  it("is told in words: what to fill in, not what zod expected", () => {
    expect(friendlyIssue({ path: ["items", 2, "question"], code: "invalid_type", input: undefined, message: "Invalid input: expected string, received undefined" })).toBe("Items › 3 › Question: fill this in.");
    expect(friendlyIssue({ path: ["surface"], code: "invalid_value", input: "pink", message: "Invalid option" })).toBe("Surface: Invalid option");
  });

  it("is told in words from a real parse, which leaves the input out of its issues", () => {
    const schema = z.object({ heading: z.string().min(1).max(10), code: z.string().min(4), question: z.string(), items: z.array(z.string()).min(2) });
    const words = (props: unknown) => {
      const parsed = schema.safeParse(props);
      return parsed.success ? [] : parsed.error.issues.map((i) => friendlyIssue(i as never));
    };
    expect(words({ heading: "", code: "ab", items: ["a"] })).toEqual([
      "Heading: fill this in.",
      "Code: too short (at least 4 characters).",
      "Question: fill this in.",
      "Items: add at least 2.",
    ]);
    expect(words({ heading: "x".repeat(11), code: "abcd", question: 3, items: ["a", "b"] })).toEqual([
      "Heading: too long (at most 10 characters).",
      "Question: expected string, received number",
    ]);
  });
});

describe("a form section", () => {
  it("picks from the host's forms", () => {
    const def = getSection("form-embed")!;
    expect((sectionJsonSchema(def) as { properties: Record<string, Record<string, unknown>> }).properties.form!["x-genesis-kind"]).toBe("form");
    const { fields } = sectionFields(def);
    expect(fields.form).toMatchObject({ type: "custom" });
  });

  it("is flagged naming a form the host doesn't have; the app chooses block, warn or off", async () => {
    const store = createMemorySiteStore();
    const t = landingPage({ brand, message: { headline: "Hello" }, form: { slug: "contact" } });
    const { siteId } = await store.createSite({ site: t.site, pages: t.pages });
    const none: FormsResolver = () => null;
    const missing = (await checkSite(store, siteId, { brand, forms: none })).issues.filter((i) => i.code === "form-missing");
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({ severity: "warning", path: "/" });
    expect(missing[0]!.message).toContain("“contact”");
    const blocked = await checkSite(store, siteId, { brand, forms: none, checks: { missingForms: "block" } });
    expect(blocked.issues.find((i) => i.code === "form-missing")?.severity).toBe("error");
    expect(blocked.publishable).toBe(false);
    let asked = false;
    const off = await checkSite(store, siteId, { brand, forms: () => ((asked = true), null), checks: { missingForms: "off" } });
    expect(off.issues.some((i) => i.code === "form-missing")).toBe(false);
    expect(asked).toBe(false);
    const known: FormsResolver = (slug) => (slug === "contact" ? { kind: "mailto", email: "hello@example.com" } : null);
    expect((await checkSite(store, siteId, { brand, forms: known })).issues.some((i) => i.code === "form-missing")).toBe(false);
    // Without a resolver there's nothing to ask, and nothing is claimed.
    expect((await checkSite(store, siteId, { brand })).issues.some((i) => i.code === "form-missing")).toBe(false);
  });

  it("agrees with the picker: given the host's list, a slug must be on it, whatever the resolver embeds", async () => {
    const store = createMemorySiteStore();
    const t = landingPage({ brand, message: { headline: "Hello" }, form: { slug: "contact" } });
    const { siteId } = await store.createSite({ site: t.site, pages: t.pages });
    // A resolver that embeds any well-formed slug passes everything on its own.
    const any: FormsResolver = (slug) => ({ kind: "embed", url: `https://forms.example/${slug}`, title: slug });
    const missing = (await checkSite(store, siteId, { brand, forms: any, listForms: async () => [{ slug: "waitlist", title: "Waitlist" }] })).issues.filter((i) => i.code === "form-missing");
    expect(missing).toHaveLength(1);
    expect((await checkSite(store, siteId, { brand, forms: any, listForms: async () => [{ slug: "contact", title: "Contact" }] })).issues.some((i) => i.code === "form-missing")).toBe(false);
    // A list that can't load leaves the resolver to decide.
    expect((await checkSite(store, siteId, { brand, forms: any, listForms: () => Promise.reject(new Error("offline")) })).issues.some((i) => i.code === "form-missing")).toBe(false);
  });

  it("frames a form served over http from this computer, and only from here", async () => {
    expect(isLocalDevUrl("http://localhost:8081/f/class")).toBe(true);
    expect(isLocalDevUrl("http://app.localhost:3999/f/x")).toBe(true);
    expect(isLocalDevUrl("http://127.0.0.1:5173/f/x")).toBe(true);
    expect(isLocalDevUrl("http://example.com/f/x")).toBe(false);
    expect(isLocalDevUrl("http://localhost.example.com/f/x")).toBe(false);
    expect(isLocalDevUrl("https://localhost/f/x")).toBe(false);

    const store = createMemorySiteStore();
    const t = landingPage({ brand, message: { headline: "Hello" }, form: { slug: "class" } });
    // Without the template's placeholder sections, which block a publish.
    const pages = t.pages.map((p) => ({ ...p, doc: { ...p.doc, content: p.doc.content.filter((n) => !n.placeholder) } }));
    const { siteId } = await store.createSite({ site: t.site, pages });
    await store.publish(siteId, { brand });
    const forms: FormsResolver = () => ({ kind: "embed", url: "http://localhost:8081/f/class", title: "Book a class" });
    const res = (await handleSiteRequest(new Request("http://site.localhost/"), { store, siteId, forms, brand: { getBrand: () => brand } } as never))!;
    const html = await res.text();
    expect(html).toContain('src="http://localhost:8081/f/class"');
    expect(res.headers.get("content-security-policy")).toContain("frame-src http://localhost:8081");
  });
});

describe("the blog page", () => {
  it("is a page template: the post page, with its Post section, which passes the blog's checks", () => {
    const blog = pageTemplates().find((t) => t.id === "blog")!;
    expect(blog.kind).toBe("post");
    const doc = blog.doc({ title: "Blog", brand });
    expect(doc.content.map((n) => n.type)).toEqual(["post-body", "blog-list"]);
    const t = landingPage({ brand, message: { headline: "Hello" } });
    const issues = checkRelease({ site: SiteDoc.parse(t.site), pages: [{ id: "h", path: "/", kind: "page", doc: t.pages[0]!.doc }, { id: "b", path: "/blog", kind: "post", doc }] } as never);
    expect(issues.filter((i) => i.code.startsWith("post-page") || i.code.startsWith("blog-list"))).toEqual([]);
  });
});

describe("a page's title", () => {
  it("names the site once when the page is titled with the site's name", async () => {
    const { pageTitle } = await import("../core/seo");
    const site = SiteDoc.parse({ schemaVersion: 1, name: "Hilltop", seo: { titleTemplate: "%s · Hilltop" } });
    const doc = (title: string) => ({ schemaVersion: 1 as const, root: { props: { title } }, content: [] });
    expect(pageTitle(site, doc("Hilltop"), "/")).toBe("Hilltop");
    expect(pageTitle(site, doc("About"), "/about")).toBe("About · Hilltop");
    expect(pageTitle(SiteDoc.parse({ schemaVersion: 1, name: "H", seo: { titleTemplate: "Hilltop | %s" } }), doc("hilltop"), "/")).toBe("hilltop");
  });
});
