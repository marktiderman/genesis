// @feat:site-contents
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isSiteManifest, resolveSiteLists } from "../../core/src/resource-view/site.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const { runRegistryBuild, toSiteManifest, DEFAULT_REGISTRY_OUT } = await import("../src/registry/index.js");
const { genesisRegistry, SITE_MODULE } = await import("../src/vite.js");
type Registry = import("../src/registry/index.js").Registry;
type RegistryNode = import("../src/registry/index.js").RegistryNode;
type RegistryEdge = import("../src/registry/index.js").RegistryEdge;

afterEach(() => cleanupApps());

const node = (id: string, extra: Partial<RegistryNode> = {}): RegistryNode =>
  ({ id: id as RegistryNode["id"], type: id.slice(0, id.indexOf(":")), name: id.slice(id.indexOf(":") + 1), layer: "app", by: "test", data: {}, ...extra }) as RegistryNode;
const edge = (from: string, type: RegistryEdge["type"], to: string, confidence: RegistryEdge["confidence"] = "exact"): RegistryEdge =>
  ({ from, to, type, confidence, via: { file: "x.ts", line: 1 } }) as RegistryEdge;
const columns = (...names: string[]) => names.map((name) => ({ name, kind: "column" as const, type: "string" }));

const registry: Registry = {
  schema: 1,
  app: "acme-app",
  inputs: { hash: "x", files: 1 },
  types: {},
  nodes: [
    node("table:public.orders", { options: columns("id", "title", "status") }),
    node("table:public.invoices", { options: columns("id", "total"), purpose: "What a customer owes." }),
    node("table:public.order_audit", { options: columns("id", "at") }),
    node("table:public.order_totals", { variant: "view", options: columns("total") }),
    node("view:ordersView", { title: "Orders", at: { file: "src/views/orders.view.ts", line: 3 }, options: [{ name: "archive", kind: "action" }] }),
    node("view:ordersBoardView", { at: { file: "src/views/orders.view.ts", line: 9 } }),
    node("view:inboxView"),
    node("route:/orders"),
    node("route:/all-lists"),
    node("nav-item:/orders", { title: "All orders", data: { path: "/orders" } }),
    node("record-view:orderRecordView"),
    node("action:orders.ship"),
    node("feature:orders", { title: "Orders", data: { status: "live" } }),
    node("feature:everything", { title: "Everything", data: { status: "beta" } }),
  ],
  edges: [
    edge("view:ordersView", "uses", "table:public.orders"),
    edge("view:ordersBoardView", "uses", "table:public.orders"),
    edge("route:/orders", "uses", "view:ordersView"),
    edge("route:/all-lists", "uses", "view:ordersView"),
    edge("route:/all-lists", "uses", "view:inboxView"),
    edge("nav-item:/orders", "opens", "route:/orders"),
    edge("nav-item:/orders", "gatedBy", "feature:orders"),
    edge("record-view:orderRecordView", "uses", "view:ordersView"),
    edge("action:orders.ship", "actsOn", "table:public.orders"),
    edge("view:inboxView", "partOf", "feature:everything", "heuristic"),
    edge("view:ordersBoardView", "partOf", "feature:everything", "heuristic"),
    edge("route:/orders", "partOf", "feature:everything", "heuristic"),
  ],
  notes: [],
};

describe("toSiteManifest", () => {
  const manifest = toSiteManifest(registry);
  const by = (id: string) => manifest.lists.find((l) => l.id === id);

  it("is a manifest genesis-core reads", () => {
    expect(isSiteManifest(manifest)).toBe(true);
    expect(manifest.app).toBe("acme-app");
    expect(manifest.lists.map((l) => l.id)).toEqual(["inboxView", "ordersView", "table:public.invoices", "table:public.order_audit"]);
  });

  it("makes one list per table, led by the view a menu opens, with what opens and acts on it", () => {
    expect(by("ordersView")).toEqual({
      id: "ordersView",
      title: "Orders",
      kind: "list",
      table: "public.orders",
      view: "ordersView",
      feature: { id: "orders", title: "Orders", status: "live", confidence: "exact" },
      menu: [{ title: "All orders", path: "/orders" }],
      // The route that renders it alone first.
      routes: ["/orders", "/all-lists"],
      recordViews: ["orderRecordView"],
      actions: ["archive", "orders.ship"],
      columns: 3,
      at: "src/views/orders.view.ts:3",
      views: ["ordersBoardView"],
    });
  });

  it("names a view with no table by its own name, and a guessed feature as a guess", () => {
    expect(by("inboxView")).toMatchObject({ title: "Inbox", kind: "list", feature: { id: "everything", confidence: "heuristic" } });
  });

  it("lists every table with no view as a default, and no database view", () => {
    expect(by("table:public.invoices")).toMatchObject({ title: "Invoices", kind: "default", description: "What a customer owes.", columns: 2 });
    expect(by("table:public.order_totals")).toBeUndefined();
    // Plumbing is in the manifest; resolving files it under System.
    expect(resolveSiteLists(manifest).find((l) => l.id === "table:public.order_audit")!.kind).toBe("system");
  });
});

const APP: Record<string, string> = {
  "package.json": JSON.stringify({ name: "acme-app" }),
  "supabase/migrations/20260101000000_init.sql": "create table public.tasks (id uuid primary key, title text, status text);\ncreate table public.notes (id uuid primary key, body text);",
  "src/contracts.ts": [
    'import { defineResource } from "@marktiderman/genesis-core";',
    'export const tasksResource = defineResource<{ id: string }>()({ name: "public.tasks", key: "id", fields: [] });',
  ].join("\n"),
  "src/views/tasks.view.ts": [
    'import { defineView } from "@marktiderman/genesis-core/resource-view";',
    'import { tasksResource } from "../contracts";',
    "/** Every task, newest first. */",
    'export const tasksView = defineView(tasksResource, { copy: { title: "To do" }, form: ["title"] });',
  ].join("\n"),
};

describe("genesis registry build", () => {
  it("writes the site manifest beside the registry, with each view's own title", async () => {
    const root = makeApp(null, APP);
    await runRegistryBuild(root, { config: {} });
    const site = JSON.parse(readFileSync(path.join(root, path.dirname(DEFAULT_REGISTRY_OUT), "site.json"), "utf8"));
    expect(isSiteManifest(site)).toBe(true);
    expect(site.lists.map((l: { id: string; title: string; kind: string }) => [l.id, l.title, l.kind])).toEqual([
      ["table:public.notes", "Notes", "default"],
      ["tasksView", "To do", "list"],
    ]);
  });
});

describe("virtual:genesis/site", () => {
  const load = (root: string) => {
    const plugin = genesisRegistry({ root }).find((p) => p.name === "genesis-registry:site")!;
    const resolved = (plugin.resolveId as (id: string) => string | null)(SITE_MODULE)!;
    return (plugin.load as (id: string) => string)(resolved);
  };

  it("serves the manifest as a module", async () => {
    const root = makeApp(null, APP);
    await runRegistryBuild(root, { config: {} });
    expect(load(root)).toMatch(/^const site = \{"schema":1,"app":"acme-app","lists":\[.*"tasksView".*\]\};\nexport default site;\n$/s);
  });

  it("serves an empty manifest before the first build", () => {
    const root = makeApp(null, { "package.json": "{}" });
    expect(load(root)).toBe('const site = {"schema":1,"app":null,"lists":[]};\nexport default site;\n');
  });
});
