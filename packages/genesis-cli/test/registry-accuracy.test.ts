// @feat:cli-registry
// What the registry finds against what the source holds: every defineView call, every table the
// migrations leave, a stale-contract note only when nothing creates the table, a view's contract
// traced through helpers and workspace packages, and the actions declared on views.
import { afterEach, describe, expect, it } from "vitest";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const { buildRegistry } = await import("../src/registry/index.js");
const { blankStrings } = await import("../src/doctor/source.js");
type Registry = import("../src/registry/index.js").Registry;

afterEach(() => cleanupApps());

const build = async (files: Record<string, string>): Promise<Registry> => (await buildRegistry(makeApp(null, { "package.json": JSON.stringify({ name: "acme-app" }), ...files }), { config: {} })).registry;
const node = (r: Registry, id: string) => r.nodes.find((n) => n.id === id);
const ids = (r: Registry, type: string) => r.nodes.filter((n) => n.type === type).map((n) => n.id).sort();
const edge = (r: Registry, from: string, type: string, to: string) => r.edges.find((e) => e.from === from && e.type === type && e.to === to);
const notes = (r: Registry, code: string) => r.notes.filter((n) => n.code === code).map((n) => n.message);

const VIEW_IMPORT = 'import { defineView } from "@marktiderman/genesis-core/resource-view";';
const RESOURCE_IMPORT = 'import { defineResource } from "@marktiderman/genesis-core";';

describe("registry accuracy: views", () => {
  it("blanks a template literal past the templates nested in its substitutions", () => {
    const code = 'const a = `x ${b ? ` (${c})` : ""} y`;\nconst d = "e";';
    const blank = blankStrings(code);
    expect(blank.split("\n")[1]).toBe('const d = " ";');
    expect(blank.startsWith("const a = `")).toBe(true);
  });

  it("reads past a regex literal and a comment inside a substitution", async () => {
    const code = 'const a = `x ${s.replace(/\'/g, "")} y`;\nconst v = defineView(c, {});';
    expect(blankStrings(code).split("\n")[1]).toBe("const v = defineView(c, {});");
    const commented = 'const a = `${n / 2} ${/* \' */ x} ${y // "\n}`;\nconst v = defineView(c, {});';
    expect(blankStrings(commented).split("\n")[2]).toBe("const v = defineView(c, {});");
    const r = await build({
      "src/lib/views/notes.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        "export const quote = (name: string) => `'${name.replace(/'/g, \"''\")}'`;",
        'export const notesResource = defineResource<{ id: string }>()({ name: "public.notes", key: "id", fields: [] });',
        'export const notesView = defineView(notesResource, { copy: { title: "Notes" } });',
      ].join("\n"),
    });
    expect(ids(r, "view")).toEqual(["view:notesView"]);
  });

  it("finds a generic call whose type arguments hold an object type, and not a type position", async () => {
    const r = await build({
      "src/lib/views/cards.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'export const cardsResource = defineResource<{ id: string }>()({ name: "public.cards", key: "id", fields: [] });',
        "type Options = Parameters<typeof defineView<typeof cardsResource, { id: string }>>[1];",
        "export const cardsView = defineView<typeof cardsResource, { id: string; title: string }>(cardsResource, {",
        '  actions: [{ name: "pin", label: "Pin" }],',
        "});",
      ].join("\n"),
    });
    expect(ids(r, "view")).toEqual(["view:cardsView"]);
    expect(node(r, "view:cardsView")?.at).toEqual({ file: "src/lib/views/cards.view.ts", line: 5 });
  });

  it("finds a view after a nested template literal", async () => {
    const r = await build({
      "src/lib/views/pins.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'export const label = (row: { text?: string; by?: string }) => `${row.text}${row.by ? ` (${row.by})` : ""}`;',
        'export const pinsResource = defineResource<{ id: string }>()({ name: "public.pins", key: "id", fields: [] });',
        'export const pinsView = defineView(pinsResource, { copy: { title: "Pins" } });',
      ].join("\n"),
    });
    expect(ids(r, "view")).toEqual(["view:pinsView"]);
  });

  it("reads a view whose options are a constant, past a type position that names defineView", async () => {
    const r = await build({
      "src/lib/views/meetings.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'export const meetingsResource = defineResource<{ id: string }>()({ name: "public.meetings", key: "id", fields: [] });',
        "const meetingActions = [{ name: \"start\", label: \"Start\" }];",
        "const meetingsOptions = {",
        '  copy: { title: "Meetings" },',
        "  actions: meetingActions,",
        "} satisfies Parameters<typeof defineView<typeof meetingsResource, { id: string }>>[1];",
        "",
        "export const meetingsView = defineView<typeof meetingsResource, { id: string }>(meetingsResource, meetingsOptions);",
        "export const huddleView = defineView<typeof meetingsResource, { id: string }>(meetingsResource, { ...meetingsOptions, open: \"page\" });",
      ].join("\n"),
    });
    expect(ids(r, "view")).toEqual(["view:huddleView", "view:meetingsView"]);
    expect(node(r, "view:meetingsView")?.at).toEqual({ file: "src/lib/views/meetings.view.ts", line: 10 });
    expect(node(r, "view:meetingsView")?.options?.map((o) => o.name)).toEqual(["start", "copy"]);
    expect(node(r, "view:huddleView")?.options?.map((o) => o.name)).toEqual(["start", "open", "copy"]);
    expect(ids(r, "action")).toEqual(["action:meetings.start"]);
  });

  it("names a view built in a function for the function, as a dynamic view", async () => {
    const r = await build({
      "src/lib/views/statements.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'export const statementsResource = defineResource<{ id: string }>()({ name: "public.statements", key: "id", fields: [] });',
        "export const statementsView = (personId: string) =>",
        '  defineView(statementsResource, { copy: { title: "Lines" } });',
        "export function withSubtitle(contract: unknown, definition: object) {",
        "  const extra = { summary: () => ({ title: \"\" }) };",
        "  return defineView(contract, { ...definition, ...extra });",
        "}",
      ].join("\n"),
    });
    expect(ids(r, "view")).toEqual(["view:statementsView", "view:withSubtitle"]);
    expect(node(r, "view:statementsView")?.data.dynamic).toBe(true);
    expect(edge(r, "view:statementsView", "uses", "resource:statements")).toBeTruthy();
    // Its contract is its argument's: nothing to trace, so it is the note.
    expect(notes(r, "unresolved-ref").join("\n")).toContain("1 view(s) whose contract couldn't be traced to a resource: src/lib/views/statements.view.ts:8 (contract)");
  });

  it("reads the views of a nested app", async () => {
    const r = await build({
      "apps/phone/package.json": JSON.stringify({ name: "acme-phone" }),
      "apps/phone/src/lib/tasks.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'export const tasksResource = defineResource<{ id: string }>()({ name: "public.tasks", key: "id", fields: [] });',
        'export const phoneTasksView = defineView(tasksResource, { copy: { title: "Tasks" } });',
      ].join("\n"),
    });
    expect(node(r, "view:phoneTasksView")?.at).toEqual({ file: "apps/phone/src/lib/tasks.view.ts", line: 4 });
  });
});

describe("registry accuracy: tables", () => {
  it("keeps two schemas' tables of one name, and a policy or trigger on a table doesn't drop it", async () => {
    const r = await build({
      "supabase/migrations/20260101000000_chat.sql": [
        "create schema chat;",
        "create table chat.members (id uuid primary key);",
        "create table chat.kinds (id text primary key);",
        "create trigger touch before update on chat.members for each row execute function chat.touch();",
      ].join("\n"),
      "supabase/migrations/20260102000000_more.sql": [
        "create schema work;",
        "create table work.members (id uuid primary key);",
        "create table if not exists private.kinds (id text primary key);",
        "drop trigger if exists touch on chat.members;",
        "drop policy if exists \"read\" on chat.kinds;",
      ].join("\n"),
    });
    expect(ids(r, "table")).toEqual(["table:chat.kinds", "table:chat.members", "table:private.kinds", "table:work.members"]);
    expect(node(r, "table:chat.members")?.at).toEqual({ file: "supabase/migrations/20260101000000_chat.sql", line: 2 });
  });

  it("follows a rename and a move to another schema", async () => {
    const r = await build({
      "supabase/migrations/20260101000000_init.sql": ["create table public.organizations (id uuid primary key);", "create table public.desks (id uuid primary key);"].join("\n"),
      "supabase/migrations/20260102000000_rename.sql": ["alter table public.organizations rename to accounts;", "alter table public.desks rename to desks_old;", "alter table public.desks_old set schema private;"].join("\n"),
    });
    expect(ids(r, "table")).toEqual(["table:private.desks_old", "table:public.accounts"]);
    expect(node(r, "table:public.accounts")?.at).toEqual({ file: "supabase/migrations/20260102000000_rename.sql", line: 1 });
  });

  it("notes a contract table only when no migration, the app's or an installed package's, creates it", async () => {
    const r = await build({
      "supabase/migrations/20260101000000_init.sql": ["create table public.sessions (id uuid primary key);", "create table work.sessions (id uuid primary key);", "create table public.support_reports (id uuid primary key);"].join("\n"),
      "supabase/migrations/20260102000000_rename.sql": "alter table public.support_reports rename to tickets;",
      "node_modules/@marktiderman/genesis-help/package.json": JSON.stringify({ name: "@marktiderman/genesis-help", version: "1.0.0" }),
      "node_modules/@marktiderman/genesis-help/migrations/0001_help.sql": "create table public.articles (id uuid primary key);",
      "src/lib/resources.genesis.ts": [
        "// Generated by `genesis introspect`. Don't edit.",
        "export const contracts = {",
        '  "public.sessions": { name: "public.sessions", key: "id", fields: [] },',
        '  "public.tickets": { name: "public.tickets", key: "id", fields: [] },',
        '  "public.articles": { name: "public.articles", key: "id", fields: [] },',
        '  "public.ghosts": { name: "public.ghosts", key: "id", fields: [] },',
        "};",
      ].join("\n"),
    });
    // Only the table nothing creates (work.sessions is in a schema the contract doesn't cover).
    expect(notes(r, "stale-contract")).toEqual(["public.ghosts is in the contract (src/lib/resources.genesis.ts) but no migration creates it: re-run genesis introspect"]);
    expect(node(r, "table:public.sessions")?.at).toEqual({ file: "supabase/migrations/20260101000000_init.sql", line: 1 });
    expect(node(r, "table:public.tickets")?.at).toEqual({ file: "supabase/migrations/20260102000000_rename.sql", line: 1 });
    expect(node(r, "table:public.articles")?.at).toEqual({ file: "node_modules/@marktiderman/genesis-help/migrations/0001_help.sql", line: 1 });
  });
});

describe("registry accuracy: which table a view uses", () => {
  const MIGRATIONS = {
    "supabase/migrations/20260101000000_init.sql": ["create schema chat;", "create table public.messages (id uuid primary key);", "create table chat.messages (id uuid primary key);", "create table public.notes (id uuid primary key);"].join("\n"),
    "src/lib/resources.genesis.ts": [
      "// Generated by `genesis introspect`. Don't edit.",
      "export const contracts = {",
      '  "public.messages": { name: "public.messages", key: "id", fields: [] },',
      '  "chat.messages": { name: "chat.messages", key: "id", fields: [] },',
      '  "public.notes": { name: "public.notes", key: "id", fields: [] },',
      "};",
    ].join("\n"),
  };

  it("keeps the schema a contract names, and marks a bare name two schemas have as a guess", async () => {
    const r = await build({
      ...MIGRATIONS,
      "src/lib/views/messages.view.ts": [
        VIEW_IMPORT,
        'import { contracts } from "@/lib/resources.genesis";',
        'export const chatView = defineView(contracts["chat.messages"], { copy: { title: "Chat" } });',
        'export const anyView = defineView(contracts.messages, { copy: { title: "Messages" } });',
        'export const notesView = defineView(contracts.notes, { copy: { title: "Notes" } });',
      ].join("\n"),
      "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
    });
    expect(edge(r, "view:chatView", "uses", "table:chat.messages")?.confidence).toBe("exact");
    expect(edge(r, "view:chatView", "uses", "table:public.messages")).toBeUndefined();
    expect(edge(r, "view:anyView", "uses", "table:public.messages")?.confidence).toBe("heuristic");
    expect(edge(r, "view:notesView", "uses", "table:public.notes")?.confidence).toBe("exact");
  });

  it("marks a contract traced through a name the file declares twice as a guess", async () => {
    const r = await build({
      "supabase/migrations/20260101000000_init.sql": ["create table public.goals (id uuid primary key);", "create table public.wins (id uuid primary key);"].join("\n"),
      "src/lib/kinds.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'const publicGoals = defineResource<{ id: string }>()({ name: "public.goals", key: "id", fields: [] });',
        'const publicWins = defineResource<{ id: string }>()({ name: "public.wins", key: "id", fields: [] });',
        "export function goalsKind() {",
        '  const resource = defineResource<{ id: string }>()({ ...publicGoals, label: "Goals" });',
        '  return defineView(resource, { copy: { title: "Goals" } });',
        "}",
        "export function winsKind() {",
        '  const resource = defineResource<{ id: string }>()({ ...publicWins, label: "Wins" });',
        '  return defineView(resource, { copy: { title: "Wins" } });',
        "}",
      ].join("\n"),
    });
    const uses = r.edges.filter((e) => e.from.startsWith("view:") && e.type === "uses" && e.to.startsWith("table:"));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.every((e) => e.confidence === "heuristic")).toBe(true);
  });
});

describe("registry accuracy: a view's contract and actions", () => {
  const CONTRACT = [
    "// Generated by `genesis introspect`. Don't edit.",
    RESOURCE_IMPORT,
    'export const publicGoals = defineResource<{ id: string }>()({ name: "public.goals", key: "id", fields: [] });',
    'export const publicSignals = defineResource<{ id: string }>()({ name: "public.signals", key: "id", fields: [] });',
    'export const publicWork = defineResource<{ id: string }>()({ name: "public.work", key: "id", fields: [] });',
  ].join("\n");

  it("traces a contract through a helper's result, a spread helper call and a workspace package's export", async () => {
    const r = await build({
      "package.json": JSON.stringify({ name: "acme-app", workspaces: ["packages/*"] }),
      // The workspace packages are the app's code (scanned as the doctor scans them).
      "genesis.config.json": JSON.stringify({ localPackages: ["packages/*"] }),
      "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
      "supabase/migrations/20260101000000_init.sql": ["create table public.goals (id uuid primary key);", "create table public.signals (id uuid primary key);", "create table public.work (id uuid primary key);"].join("\n"),
      "src/lib/resources.genesis.ts": CONTRACT,
      "src/lib/views/goals.view.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'import { publicGoals } from "@/lib/resources.genesis";',
        "function mine<T>(contract: T, label: string) {",
        "  return defineResource<{ id: string }>()({ ...contract, label });",
        "}",
        'export const myGoalsResource = mine(publicGoals, "Goals");',
        'export const myGoalsView = defineView(myGoalsResource, { copy: { title: "Goals" } });',
      ].join("\n"),
      "packages/product/package.json": JSON.stringify({ name: "@acme/product", exports: { ".": "./src/index.ts", "./contract": "./src/contract.ts" } }),
      "packages/product/src/contract.ts": 'export { publicSignals, publicWork } from "../../../src/lib/resources.genesis";',
      "packages/product/src/views.ts": [
        VIEW_IMPORT,
        RESOURCE_IMPORT,
        'import { publicSignals, publicWork } from "@acme/product/contract";',
        "const withChoices = <T>(contract: T, _choices: object): T => contract;",
        "export const signalsResource = defineResource<{ id: string }>()({ ...withChoices(publicSignals, { kind: [] }), label: \"Signals\" });",
        'export const signalsView = defineView(signalsResource, { copy: { title: "Signals" } });',
        'export const workResource = defineResource<{ id: string }>()({ ...publicWork, label: "Work" });',
        "export const workView = defineView(workResource, {",
        "  actions: [",
        '    { name: "decide", label: "Answer" },',
        '    { name: "send back", label: "Send back" },',
        "  ],",
        "});",
      ].join("\n"),
    });
    expect(edge(r, "view:myGoalsView", "uses", "table:public.goals")?.confidence).toBe("heuristic");
    expect(edge(r, "view:signalsView", "uses", "table:public.signals")?.confidence).toBe("heuristic");
    expect(edge(r, "view:workView", "uses", "table:public.work")?.confidence).toBe("exact");
    expect(notes(r, "unresolved-ref").some((m) => m.includes("couldn't be traced"))).toBe(false);
    // The actions declared on a view the inventory couldn't place.
    expect(ids(r, "action")).toEqual(["action:work.decide", "action:work.sendBack"]);
    expect(edge(r, "view:workView", "uses", "action:work.decide")).toBeTruthy();
    expect(edge(r, "action:work.sendBack", "actsOn", "table:public.work")).toBeTruthy();
    expect(node(r, "action:work.decide")?.variant).toBe("view");
  });
});
