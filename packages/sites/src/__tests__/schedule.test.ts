/** Pages' show dates: hidden outside their window, cached no longer than its next boundary. */
import { describe, expect, it } from "vitest";
import { handleSiteRequest } from "../web/index";
import { exampleBrands, isPageShown, nextPageBoundary, pageWindowProblems } from "../index";
import { checkPage, checkRelease } from "../core/a11y";
import { seededStore } from "./fixtures";

const ORIGIN = "https://riverside.example";
const get = (path: string) => new Request(`${ORIGIN}${path}`);
const FROM = "2026-11-27T00:00:00-05:00";
const UNTIL = "2026-12-01T23:59:00-05:00";
const doc = (props: Record<string, unknown>) => ({ root: { props: { title: "Sale", ...props } } }) as never;

describe("a page's window", () => {
  it("is shown inside it only, and knows its next boundary", () => {
    const d = doc({ showFrom: FROM, showUntil: UNTIL });
    expect(isPageShown(d, new Date("2026-11-26T12:00:00Z"))).toBe(false);
    expect(isPageShown(d, new Date(FROM))).toBe(true);
    expect(isPageShown(d, new Date(UNTIL))).toBe(false);
    expect(nextPageBoundary(d, new Date("2026-11-26T12:00:00Z"))).toBe(Date.parse(FROM));
    expect(nextPageBoundary(d, new Date("2026-11-28T12:00:00Z"))).toBe(Date.parse(UNTIL));
    expect(nextPageBoundary(d, new Date("2026-12-05T00:00:00Z"))).toBeNull();
    expect(isPageShown(doc({}), new Date())).toBe(true);
  });

  it("refuses an end before its start, and dates on the home page and the 404 page", () => {
    expect(pageWindowProblems(doc({ showFrom: UNTIL, showUntil: FROM }), "/sale").join(" ")).toMatch(/end after its start/);
    expect(pageWindowProblems(doc({ showUntil: UNTIL }), "/")).toHaveLength(1);
    expect(pageWindowProblems(doc({ showUntil: UNTIL }), "/404")).toHaveLength(1);
    expect(pageWindowProblems(doc({ showFrom: FROM, showUntil: UNTIL }), "/sale")).toEqual([]);
  });
});

describe("serving a page with show dates", () => {
  async function site() {
    const store = await seededStore();
    const about = (await store.listPages("starter")).find((p) => p.path === "/about")!;
    const draft = (await store.getPageDraft(about.id))!;
    await store.savePageDraft(about.id, draft.rev, { ...draft.doc, root: { props: { ...draft.doc.root.props, showFrom: FROM, showUntil: UNTIL } } });
    await store.publish("starter", { brand: exampleBrands.hilltop });
    return store;
  }
  const at = async (store: Awaited<ReturnType<typeof site>>, path: string, when: string, mode: "live" | "preview" = "live") =>
    (await handleSiteRequest(get(path), { store: store as never, brand: { getBrand: () => exampleBrands.hilltop }, siteId: "starter", unknownPath: "not-found", now: () => new Date(when), mode, viewer: "user-1" }))!;

  it("is as if the page weren't there before and after, cached until it switches", async () => {
    const store = await site();
    const before = await at(store, "/about", "2026-11-26T23:00:00-05:00");
    expect(before.status).toBe(404);
    expect(before.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=300");
    const during = await at(store, "/about", "2026-12-01T23:00:00-05:00");
    expect(during.status).toBe(200);
    expect(during.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=3540");
    const after = await at(store, "/about", "2026-12-02T00:00:00-05:00");
    expect(after.status).toBe(404);
    expect(after.headers.get("cache-control")).toContain("stale-while-revalidate");
  });

  it("lets a prefix redirect over it answer only until the page's start", async () => {
    const store = await seededStore();
    const sale = await store.createPage("starter", { path: "/offers/sale", kind: "page", doc: { schemaVersion: 1, root: { props: { title: "Sale", showFrom: FROM, showUntil: UNTIL } }, content: [] } });
    const draft = (await store.getDraft("starter"))!;
    await store.saveSiteDraft("starter", draft.rev, { ...draft.site, redirects: [...draft.site.redirects, { from: "/offers", to: "/about", status: 302, match: "prefix" }] });
    await store.publish("starter", { brand: exampleBrands.hilltop });
    expect(sale.id).toBeTruthy();
    const before = await at(store, "/offers/sale", "2026-11-26T23:00:00-05:00");
    expect(before.status).toBe(302);
    // An hour to its start: cached for that hour, never served stale past it.
    expect(before.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=3600");
    expect((await at(store, "/offers/sale", "2026-11-27T00:00:00-05:00")).status).toBe(200);
    // Elsewhere under the prefix, no page comes back: cached as usual.
    expect((await at(store, "/offers/old", "2026-11-26T23:00:00-05:00")).headers.get("cache-control")).toContain("stale-while-revalidate");
  });

  it("leaves it out of the sitemap outside its window, and shows it in the editor's preview", async () => {
    const store = await site();
    const sitemap = await at(store, "/sitemap.xml", "2026-12-03T00:00:00Z");
    expect(await sitemap.text()).not.toContain("/about");
    const inside = await at(store, "/sitemap.xml", "2026-11-30T00:00:00Z");
    expect(await inside.text()).toContain("/about");
    expect(inside.headers.get("cache-control")).toMatch(/^public, max-age=0, s-maxage=\d+$/);
    expect((await at(store, "/about", "2026-12-03T00:00:00Z", "preview")).status).toBe(200);
  });

  it("refuses an end before its start at publish", () => {
    const sale = { id: "b", path: "/sale", kind: "landing", doc: { schemaVersion: 1, root: { props: { title: "Sale", showFrom: UNTIL, showUntil: FROM } }, content: [] } };
    expect(checkPage(sale as never).some((i) => i.code === "show-dates")).toBe(true);
    expect(checkPage({ ...sale, doc: { ...sale.doc, root: { props: { title: "Sale", showFrom: FROM, showUntil: UNTIL } } } } as never).some((i) => i.code === "show-dates")).toBe(false);
  });

  it("warns when the menu links a page with show dates, which is a broken link outside them", () => {
    const page = (path: string, props: Record<string, unknown> = {}) => ({ id: path, path, kind: "page", doc: { schemaVersion: 1, root: { props: { title: "T", ...props } }, content: [] } });
    const snapshot = (nav: { label: string; href: string }[]) =>
      ({ site: { name: "S", lang: "en", nav, header: [], footer: [], redirects: [] }, pages: [page("/"), page("/sale", { showUntil: UNTIL }), page("/about")] }) as never;
    const menu = (nav: { label: string; href: string }[]) => checkRelease(snapshot(nav)).filter((i) => i.code === "menu-dated-page");
    expect(menu([{ label: "Sale", href: "/sale#top" }, { label: "About", href: "/about" }]).map((i) => [i.severity, i.path])).toEqual([["warning", "/sale"]]);
    expect(menu([{ label: "About", href: "/about" }])).toEqual([]);
    // As a request resolves the link: a trailing slash or capitals still reach the page.
    expect(menu([{ label: "Sale", href: "/SALE/?ref=menu" }]).map((i) => i.path)).toEqual(["/sale"]);
  });
});

describe("the cache at a show date", () => {
  async function dated(props: Record<string, unknown>) {
    const store = await seededStore();
    await store.createPage("starter", { path: "/sale", kind: "page", doc: { schemaVersion: 1, root: { props: { title: "Sale", ...props } }, content: [] } });
    await store.publish("starter", { brand: exampleBrands.hilltop });
    return store;
  }
  const serve = async (store: Awaited<ReturnType<typeof dated>>, path: string, now: () => Date) =>
    (await handleSiteRequest(get(path), { store: store as never, brand: { getBrand: () => exampleBrands.hilltop }, siteId: "starter", unknownPath: "not-found", now }))!;
  const cache = async (store: Awaited<ReturnType<typeof dated>>, path: string, when: number) => (await serve(store, path, () => new Date(when))).headers.get("cache-control");

  it("rounds down to whole seconds, to 0 under a second", async () => {
    const end = Date.parse(UNTIL);
    const store = await dated({ showUntil: UNTIL });
    expect(await cache(store, "/sale", end - 1900)).toBe("public, max-age=0, s-maxage=1");
    expect(await cache(store, "/sale", end - 400)).toBe("public, max-age=0, s-maxage=0");
    expect(await cache(store, "/sitemap.xml", end - 400)).toBe("public, max-age=0, s-maxage=0");
  });

  it("keeps the usual header only when its stale allowance also ends before the boundary", async () => {
    const yearAndHalfDay = (31536000 + 43200) * 1000;
    const end = Date.parse(UNTIL);
    const store = await dated({ showUntil: UNTIL });
    // A year and half a day away: fresh for the year, but serving it stale for a day would run past it.
    expect(await cache(store, "/sale", end - yearAndHalfDay)).toBe("public, max-age=0, s-maxage=31536000");
    expect(await cache(store, "/sitemap.xml", end - yearAndHalfDay)).toBe("public, max-age=0, s-maxage=31536000");
    // Two years away: the usual header.
    expect(await cache(store, "/sale", end - 2 * 31536000 * 1000)).toContain("stale-while-revalidate=86400");
  });

  it("measures the lifetime when the response goes out, not when the request came in", async () => {
    const end = Date.parse(UNTIL);
    const store = await dated({ showUntil: UNTIL });
    // The clock reads an hour to the end at first, and ten minutes later by the time the page is rendered.
    let reads = 0;
    const res = await serve(store, "/sale", () => new Date(reads++ === 0 ? end - 3600_000 : end - 3000_000));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=3000");
  });
});
