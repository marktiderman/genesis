/**
 * @feat:sites-editor
 * Redirects added by hand: where they can be from, where they can go, and no chains.
 */
import { describe, expect, it } from "vitest";
import { redirectDestinations, redirectFromProblems, redirectToProblems, removeRedirect, upsertRedirect, type Redirect } from "../index";

const pages = [
  { path: "/", title: "Home", kind: "page" as const },
  { path: "/about", title: "About", kind: "page" as const },
  { path: "/404", title: "Page not found", kind: "page" as const },
  { path: "/lp/spring", title: "Spring", kind: "landing" as const },
];
const redirects: Redirect[] = [{ from: "/feedback", to: "https://example.com/f/feedback", status: 302 }];
const ctx = { redirects, pages, reserved: ["/api", "/f"] };

describe("redirect destinations", () => {
  it("lists the site's pages, then its landing pages, then the host's, each path once, without the 404 page", () => {
    const list = redirectDestinations(pages, [
      { group: "Forms", label: "Feedback", path: "/f/feedback" },
      { group: "Forms", label: "About again", path: "/about" },
    ]);
    expect(list).toEqual([
      { group: "Pages", label: "Home", path: "/" },
      { group: "Pages", label: "About", path: "/about" },
      { group: "Landing pages", label: "Spring", path: "/lp/spring" },
      { group: "Forms", label: "Feedback", path: "/f/feedback" },
    ]);
  });
});

describe("where a redirect can be from", () => {
  it("takes a free path", () => expect(redirectFromProblems("/join", ctx)).toEqual([]));
  it("refuses a page's address, the home page, a reserved path, a bad path and a second redirect", () => {
    expect(redirectFromProblems("/about", ctx).join(" ")).toMatch(/A page is at \/about/);
    expect(redirectFromProblems("/", ctx).join(" ")).toMatch(/home page/);
    expect(redirectFromProblems("/404", ctx).join(" ")).toMatch(/404 page and can't redirect/);
    expect(redirectFromProblems("/404", { ...ctx, pages: [] }).join(" ")).toMatch(/404 page and can't redirect/);
    expect(redirectFromProblems("/f/x", ctx).join(" ")).toMatch(/reserved/);
    expect(redirectFromProblems("/Bad Path", ctx).join(" ")).toMatch(/The old address starts with/);
    expect(redirectFromProblems("/feedback", ctx).join(" ")).toMatch(/already redirects/);
  });
  it("checks a prefix redirect: a page at its address stays, it can't redirect into itself, and keeping the rest needs a site path", () => {
    expect(redirectFromProblems("/about", ctx, { match: "prefix" })).toEqual([]);
    expect(redirectToProblems("/people", "/people/all", ctx, { match: "prefix" }).join(" ")).toMatch(/under \/people itself/);
    expect(redirectToProblems("/people", "/about", ctx, { match: "prefix", keepRest: true })).toEqual([]);
    expect(redirectToProblems("/people", "https://x.example/team", ctx, { match: "prefix", keepRest: true }).join(" ")).toMatch(/needs a site path/);
    expect(redirectToProblems("/people", "/about", ctx, { keepRest: true }).join(" ")).toMatch(/everything under/);
    // Through another redirect: /a/q → /b/q, and everything under /b back to /a.
    const loop = { ...ctx, redirects: [{ from: "/a/q", to: "/b/q", status: 301 as const }] };
    expect(redirectToProblems("/b", "/a", loop, { match: "prefix", keepRest: true }).join(" ")).toMatch(/round in circles/);
    expect(redirectToProblems("/b", "/about", loop, { match: "prefix", keepRest: true })).toEqual([]);
  });

  it("lets the redirect being edited keep its address", () => expect(redirectFromProblems("/feedback", { ...ctx, editing: "/feedback" })).toEqual([]));
});

describe("where a redirect can go", () => {
  it("takes a page, a host path or a full link", () => {
    expect(redirectToProblems("/join", "/lp/spring", ctx)).toEqual([]);
    expect(redirectToProblems("/join", "/f/join", ctx)).toEqual([]);
    expect(redirectToProblems("/join", "https://example.com/x", ctx)).toEqual([]);
  });
  it("refuses nothing, itself, an unsafe link and another redirect (no chains)", () => {
    expect(redirectToProblems("/join", "", ctx)).toEqual(["Choose where it goes."]);
    expect(redirectToProblems("/join", "/join?x=1", ctx).join(" ")).toMatch(/its own address/);
    expect(redirectToProblems("/join", "javascript:alert(1)", ctx).join(" ")).toMatch(/site path/);
    expect(redirectToProblems("/join", "/feedback", ctx)).toEqual(["/feedback redirects to https://example.com/f/feedback itself; choose https://example.com/f/feedback instead."]);
  });
});

describe("changing the redirects", () => {
  it("doesn't point a prefix redirect at an address under itself", () => {
    const before: Redirect[] = [{ from: "/b", to: "/c", status: 301, match: "prefix", keepRest: true }];
    const after = upsertRedirect(before, { from: "/c", to: "/b/new", status: 301 });
    expect(after.find((r) => r.from === "/b")?.to).toBe("/c");
  });

  it("adds one, and points redirects that went to its address straight at its destination", () => {
    const list: Redirect[] = [{ from: "/old", to: "/join", status: 301 }];
    expect(upsertRedirect(list, { from: "/join", to: "/lp/spring", status: 302 })).toEqual([
      { from: "/old", to: "/lp/spring", status: 301 },
      { from: "/join", to: "/lp/spring", status: 302 },
    ]);
  });
  it("replaces the one being edited in place, even at a new address, and drops any that would point at themselves", () => {
    const list: Redirect[] = [
      { from: "/a", to: "/b", status: 301 },
      { from: "/x", to: "/about", status: 301 },
    ];
    expect(upsertRedirect(list, { from: "/b", to: "/a", status: 301 }, "/x")).toEqual([{ from: "/b", to: "/a", status: 301 }]);
    expect(upsertRedirect(redirects, { from: "/feedback", to: "/about", status: 301 }, "/feedback")).toEqual([{ from: "/feedback", to: "/about", status: 301 }]);
  });
  it("removes one", () => expect(removeRedirect(redirects, "/feedback")).toEqual([]));
});
