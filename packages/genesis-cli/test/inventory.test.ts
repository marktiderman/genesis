// @feat:cli-inventory @feat:cli-doctor
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const { buildInventory, checkServed, formatInventory, INVENTORY_SCHEMA } = await import("../src/inventory/index.js");
const { runDoctor, RECOMMENDATION_RULES, formatReport, toJson } = await import("../src/doctor/index.js");

afterEach(() => cleanupApps());

/** A small app: tasks declared end to end, notes and projects written by hand, a package client called directly. */
const APP: Record<string, string> = {
  "package.json": JSON.stringify({ name: "acme-app", dependencies: { "@marktiderman/genesis-chat": "1.0.0" } }),
  "supabase/migrations/20260101000000_init.sql": [
    "create table public.tasks (id uuid primary key, title text);",
    "create table if not exists public.notes (id uuid primary key);",
    "create table projects (id uuid primary key);",
    "create table public.labels (id uuid primary key);",
    "create table public.gone (id uuid primary key);",
    "drop table public.gone;",
    "-- create table public.commented (id uuid);",
    "create or replace function public.create_task(p_values jsonb) returns uuid language sql as $$ select null::uuid $$;",
    "create function public.save_task(p_id uuid, p_values jsonb) returns uuid language sql as $$ select p_id $$;",
    "create function public.archive_task(p_id uuid) returns uuid language sql as $$ select p_id $$;",
  ].join("\n"),
  "src/contracts.ts": [
    'import { defineResource } from "@marktiderman/genesis-core";',
    'export const tasksResource = defineResource<{ id: string }>()({ name: "public.tasks", key: "id", fields: [] });',
    'export const projectsResource = defineResource({ name: "projects", key: "id", fields: [] });',
  ].join("\n"),
  "src/views/tasks.view.ts": [
    'import { defineView } from "@marktiderman/genesis-core/resource-view";',
    'import { tasksResource } from "../contracts";',
    'export const tasksView = defineView(tasksResource, { form: ["title"], actions: [{ name: "archive", label: "Archive" }, { name: "mark done", label: "Done" }] });',
  ].join("\n"),
  "src/views/projects.view.ts": [
    'import { defineView } from "@marktiderman/genesis-core/resource-view";',
    'import { projectsResource } from "../contracts";',
    "export const projectsView = defineView(projectsResource, {});",
  ].join("\n"),
  "src/client/tasks/actions.ts": [
    'import { defineAction, defineEvent, resourceActions, withActions } from "@marktiderman/genesis-core/actions";',
    'import { tasksView as view } from "../../views/tasks.view";',
    "declare const supabase: { rpc(fn: string, args: unknown): Promise<unknown>; from(t: string): any };",
    'export const tasksAssigned = defineEvent({ id: "tasks.assigned", resource: "tasks" });',
    "export const assign = defineAction({",
    '  id: "tasks.assign",',
    '  target: "many",',
    '  resource: "tasks",',
    '  label: "Assign",',
    "  emits: [tasksAssigned],",
    '  run: async ({ target }) => supabase.rpc("assign_tasks", { ids: target }),',
    "});",
    "export const actions = withActions(resourceActions(view, { delete: false }), [assign]);",
  ].join("\n"),
  "src/provider.ts": [
    'import { createSupabaseProvider } from "@marktiderman/genesis-core";',
    "declare const supabase: never;",
    "export const provider = createSupabaseProvider(supabase, {",
    '  access: "declared",',
    "  resources: {",
    '    tasks: { source: "tasks_view", writes: { create: "create_task", update: { fn: "save_task" }, delete: "delete_task" }, actions: { archive: "archive_task" } },',
    '    labels: { table: { read: true, why: "A lookup every member reads." } },',
    "  },",
    "});",
  ].join("\n"),
  "src/screens/notes.tsx": [
    "declare const supabase: any;",
    "export async function save(id: string) {",
    '  await supabase.from("notes").insert({ id });',
    '  await supabase.from("notes").update({ id }).eq("id", id);',
    '  await supabase.from("projects").insert({ id });',
    '  await supabase.from("projects").delete().eq("id", id);',
    '  await supabase.storage.from("avatars").upsert("x");',
    '  await supabase.rpc("save_task", { p_id: id });',
    '  // supabase.from("labels").delete()',
    "}",
  ].join("\n"),
  "src/screens/chat.tsx": [
    'import { createChatClient } from "@marktiderman/genesis-chat";',
    "declare const supabase: never;",
    "const chat = createChatClient(supabase);",
    'export const send = (text: string) => chat.send({ text });',
    'export const react = () => createChatClient(supabase).react("m1", "+1");',
    "export const list = () => chat.list();",
  ].join("\n"),
  "src/access.test.ts": [
    'import { accessRules } from "@marktiderman/genesis-core/testing";',
    'accessRules({ fn: "create_task", as: async () => null as never, args: async () => ({}), allowed: ["owner"], refused: ["stranger"] });',
    'const saveTask = { fn: "save_task", allowed: ["owner"], refused: ["stranger"] };',
  ].join("\n"),
  "node_modules/@marktiderman/genesis-chat/package.json": JSON.stringify({
    name: "@marktiderman/genesis-chat",
    version: "1.0.0",
    genesis: { actions: { import: "@marktiderman/genesis-chat/actions", clients: ["createChatClient", "useChatClient"], verbs: { send: "chat.send", react: "chat.react" } } },
  }),
};

describe("genesis inventory", () => {
  it("maps resources, actions, functions and write-arounds from the code", () => {
    const root = makeApp(null, APP);
    const inv = buildInventory(root, { config: {} });
    expect(inv.schema).toBe(INVENTORY_SCHEMA);
    expect(inv.app).toBe("acme-app");
    expect(inv.served).toBe("unchecked");
    expect(inv.resources.map((r) => r.name)).toEqual(["labels", "notes", "projects", "tasks"]);

    const tasks = inv.resources.find((r) => r.name === "tasks")!;
    expect(tasks.origins).toEqual(["action", "contract", "migration", "provider", "view", "write"]);
    expect(tasks.schema).toBe("public");
    expect(tasks.defaults).toBe(true);
    expect(tasks.provider).toMatchObject({ access: "declared", source: "tasks_view", writes: { create: "create_task", update: "save_task", delete: "delete_task" }, actions: { archive: "archive_task" } });
    // save_task is called with .rpc from a screen; delete_task and archive_task have no access-rule spec.
    expect(tasks.statuses).toEqual(["written-around", "no-access-rule-test", "declared"]);
    expect(tasks.status).toBe("written-around");

    const notes = inv.resources.find((r) => r.name === "notes")!;
    expect(notes.status).toBe("written-around");
    expect(notes.statuses).toEqual(["written-around"]);
    const labels = inv.resources.find((r) => r.name === "labels")!;
    expect(labels.status).toBe("undeclared");
    expect(labels.provider?.table).toEqual({ read: true, write: false, why: "A lookup every member reads." });

    expect(inv.actions.map((a) => [a.id, a.kind, a.status])).toEqual([
      ["tasks.archive", "view", "no-access-rule-test"],
      ["tasks.assign", "defined", "no-access-rule-test"],
      ["tasks.create", "default", "declared"],
      ["tasks.markDone", "view", "declared"],
      ["tasks.update", "default", "declared"],
    ]);
    const assign = inv.actions.find((a) => a.id === "tasks.assign")!;
    expect(assign).toMatchObject({ target: "many", resource: "tasks", executor: { kind: "run", functions: ["assign_tasks"] }, emits: ["tasks.assigned"] });

    expect(inv.functions.map((f) => [f.name, f.use, f.accessRuleTest, f.inMigrations, f.status])).toEqual([
      ["archive_task", "action:archive", false, true, "no-access-rule-test"],
      ["create_task", "create", true, true, "declared"],
      ["delete_task", "delete", false, false, "no-access-rule-test"],
      ["save_task", "update", true, true, "written-around"],
    ]);
    // Storage and comments aren't writes; the action's own rpc isn't a write-around.
    expect(inv.writesAround.map((w) => `${w.kind}:${w.target}:${w.verb}:${w.resource}`)).toEqual([
      "table-write:notes:insert:notes",
      "table-write:notes:update:notes",
      "table-write:projects:insert:projects",
      "table-write:projects:delete:projects",
      "rpc:save_task:call:tasks",
    ]);
    expect(inv.events).toEqual([{ id: "tasks.assigned", resource: "tasks", file: "src/client/tasks/actions.ts", line: 4 }]);
    expect(inv.summary.writesAround).toBe(5);
    expect(inv.summary.resources).toEqual({ "written-around": 3, "not-served": 0, "no-access-rule-test": 0, declared: 0, undeclared: 1 });

    const md = formatInventory(inv);
    expect(md).toContain("# Inventory: acme-app");
    expect(md).toContain("| `tasks.assign` | defined | no-access-rule-test, declared | many | run: assign_tasks | src/client/tasks/actions.ts:5 |");
    expect(md).toContain("A report, not a gate.");
  });

  it("keeps its JSON byte for byte (the snapshot was taken before the registry built it)", () => {
    const root = makeApp(null, APP);
    expect(`${JSON.stringify(buildInventory(root, { config: {} }), null, 2)}\n`).toMatchSnapshot();
  });

  it("is stable JSON: the same app gives the same inventory", () => {
    const root = makeApp(null, APP);
    expect(JSON.stringify(buildInventory(root, { config: {} }))).toBe(JSON.stringify(buildInventory(root, { config: {} })));
  });

  it("marks not-served only with --check and a provider whose describe() refuses", async () => {
    const root = makeApp(null, APP);
    const inv = buildInventory(root, { config: {} });
    const unchecked = await checkServed(inv, null);
    expect(unchecked.served).toBe("unchecked");
    expect(unchecked.notes.at(-1)).toMatch(/no provider with describe/);
    const checked = await checkServed(inv, {
      describe: async (resource: string) => {
        if (resource === "tasks") throw new Error("not served");
        return {};
      },
    });
    expect(checked.served).toBe("checked");
    expect(checked.resources.find((r) => r.name === "tasks")!.statuses).toEqual(["written-around", "not-served", "no-access-rule-test", "declared"]);
    expect(checked.actions.every((a) => a.statuses.includes("not-served"))).toBe(true);
    expect(checked.resources.find((r) => r.name === "notes")!.statuses).toEqual(["written-around"]);
  });

  it("reads an empty app", () => {
    const inv = buildInventory(makeApp(null, {}), { config: {} });
    expect(inv.resources).toEqual([]);
    expect(inv.actions).toEqual([]);
    expect(formatInventory(inv)).toContain("None.");
  });
});

describe("doctor recommendations", () => {
  it("recommends actions at info: decouple, combine and package verbs", async () => {
    const root = makeApp(null, APP);
    const result = await runDoctor({ root, config: {} });
    const recs = result.findings.filter((f) => RECOMMENDATION_RULES.has(f.rule));
    expect(recs.every((f) => f.level === "info")).toBe(true);
    expect(recs.filter((f) => f.rule === "actions/decouple").map((f) => `${f.file}:${f.line}:${f.subject}`)).toEqual([
      "src/screens/notes.tsx:3:.from(notes)",
      "src/screens/notes.tsx:4:.from(notes)",
      "src/screens/notes.tsx:5:.from(projects)",
      "src/screens/notes.tsx:6:.from(projects)",
      "src/screens/notes.tsx:8:.rpc(save_task)",
    ]);
    // notes (create, update) and projects (create, delete) repeat the pattern by hand; tasks has resourceActions.
    expect(recs.filter((f) => f.rule === "actions/combine").map((f) => f.subject)).toEqual(["notes", "projects"]);
    expect(recs.filter((f) => f.rule === "actions/package-verbs").map((f) => `${f.line}:${f.subject}`)).toEqual(["4:chat.send", "5:chat.react"]);
    expect(toJson(result).findings.some((f) => f.rule === "actions/decouple")).toBe(true);
  });

  it("the text report counts each recommendation rule, and lists each finding only with --verbose", async () => {
    const result = await runDoctor({ root: makeApp(null, APP), config: {} });
    const summary = "Opportunities (info, never fail a run): actions/combine 2, actions/decouple 5, actions/package-verbs 2; run genesis inventory for the list";
    const plain = formatReport(result).split("\n");
    expect(plain).toContain(`${summary} (genesis doctor --verbose lists each)`);
    expect(plain.some((l) => /\[actions\//.test(l))).toBe(false);
    const verbose = formatReport(result, { verbose: true }).split("\n");
    expect(verbose).toContain(`${summary}:`);
    expect(verbose.filter((l) => /^  \S.*\[actions\//.test(l))).toHaveLength(9);
    expect(verbose).toContain("  src/screens/notes.tsx:8  [actions/decouple] " + result.findings.find((f) => f.subject === ".rpc(save_task)")!.message);
  });

  it("never fails --strict: only recommendations, and a config that tries to raise them", async () => {
    const root = makeApp(null, APP);
    const strict = await runDoctor({ root, strict: true, config: { rules: { "actions/decouple": "error", "actions/combine": "warn", "actions/package-verbs": "error" } } });
    const recs = strict.findings.filter((f) => RECOMMENDATION_RULES.has(f.rule));
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((f) => f.level === "info")).toBe(true);
    const others = strict.findings.filter((f) => !RECOMMENDATION_RULES.has(f.rule) && f.level !== "info");
    // Whatever else this fixture trips is not a recommendation; the recommendations add no error or warning.
    expect(strict.errors).toBe(others.filter((f) => f.level === "error").length);
    expect(strict.warnings).toBe(others.filter((f) => f.level === "warn").length);
  });

  it("--strict exits ok when recommendations are the only findings", async () => {
    const root = makeApp(null, {
      "src/screens/notes.tsx": 'declare const supabase: any;\nexport const add = () => supabase.from("notes").insert({});\n',
    });
    const result = await runDoctor({ root, strict: true, config: { packs: [] } });
    expect(result.findings.length).toBeGreaterThan(0);
    expect(result.findings.every((f) => RECOMMENDATION_RULES.has(f.rule) && f.level === "info")).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.errors + result.warnings).toBe(0);
  });

  it("can be switched off, and only off", async () => {
    const root = makeApp(null, APP);
    const result = await runDoctor({ root, config: { rules: { "actions/decouple": "off", "actions/combine": "off", "actions/package-verbs": "off" } } });
    expect(result.findings.filter((f) => RECOMMENDATION_RULES.has(f.rule))).toEqual([]);
  });
});

describe("CLI", () => {
  const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");

  it.skipIf(!existsSync(cli))("genesis doctor --strict exits 0 when recommendations are its only findings", () => {
    const root = makeApp(null, { "src/screens/notes.tsx": 'declare const supabase: any;\nexport const add = () => supabase.from("notes").insert({});\n' });
    const run = spawnSync(process.execPath, [cli, "doctor", "--strict", "--offline", "--json", "--dir", root], { encoding: "utf8", env: { ...process.env, npm_config_offline: "true" } });
    expect(run.status).toBe(0);
    const json = JSON.parse(run.stdout);
    expect(json.ok).toBe(true);
    expect(json.findings.map((f: { rule: string; level: string }) => `${f.rule}:${f.level}`)).toContain("actions/decouple:info");
  });

  it.skipIf(!existsSync(cli))("genesis inventory exits 0 whatever it finds, in Markdown and JSON", () => {
    const root = makeApp(null, APP);
    const md = spawnSync(process.execPath, [cli, "inventory", "--dir", root], { encoding: "utf8" });
    expect(md.status).toBe(0);
    expect(md.stdout).toContain("## Written around");
    const json = spawnSync(process.execPath, [cli, "inventory", "--json", "--dir", root], { encoding: "utf8" });
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout)).toMatchObject({ schema: 1, served: "unchecked" });
  });
});
