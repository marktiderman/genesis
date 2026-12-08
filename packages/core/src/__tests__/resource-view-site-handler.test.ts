// @feat:site-contents
import { describe, expect, it, vi } from "vitest";
import { createSiteHandler, isSiteBundle, toLiveSite, type SiteBundle } from "../resource-view";

const BUNDLE: SiteBundle = {
  manifest: {
    schema: 1,
    app: "acme",
    lists: [
      { id: "tasksView", title: "Tasks", kind: "list", table: "public.tasks", view: "tasksView", at: "src/lib/views/tasks.view.ts:4" },
      { id: "table:private.secrets", title: "Secrets", kind: "default", table: "private.secrets", at: "supabase/migrations/1_init.sql:3" },
      { id: "table:auth.users", title: "Users", kind: "default", table: "auth.users" },
      { id: "dashboardView", title: "Dashboard", kind: "list" },
    ],
  },
  site: { title: "Acme", lists: { tasksView: { group: "Work" }, "table:private.secrets": { hidden: true } }, hide: ["*_log"] },
};

describe("toLiveSite", () => {
  it("drops source paths, every table outside public, and their crafted entries", () => {
    const live = toLiveSite(BUNDLE);
    expect(live.manifest.lists.map((l) => l.id)).toEqual(["tasksView", "dashboardView"]);
    expect(JSON.stringify(live)).not.toMatch(/private|auth\.users|\.ts:|\.sql:/);
    expect(live.site).toEqual({ title: "Acme", lists: { tasksView: { group: "Work" } }, hide: ["*_log"] });
    expect(toLiveSite({ manifest: BUNDLE.manifest, site: { lists: { "table:private.secrets": { hidden: true } } } }).site).toEqual({});
    expect(isSiteBundle(live)).toBe(true);
    expect(isSiteBundle({ manifest: BUNDLE.manifest })).toBe(false);
  });
});

describe("createSiteHandler", () => {
  const get = (method = "GET") => new Request("https://acme.example/api/genesis/site", { method });

  it("answers an admin with the live copy, never cached or shared", async () => {
    const authorize = vi.fn(() => true);
    const res = await createSiteHandler({ site: BUNDLE, authorize })(get());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await res.json()).toEqual(toLiveSite(BUNDLE));
    expect(authorize).toHaveBeenCalledTimes(1);
  });

  it("refuses anyone the check refuses, a check that throws, and anything but GET", async () => {
    expect((await createSiteHandler({ site: BUNDLE, authorize: () => false })(get())).status).toBe(403);
    const thrown = await createSiteHandler({
      site: BUNDLE,
      authorize: () => {
        throw new Error("no session");
      },
    })(get());
    expect(thrown.status).toBe(403);
    expect(await thrown.text()).not.toMatch(/session|tasks/);
    const authorize = vi.fn(() => true);
    expect((await createSiteHandler({ site: BUNDLE, authorize })(get("POST"))).status).toBe(405);
    expect(authorize).not.toHaveBeenCalled();
  });

  it("passes the app's own refusal through, and reads a lazy bundle", async () => {
    const redirect = new Response(null, { status: 302, headers: { location: "/sign-in" } });
    expect(await createSiteHandler({ site: BUNDLE, authorize: async () => redirect })(get())).toBe(redirect);
    const res = await createSiteHandler({ site: async () => BUNDLE, authorize: async () => true })(get("HEAD"));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });
});
