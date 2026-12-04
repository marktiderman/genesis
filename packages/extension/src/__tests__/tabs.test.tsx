// @feat:chrome-extensions
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { installChromeFake, type ChromeFake } from "../testing";
import {
  matchesUrl,
  onActiveTabUrl,
  openSurface,
  sidePanelOn,
  syncSidePanel,
  type ActiveTab,
} from "../index";
import { useActiveTabUrl } from "../react";

let fake: ChromeFake;
beforeEach(() => {
  fake = installChromeFake();
});
afterEach(() => fake.uninstall());

const settle = () => new Promise((r) => setTimeout(r, 0));
const ITEMS = "https://example.com/*/items/*";

describe("matchesUrl", () => {
  it("reads Chrome match patterns and RegExps", () => {
    expect(matchesUrl("https://example.com/acme/items/7", ITEMS)).toBe(true);
    expect(
      matchesUrl("https://example.com/acme/items/7/files?x=1", ITEMS),
    ).toBe(true);
    expect(matchesUrl("https://example.com/acme/other/7", ITEMS)).toBe(false);
    expect(matchesUrl("https://example.org/acme/items/7", ITEMS)).toBe(false);
    expect(matchesUrl("http://a.example.com/", "*://*.example.com/*")).toBe(
      true,
    );
    expect(matchesUrl("https://example.com/", "*://*.example.com/*")).toBe(
      true,
    );
    expect(matchesUrl("https://badexample.com/", "*://*.example.com/*")).toBe(
      false,
    );
    expect(matchesUrl("ftp://example.com/", "*://example.com/*")).toBe(false);
    expect(matchesUrl("https://x.test/", "<all_urls>")).toBe(true);
    expect(matchesUrl("chrome://settings", "<all_urls>")).toBe(false);
    expect(matchesUrl("https://x.test/a", [/nope/, /\/a$/g])).toBe(true);
    // A global RegExp gives the same answer every time.
    const g = /x\.test/g;
    expect([
      matchesUrl("https://x.test/", g),
      matchesUrl("https://x.test/", g),
    ]).toEqual([true, true]);
    expect(matchesUrl("not a url", ITEMS)).toBe(false);
    // Scheme and host in any case; the path as written.
    expect(matchesUrl("https://example.com/a", "HTTPS://Example.COM/*")).toBe(
      true,
    );
    expect(matchesUrl("https://example.com/A", "https://example.com/a")).toBe(
      false,
    );
    // An explicit port matches only that port (a default port when the address has none); no port, any port.
    expect(
      matchesUrl("http://localhost:8080/a", "http://localhost:8080/*"),
    ).toBe(true);
    expect(
      matchesUrl("http://localhost:3000/a", "http://localhost:8080/*"),
    ).toBe(false);
    expect(matchesUrl("http://localhost/a", "http://localhost:8080/*")).toBe(
      false,
    );
    expect(
      matchesUrl("https://example.com/a", "https://example.com:443/*"),
    ).toBe(true);
    expect(matchesUrl("http://localhost:3000/a", "http://localhost/*")).toBe(
      true,
    );
    expect(matchesUrl("http://localhost:3000/a", "http://*:3000/*")).toBe(true);
    expect(matchesUrl("http://localhost:3000/a", "http://localhost:*/*")).toBe(
      true,
    );
    // A RegExp matches anywhere unless anchored, as documented.
    expect(matchesUrl("https://evil.test/?q=example.com", /example\.com/)).toBe(
      true,
    );
    expect(
      matchesUrl(
        "https://evil.test/?q=example.com",
        /^https:\/\/example\.com\//,
      ),
    ).toBe(false);
  });
});

describe("sidePanelOn", () => {
  it("turns the side panel off everywhere, then on for matching tabs as they navigate and switch", async () => {
    const open = fake.openTab({ url: "https://example.com/acme/items/1" });
    const other = fake.openTab({
      url: "https://example.com/acme",
      active: false,
    });
    const stop = sidePanelOn(ITEMS, { path: "side.html" });
    await settle();
    expect(fake.sidePanelCalls.options[0]).toEqual({ enabled: false });
    expect(fake.sidePanelFor(open.id!)).toEqual({
      enabled: true,
      path: "side.html",
    });
    expect(fake.sidePanelFor(other.id!).enabled).toBe(false);
    expect(fake.sidePanelFor(99).enabled).toBe(false);

    // A single-page navigation into the pattern, and back out of it.
    fake.navigate(other.id!, "https://example.com/acme/items/2");
    expect(fake.sidePanelFor(other.id!).enabled).toBe(true);
    fake.navigate(open.id!, "https://example.com/acme");
    expect(fake.sidePanelFor(open.id!).enabled).toBe(false);

    // A tab opened later.
    const later = fake.openTab({ url: "https://example.com/z/items/3" });
    await settle();
    expect(fake.sidePanelFor(later.id!).enabled).toBe(true);

    stop();
    const calls = fake.sidePanelCalls.options.length;
    fake.navigate(later.id!, "https://example.com/");
    expect(fake.sidePanelCalls.options).toHaveLength(calls);
  });

  it("touches a tab only when it crosses in or out, so openSurface's path stays", async () => {
    const tab = fake.openTab({ url: "https://example.com/acme/items/1" });
    sidePanelOn(ITEMS);
    await settle();
    expect(fake.sidePanelFor(tab.id!)).toEqual({ enabled: true });
    await openSurface(tab, {
      page: "popup.html",
      mode: "side",
      params: { item: "1" },
    });
    const path = fake.sidePanelFor(tab.id!).path;
    expect(path).toContain("item=1");
    fake.navigate(tab.id!, "https://example.com/acme/items/1/files");
    fake.activate(tab.id!);
    await settle();
    expect(fake.sidePanelFor(tab.id!)).toEqual({ enabled: true, path });
  });

  it("leaves the icon's behaviour to syncSidePanel", async () => {
    await syncSidePanel("side");
    sidePanelOn(ITEMS);
    await settle();
    expect(fake.sidePanelCalls.behavior).toEqual({
      openPanelOnActionClick: true,
    });
  });
});

describe("with host access only (no tabs permission)", () => {
  beforeEach(() => {
    fake.uninstall();
    fake = installChromeFake({ hostAccess: ["https://example.com/*"] });
  });

  it("sidePanelOn turns the panel off when a tab leaves for a site it can't read", async () => {
    const tab = fake.openTab({ url: "https://example.com/acme/items/1" });
    sidePanelOn(ITEMS);
    await settle();
    expect(fake.sidePanelFor(tab.id!).enabled).toBe(true);
    fake.navigate(tab.id!, "https://elsewhere.test/acme/items/1");
    expect(fake.sidePanelFor(tab.id!).enabled).toBe(false);
    const other = fake.openTab({ url: "https://elsewhere.test/x" });
    await settle();
    expect(fake.sidePanelFor(other.id!).enabled).toBe(false);
    fake.closeTab(other.id!);
  });

  it("tabs.query({ url }) finds only readable, matching tabs", async () => {
    const a = fake.openTab({ url: "https://example.com/acme/items/1" });
    fake.openTab({ url: "https://example.com/acme" });
    fake.openTab({ url: "https://elsewhere.test/acme/items/2" });
    const found = await fake.tabs!.query({
      url: [ITEMS, "*://elsewhere.test/*"],
    });
    expect(found.map((t) => t.id)).toEqual([a.id]);
    // An empty list filters nothing; a bad pattern is refused, as in Chrome.
    expect(await fake.tabs!.query({ url: [] })).toHaveLength(3);
    await expect(fake.tabs!.query({ url: "bad" })).rejects.toThrow(
      /Invalid url pattern/,
    );
  });

  it("tabs.query refuses what Chrome refuses, even with no tabs open", async () => {
    for (const bad of [
      "https://*example.com/*",
      "https://ex*ample.com/*",
      "https://*.*.example.com/*",
      "https:///*",
      "https://example.com:8x/*",
    ])
      await expect(fake.tabs!.query({ url: bad })).rejects.toThrow(
        /Invalid url pattern/,
      );
    for (const good of [
      "<all_urls>",
      "*://*/*",
      "https://*.example.com/*",
      "http://localhost:8080/*",
      "http://localhost:*/*",
      "file:///*",
    ])
      expect(await fake.tabs!.query({ url: good })).toEqual([]);
  });

  it("onActiveTabUrl reports such a tab with url null, never the previous address", async () => {
    const a = fake.openTab({ url: "https://example.com/a" });
    const seen: (string | null)[] = [];
    onActiveTabUrl((t) => seen.push(t.url));
    await settle();
    fake.openTab({ url: "https://elsewhere.test/b" });
    await settle();
    fake.activate(a.id!);
    await settle();
    fake.navigate(a.id!, "https://elsewhere.test/c");
    await settle();
    expect(seen).toEqual([
      "https://example.com/a",
      null,
      "https://example.com/a",
      null,
    ]);
  });
});

describe("onActiveTabUrl", () => {
  it("reports the active tab now, on every address change and on every switch", async () => {
    const a = fake.openTab({ url: "https://example.com/a" });
    const seen: ActiveTab[] = [];
    const stop = onActiveTabUrl((t) => seen.push(t));
    await settle();
    expect(seen).toEqual([
      { tabId: a.id, windowId: 1, url: "https://example.com/a" },
    ]);

    fake.navigate(a.id!, "https://example.com/a#comments"); // pushState / hash
    const b = fake.openTab({ url: "https://example.com/b" }); // switches to it
    await settle();
    fake.activate(a.id!);
    await settle();
    // A tab in the background, and a tab in another window, aren't the active tab here.
    fake.openTab({ url: "https://example.com/bg", active: false });
    fake.openTab({ url: "https://example.com/w2", windowId: 2 });
    await settle();
    expect(seen.map((t) => t.url)).toEqual([
      "https://example.com/a",
      "https://example.com/a#comments",
      "https://example.com/b",
      "https://example.com/a#comments",
    ]);
    expect(seen[2]!.tabId).toBe(b.id);

    stop();
    fake.navigate(a.id!, "https://example.com/after");
    await settle();
    expect(seen).toHaveLength(4);
  });

  it("follows another window when asked", async () => {
    fake.openTab({ url: "https://example.com/one" });
    fake.openTab({ url: "https://example.com/two", windowId: 2 });
    const seen: (string | null)[] = [];
    onActiveTabUrl((t) => seen.push(t.url), { windowId: 2 });
    await settle();
    expect(seen).toEqual(["https://example.com/two"]);
  });

  it("is useActiveTabUrl in React", async () => {
    const tab = fake.openTab({ url: "https://example.com/a" });
    function Page() {
      const active = useActiveTabUrl();
      return <p>{active ? active.url : "none"}</p>;
    }
    render(<Page />);
    expect(await screen.findByText("https://example.com/a")).toBeTruthy();
    await act(async () => {
      fake.navigate(tab.id!, "https://example.com/next");
      await settle();
    });
    expect(screen.getByText("https://example.com/next")).toBeTruthy();
  });
});
