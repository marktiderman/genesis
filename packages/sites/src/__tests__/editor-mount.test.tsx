// @vitest-environment happy-dom
/**
 * @feat:sites-editor
 * `<SiteEditor>` mounted on the memory store: view-only mode, the canvas and
 * autosaves held while a publish runs, and unsaved changes saved (and
 * reported) when the editor goes away.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../sections/index";
import { createMemorySiteStore, landingPage, type PageDoc, type SiteStore } from "../index";
import { SiteEditor, type SiteEditorProps } from "../editor/site-editor";
import { brand } from "./fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A site that passes the publish checks: one page with a hero, no header or footer. */
async function publishableSite(site: { nav?: { label: string; href: string }[] } = {}) {
  const store = createMemorySiteStore();
  const doc: PageDoc = {
    schemaVersion: 1,
    root: { props: { title: "Home" } },
    // No variant: a publish writes the default one back, so it re-saves this draft on a new revision.
    content: [{ id: "hero1", type: "hero", v: 1, props: { heading: "Make things with people who know your name" } }],
  };
  const { siteId, pageIds } = await store.createSite({ site: { schemaVersion: 1, name: "Example Works", ...site }, pages: [{ path: "/", doc }] });
  return { store, siteId, home: pageIds[0]! };
}

let mounted: { root: Root; el: HTMLElement } | null = null;

afterEach(async () => {
  if (mounted) await act(async () => mounted!.root.unmount());
  mounted?.el.remove();
  mounted = null;
});

async function settle(rounds = 5) {
  for (let i = 0; i < rounds; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
}

async function waitFor<T>(find: () => T | null | undefined | false, what: string, ms = 3000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const found = find();
    if (found) return found;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}. The page says: ${document.body.textContent?.slice(0, 600)}`);
    await settle(1);
  }
}

async function mount(props: Partial<SiteEditorProps> & Pick<SiteEditorProps, "siteId" | "store">) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  mounted = { root, el };
  await act(async () => root.render(<SiteEditor brand={brand} siteStylesheet="/sites.css" autosaveDelay={60_000} {...props} />));
  await waitFor(() => el.querySelector("[data-gs-editor]"), "the editor to open");
  await settle();
  return el;
}

const buttons = (el: HTMLElement, name: string) => [...el.querySelectorAll("button")].filter((b) => b.textContent?.trim() === name);

/** The input a label names, or null. */
function findField(el: HTMLElement, label: string): HTMLInputElement | null {
  const l = [...el.querySelectorAll("label")].find((x) => x.textContent?.trim() === label);
  return l?.htmlFor ? (el.ownerDocument.getElementById(l.htmlFor) as HTMLInputElement | null) : null;
}

function field(el: HTMLElement, label: string): HTMLInputElement {
  const input = findField(el, label);
  if (!input) throw new Error(`No field labelled ${label}.`);
  return input;
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

/** Radix tabs switch on mouse down. */
async function openTab(el: HTMLElement, name: string) {
  const tab = [...el.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.trim() === name) as HTMLElement | undefined;
  if (!tab) throw new Error(`No ${name} tab.`);
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
  });
  await settle();
}

const tabNames = (el: HTMLElement) => [...el.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());

describe("SiteEditor readOnly", () => {
  it("shows the site with nothing to change, publish or roll back, and never saves", async () => {
    const { store, siteId } = await publishableSite();
    await store.publish(siteId, { brand });
    await store.publish(siteId, { brand }); // Two releases, so one could be rolled back to.
    const saves = [vi.spyOn(store, "savePageDraft"), vi.spyOn(store, "saveSiteDraft"), vi.spyOn(store, "publish"), vi.spyOn(store, "rollback")];
    const el = await mount({ siteId, store, readOnly: true });

    expect(el.querySelector('[role="note"]')?.textContent).toMatch(/View only/);
    expect(el.querySelector('header [role="status"]')?.textContent).toBe("View only");
    expect(tabNames(el)).not.toContain("Add");
    expect(el.querySelector("[data-gs-drawer]")).toBeNull();
    // Puck's fields honour the permissions: the page title can't be typed into.
    expect(field(el, "Page title").disabled).toBe(true);

    await openTab(el, "Pages");
    expect(buttons(el, "Add page")).toEqual([]);
    expect(el.querySelector('[aria-label^="Delete "]')).toBeNull();
    expect(buttons(el, "Edit the footer")).toEqual([]);

    await openTab(el, "Releases");
    await waitFor(() => el.textContent?.includes("Release 1"), "the release history");
    expect(buttons(el, "Publish site")).toEqual([]);
    expect(el.querySelector('[aria-label^="Roll back"]')).toBeNull();
    expect(field(el, "Search title").disabled).toBe(true);

    await act(async () => mounted!.root.unmount());
    mounted = null;
    await settle();
    for (const spy of saves) expect(spy).not.toHaveBeenCalled();
  });
});

describe("SiteEditor unsaved changes", () => {
  it("reports them, and saves them when the editor goes away before the autosave", async () => {
    const { store, siteId, home } = await publishableSite();
    const save = vi.spyOn(store, "savePageDraft");
    const onDirtyChange = vi.fn();
    const el = await mount({ siteId, store, onDirtyChange });
    expect(onDirtyChange).not.toHaveBeenCalled();

    await type(field(el, "Page title"), "Home, renamed");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(save).not.toHaveBeenCalled(); // The autosave is a minute away.

    await act(async () => mounted!.root.unmount());
    mounted = null;
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect((await store.getPageDraft(home))!.doc.root.props.title).toBe("Home, renamed");
  });

  it("reports false again once the change is saved", async () => {
    const { store, siteId } = await publishableSite();
    const onDirtyChange = vi.fn();
    const el = await mount({ siteId, store, onDirtyChange, autosaveDelay: 0 });
    await type(field(el, "Page title"), "Home again");
    await waitFor(() => onDirtyChange.mock.calls.at(-1)?.[0] === false, "the save to land");
    expect(onDirtyChange.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });
});

describe("SiteEditor open page", () => {
  it("tells the host which page is open", async () => {
    const { store, siteId, home } = await publishableSite();
    const onPageChange = vi.fn();
    await mount({ siteId, store, onPageChange });
    await waitFor(() => onPageChange.mock.calls.length > 0, "the page to open");
    expect(onPageChange).toHaveBeenLastCalledWith({ id: home, path: "/" });
  });
});

describe("SiteEditor publishing", () => {
  it("holds the canvas and the autosaves while a publish runs, then saves on the new revision", async () => {
    const { store, siteId, home } = await publishableSite();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const realPublish = store.publish.bind(store);
    const publish = vi.spyOn(store, "publish").mockImplementation(async (...args: Parameters<SiteStore["publish"]>) => {
      await gate;
      return realPublish(...args);
    });
    const save = vi.spyOn(store, "savePageDraft");
    const el = await mount({ siteId, store, autosaveDelay: 0 });

    await openTab(el, "Publish");
    const button = await waitFor(() => buttons(el, "Publish site").find((b) => !b.disabled), "the checks to pass");
    await act(async () => button.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => publish.mock.calls.length > 0, "the publish to start");

    // While it runs: the canvas is read-only, undo is off, and the status says so.
    expect(el.querySelector('header [role="status"]')?.textContent).toBe("Publishing…");
    await openTab(el, "Edit");
    expect(field(el, "Page title").disabled).toBe(true);
    expect((el.querySelector('[aria-label="Undo"]') as HTMLButtonElement).disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();

    await act(async () => release());
    await waitFor(() => el.textContent?.includes("Published release 1"), "the publish to finish");
    await settle();
    // The publish re-saved the page (it wrote the default variant), so its revision moved.
    const after = (await store.getPageDraft(home))!;
    expect(after.rev).toBe(2);
    // The canvas reopens on what the store has now, editable again.
    await waitFor(() => findField(el, "Page title")?.disabled === false, "the canvas to unlock");

    // The editor adopted that revision: the next edit saves, with no conflict.
    await type(field(el, "Page title"), "After publishing");
    await waitFor(() => save.mock.calls.length > 0 && el.querySelector('header [role="status"]')?.textContent === "All changes saved", "the save");
    expect(save.mock.calls[0]![1]).toBe(2);
    const saved = (await store.getPageDraft(home))!;
    expect(saved.rev).toBe(3);
    expect(saved.doc.root.props.title).toBe("After publishing");
    expect(el.textContent).not.toMatch(/Someone else saved/);
  });

  /** Starts a publish that waits on the returned `release`. */
  async function startPublish(el: HTMLElement, store: SiteStore) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const realPublish = store.publish.bind(store);
    const publish = vi.spyOn(store, "publish").mockImplementation(async (...args: Parameters<SiteStore["publish"]>) => {
      await gate;
      return realPublish(...args);
    });
    await openTab(el, "Publish");
    const button = await waitFor(() => buttons(el, "Publish site").find((b) => !b.disabled), "the checks to pass");
    await act(async () => button.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => publish.mock.calls.length > 0, "the publish to start");
    return release;
  }

  it("holds every control that changes the page or the menu while a publish runs", async () => {
    const { store, siteId } = await publishableSite({ nav: [{ label: "Home", href: "/" }] });
    const el = await mount({ siteId, store, autosaveDelay: 0 });
    await openTab(el, "Add");
    const add = await waitFor(() => el.querySelector<HTMLButtonElement>('button[aria-label="Add Three features"]'), "the Add picker");
    expect(add.disabled).toBe(false);
    await openTab(el, "Pages");
    expect(field(el, "Label").disabled).toBe(false);

    const release = await startPublish(el, store);
    await openTab(el, "Add");
    // The Add button dispatches to Puck directly, past its permissions: it is off too.
    const adds = [...el.querySelectorAll<HTMLButtonElement>('button[aria-label^="Add "]')];
    expect(adds.length).toBeGreaterThan(0);
    for (const b of adds) expect(b.disabled, b.getAttribute("aria-label")!).toBe(true);
    await openTab(el, "Pages");
    expect(field(el, "Label").disabled).toBe(true);
    expect(field(el, "Link").disabled).toBe(true);
    expect((el.querySelector('[aria-label="Remove Home from the menu"]') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => release());
    await waitFor(() => el.textContent?.includes("Published release 1"), "the publish to finish");
    await openTab(el, "Pages");
    await waitFor(() => findField(el, "Label")?.disabled === false, "the menu to unlock");
  });

  it("doesn't save over another editor's save that lands during the publish", async () => {
    const { store, siteId } = await publishableSite({ nav: [{ label: "Home", href: "/" }] });
    const el = await mount({ siteId, store, autosaveDelay: 0 });
    await openTab(el, "Pages");
    const label = field(el, "Label");
    const release = await startPublish(el, store);

    // Someone else saves the site while the publish waits...
    const before = (await store.getDraft(siteId))!;
    const theirs = await store.saveSiteDraft(siteId, before.rev, { ...before.site, name: "Their Works" });
    expect("conflict" in theirs).toBe(false);
    // ...and a change reaches this editor's site autosave meanwhile (the menu is locked; this stands for any path that gets past it).
    await type(label, "Start here");

    await act(async () => release());
    await waitFor(() => el.textContent?.includes("Published release 1"), "the publish to finish");
    await settle(10);
    // Their save stays; this editor's change meets the conflict instead of overwriting it.
    expect((await store.getDraft(siteId))!.site.name).toBe("Their Works");
    await waitFor(() => el.querySelector('header [role="status"]')?.textContent === "Someone else saved: choose a version", "the conflict");
  });
});

describe("SiteEditor landing pages", () => {
  it("keeps a one-click landing site's home page among the pages, and Add page offers no landing template", async () => {
    const store = createMemorySiteStore();
    const t = landingPage({ brand, message: { headline: "Make things with people who know your name" } });
    expect(t.pages[0]).toMatchObject({ path: "/", kind: "landing" });
    const { siteId } = await store.createSite({ site: t.site, pages: t.pages });
    const el = await mount({ siteId, store });
    await openTab(el, "Pages");
    expect(el.querySelector('ul[aria-label="Pages"]')?.textContent).toContain("/");
    const section = await waitFor(() => el.querySelector<HTMLElement>("[data-gs-landing]"), "the Landing pages section");
    expect(section.textContent).toContain("No landing pages yet.");

    await act(async () => buttons(el, "Add page")[0]!.click());
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the Add page dialog");
    expect(dialog.textContent).toContain("Blank page");
    expect(dialog.textContent).not.toContain("Landing page from your brand");
  });

  it("lists landing pages apart from the pages, and makes a new one that opens in the same canvas", async () => {
    const { store, siteId } = await publishableSite();
    await store.createPage(siteId, { path: "/go/spring", kind: "landing", doc: { schemaVersion: 1, root: { props: { title: "Spring" } }, content: [] } });
    const el = await mount({ siteId, store });
    await openTab(el, "Pages");

    const section = await waitFor(() => el.querySelector<HTMLElement>("[data-gs-landing]"), "the Landing pages section");
    expect(section.textContent).toContain("/go/spring");
    expect(section.textContent).toContain("Draft");
    expect(el.querySelector('ul[aria-label="Pages"]')?.textContent).not.toContain("/go/spring");

    await act(async () => buttons(el, "New landing page")[0]!.click());
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the New landing page dialog");
    await type(field(dialog, "Title"), "Summer sale");
    expect(field(dialog, "Address").value).toBe("summer-sale");
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => el.textContent?.includes("Added the landing page Summer sale at /go/summer-sale."), "the landing page to be made");

    const made = (await store.listPages(siteId)).find((p) => p.path === "/go/summer-sale");
    expect(made?.kind).toBe("landing");
    // Opened in the same editor, and kept out of the menu.
    expect(el.querySelector("header")?.textContent).toContain("(/go/summer-sale)");
    expect((await store.getDraft(siteId))!.site.nav).toEqual([]);
  });

  it("changes the directory and moves the landing pages with it", async () => {
    const { store, siteId } = await publishableSite();
    const spring = await store.createPage(siteId, { path: "/go/spring", kind: "landing", doc: { schemaVersion: 1, root: { props: { title: "Spring" } }, content: [] } });
    const el = await mount({ siteId, store });
    await openTab(el, "Pages");
    await act(async () => buttons(el, "Change the directory")[0]!.click());
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the directory dialog");
    await type(field(dialog, "Directory"), "/offers");
    expect(dialog.textContent).toMatch(/Their old addresses redirect/);
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => el.textContent?.includes("New landing pages go in /offers."), "the directory to change");
    expect((await store.getPageDraft(spring.id))!.path).toBe("/offers/spring");
    expect((await store.getDraft(siteId))!.site.landing).toEqual({ directory: "/offers" });
    expect(el.querySelector("[data-gs-landing]")?.textContent).toContain("/offers/spring");
  });
});

describe("SiteEditor redirects", () => {
  it("lists the site's redirects, adds one to a host destination from the picker, and edits and removes them", async () => {
    const { store, siteId } = await publishableSite();
    await store.createPage(siteId, { path: "/lp/spring", kind: "landing", doc: { schemaVersion: 1, root: { props: { title: "Spring" } }, content: [] } });
    const draft = (await store.getDraft(siteId))!;
    await store.saveSiteDraft(siteId, draft.rev, { ...draft.site, redirects: [{ from: "/feedback", to: "https://example.com/f/feedback", status: 302 }] });
    const el = await mount({ siteId, store, destinations: [{ group: "Forms", label: "Join form", path: "/f/join" }] });
    await openTab(el, "Pages");

    const section = await waitFor(() => el.querySelector<HTMLElement>("[data-gs-redirects]"), "the Redirects section");
    expect(section.textContent).toContain("/feedback");
    expect(section.textContent).toContain("https://example.com/f/feedback");
    expect(section.textContent).toContain("Temporary");

    await act(async () => buttons(el, "New redirect")[0]!.click());
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the New redirect dialog");
    await type(field(dialog, "Old address"), "/");
    expect(dialog.textContent).toContain("The home page can't redirect.");
    await type(field(dialog, "Old address"), "/join");
    // Everything under /join too.
    const prefixLabel = [...dialog.querySelectorAll("label")].find((l) => l.textContent?.startsWith("This address and everything under it"))!;
    await act(async () => (dialog.querySelector(`#${CSS.escape(prefixLabel.htmlFor)}`) as HTMLButtonElement).click());
    expect(dialog.textContent).toContain("Keep the rest of the address");
    const picker = field(dialog, "Goes to") as unknown as HTMLButtonElement;
    await act(async () => picker.click());
    const options = await waitFor(() => (document.querySelectorAll('[role="option"]').length ? [...document.querySelectorAll<HTMLElement>('[role="option"]')] : null), "the destinations");
    expect(options.map((o) => o.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Spring"), expect.stringContaining("Join form")]));
    await act(async () => options.find((o) => o.textContent?.includes("Join form"))!.click());
    await settle();
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => section.textContent?.includes("Join form (/f/join)"), "the redirect to be added");
    expect(section.textContent).toContain("/join and everything under it");

    await act(async () => [...section.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Edit the redirect from /feedback")!.click());
    const edit = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the Edit redirect dialog");
    expect(field(edit, "Old address").value).toBe("/feedback");
    expect((edit.querySelector('input[aria-label="Other address"]') as HTMLInputElement).value).toBe("https://example.com/f/feedback");
    await type(field(edit, "Old address"), "/feedback-form");
    await act(async () => edit.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => section.textContent?.includes("/feedback-form"), "the redirect to be edited");
    expect((await waitFor(() => document.querySelector('[role="dialog"]') === null || null, "the dialog to close"))).toBe(true);

    await act(async () => [...section.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Remove the redirect from /feedback-form")!.click());
    const confirm = await waitFor(() => document.querySelector<HTMLElement>('[role="alertdialog"]'), "the remove confirmation");
    await act(async () => buttons(confirm, "Remove redirect")[0]!.click());
    await waitFor(() => !section.textContent?.includes("/feedback-form"), "the redirect to be removed");

    await act(async () => mounted!.root.unmount());
    mounted!.el.remove();
    mounted = null;
    await settle();
    expect((await store.getDraft(siteId))!.site.redirects).toEqual([{ from: "/join", to: "/f/join", status: 301, match: "prefix" }]);
  });
});


describe("SiteEditor show dates", () => {
  it("doesn't offer them on the blog's post page, which is always shown", async () => {
    const { store, siteId } = await publishableSite();
    const blog = await store.createPage(siteId, { path: "/blog", kind: "post", doc: { schemaVersion: 1, root: { props: { title: "Blog" } }, content: [] } });
    const el = await mount({ siteId, store, initialPageId: blog.id });
    await openTab(el, "Publish");
    await waitFor(() => el.querySelector("[data-gs-search-fields], h3"), "the Publish tab");
    expect(el.querySelector("[data-gs-show-dates]")).toBeNull();
  });

  it("sets a page's show dates from its Publish tab, never the home page's", async () => {
    const { store, siteId } = await publishableSite();
    const sale = await store.createPage(siteId, { path: "/lp/sale", kind: "landing", doc: { schemaVersion: 1, root: { props: { title: "Sale" } }, content: [] } });
    const home = await mount({ siteId, store });
    await openTab(home, "Publish");
    expect(home.querySelector("[data-gs-show-dates]")).toBeNull();
    await act(async () => mounted!.root.unmount());
    mounted!.el.remove();
    mounted = null;

    const el = await mount({ siteId, store, autosaveDelay: 0, initialPageId: sale.id });
    await openTab(el, "Publish");
    const section = await waitFor(() => el.querySelector<HTMLElement>("[data-gs-show-dates]"), "the Show dates section");
    await type(field(section, "Show from"), "2026-12-01T09:00");
    await type(field(section, "Show until"), "2026-11-30T09:00");
    expect(section.textContent).toContain("set its end after its start");
    await type(field(section, "Show until"), "2026-12-02T00:00");
    expect(section.textContent).not.toContain("set its end after its start");
    // The draft is read from the store until the autosave lands.
    for (let i = 0; i < 100 && (await store.getPageDraft(sale.id))!.doc.root.props.showUntil === undefined; i++) await settle(10);
    const saved = (await store.getPageDraft(sale.id))!.doc.root.props;
    expect(saved.showFrom).toBe(new Date("2026-12-01T09:00").toISOString());
    expect(saved.showUntil).toBe(new Date("2026-12-02T00:00").toISOString());
  });
});

describe("SiteEditor search and sharing", () => {
  it("edits the site's organization and business at an address from the Pages tab, and saves them with the site", async () => {
    const { store, siteId } = await publishableSite();
    await store.createPage(siteId, { path: "/contact", doc: { schemaVersion: 1, root: { props: { title: "Contact" } }, content: [] } });
    const el = await mount({ siteId, store });
    await openTab(el, "Pages");

    const section = await waitFor(() => el.querySelector<HTMLElement>("[data-gs-search]"), "the Search and sharing section");
    expect(section.textContent).toContain("No description");
    await act(async () => buttons(section, "Edit")[0]!.click());
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role="dialog"]'), "the Search and sharing dialog");
    await type(field(dialog, "Name"), "Example Works");
    const business = dialog.querySelector<HTMLButtonElement>('button[role="checkbox"]#' + CSS.escape(findLabelFor(dialog, "Tell search engines about a place visitors can come to")))!;
    await act(async () => business.click());
    await settle();
    await type(field(dialog, "Street address"), "1 River Road");
    await type(field(dialog, "Town or city"), "Riverside");
    await type(field(dialog, "Country"), "us");
    await type(field(dialog, "Phone"), "call us");
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(dialog.textContent).toContain("Phone: digits");

    await type(field(dialog, "Phone"), "+1 555 010 0200");
    const contact = dialog.querySelector<HTMLButtonElement>('button[role="checkbox"]#' + CSS.escape(findLabelFor(dialog, "Contact (/contact)")))!;
    await act(async () => contact.click());
    await settle();
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await waitFor(() => section.textContent?.includes("Riverside business"), "the summary to update");

    await act(async () => mounted!.root.unmount());
    mounted!.el.remove();
    mounted = null;
    await settle();
    expect((await store.getDraft(siteId))!.site.seo).toMatchObject({
      organization: { name: "Example Works" },
      localBusiness: { type: "LocalBusiness", telephone: "+1 555 010 0200", address: { streetAddress: "1 River Road", addressLocality: "Riverside", addressCountry: "US" }, pages: ["/contact"] },
    });
  });
});

/** The id of the control a label (by its text) is for. */
function findLabelFor(el: HTMLElement, text: string): string {
  const l = [...el.querySelectorAll("label")].find((x) => x.textContent?.replace(/\s+/g, " ").trim() === text);
  if (!l?.htmlFor) throw new Error(`No label ${text}.`);
  return l.htmlFor;
}

describe("SiteEditor undo across pages", () => {
  it("keeps a page's undo history when you open another page and come back", async () => {
    const { store, siteId } = await publishableSite();
    await store.createPage(siteId, { path: "/about", doc: { schemaVersion: 1, root: { props: { title: "About" } }, content: [] } });
    const el = await mount({ siteId, store, autosaveDelay: 0 });
    const undo = () => el.querySelector('[aria-label="Undo"]') as HTMLButtonElement;
    await type(field(el, "Page title"), "Home, edited");
    await waitFor(() => !undo().disabled, "an edit to undo");
    await waitFor(() => el.querySelector('header [role="status"]')?.textContent === "All changes saved", "the save");

    const open = async (path: string) => {
      await openTab(el, "Pages");
      const button = [...el.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(path) && !b.getAttribute("aria-label"))!;
      await act(async () => button.click());
      await waitFor(() => el.textContent?.includes(`(${path})`), `the page at ${path}`);
      await settle();
    };
    await open("/about");
    expect(undo().disabled).toBe(true);
    await open("/");
    await waitFor(() => !undo().disabled, "the home page's history back");
    await act(async () => undo().click());
    await settle();
    await openTab(el, "Edit");
    expect(field(el, "Page title").value).toBe("Home");
  });
});

describe("SiteEditor's Pages tab", () => {
  it("names the menu's add buttons by what they do, and links the brand's look when the host gives a page", async () => {
    const { store, siteId } = await publishableSite();
    await store.createPage(siteId, { path: "/about", doc: { schemaVersion: 1, root: { props: { title: "About" } }, content: [] } });
    const el = await mount({ siteId, store, brandSettingsHref: "/settings/brand" });
    await openTab(el, "Pages");
    await waitFor(() => el.querySelector('button[aria-label="Add About to the menu"]'), "the About menu button");
    expect(el.querySelector('button[aria-label="Add a link to the menu"]')).not.toBeNull();
    const look = el.querySelector<HTMLAnchorElement>('section[aria-labelledby="gs-look-heading"] a');
    expect(look?.getAttribute("href")).toBe("/settings/brand");
    expect(look?.textContent).toBe("Change the brand's look");
  });
});

describe("SiteEditor's Outline", () => {
  it("names the page's areas in words, in the order the page shows them", async () => {
    const { store, siteId } = await publishableSite();
    const el = await mount({ siteId, store });
    await openTab(el, "Outline");
    const titles = await waitFor(() => {
      const t = [...el.querySelectorAll<HTMLElement>("[data-gs-area]")];
      return t.length === 3 ? t : null;
    }, "the Outline's areas");
    const byOrder = [...titles].sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((t) => t.textContent?.trim());
    expect(byOrder).toEqual(["Header", "Page", "Footer"]);
  });
});
