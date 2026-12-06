import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { PRE_TOOL_USE_HOOK_COMMAND, SESSION_START_HOOK_COMMAND, mergeAgentHooks } from "../src/doctor/agent-hooks.js";
import { classifyNewFile, hookOutput, preToolUseContext, sessionStartContext } from "../src/doctor/registry-hooks.js";
import { loadRegistry, queryHits, registryFilePath, type RegistryLite } from "../src/doctor/registry-port.js";

const app = () => mkdtempSync(path.join(tmpdir(), "genesis-registry-hooks-"));

const registry: RegistryLite = {
  schema: 1,
  app: "sample",
  nodes: [
    { id: "component:@marktiderman/genesis-ui/TimePicker", type: "component", name: "TimePicker", purpose: "A time of day in a form", options: [{ name: "value", kind: "prop" }, { name: "onChange", kind: "prop" }], at: { package: "@marktiderman/genesis-ui" }, layer: "package:@marktiderman/genesis-ui" },
    { id: "table:public.orders", type: "table", name: "public.orders", at: { file: "supabase/migrations/20261101000000_orders.sql", line: 1 }, layer: "app" },
    { id: "view:ordersView", type: "view", name: "ordersView", purpose: "Every order, newest first", options: [{ name: "segments", kind: "option" }, { name: "filters", kind: "option" }], at: { file: "src/lib/views/orders.view.ts", line: 4 }, layer: "app" },
    { id: "view:coursesView", type: "view", name: "coursesView", at: { file: "src/lib/views/courses.view.ts", line: 3 }, layer: "app" },
  ],
  notes: [{ by: "tables", code: "stale-contract", message: "x" }],
};

function withRegistry(root: string, r: RegistryLite = registry): void {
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
    expect(text).toContain("genesis registry find <need>");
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

  it("shows the closest pieces the registry query finds, with their options", () => {
    const root = app();
    const asked: string[][] = [];
    const text = preToolUseContext(root, registry, write(root, "src/lib/views/new.view.ts"), (args) => {
      asked.push([...args]);
      return { results: [{ node: registry.nodes[2] }] };
    });
    expect(asked).toEqual([["find", "new view"]]);
    expect(text).toContain("src/lib/views/new.view.ts adds a new view.");
    expect(text).toContain("- view:ordersView (src/lib/views/orders.view.ts:4): Every order, newest first. Options: segments, filters");
    expect(text).toContain("genesis registry show <id>");
    const out = JSON.parse(hookOutput("PreToolUse", text));
    expect(out).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text } });
    expect(JSON.stringify(out)).not.toContain("permissionDecision");
  });
  it("lists the existing pieces of the same type when no query answers, those sharing a word first", () => {
    const root = app();
    const text = preToolUseContext(root, registry, write(root, "src/lib/views/courseSessions.view.ts"), () => null);
    expect(text.split("\n").slice(1, 3)).toEqual(["- view:coursesView (src/lib/views/courses.view.ts:3)", expect.stringContaining("- view:ordersView")]);
  });
  it("says nothing for an existing file, another tool, a file outside the app, a plain module, or no registry", () => {
    const root = app();
    mkdirSync(path.join(root, "src/lib/views"), { recursive: true });
    writeFileSync(path.join(root, "src/lib/views/orders.view.ts"), "");
    const q = () => ({ results: [registry.nodes[2]] });
    expect(preToolUseContext(root, registry, write(root, "src/lib/views/orders.view.ts"), q)).toBe("");
    expect(preToolUseContext(root, registry, { tool_name: "Read", tool_input: { file_path: path.join(root, "src/lib/views/x.view.ts") } }, q)).toBe("");
    expect(preToolUseContext(root, registry, { tool_name: "Write", tool_input: { file_path: path.join(tmpdir(), "elsewhere.view.ts") } }, q)).toBe("");
    expect(preToolUseContext(root, registry, write(root, "src/lib/format.ts"), q)).toBe("");
    expect(preToolUseContext(root, null, write(root, "src/lib/views/x.view.ts"), q)).toBe("");
  });
});

describe("registry port", () => {
  it("reads the registry at the default path or genesis.config.json registry.out", () => {
    const root = app();
    expect(loadRegistry(root)).toBeNull();
    withRegistry(root);
    expect(loadRegistry(root)?.nodes).toHaveLength(4);
    writeFileSync(path.join(root, "genesis.config.json"), JSON.stringify({ registry: { out: "build/registry.json" } }));
    expect(registryFilePath(root)).toBe(path.join(root, "build/registry.json"));
    expect(loadRegistry(root)).toBeNull();
  });
  it("reads hits from a list or an object, skipping what isn't a node", () => {
    expect(queryHits([registry.nodes[0], { nope: 1 }]).map((n) => n.id)).toEqual([registry.nodes[0]!.id]);
    expect(queryHits({ matches: [{ node: registry.nodes[1], score: 0.9 }] }).map((n) => n.id)).toEqual(["table:public.orders"]);
    expect(queryHits(null)).toEqual([]);
  });
});

describe("registry hooks: settings", () => {
  it("installs SessionStart and PreToolUse beside the app's own hooks, once", () => {
    const own = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo ours" }] }] } };
    const once = mergeAgentHooks(own);
    expect(once.hooks!.SessionStart).toEqual([{ hooks: [{ type: "command", command: SESSION_START_HOOK_COMMAND, timeout: 10 }] }]);
    expect(once.hooks!.PreToolUse).toEqual([own.hooks.PreToolUse[0], { matcher: "Write|Edit", hooks: [{ type: "command", command: PRE_TOOL_USE_HOOK_COMMAND, timeout: 10 }] }]);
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
