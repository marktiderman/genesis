// @vitest-environment happy-dom
/**
 * @feat:sites-sections
 * The section options past their snapshots: eyebrows, a highlighted phrase in
 * a heading, figures in the hero, a split text block, the CTA over an image
 * and as a phone bar, included and not-included lists, links straight to an
 * item or a plan, rich FAQ answers (and the move from plain ones), the
 * header's tagline, short button label and phone-menu contact, and the
 * footer's button and `{year}`.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../sections/index";
import { createMemorySiteStore, getSection, landingPage, migrateNode, type AnySectionDefinition, type SectionNode } from "../index";
import { ASSETS } from "../web/assets.generated";
import { handleSiteRequest } from "../web/index";
import { answerToRichText } from "../sections/faq";
import { withAccent } from "../sections/shared";
import { brand, sectionProps, testCtx } from "./fixtures";

function render(type: string, variant: string, props: Record<string, unknown> = sectionProps[type]!, ctx = {}) {
  const def = getSection(type) as AnySectionDefinition;
  const parsed = def.schema.parse(props);
  const node: SectionNode = { id: type.replace(/[^a-z]/g, ""), type, v: def.version, variant, props: parsed as Record<string, unknown> };
  return renderToStaticMarkup(<>{def.render({ props: parsed, variant, node, ctx: testCtx({ idPrefix: `gs-${node.id}`, ...ctx }) })}</>);
}

const dom = (html: string) => {
  document.body.innerHTML = html;
  return document.body;
};

describe("eyebrows", () => {
  it.each([
    ["cta", "banner"],
    ["faq", "accordion"],
    ["testimonials", "grid"],
    ["gallery", "grid"],
    ["stats", "row"],
    ["logos", "row"],
    ["rich-text", "narrow"],
  ])("%s shows one above its heading", (type, variant) => {
    const def = getSection(type)!;
    const v = def.variants.some((x) => x.id === variant) ? variant : def.defaultVariant;
    const body = dom(render(type, v, { ...sectionProps[type], eyebrow: "Look here", heading: sectionProps[type]!.heading ?? "A heading" }));
    expect(body.querySelector('[data-gs-text="eyebrow"]')?.textContent).toBe("Look here");
  });
});

describe("a highlighted phrase in a heading", () => {
  it("sets the first match (any case) in the accent colour, and changes nothing when the heading lacks it", () => {
    const html = (n: ReactNode) => renderToStaticMarkup(<>{n}</>);
    expect(html(withAccent("Strong Together, together", "together"))).toBe('Strong <span data-gs-text="accent" class="text-[hsl(var(--primary-display,var(--primary-text)))]">Together</span>, together');
    expect(html(withAccent("Strong together", "apart"))).toBe("Strong together");
    expect(html(withAccent("Strong together", "  "))).toBe("Strong together");
  });

  it("underlines it on an accent or inverse band, where the brand colour would vanish", () => {
    const body = dom(render("hero", "image-bg", sectionProps.hero, { headingLevel: 1 }));
    const accent = body.querySelector("h1 [data-gs-text=accent]")!;
    expect(accent.textContent).toBe("know your name");
    expect(accent.className).toContain("underline");
    expect(body.querySelector("h1")!.textContent).toBe("Make things with people who know your name");
  });
});

describe("the hero's figures", () => {
  it("lists two to five value and label pairs under the buttons", () => {
    const dl = dom(render("hero", "centered")).querySelector('[data-gs-part="hero-stats"]')!;
    expect(dl.tagName).toBe("DL");
    expect([...dl.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["12", "40+", "6"]);
    expect([...dl.querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["years open", "sessions a week", "hosts"]);
    const def = getSection("hero")!;
    expect(def.schema.safeParse({ ...sectionProps.hero, stats: [{ value: "1", label: "one" }] }).success).toBe(false);
    expect(def.schema.safeParse({ ...sectionProps.hero, stats: Array.from({ length: 6 }, () => ({ value: "1", label: "x" })) }).success).toBe(false);
    expect(dom(render("hero", "centered", { ...sectionProps.hero, stats: [] })).querySelector("dl")).toBeNull();
  });
});

describe("the split text block", () => {
  it("puts the eyebrow and heading in one column and the copy in the other", () => {
    const split = dom(render("rich-text", "split")).querySelector('[data-gs-part="split"]')!;
    expect(split.children.length).toBe(2);
    expect(split.children[0]!.querySelector("h2")?.textContent).toBe("Our story so far");
    expect(split.children[1]!.textContent).toContain("We opened in a garage");
  });

  it("is one column without a heading", () => {
    const { heading: _h, ...noHeading } = sectionProps["rich-text"]!;
    expect(dom(render("rich-text", "split", noHeading)).querySelector('[data-gs-part="split"]')).toBeNull();
  });
});

describe("the call to action", () => {
  it("sits over its image behind a scrim, and falls back to the banner without one", () => {
    const body = dom(render("cta", "image-bg"));
    expect(body.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(body.querySelector("[data-gs-scrim]")).not.toBeNull();
    expect(body.querySelector("section")!.getAttribute("data-surface")).toBe("inverse");
    const { image: _i, ...noImage } = sectionProps.cta!;
    expect(dom(render("cta", "image-bg", noImage)).querySelector("[data-gs-scrim]")).toBeNull();
  });

  it("is a bar fixed to the bottom on phones and a band in the page on wider screens", () => {
    const body = dom(render("cta", "sticky"));
    const bar = body.querySelector('[data-gs-part="sticky-bar"]')!;
    expect(bar.className).toMatch(/(^| )fixed /);
    expect(bar.className).toContain("md:static");
    expect(bar.className).toContain("env(safe-area-inset-bottom)");
    // The heading stays the band's name; the second button and the copy wait for wider screens.
    expect(bar.querySelector("h2")?.id).toBe(body.querySelector("section")!.getAttribute("aria-labelledby"));
    expect([...bar.querySelectorAll("a")].map((a) => a.className.includes("hidden md:inline-flex"))).toEqual([false, true]);
    // No room kept in place: the stylesheet keeps it at the page's end, below the footer.
    expect(body.querySelector('[aria-hidden="true"].md\\:hidden')).toBeNull();
  });

  it("never hides the footer: the page keeps the bar's room below it, and only the first bar is fixed", async () => {
    const store = createMemorySiteStore();
    const landing = landingPage({ brand, message: { headline: "Hello", subhead: "Hi.", benefits: [] }, contact: { email: "hi@example.test" } });
    const page = landing.pages[0]!;
    const def = getSection("cta") as AnySectionDefinition;
    const sticky = (id: string): SectionNode => ({ id, type: "cta", v: def.version, variant: "sticky", props: def.schema.parse(sectionProps.cta) as Record<string, unknown> });
    page.doc.content = [...page.doc.content.map((n) => ({ ...n, placeholder: false })), sticky("barone"), sticky("bartwo")];
    await store.createSite({ id: "s", site: landing.site, pages: landing.pages });
    await store.publish("s", { brand });
    const res = (await handleSiteRequest(new Request("https://x.example/"), { store, brand: { getBrand: () => brand }, siteId: "s", origin: "https://x.example" }))!;
    // Without its stylesheet link, which the test DOM would try to fetch.
    const html = (await res.text()).replace(/<link rel="stylesheet"[^>]*>/g, "");
    const doc = new DOMParser().parseFromString(html, "text/html");
    const main = doc.getElementById("main")!;
    const footer = doc.querySelector("footer")!;
    const bars = [...doc.querySelectorAll('[data-gs-part="sticky-bar"]')];
    expect(bars).toHaveLength(2);
    // The footer is outside the page's main, so the room the body keeps at its end is below it.
    expect(main.contains(footer)).toBe(false);
    expect(doc.body.querySelector('[aria-hidden="true"].md\\:hidden')).toBeNull();
    // Each bar is inside a band that is a child of main, which the stylesheet's rules rely on.
    for (const bar of bars) expect([...main.children].some((band) => band.contains(bar))).toBe(true);
    const css = ASSETS.css.body.replace(/[\s"]/g, "");
    expect(css).toContain("body:has(#main[data-gs-part=sticky-bar]){padding-bottom:calc(5rem+env(safe-area-inset-bottom))}");
    expect(css).toMatch(/#main>:has\(\[data-gs-part=sticky-bar\]\)~\*\[data-gs-part=sticky-bar\]\{[^}]*position:static/);
  });
});

describe("features", () => {
  it("lists what's included and what isn't, side by side", () => {
    const compare = dom(render("features", "grid")).querySelector('[data-gs-part="compare"]')!;
    const sides = [...compare.children];
    expect(sides.map((s) => s.querySelector("h3")?.textContent)).toEqual(["Included", "Not included"]);
    expect([...sides[1]!.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Take-home materials"]);
  });

  it("can be only a comparison, but not empty", () => {
    const def = getSection("features")!;
    const onlyCompare = { heading: "What's in it", compare: sectionProps.features!.compare };
    expect(def.schema.safeParse(onlyCompare).success).toBe(true);
    expect(dom(render("features", "list", onlyCompare)).querySelectorAll("ul").length).toBe(2);
    expect(def.schema.safeParse({ heading: "Nothing" }).success).toBe(false);
  });

  it("gives an item an anchor for links straight to it", () => {
    for (const variant of ["grid", "list", "alternating", "steps"]) {
      const li = dom(render("features", variant)).querySelector("#materials")!;
      expect(li.tagName, variant).toBe("LI");
      expect(li.className, variant).toContain("scroll-mt-20");
    }
  });

  it("gives a plan an anchor too", () => {
    for (const variant of ["cards", "compact"]) expect(dom(render("pricing", variant)).querySelector("#unlimited")?.tagName, variant).toBe("LI");
  });
});

describe("FAQ answers", () => {
  it("are rich text: links and paragraphs, sanitised", () => {
    const body = dom(render("faq", "list"));
    expect(body.querySelector('a[href="mailto:hello@example.com"]')?.textContent).toBe("Email us");
    expect(body.textContent).toContain("Start where you are.");
  });

  it("move from plain strings: paragraphs stay paragraphs and a single line break stays a break", () => {
    expect(answerToRichText("One\nline two\n\nThree")).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "One" }, { type: "hardBreak" }, { type: "text", text: "line two" }] },
        { type: "paragraph", content: [{ type: "text", text: "Three" }] },
      ],
    });
    const m = migrateNode({ id: "f", type: "faq", v: 1, variant: "accordion", props: { heading: "Q", items: [{ question: "Why?", answer: "Because.\n\nReally." }] } });
    expect(m.issues).toEqual([]);
    expect(m.node).toMatchObject({ v: 2, props: { items: [{ question: "Why?", answer: { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph" }] } }] } });
  });

  it("must say something", () => {
    const def = getSection("faq")!;
    expect(def.schema.safeParse({ heading: "Q", items: [{ question: "Why?", answer: { type: "doc", content: [{ type: "paragraph" }] } }] }).success).toBe(false);
  });
});

describe("the header", () => {
  it("shows a tagline under the site's name", () => {
    const brand = dom(render("nav", "simple")).querySelector("a")!;
    expect(brand.querySelector('[data-gs-text="tagline"]')?.textContent).toBe("Riverside · Since 2012");
  });

  it("uses the short button label below wide screens, the full one above, and the full one in the phone menu", () => {
    const body = dom(render("nav", "simple"));
    const buttons = [...body.querySelectorAll('nav a[data-gs-event="cta"]')].map((a) => [a.textContent, a.className.match(/(?:hidden|md:inline-flex|lg:hidden|lg:inline-flex|w-full)/g)?.join(" ")]);
    expect(buttons).toEqual([
      ["Join", "hidden md:inline-flex lg:hidden"],
      ["Join today", "hidden lg:inline-flex"],
      ["Join today", "w-full"],
    ]);
    const minimal = dom(render("nav", "minimal"));
    expect([...minimal.querySelectorAll('a[data-gs-event="cta"]')].map((a) => a.textContent)).toEqual(["Join", "Join today"]);
  });

  it("puts phone, email and address at the foot of the phone menu", () => {
    const contact = dom(render("nav", "simple")).querySelector('details [data-gs-part="drawer-contact"]')!;
    expect(contact.tagName).toBe("ADDRESS");
    expect(contact.querySelector('a[href^="tel:"]')?.getAttribute("href")).toBe("tel:+15550100200");
    expect(contact.querySelector('a[href^="mailto:"]')?.getAttribute("href")).toBe("mailto:hello@riverside.example");
    expect(contact.textContent).toContain("1 River Road");
    expect(getSection("nav")!.schema.safeParse({ drawerContact: { email: "not an email" } }).success).toBe(false);
  });
});

describe("the footer", () => {
  afterEach(() => vi.useRealTimers());

  it("has a button under the line about you, in every variant", () => {
    for (const variant of ["simple", "columns", "minimal"]) expect(dom(render("footer", variant)).querySelector('a[data-gs-event="cta"]')?.textContent, variant).toBe("Book a free visit");
  });

  it("writes the current year for {year}", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-06-01T12:00:00Z"));
    expect(dom(render("footer", "simple", { ...sectionProps.footer, copyright: "© {year} Riverside Works" })).textContent).toContain("© 2031 Riverside Works");
  });
});
