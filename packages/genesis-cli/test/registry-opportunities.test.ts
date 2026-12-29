// @feat:cli-registry
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const {
  resolveOpportunities,
  toOpportunityId,
  defineOpportunityReporter,
  toOpportunityText,
  runOpportunitiesCommand,
} = await import("../src/registry/opportunities/index.js");
const { DEFAULT_REGISTRY_OUT } = await import("../src/registry/index.js");
type RegistryLike = import("../src/registry/opportunities/index.js").RegistryLike;
type RegistryNode = import("../src/registry/opportunities/index.js").RegistryNode;

const col = (name: string, values?: string[]) => ({ name, kind: "column" as const, ...(values ? { values } : {}) });
const field = (name: string) => ({ name, kind: "option" as const });
const prop = (name: string) => ({ name, kind: "prop" as const });

function node(id: string, extra: Partial<RegistryNode> = {}): RegistryNode {
  const [type, ...rest] = id.split(":");
  return { id: id as RegistryNode["id"], type: type!, name: rest.join(":"), layer: "app", by: "test", data: {}, ...extra };
}

/** Two near-identical tables, two lists with the same fields, and pieces that must not match. */
const REGISTRY: RegistryLike = {
  app: "acme-app",
  inputs: { hash: "abc", files: 3 },
  nodes: [
    node("table:public.articles", {
      at: { file: "supabase/migrations/001_init.sql", line: 1 },
      options: [col("id"), col("title"), col("body"), col("author_id"), col("published_at"), col("status", ["draft", "published", "archived"]), col("created_at")],
    }),
    node("table:public.posts", {
      at: { file: "supabase/migrations/002_posts.sql", line: 4 },
      options: [col("id"), col("title"), col("body"), col("author_id"), col("published_at"), col("status", ["draft", "published", "archived"]), col("slug")],
    }),
    node("table:public.invoices", {
      at: { file: "supabase/migrations/003_billing.sql", line: 1 },
      options: [col("id"), col("amount"), col("due_on"), col("customer_id"), col("created_at")],
    }),
    node("list:courses", { at: { file: "src/lib/lists.ts", line: 3 }, options: [field("label"), field("table"), field("icon"), field("route"), field("bin")] }),
    node("menu:coursesMenu", { at: { file: "src/lib/menus.ts", line: 10 }, options: [field("label"), field("table"), field("icon"), field("route")] }),
    // Two views of one table share their fields, and that is expected.
    node("view:invoicesView", { options: [field("amount"), field("due_on"), field("customer")] }),
    node("view:invoicesCalendar", { options: [field("amount"), field("due_on"), field("customer")] }),
    // The packages' own likenesses aren't the app's to merge.
    node("component:@marktiderman/genesis-ui/Badge", { layer: "package:@marktiderman/genesis-ui", options: [prop("size"), prop("tone"), prop("label"), prop("icon")] }),
    node("component:@marktiderman/genesis-ui/Chip", { layer: "package:@marktiderman/genesis-ui", options: [prop("size"), prop("tone"), prop("label"), prop("icon")] }),
  ],
  edges: [
    { from: "view:invoicesView", to: "table:public.invoices", type: "uses", confidence: "exact", via: { file: "src/views/invoices.view.ts", line: 2 } },
    { from: "view:invoicesCalendar", to: "table:public.invoices", type: "uses", confidence: "exact", via: { file: "src/views/invoices-calendar.view.ts", line: 2 } },
  ],
};

/** REGISTRY as `genesis registry build` writes it. */
const BUILT = JSON.stringify({ schema: 1, types: {}, notes: [], ...REGISTRY });

describe("resolveOpportunities", () => {
  it("finds the two near-identical tables and the two lists with the same fields, with evidence", () => {
    const opps = resolveOpportunities(REGISTRY);
    expect(opps.map((o) => [o.kind, o.nodes])).toEqual([
      ["same-columns", ["table:public.articles", "table:public.posts"]],
      ["same-fields", ["list:courses", "menu:coursesMenu"]],
    ]);
    const tables = opps.find((o) => o.kind === "same-columns")!;
    expect(tables.shared).toEqual(["author_id", "body", "published_at", "status", "title"]);
    expect(tables.confidence).toBe(0.83);
    expect(tables.evidence.map((e) => e.at)).toEqual(["supabase/migrations/001_init.sql:1", "supabase/migrations/002_posts.sql:4"]);
    expect(tables.proposal).toContain("look like one concept: they share 5 of 6 columns");
    expect(tables.proposal).toContain("only public.posts has slug");
    const lists = opps.find((o) => o.kind === "same-fields")!;
    expect(lists.confidence).toBe(0.8);
    expect(lists.evidence.map((e) => e.at)).toEqual(["src/lib/lists.ts:3", "src/lib/menus.ts:10"]);
  });

  it("gives each opportunity a stable id, whatever the node order", () => {
    const first = resolveOpportunities(REGISTRY).map((o) => o.id);
    const shuffled = resolveOpportunities({ ...REGISTRY, nodes: [...REGISTRY.nodes].reverse() }).map((o) => o.id);
    expect(shuffled).toEqual(first);
    expect(first).toContain(toOpportunityId("same-columns", ["table:public.posts", "table:public.articles"]));
    expect(first.every((id) => /^[a-z-]+:[0-9a-f]{12}$/.test(id))).toBe(true);
  });

  it("reports the packages' own pairs only with scope all", () => {
    expect(resolveOpportunities(REGISTRY).some((o) => o.kind === "same-props")).toBe(false);
    const all = resolveOpportunities(REGISTRY, { scope: "all" });
    expect(all.find((o) => o.kind === "same-props")?.nodes).toEqual(["component:@marktiderman/genesis-ui/Badge", "component:@marktiderman/genesis-ui/Chip"]);
  });

  it("finds a value list kept in two places, and names that mean the same thing", () => {
    const opps = resolveOpportunities({
      nodes: [
        node("table:public.orders", { options: [col("state", ["open", "paid", "shipped", "refunded"]), col("total")] }),
        node("setting:shop.orderStates", { data: { values: ["open", "paid", "shipped", "refunded"] } }),
        node("table:public.clients", { options: [col("name")] }),
        node("table:public.customers", { options: [col("email")] }),
        node("view:courseLessons", {}),
        node("view:lessons_course", {}),
        node("feature:colour-picker", {}),
        node("feature:color-picker", {}),
      ],
    });
    const byKind = (k: string) => opps.filter((o) => o.kind === k).map((o) => o.nodes);
    expect(byKind("same-values")).toEqual([["setting:shop.orderStates", "table:public.orders"]]);
    expect(byKind("similar-names")).toEqual([
      ["view:courseLessons", "view:lessons_course"],
      ["feature:color-picker", "feature:colour-picker"],
      ["table:public.clients", "table:public.customers"],
    ]);
    expect(opps.find((o) => o.nodes.includes("table:public.clients"))!.proposal).toContain("synonyms");
  });

  it("leaves out the props every component has, written as their names are", () => {
    const common = [prop("className"), prop("asChild"), prop("children"), prop("value")];
    const opps = resolveOpportunities({ nodes: [node("component:app/A", { options: common }), node("component:app/B", { options: common })] });
    expect(opps.filter((o) => o.kind !== "similar-names")).toEqual([]);
  });

  it("joins synonym groups that share a word into one", () => {
    const opps = resolveOpportunities({ nodes: [node("view:customerCard", {}), node("view:buyerCard", {}), node("view:clientCard", {})] }, { synonyms: [["customer", "buyer"]] });
    expect(opps.filter((o) => o.kind === "similar-names").map((o) => o.nodes).sort((a, b) => a.join().localeCompare(b.join()))).toEqual([
      ["view:buyerCard", "view:clientCard"],
      ["view:buyerCard", "view:customerCard"],
      ["view:clientCard", "view:customerCard"],
    ]);
  });

  it("finds nothing in unrelated pieces", () => {
    expect(resolveOpportunities({ nodes: [node("table:public.a", { options: [col("x"), col("y"), col("z")] }), node("table:public.b", { options: [col("p"), col("q"), col("r")] })] })).toEqual([]);
  });
});

describe("the reporter port", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
  });
  function app(config?: unknown, files: Record<string, string> = {}): string {
    const root = mkdtempSync(path.join(tmpdir(), "genesis-opps-"));
    roots.push(root);
    const at = path.join(root, DEFAULT_REGISTRY_OUT);
    mkdirSync(path.dirname(at), { recursive: true });
    writeFileSync(at, BUILT);
    if (config !== undefined) writeFileSync(path.join(root, "genesis.config.json"), JSON.stringify(config));
    for (const [f, body] of Object.entries(files)) writeFileSync(path.join(root, f), body);
    return root;
  }
  const run = async (root: string, extra: { json?: boolean; report?: boolean; from?: string } = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    await runOpportunitiesCommand({ root, ...extra, log: (l) => out.push(l), error: (l) => err.push(l) });
    return { out: out.join("\n"), err: err.join("\n") };
  };

  it("defineOpportunityReporter freezes a reporter and refuses one without report or name", () => {
    const r = defineOpportunityReporter({ name: "x", report() {} });
    expect(Object.isFrozen(r)).toBe(true);
    expect(() => defineOpportunityReporter({ name: "x" } as never)).toThrow(/report/);
    expect(() => defineOpportunityReporter({ name: "", report() {} })).toThrow(/name/);
  });

  it("prints text by default and JSON with --json", async () => {
    const root = app();
    const text = await run(root);
    expect(text.err).toBe("");
    expect(text.out).toBe(toOpportunityText(resolveOpportunities(REGISTRY)).trimEnd());
    const json = await run(root, { json: true });
    expect(JSON.parse(json.out)).toEqual(resolveOpportunities(REGISTRY));
  });

  it("--report runs the configured module with its options and the registry's identity", async () => {
    const root = app(
      { registry: { reporter: ["./reporter.mjs", { board: "decisions" }] } },
      {
        "reporter.mjs": [
          'import { writeFileSync } from "node:fs";',
          "export default {",
          '  name: "tracker",',
          "  report(opps, ctx) {",
          '    writeFileSync(ctx.root + "/filed.json", JSON.stringify({ ids: opps.map((o) => o.id), options: ctx.options, registry: ctx.registry }));',
          '    ctx.log("filed " + opps.length);',
          "  },",
          "};",
        ].join("\n"),
      },
    );
    const r = await run(root, { report: true });
    expect(r).toMatchObject({ err: "", out: "filed 2" });
    const filed = JSON.parse(readFileSync(path.join(root, "filed.json"), "utf8"));
    expect(filed).toEqual({ ids: resolveOpportunities(REGISTRY).map((o) => o.id), options: { board: "decisions" }, registry: { app: "acme-app", hash: "abc" } });
  });

  it("--report uses a built-in by name, and stdout when none is configured", async () => {
    const json = await run(app({ registry: { reporter: "json" } }), { report: true });
    expect(JSON.parse(json.out)).toHaveLength(2);
    const plain = await run(app(), { report: true });
    expect(plain.out).toContain("2 opportunities to merge");
  });

  it("reads registry.out, and says how to build when there is no registry", async () => {
    const root = app({ registry: { out: "build/registry.json" } });
    const missing = await run(root);
    expect(missing.out).toBe("");
    expect(missing.err).toContain("genesis registry build");
    mkdirSync(path.join(root, "build"));
    writeFileSync(path.join(root, "build/registry.json"), BUILT);
    expect((await run(root)).out).toContain("2 opportunities");
  });

  it("never fails: a bad reporter config, a missing reporter or one that throws is a note, and the run goes on", async () => {
    expect((await run(app({ registry: { reporter: 3 } }), { report: true })).err).toMatch(/^! genesis.config.json: "registry.reporter" must be .*; nothing was reported\.$/);
    expect((await run(app({ registry: { reporter: "./nope.mjs" } }), { report: true })).err).toMatch(/^! registry.reporter: .\/nope.mjs not found/);
    const throws = await run(app({ registry: { reporter: "./r.mjs" } }, { "r.mjs": 'export const reporter = { name: "r", report() { throw new Error("offline"); } };' }), { report: true });
    expect(throws.err).toBe("! The r reporter failed: offline");
    // A "registry" block of the wrong shape is a note too; the default registry is still read.
    const bad = await run(app({ registry: "nope" }));
    expect(bad.err).toMatch(/^! genesis.config.json: "registry" must be an object/);
    expect(bad.out).toContain("2 opportunities");
  });

  it("never throws on what it reads or what a reporter throws: an odd registry, undefined or null", async () => {
    const odd = app();
    writeFileSync(path.join(odd, "odd.json"), JSON.stringify({ schema: 1, types: {}, notes: [], edges: [], nodes: [{ id: "table:public.x", type: "table", name: "x", layer: "app", data: {}, options: [null] }] }));
    const read = await run(odd, { from: "odd.json" });
    expect(read.err).toMatch(/^! The registry at odd\.json couldn't be read for opportunities: /);
    expect(read.out).toBe("");
    const undef = await run(app({ registry: { reporter: "./r.mjs" } }, { "r.mjs": 'export const reporter = { name: "r", report() { return Promise.reject(undefined); } };' }), { report: true });
    expect(undef.err).toBe("! The r reporter failed: undefined");
    const nul = await run(app({ registry: { reporter: "./r.mjs" } }, { "r.mjs": "throw null;" }), { report: true });
    expect(nul.err).toBe("! null; nothing was reported.");
  });

  it("the CLI exits 0 whatever goes wrong", async () => {
    const cli = path.join(path.dirname(new URL(import.meta.url).pathname), "../dist/cli.js");
    if (!existsSync(cli)) return;
    const root = app({ registry: { reporter: "./r.mjs" } }, { "r.mjs": 'export default { name: "r", report() { throw new Error("offline"); } };' });
    const r = spawnSync(process.execPath, [cli, "registry", "opportunities", "--report", "-d", root], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("The r reporter failed: offline");
    expect(spawnSync(process.execPath, [cli, "registry", "opportunities", "--from", "nope.json", "-d", root], { encoding: "utf8" }).status).toBe(0);
  });
});
