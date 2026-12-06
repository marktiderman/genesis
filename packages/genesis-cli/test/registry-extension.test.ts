// @feat:cli-registry
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const { buildRegistry, runRegistryBuild, defineCollector, toCollector, CORE_COLLECTORS } = await import("../src/registry/index.js");
const { loadPlugins } = await import("../src/doctor/plugins.js");

afterEach(() => cleanupApps());

const here = path.dirname(fileURLToPath(import.meta.url));
/** An app that adds its own zones, menus and kinds through its own collector (registry/app.collector.ts). */
const SAMPLE = path.join(here, "fixtures", "registry-extension");

type Reg = Awaited<ReturnType<typeof buildRegistry>>["registry"];
const node = (r: Reg, id: string) => r.nodes.find((n) => n.id === id);
const failures = (r: Reg) => r.notes.filter((n) => n.code === "collector-failed");

const MIGRATION = { "supabase/migrations/20260101000000_init.sql": "create table public.tasks (id uuid primary key);\n" };
const config = (registry: unknown) => ({ "genesis.config.json": JSON.stringify({ registry }) });

describe("registry collectors from the app and packages", () => {
  it("an app slots its own node types in through genesis.config.json registry.plugins, with no fork", async () => {
    const { registry: r } = await buildRegistry(SAMPLE);
    expect(failures(r)).toEqual([]);
    expect(r.types).toMatchObject({ "app/zone": { title: "Zone", layer: "app" }, "app/menu": { title: "Menu", layer: "app" }, "app/kind": { title: "Kind", layer: "app" } });
    expect(node(r, "app/zone:work")).toEqual({
      id: "app/zone:work",
      type: "app/zone",
      name: "work",
      title: "Work",
      purpose: "Day-to-day work for everyone.",
      options: [{ name: "order", kind: "option", type: "number", default: 1 }],
      layer: "app",
      by: "zones",
      data: {},
    });
    expect(node(r, "app/menu:settings")).toMatchObject({ layer: "app", by: "menus", data: { staffOnly: true } });
    expect(node(r, "app/kind:chore")).toMatchObject({ by: "kinds", at: { file: "src/navigation.ts", line: 16 } });
    expect(r.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "app/menu:tasks", type: "partOf", to: "app/zone:work" }),
        expect.objectContaining({ from: "app/menu:tasks", type: "opens", to: "view:tasksView" }),
        expect.objectContaining({ from: "app/kind:chore", type: "partOf", to: "table:public.tasks" }),
      ]),
    );
    // A menu that opens a view the app doesn't have is a note, as any collector's would be.
    expect(r.notes).toContainEqual(expect.objectContaining({ by: "menus", code: "unresolved-ref", node: "app/menu:settings" }));
    // Genesis's own pieces are still there, found first.
    expect(node(r, "table:public.tasks")).toMatchObject({ by: "inventory" });
  });

  it("a package declares its collector in package.json genesis.registry.plugin", async () => {
    const root = makeApp(null, {
      ...MIGRATION,
      "node_modules/@marktiderman/genesis-widgets/package.json": JSON.stringify({ name: "@marktiderman/genesis-widgets", version: "1.0.0", genesis: { registry: { plugin: "./dist/registry.mjs" } } }),
      "node_modules/@marktiderman/genesis-widgets/dist/registry.mjs": [
        "export default {",
        '  name: "gadgets",',
        '  types: { gadget: { title: "Gadget" } },',
        "  collect(ctx, out) {",
        // Later collectors see earlier nodes, read-only.
        '    const id = out.node({ type: "gadget", name: "dial", purpose: `beside ${[...ctx.nodes.keys()].filter((k) => k.startsWith("table:")).join(",")}` });',
        '    out.edge(id, "uses", "table:public.tasks", "exact", { package: "@marktiderman/genesis-widgets" });',
        "  },",
        "};",
      ].join("\n"),
    });
    const { registry: r } = await buildRegistry(root, { config: {} });
    expect(failures(r)).toEqual([]);
    expect(r.types.gadget).toEqual({ title: "Gadget", layer: "package:@marktiderman/genesis-widgets" });
    expect(node(r, "gadget:dial")).toMatchObject({ layer: "package:@marktiderman/genesis-widgets", by: "widgets/gadgets", purpose: "beside table:public.tasks" });
    expect(r.edges).toContainEqual(expect.objectContaining({ from: "gadget:dial", type: "uses", to: "table:public.tasks" }));
  });

  it("runs packages' collectors before the app's, after Genesis's, and passes [path, options] to a factory", async () => {
    const root = makeApp(null, {
      ...config({ plugins: [["./registry/app.mjs", { label: "Mine" }]] }),
      "node_modules/@marktiderman/genesis-widgets/package.json": JSON.stringify({ name: "@marktiderman/genesis-widgets", version: "1.0.0", genesis: { registry: { plugin: "./registry.mjs" } } }),
      "node_modules/@marktiderman/genesis-widgets/registry.mjs": 'export default { name: "pkg", collect(_c, out) { out.node({ type: "gadget", name: "dial" }); } };\n',
      "registry/app.mjs": 'export default (o) => [{ name: "app", collect(ctx, out) { out.node({ type: "app/thing", name: "one", title: o.label, data: { saw: ctx.nodes.has("gadget:dial") } }); } }];\n',
    });
    const { registry: r } = await buildRegistry(root, { config: {} });
    expect(failures(r)).toEqual([]);
    expect(node(r, "app/thing:one")).toMatchObject({ title: "Mine", layer: "app", by: "app", data: { saw: true } });
  });

  it("never fails the build: what can't be loaded or throws is a collector-failed note, and the rest is kept", async () => {
    const root = makeApp(null, {
      ...MIGRATION,
      ...config({ plugins: ["./registry/throws.mjs", "./registry/missing.mjs", "./registry/not-a-collector.mjs", "./registry/fine.mjs"] }),
      "registry/throws.mjs": 'export default { name: "throws", collect(_c, out) { out.node({ type: "app/half", name: "kept" }); throw new Error("boom"); } };\n',
      "registry/not-a-collector.mjs": "export default { hello: 1 };\n",
      "registry/fine.mjs": 'export default { name: "fine", collect(_c, out) { out.node({ type: "app/fine", name: "yes" }); } };\n',
      "node_modules/@marktiderman/genesis-widgets/package.json": JSON.stringify({ name: "@marktiderman/genesis-widgets", version: "1.0.0", genesis: { registry: { plugin: "../../../outside.mjs" } } }),
    });
    const run = await runRegistryBuild(root, { config: {} });
    expect(run.kept).toBe(false);
    const r = run.registry;
    expect(node(r, "table:public.tasks")).toBeTruthy();
    expect(node(r, "app/fine:yes")).toBeTruthy();
    // What a collector found before it threw is kept.
    expect(node(r, "app/half:kept")).toBeTruthy();
    const messages = failures(r).map((n) => `${n.by}: ${n.message}`);
    expect(messages).toEqual([
      expect.stringMatching(/^@marktiderman\/genesis-widgets genesis\.registry\.plugin: must be a module path inside the package/),
      expect.stringMatching(/^registry\.plugins: cannot find \.\/registry\/missing\.mjs/),
      expect.stringMatching(/^registry\.plugins: \.\/registry\/not-a-collector\.mjs must default-export a collector/),
      "throws: boom",
    ]);
  });

  it("a registry.plugins that isn't a list is a note", async () => {
    const root = makeApp(null, { ...MIGRATION, ...config({ plugins: "./registry/app.mjs" }) });
    const { registry: r } = await buildRegistry(root, { config: {} });
    expect(failures(r)).toEqual([expect.objectContaining({ by: "registry.plugins", message: "must be a list of module paths or [path, options] pairs" })]);
    expect(node(r, "table:public.tasks")).toBeTruthy();
  });

  it("an explicit collectors list runs only those; toCollector runs a defined one directly", async () => {
    const root = makeApp(null, { ...MIGRATION, ...config({ plugins: ["./registry/never.mjs"] }) });
    const extra = toCollector(defineCollector({ name: "direct", types: { "app/x": { title: "X" } }, collect: (_c, out) => void out.node({ type: "app/x", name: "y" }) }));
    const { registry: r } = await buildRegistry(root, { config: {}, collectors: [...CORE_COLLECTORS, extra] });
    expect(failures(r)).toEqual([]);
    expect(node(r, "app/x:y")).toMatchObject({ layer: "app", by: "direct", data: {} });
    expect(r.types["app/x"]).toEqual({ title: "X", layer: "app" });
  });

  it("doctor plugins load through the same loader, unchanged", async () => {
    const root = makeApp(null, { "rules/plain.mjs": 'export default { name: "plain", check() {} };\n' });
    expect((await loadPlugins(["./rules/plain.mjs"], root)).map((p) => p.name)).toEqual(["plain"]);
    await expect(loadPlugins(["./rules/missing.mjs"], root)).rejects.toThrow(/^doctor\.plugins: cannot find \.\/rules\/missing\.mjs/);
  });
});
