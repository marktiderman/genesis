// @feat:cli-registry @feat:genesis-mcp
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Registry } from "../src/registry/types.js";
import { readRegistry, registryPath } from "../src/registry/build.js";
import { formatFind, formatShow, formatUses, openRegistry } from "../src/registry/ask.js";
import { resolveFind, resolveNode, resolveShow, resolveSimilar, resolveUses, toWords, type ShowResult } from "../src/registry/query.js";
import { createGenesisMcpServer } from "../src/mcp/server.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, "fixtures/registry/registry.json");
const registry = JSON.parse(readFileSync(FIXTURE, "utf8")) as Registry;
const TIME_PICKER = "component:@marktiderman/genesis-ui/TimePicker";

afterEach(cleanupApps);

/** An app whose registry is built at the default path. */
function appWithRegistry(): string {
  const root = makeApp(null, { "package.json": JSON.stringify({ name: "fixture-app" }) });
  const out = path.resolve(root, registryPath(root));
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, readFileSync(FIXTURE, "utf8"));
  return root;
}

describe("toWords", () => {
  it("splits camelCase, packages, tables and routes into words", () => {
    expect(toWords("TimePicker")).toEqual(["time", "picker"]);
    expect(toWords("@marktiderman/genesis-ui/HTMLEditor")).toEqual(["marktiderman", "genesis", "ui", "html", "editor"]);
    expect(toWords("public.course_lessons")).toEqual(["public", "course", "lessons"]);
  });
});

describe("resolveFind", () => {
  it("answers \"a time of day picker\" with TimePicker first, with its options", () => {
    const { results } = resolveFind(registry, "a time of day picker");
    expect(results[0]?.id).toBe(TIME_PICKER);
    expect(results[0]?.purpose).toMatch(/time of day/);
    expect(results[0]?.options?.map((o) => o.name)).toEqual(["value", "onChange", "timeZone", "step", "size", "disabled"]);
    // DatePicker matches "picker" only, below.
    expect(results.findIndex((r) => r.id.endsWith("/DatePicker"))).toBeGreaterThan(0);
  });

  it("filters by type, limits and says how many more", () => {
    // The lessons table matches too, weakly, by its course_id column.
    expect(resolveFind(registry, "courses", { type: "table" }).results.map((r) => `${r.id} ${r.score}`)).toEqual(["table:public.courses 6", "table:public.lessons 2"]);
    const some = resolveFind(registry, "courses", { limit: 2 });
    expect(some.results).toHaveLength(2);
    expect(some.more).toBeGreaterThan(0);
  });

  it("matches word endings (dates, pickers) and returns nothing for stop words alone", () => {
    expect(resolveFind(registry, "pickers for dates").results[0]?.id).toBe("component:@marktiderman/genesis-ui/DatePicker");
    expect(resolveFind(registry, "a the of").results).toEqual([]);
    expect(resolveFind(registry, "spaceship").results).toEqual([]);
  });
});

describe("resolveFind: ranking", () => {
  const node = (id: string, extra: Partial<Registry["nodes"][number]> = {}): Registry["nodes"][number] => ({ id: id as never, type: id.slice(0, id.indexOf(":")), name: id.slice(id.indexOf(":") + 1), layer: "app", by: "test", data: {}, ...extra });
  const filler = Array.from({ length: 40 }, (_, i) => node(`component:src/components/admin/Panel${i}/Panel${i}`, { purpose: "A table of rows in a list." }));
  const small: Registry = {
    schema: 1,
    app: "x",
    inputs: { hash: "", files: 0 },
    types: {},
    nodes: [
      ...filler,
      node("view:workoutsView", { purpose: "The workouts, newest first." }),
      node("component:src/components/gym/WorkoutsTable/WorkoutsTable", { purpose: "The workouts list in a table." }),
      node("feature:workouts", { purpose: "Workouts: a table of workouts and their parts." }),
    ],
    edges: [{ from: "component:src/components/gym/WorkoutsTable/WorkoutsTable" as never, to: "view:workoutsView" as never, type: "uses", confidence: "exact", via: { file: "src/components/gym/WorkoutsTable.tsx", line: 1 } }],
    notes: [],
  };
  it("counts a rare word for more than one most nodes carry", () => {
    expect(resolveFind(small, "a table of workouts").results.slice(0, 3).map((r) => r.id)).not.toContain("component:src/components/admin/Panel0/Panel0");
  });
  it("ranks a view with the best screen that renders it, and a feature below the pieces", () => {
    const ids = resolveFind(small, "a table of workouts").results.map((r) => r.id);
    expect(ids[0]).toBe("view:workoutsView");
    expect(ids.indexOf("feature:workouts")).toBeGreaterThan(ids.indexOf("component:src/components/gym/WorkoutsTable/WorkoutsTable"));
  });
  it("lets context words find and rank, but never outvote the need", () => {
    const { results } = resolveFind(small, "workouts", { context: "a table of rows in a list, the rows in a table, a list of rows" });
    expect(results[0]?.id).toBe("view:workoutsView");
  });
});

describe("resolveShow", () => {
  it("gives purpose, options, an example from the options and where it is used", () => {
    const shown = resolveShow(registry, TIME_PICKER) as ShowResult;
    expect(shown.purpose).toMatch(/time of day/);
    expect(shown.options.find((o) => o.name === "step")?.default).toBe(15);
    expect(shown.example.code).toBe('import { TimePicker } from "@marktiderman/genesis-ui";\n\n<TimePicker value={value} onChange={(value) => {}} />');
    expect(shown.example.seenAt).toEqual([{ id: "route:/courses", file: "src/routes/courses.tsx", line: 3 }]);
    expect(shown.usedBy).toBe(1);
  });

  it("finds a node by a name only one has, and lists candidates otherwise", () => {
    expect((resolveShow(registry, "TimePicker") as ShowResult).id).toBe(TIME_PICKER);
    expect(resolveNode(registry, "courses")).toEqual({ node: null, candidates: ["feature:courses", "nav-item:courses", "route:/courses"] });
    expect(resolveShow(registry, "nothing-here")).toEqual({ id: null, candidates: [] });
  });

  it("writes a setting's example as its config key, and lists what a node uses", () => {
    expect((resolveShow(registry, "setting:support.inbox") as ShowResult).example.code).toContain('"support.inbox": true');
    const view = resolveShow(registry, "view:coursesView") as ShowResult;
    expect(view.uses).toEqual(["feature:courses", "table:public.courses"]);
    expect(view.example.code).toBeUndefined();
  });
});

describe("resolveUses", () => {
  it("lists a table's views, actions and referencing tables, then the routes and nav items through them", () => {
    const answer = resolveUses(registry, "table:public.courses");
    if (answer.id === null) throw new Error("not found");
    expect(answer.direct.map((d) => `${d.id} ${d.edge} ${d.confidence}`)).toEqual([
      "action:courses.archive actsOn exact",
      "table:public.lessons uses exact",
      "view:coursesView uses exact",
    ]);
    expect(answer.indirect.map((d) => `${d.id} through ${d.through}`)).toEqual(["nav-item:courses through route:/courses", "route:/courses through view:coursesView"]);
    expect(answer.direct.find((d) => d.id === "view:coursesView")?.via).toEqual({ file: "src/lib/views/courses.view.ts", line: 12 });
  });

  it("stops at the depth asked, and lists a feature's parts without following them", () => {
    const shallow = resolveUses(registry, "table:public.courses", { depth: 1 });
    expect(shallow.id !== null && shallow.indirect).toEqual([]);
    const feature = resolveUses(registry, "feature:courses");
    expect(feature.id !== null && feature.direct.map((d) => `${d.id} ${d.edge}`)).toEqual(["nav-item:courses gatedBy", "view:coursesView partOf"]);
    expect(feature.id !== null && feature.indirect).toEqual([]);
  });

  it("answers for a dangling id that edges point at, and says when nothing matches", () => {
    const dangling: Registry = { ...registry, edges: [...registry.edges, { from: "view:coursesView", to: "table:public.gone", type: "uses", confidence: "exact", via: { file: "x.ts", line: 1 } }] };
    const answer = resolveUses(dangling, "table:public.gone");
    expect(answer.id !== null && answer.direct.map((d) => d.id)).toEqual(["view:coursesView"]);
    expect(resolveUses(registry, "table:public.nope")).toEqual({ id: null, candidates: [] });
  });
});

describe("resolveSimilar", () => {
  it("finds the same shape under another name: shared props, and a table's twin resource", () => {
    const pickers = resolveSimilar(registry, TIME_PICKER);
    if (pickers.id === null) throw new Error("not found");
    expect(pickers.results[0]?.id).toBe("component:@marktiderman/genesis-ui/DatePicker");
    expect(pickers.results[0]?.reasons[0]).toMatch(/shares 3 of its options: value, onchange, disabled/);
    const tables = resolveSimilar(registry, "table:public.courses");
    expect(tables.id !== null && tables.results[0]?.id).toBe("resource:course_catalog");
  });

  it("delegates to a similarity function when given one", () => {
    const answer = resolveSimilar(registry, TIME_PICKER, { similarity: (_a, b) => ({ score: b.type === "setting" ? 0.9 : 0, reasons: ["told so"] }) });
    expect(answer.id !== null && answer.results).toEqual([{ id: "setting:support.inbox", type: "setting", score: 0.9, reasons: ["told so"] }]);
  });
});

describe("openRegistry", () => {
  it("reads the built registry", async () => {
    const root = appWithRegistry();
    const { registry: read, note } = await openRegistry(root);
    expect(note).toBeUndefined();
    expect(read.nodes).toHaveLength(registry.nodes.length);
  });

  it("never fails when there is none: it builds it with the engine, keeps it for next time, and says so in a note", async () => {
    const root = makeApp(null, { "package.json": JSON.stringify({ name: "bare" }) });
    const { registry: built, note } = await openRegistry(root);
    expect(note).toMatch(/No registry was built/);
    expect(built).toMatchObject({ schema: 1, app: "bare" });
    // The installed Genesis packages' components are in it, used or not.
    expect(built.nodes.some((n) => n.id === "component:@marktiderman/genesis-ui/Button")).toBe(true);
    expect(readRegistry(root)?.nodes).toHaveLength(built.nodes.length);
    expect((await openRegistry(root)).note).toBeUndefined();
  });

  it("an empty build isn't kept as if it were the app's registry", async () => {
    const root = makeApp(null, { "package.json": JSON.stringify({ name: "bare" }) });
    rmSync(path.join(root, "node_modules"), { recursive: true, force: true });
    const { registry: built } = await openRegistry(root);
    expect(built.nodes).toEqual([]);
    expect(readRegistry(root)).toBeNull();
  });

  it("reads registry.out from the config", async () => {
    const root = makeApp(null, { "genesis.config.json": JSON.stringify({ registry: { out: "out/reg.json" } }), "out/reg.json": readFileSync(FIXTURE, "utf8") });
    expect(registryPath(root)).toBe("out/reg.json");
    expect((await openRegistry(root)).registry.nodes.length).toBe(registry.nodes.length);
  });

  it("reads and writes registry.out from the config --config names", async () => {
    const root = appWithRegistry();
    writeFileSync(path.join(root, "other.json"), JSON.stringify({ registry: { out: "elsewhere/reg.json" } }));
    expect(registryPath(root, undefined, "other.json")).toBe("elsewhere/reg.json");
    // The default file is there, but the selected config points elsewhere: that's built and written.
    const { registry: built, note } = await openRegistry(root, { configPath: "other.json" });
    expect(note).toMatch(/No registry was built at elsewhere\/reg\.json/);
    expect(built.nodes.length).not.toBe(registry.nodes.length);
    expect(readRegistry(root, "elsewhere/reg.json")?.nodes).toHaveLength(built.nodes.length);
  });

  it("answers from a build that isn't whole, says so, and doesn't keep it", async () => {
    const root = makeApp(null, { "package.json": JSON.stringify({ name: "bare" }), "genesis.config.json": JSON.stringify({ registry: { plugins: ["./broken.collector.mjs"] } }), "broken.collector.mjs": 'export default { name: "broken", layer: "app", collect(_c, out) { out.node({ id: "thing:half", type: "thing", name: "half", data: {} }); throw new Error("half way"); } };' });
    const first = await openRegistry(root);
    expect(first.registry.nodes.some((n) => n.id === "thing:half")).toBe(true);
    expect(first.note).toMatch(/isn't whole.*\[broken\] half way/);
    expect(readRegistry(root)).toBeNull();
    // Written by `genesis registry build` all the same, it's read with the same warning.
    mkdirSync(path.dirname(path.join(root, registryPath(root))), { recursive: true });
    writeFileSync(path.join(root, registryPath(root)), JSON.stringify(first.registry));
    expect((await openRegistry(root)).note).toMatch(/isn't whole.*half way/);
  });
});

describe("formatting for people", () => {
  it("prints find, show and uses as plain text", () => {
    expect(formatFind("time of day picker", resolveFind(registry, "time of day picker", { limit: 1 }))).toContain(`${TIME_PICKER}  (TimePicker)  @marktiderman/genesis-ui\n  A time of day`);
    expect(formatShow(TIME_PICKER, resolveShow(registry, TIME_PICKER))).toContain("  step  prop, number, default 15: Minutes between choices");
    expect(formatUses("table:public.courses", resolveUses(registry, "table:public.courses"))).toContain("  route:/courses  uses (heuristic)  src/routes/courses.tsx:2  through view:coursesView");
    expect(formatShow("courses", resolveShow(registry, "courses"))).toContain("Did you mean:\n  feature:courses");
  });

  it("shows a setting's defaults by preset, and a component's required variants and slots in its example", () => {
    const presets: Registry = {
      ...registry,
      nodes: [
        { id: "setting:support.agentDesk", type: "setting", name: "support.agentDesk", layer: "genesis", by: "settings", options: [{ name: "support.agentDesk", kind: "setting", type: "boolean" }], data: { defaults: { max: true, standard: true, min: false } } },
        {
          id: "component:@marktiderman/genesis-ui/Panel",
          type: "component",
          name: "@marktiderman/genesis-ui/Panel",
          layer: "package:@marktiderman/genesis-ui",
          by: "components",
          at: { package: "@marktiderman/genesis-ui" },
          options: [
            { name: "tone", kind: "variant", type: '"plain" | "bold"', values: ["plain", "bold"], required: true },
            { name: "icon", kind: "slot", type: "React.ReactNode", required: true },
            { name: "as", kind: "slot", type: "React.ComponentType", required: true },
            { name: "children", kind: "slot", type: "React.ReactNode", required: true },
            { name: "footer", kind: "slot", type: "React.ReactNode", required: false },
          ],
          data: {},
        },
      ],
      edges: [],
    };
    expect(formatShow("setting:support.agentDesk", resolveShow(presets, "setting:support.agentDesk"))).toContain("  support.agentDesk  setting, boolean, defaults by preset: max true, standard true, min false");
    expect((resolveShow(presets, "Panel") as ShowResult).example.code).toBe('import { Panel } from "@marktiderman/genesis-ui";\n\n<Panel tone="plain" icon={<>…</>} as={() => null}>…</Panel>');
  });
});

describe("genesis mcp: registry tools", () => {
  it("registry_find and registry_uses answer from the built registry", async () => {
    const server = createGenesisMcpServer({ root: appWithRegistry(), env: { PATH: "/usr/bin" } });
    const client = new Client({ name: "test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as Array<{ text: string }>)[0]!.text);
    const { tools } = await client.listTools();
    for (const name of ["registry_find", "registry_show", "registry_uses", "registry_similar"]) expect(tools.find((t) => t.name === name)?.annotations?.readOnlyHint).toBe(true);
    const found = await call("registry_find", { need: "a time of day picker" });
    expect(found.results[0].id).toBe(TIME_PICKER);
    expect(found.results[0].options.length).toBe(6);
    const uses = await call("registry_uses", { id: "table:public.courses" });
    expect(uses.indirect.map((d: { id: string }) => d.id)).toContain("route:/courses");
    expect((await call("registry_show", { id: "TimePicker" })).example.code).toContain("<TimePicker");
    expect((await call("registry_similar", { id: TIME_PICKER })).results[0].id).toMatch(/DatePicker$/);
  });
});

describe("CLI", () => {
  const cli = path.resolve(here, "../dist/cli.js");

  it.skipIf(!existsSync(cli))("genesis registry find|show|uses|similar answer and exit 0", () => {
    const root = appWithRegistry();
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, "registry", ...args, "--dir", root], { encoding: "utf8" });
    const find = run("find", "time", "of", "day", "picker", "--json");
    expect(find.status).toBe(0);
    expect(JSON.parse(find.stdout).results[0].id).toBe(TIME_PICKER);
    expect(run("show", "TimePicker").stdout).toContain("Example:");
    expect(run("uses", "table:public.courses").stdout).toContain("view:coursesView");
    expect(run("similar", TIME_PICKER).stdout).toContain("DatePicker");
    const missing = run("show", "nothing");
    expect(missing.status).toBe(0);
    expect(missing.stdout).toContain('No node "nothing"');
  });
});
