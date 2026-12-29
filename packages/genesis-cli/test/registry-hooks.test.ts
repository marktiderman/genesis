// @feat:cli-registry
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { PRE_TOOL_USE_HOOK_COMMAND, SESSION_START_HOOK_COMMAND, mergeAgentHooks } from "../src/doctor/agent-hooks.js";
import { classifyNewFile, hookOutput, preToolUseContext, sessionStartContext } from "../src/doctor/registry-hooks.js";
import { readRegistry, registryPath, runRegistryBuild } from "../src/registry/build.js";
import type { Registry, RegistryNode } from "../src/registry/types.js";

const app = () => mkdtempSync(path.join(tmpdir(), "genesis-registry-hooks-"));

const n = (node: Omit<RegistryNode, "by" | "data">): RegistryNode => ({ by: "test", data: {}, ...node });

const registry: Registry = {
  schema: 1,
  app: "sample",
  inputs: { hash: "", files: 0 },
  types: {},
  edges: [],
  nodes: [
    n({ id: "component:@marktiderman/genesis-ui/TimePicker", type: "component", name: "TimePicker", purpose: "A time of day in a form", options: [{ name: "value", kind: "prop" }, { name: "onChange", kind: "prop" }], at: { package: "@marktiderman/genesis-ui" }, layer: "package:@marktiderman/genesis-ui" }),
    n({ id: "table:public.orders", type: "table", name: "public.orders", at: { file: "supabase/migrations/20261101000000_orders.sql", line: 1 }, layer: "app" }),
    n({ id: "view:ordersView", type: "view", name: "ordersView", purpose: "Every order, newest first", options: [{ name: "segments", kind: "option" }, { name: "filters", kind: "option" }], at: { file: "src/lib/views/orders.view.ts", line: 4 }, layer: "app" }),
    n({ id: "view:coursesView", type: "view", name: "coursesView", at: { file: "src/lib/views/courses.view.ts", line: 3 }, layer: "app" }),
  ],
  notes: [{ by: "tables", code: "stale-contract", message: "x" }],
};

function withRegistry(root: string, r: Registry = registry): void {
  mkdirSync(path.join(root, "node_modules/.genesis"), { recursive: true });
  writeFileSync(path.join(root, "node_modules/.genesis/registry.json"), JSON.stringify(r));
}

describe("registry hooks: SessionStart", () => {
  it("briefs what exists, the pieces in the session's folder, and how to ask", () => {
    const root = app();
    const text = sessionStartContext(root, registry, { cwd: path.join(root, "src/lib/views") });
    expect(text).toContain("2 views, 1 component, 1 table.");
    expect(text).toContain("3 from the app; 1 from Genesis and its packages");
    expect(text).toContain("In src/lib/views: view:ordersView, view:coursesView.");
    expect(text).toContain("1 note on what it couldn't read");
    expect(text).toContain('genesis registry find "<what it does>"');
  });
  it("names no area at the app's root, and says nothing with no registry", () => {
    const root = app();
    expect(sessionStartContext(root, registry, { cwd: root })).not.toContain("- In ");
    expect(sessionStartContext(root, null, { cwd: root })).toBe("");
    expect(hookOutput("SessionStart", "")).toBe("");
  });
});

describe("registry hooks: which new files are pieces", () => {
  it.each([
    ["src/lib/views/new.view.ts", { type: "view", noun: "new" }],
    ["src/lib/views/orderLines.ts", { type: "view", noun: "order lines" }],
    ["supabase/migrations/20261206120000_create_order_lines.sql", { type: "table", noun: "order lines" }],
    ["src/routes/_authenticated/_shell/orders/$orderId.tsx", { type: "route", noun: "orders" }],
    ["src/routes/_authenticated/_shell/invoices.index.tsx", { type: "route", noun: "invoices" }],
    ["src/components/OrderCard.tsx", { type: "component", noun: "order card" }],
  ])("%s", (file, piece) => {
    expect(classifyNewFile(file)).toEqual(piece);
  });
  it("reads a define* call from a new file's content, and skips tests, generated files and plain modules", () => {
    expect(classifyNewFile("src/lib/ai/summary.ts", "export const t = defineTask({")).toEqual({ type: "task", noun: "summary" });
    expect(classifyNewFile("src/lib/views/orders.view.test.ts")).toBeNull();
    expect(classifyNewFile("src/routeTree.gen.ts")).toBeNull();
    expect(classifyNewFile("src/lib/format.ts", "export const x = 1;")).toBeNull();
  });
});

describe("registry hooks: PreToolUse", () => {
  const write = (root: string, file: string) => ({ tool_name: "Write", tool_input: { file_path: path.join(root, file), content: "" } });

  it("shows the closest pieces `genesis registry find` finds, with their options", () => {
    const root = app();
    const text = preToolUseContext(root, registry, write(root, "src/lib/views/orderLines.view.ts"));
    expect(text).toContain("src/lib/views/orderLines.view.ts adds a new view.");
    expect(text.split("\n")[1]).toBe("- view:ordersView (src/lib/views/orders.view.ts:4): Every order, newest first. Options: segments, filters");
    expect(text).toContain("genesis registry show <id>");
    const out = JSON.parse(hookOutput("PreToolUse", text));
    expect(out).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text } });
    expect(JSON.stringify(out)).not.toContain("permissionDecision");
  });
  it("ranks the pieces sharing a word with the new file first, and lists only those", () => {
    const root = app();
    const text = preToolUseContext(root, registry, write(root, "src/lib/views/courseSessions.view.ts"));
    expect(text.split("\n").slice(1, -1)).toEqual(["- view:coursesView (src/lib/views/courses.view.ts:3)"]);
  });
  it("names a define* piece by the registry's kebab-case type, so a new record view outside views/ gets a hint", () => {
    const content = "export const v = defineRecordView(view, {});";
    expect(classifyNewFile("src/lib/records/course.ts", content)).toMatchObject({ type: "record-view" });
    expect(classifyNewFile("src/lib/menu.ts", "export const m = defineNavItem({});")).toMatchObject({ type: "nav-item" });
    const root = app();
    const withRecord: Registry = { ...registry, nodes: [...registry.nodes, n({ id: "record-view:courseRecordView", type: "record-view", name: "courseRecordView", purpose: "One course's page.", at: { file: "src/lib/views/courses.record.ts", line: 3 }, layer: "app" })] };
    const text = preToolUseContext(root, withRecord, { tool_name: "Write", tool_input: { file_path: path.join(root, "src/lib/records/course.ts"), content } });
    expect(text).toContain("record-view:courseRecordView");
  });
  it("says nothing for an existing file, another tool, a file outside the app, a plain module, no match, or no registry", () => {
    const root = app();
    mkdirSync(path.join(root, "src/lib/views"), { recursive: true });
    writeFileSync(path.join(root, "src/lib/views/orders.view.ts"), "");
    expect(preToolUseContext(root, registry, write(root, "src/lib/views/orders.view.ts"))).toBe("");
    expect(preToolUseContext(root, registry, { tool_name: "Read", tool_input: { file_path: path.join(root, "src/lib/views/x.view.ts") } })).toBe("");
    expect(preToolUseContext(root, registry, { tool_name: "Write", tool_input: { file_path: path.join(tmpdir(), "elsewhere.view.ts") } })).toBe("");
    expect(preToolUseContext(root, registry, write(root, "src/lib/format.ts"))).toBe("");
    expect(preToolUseContext(root, registry, write(root, "src/routes/zebras.tsx"))).toBe("");
    expect(preToolUseContext(root, null, write(root, "src/lib/views/x.view.ts"))).toBe("");
  });
});

describe("registry hooks: a phone app's Messages (the first reuse trial's three new files)", () => {
  const CHAT = "@marktiderman/genesis-chat";
  const long = "It is shown wherever a list of people, a table of rows, a screen, a sheet, a message or a picture is needed, with every option a screen could want, in every zone and every practice.";
  /** Genesis Chat's pieces, the app's own, and the generic hubs the trial's hints named instead. */
  const trial: Registry = {
    ...registry,
    nodes: [
      n({ id: `component:${CHAT}/ChatDetailsScreen`, type: "component", name: `${CHAT}/ChatDetailsScreen`, title: "ChatDetailsScreen", purpose: "A conversation's details, as Messages draws a contact's: a large face and the name, then grouped cards: Hide Alerts, a group's members, and Archive.", options: [{ name: "conversationId", kind: "prop" }, { name: "slots", kind: "prop" }, { name: "nativeHeader", kind: "prop" }, { name: "onArchived", kind: "prop" }], at: { package: CHAT }, layer: `package:${CHAT}` }),
      n({ id: `component:${CHAT}/ChatFace`, type: "component", name: `${CHAT}/ChatFace`, title: "ChatFace", purpose: "A contact's circle as Messages draws it: their picture, else initials on a gradient, the size of an avatar.", options: [{ name: "size", kind: "prop" }], at: { package: CHAT }, layer: `package:${CHAT}` }),
      n({ id: `component:${CHAT}/ChatThreadScreen`, type: "component", name: `${CHAT}/ChatThreadScreen`, title: "ChatThreadScreen", purpose: "One conversation: its messages, oldest first, and the composer above the keyboard.", at: { package: CHAT }, layer: `package:${CHAT}` }),
      n({ id: "table:genesis_chat.conversations", type: "table", name: "genesis_chat.conversations", purpose: "Every conversation: direct, group or one an app registers a kind for.", at: { file: "supabase/migrations/20260101000000_chat.sql", line: 10 }, layer: "app" }),
      n({ id: "function:genesis_chat.register_kind", type: "function", name: "genesis_chat.register_kind", purpose: "Registers a kind of conversation an app adds, with its membership and threads.", at: { file: "supabase/migrations/20260101000000_chat.sql", line: 90 }, layer: "app" }),
      n({ id: "component:@marktiderman/genesis-ui/TabBar", type: "component", name: "@marktiderman/genesis-ui/TabBar", title: "TabBar", purpose: `A bottom tab bar for a phone-width screen. ${long}`, options: [{ name: "items", kind: "prop" }], at: { package: "@marktiderman/genesis-ui" }, layer: "package:@marktiderman/genesis-ui" }),
      n({ id: "component:src/components/admin/UsersTable/UsersTable", type: "component", name: "src/components/admin/UsersTable/UsersTable", title: "UsersTable", purpose: `Every login, with the organizations it administers and its notes. ${long}`, at: { file: "src/components/admin/UsersTable.tsx", line: 20 }, layer: "app" }),
      n({ id: "component:src/components/messages/BroadcastSheet/BroadcastSheet", type: "component", name: "src/components/messages/BroadcastSheet/BroadcastSheet", title: "BroadcastSheet", purpose: "One message into each chosen client's direct conversation.", at: { file: "src/components/messages/BroadcastSheet.tsx", line: 13 }, layer: "app" }),
      n({ id: "table:public.goals", type: "table", name: "public.goals", purpose: "A person's goals, with notes.", at: { file: "supabase/migrations/20260101000001_goals.sql", line: 3 }, layer: "app" }),
    ],
  };
  const write = (root: string, file: string, content: string) => ({ tool_name: "Write", tool_input: { file_path: path.join(root, file), content } });
  const ids = (text: string) => text.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).split(/[ :](?=[ (]|$)|: /)[0]);
  const tokens = (text: string) => Math.ceil(text.length / 4);

  it("a members sheet: Genesis Chat's details screen, which has the members, before the app's other sheets and hubs", () => {
    const root = app();
    const content = [
      'import { useChatNative } from "@marktiderman/genesis-chat/native";',
      "/**",
      " * Who is in a group conversation, opened from the member count under its name in the thread's header.",
      " */",
      "export function ConversationMembersSheet() {}",
    ].join("\n");
    const text = preToolUseContext(root, trial, write(root, "apps/mobile/src/components/messages/ConversationMembersSheet.tsx", content));
    const found = ids(text);
    expect(found[0]).toBe(`component:${CHAT}/ChatDetailsScreen`);
    // The generic hubs, long purposes full of common words, come after every Genesis Chat piece or not at all.
    const last = Math.max(found.indexOf(`component:${CHAT}/ChatDetailsScreen`), found.indexOf(`component:${CHAT}/ChatThreadScreen`));
    for (const hub of ["component:src/components/admin/UsersTable/UsersTable", "component:@marktiderman/genesis-ui/TabBar"]) expect([-1, found.length - 1]).toContain(found.indexOf(hub));
    expect(last).toBeGreaterThanOrEqual(0);
    expect(tokens(text)).toBeLessThanOrEqual(400);
  });
  it("an avatar: the package's face, found by what the file says it is", () => {
    const root = app();
    const content = "/**\n * Notes to self's picture, where a conversation shows who it's with, the size of an avatar.\n */\nexport function NotesToSelfAvatar() {}";
    const text = preToolUseContext(root, trial, write(root, "apps/mobile/src/components/messages/NotesToSelfAvatar.tsx", content));
    expect(ids(text)[0]).toBe(`component:${CHAT}/ChatFace`);
  });
  it("a migration: tables and functions only, the schema it calls into first", () => {
    const root = app();
    const content = [
      "-- Notes to self: every login's own conversation in Messages, with only them in it.",
      "select genesis_chat.register_kind('self', 'Notes to self');",
      "create function public.my_notes_to_self() returns uuid language sql as $$ select null::uuid $$;",
    ].join("\n");
    const text = preToolUseContext(root, trial, write(root, "supabase/migrations/20261206120000_notes_to_self.sql", content));
    const found = ids(text);
    expect(found[0]).toBe("table:genesis_chat.conversations");
    expect(found).toContain("function:genesis_chat.register_kind");
    expect(found.every((id) => /^(table|function|resource):/.test(id))).toBe(true);
  });
  it("keeps a hint short: four pieces, each one sentence and three options", () => {
    const root = app();
    const text = preToolUseContext(root, trial, write(root, "src/components/TabStrip.tsx", "/** A tab bar for a phone-width screen. */"));
    expect(text.split("\n").filter((l) => l.startsWith("- ")).length).toBeLessThanOrEqual(4);
    expect(text).not.toContain("every zone and every practice");
    expect(tokens(text)).toBeLessThanOrEqual(400);
  });
});

describe("registry hooks: reading the registry", () => {
  it("read the engine's file at the default path or genesis.config.json registry.out", () => {
    const root = app();
    expect(readRegistry(root)).toBeNull();
    withRegistry(root);
    expect(readRegistry(root)?.nodes).toHaveLength(4);
    writeFileSync(path.join(root, "genesis.config.json"), JSON.stringify({ registry: { out: "build/registry.json" } }));
    expect(registryPath(root)).toBe("build/registry.json");
    expect(readRegistry(root)).toBeNull();
  });
});

describe("registry hooks on a registry the engine built", () => {
  /** A small app: a view over a table, and a package no file imports with a time-of-day component. */
  const files: Record<string, string> = {
    "package.json": JSON.stringify({ name: "acme-app" }),
    "supabase/migrations/20260101000000_init.sql": "create table public.tasks (id uuid primary key, title text);\n",
    "src/views/tasks.view.ts": [
      'import { defineView } from "@marktiderman/genesis-core/resource-view";',
      "declare const tasksResource: never;",
      "/** Every task, newest first. */",
      'export const tasksView = defineView(tasksResource, { form: ["title"] });',
    ].join("\n"),
    "node_modules/@marktiderman/genesis-widgets/package.json": JSON.stringify({ name: "@marktiderman/genesis-widgets", version: "1.0.0", exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } } }),
    "node_modules/@marktiderman/genesis-widgets/dist/index.d.ts": [
      "import * as React from 'react';",
      "type TimeFieldProps = { value: string; onChange: (time: string) => void; minuteStep?: number };",
      "/** A time of day, picked from a list or typed. */",
      "export declare function TimeField(props: TimeFieldProps): React.ReactNode;",
      "export type { TimeFieldProps };",
    ].join("\n"),
  };

  it("brief and hints come from what `genesis registry build` wrote", async () => {
    const root = app();
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), text);
    }
    const built = await runRegistryBuild(root, { config: {} });
    expect(built.kept).toBe(false);
    const real = readRegistry(root);
    expect(real?.nodes.some((n) => n.id === "view:tasksView")).toBe(true);

    const brief = sessionStartContext(root, real, { cwd: path.join(root, "src/views") });
    expect(brief).toMatch(/^Genesis registry: what this app already has/);
    expect(brief).toContain("In src/views: view:tasksView");

    const view = preToolUseContext(root, real, { tool_name: "Write", tool_input: { file_path: path.join(root, "src/views/projects.view.ts"), content: "" } });
    expect(view).toContain("src/views/projects.view.ts adds a new view.");
    expect(view).toContain("- view:tasksView (src/views/tasks.view.ts:");

    const picker = preToolUseContext(root, real, { tool_name: "Write", tool_input: { file_path: path.join(root, "src/components/TimeOfDay.tsx"), content: "" } });
    expect(picker.split("\n")[1]).toBe("- component:@marktiderman/genesis-widgets/TimeField: A time of day, picked from a list or typed. Options: minuteStep, onChange, value");
  });
});

describe("purposes the declarations don't carry", () => {
  it("reads a package component's purpose from the source its source map ships, and a view's from its file's header", async () => {
    const root = app();
    const files: Record<string, string> = {
      "package.json": JSON.stringify({ name: "acme-app" }),
      "src/views/tasks.view.ts": [
        "// Every task, newest first, for the team's board.",
        "// A second line of the header.",
        'import { defineView } from "@marktiderman/genesis-core/resource-view";',
        "declare const tasksResource: never;",
        'export const tasksView = defineView(tasksResource, { form: ["title"] });',
      ].join("\n"),
      "node_modules/@marktiderman/genesis-talk/package.json": JSON.stringify({ name: "@marktiderman/genesis-talk", version: "1.0.0", exports: { "./native": { types: "./dist/native.d.ts", import: "./dist/native.js" } } }),
      // A bundler keeps no module header in the declarations.
      "node_modules/@marktiderman/genesis-talk/dist/native.d.ts": [
        "interface RoomDetailsScreenProps { roomId: string }",
        "declare function RoomDetailsScreen(props: RoomDetailsScreenProps): unknown;",
        "interface RoomBadgeProps { n: number }",
        "declare function RoomBadge(props: RoomBadgeProps): unknown;",
        "export { RoomDetailsScreen, type RoomDetailsScreenProps, RoomBadge, type RoomBadgeProps };",
      ].join("\n"),
      "node_modules/@marktiderman/genesis-talk/dist/native.js.map": JSON.stringify({
        version: 3,
        sources: ["../src/native/details-screen.tsx"],
        sourcesContent: [
          [
            "/**",
            " * @" + "feat:talk", // split, so the features check doesn't read the fixture as this test's tag
            " * A room's details: its picture, its name and its members.",
            " */",
            "export const SLACK = 4;",
            "export function RoomDetailsScreen(props: RoomDetailsScreenProps) {}",
            "export function RoomBadge(props: RoomBadgeProps) {}",
          ].join("\n"),
        ],
        mappings: "",
      }),
    };
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), text);
    }
    await runRegistryBuild(root, { config: {} });
    const nodes = new Map(readRegistry(root)!.nodes.map((node) => [node.id, node]));
    expect(nodes.get("component:@marktiderman/genesis-talk/RoomDetailsScreen")?.purpose).toBe("A room's details: its picture, its name and its members.");
    // The header describes the file's first component, not the others in it.
    expect(nodes.get("component:@marktiderman/genesis-talk/RoomBadge")?.purpose).toBeUndefined();
    expect(nodes.get("view:tasksView")?.purpose).toBe("Every task, newest first, for the team's board. A second line of the header.");
  });
});

describe("registry hooks: settings", () => {
  it("installs SessionStart and PreToolUse beside the app's own hooks, once", () => {
    const own = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo ours" }] }] } };
    const once = mergeAgentHooks(own);
    expect(once.hooks!.SessionStart).toEqual([{ hooks: [{ type: "command", command: SESSION_START_HOOK_COMMAND, timeout: 10 }] }]);
    expect(once.hooks!.PreToolUse).toEqual([own.hooks.PreToolUse[0], { matcher: "Write", hooks: [{ type: "command", command: PRE_TOOL_USE_HOOK_COMMAND, timeout: 10 }] }]);
    expect(mergeAgentHooks(once)).toEqual(once);
  });
  it("refuses a PreToolUse list it would have to guess at", () => {
    expect(() => mergeAgentHooks({ hooks: { PreToolUse: {} } } as never)).toThrow(/hooks.PreToolUse/);
  });
});

describe("registry hooks (the CLI)", () => {
  const cli = path.join(path.dirname(new URL(import.meta.url).pathname), "../dist/cli.js");
  const run = (args: string[], root: string, input = "") => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8", input });

  it.skipIf(!existsSync(cli))("genesis agents --hooks installs both hooks", () => {
    const root = app();
    expect(run(["agents", "--hooks", "--dir", root], root).status).toBe(0);
    const settings = JSON.parse(readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
    expect(settings.hooks.SessionStart[0].hooks[0].command).toBe(SESSION_START_HOOK_COMMAND);
    expect(settings.hooks.PreToolUse[0].hooks[0].command).toBe(PRE_TOOL_USE_HOOK_COMMAND);
  });
  it.skipIf(!existsSync(cli))("session-start prints the brief, and nothing without a registry; both exit 0", () => {
    const root = app();
    let r = run(["agents", "--hook", "session-start", "--dir", root], root, JSON.stringify({ cwd: root }));
    expect([r.status, r.stdout]).toEqual([0, ""]);
    withRegistry(root);
    r = run(["agents", "--hook", "session-start", "--dir", root], root, JSON.stringify({ cwd: root }));
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.hookEventName).toBe("SessionStart");
    expect(out.hookSpecificOutput.additionalContext).toContain("2 views, 1 component, 1 table.");
  });
  it.skipIf(!existsSync(cli))("pre-tool-use prints hints for a new view, and nothing without a registry or with bad input; all exit 0", () => {
    const root = app();
    const input = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(root, "src/lib/views/new.view.ts"), content: "" } });
    let r = run(["agents", "--hook", "pre-tool-use", "--dir", root], root, input);
    expect([r.status, r.stdout]).toEqual([0, ""]);
    withRegistry(root);
    r = run(["agents", "--hook", "pre-tool-use", "--dir", root], root, input);
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.hookEventName).toBe("PreToolUse");
    expect(out.hookSpecificOutput.additionalContext).toContain("src/lib/views/new.view.ts adds a new view.");
    expect(out.hookSpecificOutput.additionalContext).toContain("view:ordersView");
    expect(out.hookSpecificOutput).not.toHaveProperty("permissionDecision");
    r = run(["agents", "--hook", "pre-tool-use", "--dir", root], root, "{ not json");
    expect([r.status, r.stdout]).toEqual([0, ""]);
  });
});
