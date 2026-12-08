// @feat:site-contents
import { readFileSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isSiteManifest, resolveSiteLists, toLiveSite, withListsHidden as coreWithListsHidden } from "../../core/src/resource-view/site.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const { runRegistryBuild, toSiteManifest, DEFAULT_REGISTRY_OUT } = await import("../src/registry/index.js");
const { genesisRegistry, SITE_MODULE, SITE_SERVER_MODULE, SITE_ENDPOINT, SITE_ROUTE, SITE_TOKEN_HEADER, isLoopbackHost } = await import("../src/vite.js");
const { toLiveSiteBundle } = await import("../src/registry/site.js");
const { writeListsHidden, withListsHidden, siteConfigFile } = await import("../src/registry/site-config.js");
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

type Site = import("vite").Plugin;
const sitePlugin = (root: string, options: Record<string, unknown> = {}) => genesisRegistry({ root, ...options }).find((p) => p.name === "genesis-registry:site")! as Site;
const load = (plugin: Site, command: "serve" | "build" = "build", module = SITE_MODULE, ssr = false) => {
  (plugin.configResolved as (c: unknown) => void)({ root: (plugin as unknown as { root?: string }).root, command });
  const resolved = (plugin.resolveId as (id: string) => string | null)(module)!;
  const errors: string[] = [];
  const ctx = {
    error: (message: string) => {
      errors.push(message);
      throw new Error(message);
    },
  };
  try {
    return (plugin.load as (this: unknown, id: string, o?: { ssr?: boolean }) => string).call(ctx, resolved, { ssr });
  } catch (err) {
    if (errors.length) return `ERROR: ${errors[0]}`;
    throw err;
  }
};
const SECRET_APP = {
  ...APP,
  "supabase/migrations/20260101000000_secrets.sql": "create table private.api_keys (id uuid primary key, secret text);\n",
  "genesis.config.json": JSON.stringify({ site: { lists: { tasksView: { group: "Work" }, "table:private.api_keys": { hidden: true } } } }),
};

describe("virtual:genesis/site", () => {
  it("holds no inventory in a build: it loads it from the app's admin route", async () => {
    const root = makeApp(null, SECRET_APP);
    await runRegistryBuild(root, { config: {} });
    const code = load(sitePlugin(root));
    expect(code).not.toMatch(/tasksView|api_keys|private|\.view\.ts|migrations/);
    expect(code).toContain(`const route = "${SITE_ROUTE}";`);
    expect(code).toContain('credentials: "same-origin"');
    expect(code).toContain("export const setListsHidden = null;");
    expect(code).toContain('export const siteMode = "route";');
    expect(load(sitePlugin(root, { siteRoute: "/admin/site.json" }))).toContain('const route = "/admin/site.json";');
    expect(() => sitePlugin(root, { siteRoute: "https://evil.example/x" })).toThrow(/isn't a path/);
  });

  it("builds only the live copy into a public bundle, when the app says its inventory is public", async () => {
    const root = makeApp(null, SECRET_APP);
    await runRegistryBuild(root, { config: {} });
    const code = load(sitePlugin(root, { publicSite: true }));
    expect(code).toContain('export const siteMode = "public";');
    expect(code).toContain('"tasksView"');
    expect(code).toContain('"group":"Work"');
    expect(code).not.toMatch(/api_keys|private\.|"at":/);
  });

  it("loads and saves through the dev server in vite dev, and holds nothing itself", () => {
    const root = makeApp(null, SECRET_APP);
    const code = load(sitePlugin(root), "serve");
    expect(code).toContain('export const siteMode = "dev";');
    expect(code).toContain(`const endpoint = "${SITE_ENDPOINT}";`);
    expect(code).toContain('method: "POST"');
    expect(code).not.toMatch(/tasksView|api_keys/);
  });

  it("serves the live copy to server code only", async () => {
    const root = makeApp(null, SECRET_APP);
    await runRegistryBuild(root, { config: {} });
    const plugin = sitePlugin(root);
    expect(load(plugin, "build", SITE_SERVER_MODULE)).toMatch(/^ERROR: virtual:genesis\/site\/server is for server code only/);
    const server = load(plugin, "build", SITE_SERVER_MODULE, true);
    expect(server).toMatch(/^export const serverSite = \{"manifest":\{"schema":1,"app":"acme-app","lists":\[/);
    expect(server).toContain('"tasksView"');
    expect(server).not.toMatch(/api_keys|"at":/);
  });

  it("redacts as genesis-core does", async () => {
    const root = makeApp(null, SECRET_APP);
    await runRegistryBuild(root, { config: {} });
    const manifest = JSON.parse(readFileSync(path.join(root, DEFAULT_REGISTRY_OUT.replace(/registry\.json$/, "site.json")), "utf8"));
    expect(manifest.lists.some((l: { table?: string }) => l.table === "private.api_keys")).toBe(true);
    const bundle = { manifest, site: { title: "A", lists: { tasksView: { group: "Work" }, "table:private.api_keys": { hidden: true } } } };
    expect(toLiveSiteBundle(bundle)).toEqual(toLiveSite(bundle));
  });
});

describe("the crafted layer in genesis.config.json", () => {
  it("turns lists on and off, keeping every other key and the file's indentation", () => {
    const root = makeApp(null, { "genesis.config.json": '{\n    "doctor": { "src": ["app"] },\n    "site": { "title": "Acme", "lists": { "a": { "title": "A", "hidden": true } } }\n}\n' });
    const file = siteConfigFile(root);
    expect(writeListsHidden(file, { a: null, "table:public.notes": false })).toEqual({ title: "Acme", lists: { a: { title: "A" }, "table:public.notes": { hidden: false } } });
    expect(readFileSync(file, "utf8")).toBe(
      '{\n    "doctor": {\n        "src": [\n            "app"\n        ]\n    },\n    "site": {\n        "title": "Acme",\n        "lists": {\n            "a": {\n                "title": "A"\n            },\n            "table:public.notes": {\n                "hidden": false\n            }\n        }\n    }\n}\n',
    );
    // Nothing left to say: the block goes.
    writeListsHidden(file, { "table:public.notes": null });
    writeFileSync(file, JSON.stringify({ site: { lists: { b: { hidden: true } } } }));
    writeListsHidden(file, { b: null });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({});
  });

  it("writes under package.json's genesis when that is where the config is", () => {
    const root = makeApp(null, { "package.json": JSON.stringify({ name: "acme", genesis: { doctor: {} } }) });
    const file = siteConfigFile(root);
    expect(path.basename(file)).toBe("package.json");
    writeListsHidden(file, { x: true });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ name: "acme", genesis: { doctor: {}, site: { lists: { x: { hidden: true } } } } });
  });

  it("treats an id like __proto__ as a list id, keeps CRLF, and leaves package.json without an empty genesis key", () => {
    const site = withListsHidden({}, JSON.parse('{"__proto__":true,"constructor":true}'));
    expect(Object.getPrototypeOf(site.lists)).toBe(Object.prototype);
    expect(Object.keys(site.lists!).sort()).toEqual(["__proto__", "constructor"]);
    expect(JSON.stringify(site)).toBe('{"lists":{"__proto__":{"hidden":true},"constructor":{"hidden":true}}}');
    expect(coreWithListsHidden({}, JSON.parse('{"__proto__":true}'))).toEqual(withListsHidden({}, JSON.parse('{"__proto__":true}')));
    const root = makeApp(null, { "genesis.config.json": '{\r\n  "doctor": {}\r\n}\r\n', "package.json": '{\n  "name": "a"\n}\n' });
    writeListsHidden(path.join(root, "genesis.config.json"), { a: true });
    expect(readFileSync(path.join(root, "genesis.config.json"), "utf8")).toBe('{\r\n  "doctor": {},\r\n  "site": {\r\n    "lists": {\r\n      "a": {\r\n        "hidden": true\r\n      }\r\n    }\r\n  }\r\n}\r\n');
    writeListsHidden(path.join(root, "package.json"), { a: null });
    expect(readFileSync(path.join(root, "package.json"), "utf8")).toBe('{\n  "name": "a"\n}\n');
  });

  it("makes the same change genesis-core does", () => {
    const site = { title: "T", lists: { a: { title: "A", hidden: true }, b: { hidden: false } } };
    const changes = { a: null, b: null, c: true };
    expect(withListsHidden(site, changes)).toEqual(coreWithListsHidden(site, changes));
  });
});

describe("the dev server's save endpoint", () => {
  const serve = (root: string) => {
    const plugin = sitePlugin(root);
    const token = new RegExp(`"${SITE_TOKEN_HEADER}":\\s*"([0-9a-f]+)"`).exec(load(plugin, "serve"))?.[1];
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    let handler!: (req: unknown, res: unknown) => void;
    const server = {
      middlewares: { use: (_path: string, fn: typeof handler) => void (handler = fn) },
      watcher: { on: () => undefined },
      moduleGraph: { getModuleById: () => undefined, invalidateModule: () => undefined },
      ws: { send: () => undefined },
    };
    (plugin.configureServer as (s: unknown) => void)(server);
    return (body: string, headers: Record<string, string> = {}, method = "POST") =>
      new Promise<{ status: number; body: string }>((resolve) => {
        const req = Object.assign(new EventEmitter(), { method, headers: { "content-type": "application/json", host: "localhost:5173", origin: "http://localhost:5173", [SITE_TOKEN_HEADER]: token, ...headers } });
        const res = { statusCode: 0, setHeader: () => undefined, end: (text: string) => resolve({ status: res.statusCode, body: text }) };
        handler(req, res);
        req.emit("data", Buffer.from(body));
        req.emit("end");
      });
  };

  it("runs before the framework's own middleware, which would read the body too", () => {
    expect(sitePlugin(makeApp(null, { "package.json": "{}" })).enforce).toBe("pre");
  });

  it("saves a switch to genesis.config.json and answers with the new block", async () => {
    const root = makeApp(null, { "genesis.config.json": '{\n  "doctor": {}\n}\n' });
    const post = serve(root);
    const res = await post(JSON.stringify({ tasksView: true }));
    expect(res).toEqual({ status: 200, body: '{"lists":{"tasksView":{"hidden":true}}}' });
    expect(JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8"))).toEqual({ doctor: {}, site: { lists: { tasksView: { hidden: true } } } });
  });

  it("refuses another origin, a bad body and anything but POST", async () => {
    const root = makeApp(null, { "genesis.config.json": "{}" });
    const post = serve(root);
    expect((await post('{"a":true}', { origin: "https://evil.example" })).status).toBe(403);
    expect((await post('{"a":true}', { origin: "null" })).status).toBe(403);
    expect((await post('{"a":true}', { origin: "" })).status).toBe(403);
    expect((await post('{"a":"yes"}')).status).toBe(400);
    expect((await post("{}")).status).toBe(400);
    expect((await post("nope")).status).toBe(400);
    expect((await post('{"a":true}', { "content-type": "text/plain" })).status).toBe(415);
    expect((await post("", {}, "PUT")).status).toBe(405);
    expect(readFileSync(path.join(root, "genesis.config.json"), "utf8")).toBe("{}");
  });

  it("saves only for this dev server's own pages on this computer", async () => {
    const root = makeApp(null, { "genesis.config.json": "{}" });
    const post = serve(root);
    // No token, or another one: a program that found the port, not a page the server served.
    expect((await post('{"a":true}', { [SITE_TOKEN_HEADER]: "" })).status).toBe(403);
    expect((await post('{"a":true}', { [SITE_TOKEN_HEADER]: "0".repeat(48) })).status).toBe(403);
    // A host that isn't this computer (another machine, or a rebound DNS name), even with a matching Origin.
    expect((await post('{"a":true}', { host: "evil.example:5173", origin: "http://evil.example:5173" })).status).toBe(403);
    expect((await post('{"a":true}', { host: "192.168.1.5:5173", origin: "http://192.168.1.5:5173" })).status).toBe(403);
    expect(readFileSync(path.join(root, "genesis.config.json"), "utf8")).toBe("{}");
    expect((await post('{"a":true}', { host: "127.0.0.1:5173", origin: "http://127.0.0.1:5173" })).status).toBe(200);
    expect((await post('{"a":null}', { host: "app.localhost:3999", origin: "http://app.localhost:3999" })).status).toBe(200);
  });

  it("answers its own pages on this computer with everything, and nobody else", async () => {
    const root = makeApp(null, { "genesis.config.json": JSON.stringify({ site: { title: "Acme" } }) });
    const get = serve(root);
    const ok = await get("", { origin: "" }, "GET");
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ manifest: { schema: 1, app: null, lists: [] }, site: { title: "Acme" } });
    expect((await get("", { [SITE_TOKEN_HEADER]: "" }, "GET")).status).toBe(403);
    expect((await get("", { host: "evil.example:5173" }, "GET")).status).toBe(403);
  });

  it("knows this computer's hosts", () => {
    for (const host of ["localhost", "localhost:5173", "pr-12.localhost:3999", "127.0.0.1:80", "[::1]:5173"]) expect(isLoopbackHost(host)).toBe(true);
    for (const host of [undefined, "", "example.com", "localhost.example.com", "10.0.0.1", "127.0.0.1.nip.io"]) expect(isLoopbackHost(host)).toBe(false);
  });
});
