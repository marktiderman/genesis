/**
 * The wizard's Doctor and Config views: the config docs read from the types, the Config view's
 * state and edits, exceptions, dismissals, opening a file, and the doctor cache.
 */
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Finding } from "../src/doctor/types.js";
import { buildConfigDocs, cleanDoc, defaultOf } from "../src/wizard/config-docs.js";
import { configView, problemPath } from "../src/wizard/config-view.js";
import { exceptionsOf, openInEditor, readDismissed, watchApp } from "../src/wizard/doctor-view.js";
import { createWizardHost } from "../src/wizard/host.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const cache = mkdtempSync(path.join(tmpdir(), "genesis-cache-"));
const prevCache = process.env.XDG_CACHE_HOME;
beforeAll(() => {
  process.env.XDG_CACHE_HOME = cache;
});
afterAll(() => {
  if (prevCache === undefined) delete process.env.XDG_CACHE_HOME;
  else process.env.XDG_CACHE_HOME = prevCache;
  cleanupApps();
});

const finding = (f: Partial<Finding> & Pick<Finding, "rule">): Finding => ({ level: "error", file: "src/a.tsx", line: 3, message: `${f.rule} here`, ...f });

function host(root: string, findings: Finding[], extra: Parameters<typeof createWizardHost>[0]["deps"] = {}, watched = false) {
  let runs = 0;
  const watcher = { changed: (_files: string[]) => {}, fail: (_why: string) => {} };
  const h = createWizardHost({
    mode: "setup",
    root,
    deps: { doctor: async () => (runs++, { findings }), ...extra },
    ...(watched
      ? {
          watch: (_root: string, onChange: (files: string[]) => void, o: { onUnavailable: (why: string) => void }) => {
            watcher.changed = onChange;
            watcher.fail = o.onUnavailable;
            return () => {};
          },
        }
      : {}),
  });
  const call = async (op: string, body: Record<string, unknown> = {}) => h.handle({ v: 1, op, ...body }) as Promise<{ status: number; body: any }>;
  return { h, call, runs: () => runs, watcher };
}

const CONFIG = (doctor: unknown, more: Record<string, unknown> = {}) => `${JSON.stringify({ doctor, ...more }, null, 2)}\n`;

describe("config docs", () => {
  it("reads every setting's meaning from the config types' comments", async () => {
    const docs = await buildConfigDocs(CLI);
    const byPath = new Map(docs.map((d) => [d.path, d]));
    expect(byPath.get("doctor.packs")?.description).toMatch(/Opt-in rule packs/);
    expect(byPath.get("client.dir")).toMatchObject({ type: "string", default: "src/client" });
    expect(byPath.get("environments.previews")?.type).toBe('"on-demand" | "every-pr" | "off"');
    expect(byPath.get("figma.file")?.description).toMatch(/file key|file's key/);
    // Bookkeeping fields of the parsed object aren't settings.
    expect(byPath.has("raw")).toBe(false);
    expect(byPath.has("repoProblem")).toBe(false);
  });

  it("drops link markup and finds a stated default", () => {
    expect(cleanDoc("The app's client layer (ADR 0020): see {@link validateClient}.")).toBe("The app's client layer (ADR 0020).");
    expect(cleanDoc("Uses {@link Foo} here")).toBe("Uses Foo here");
    expect(defaultOf("The folder. Default `supabase/migrations`.")).toBe("supabase/migrations");
    expect(defaultOf("Also add domains. Default true.")).toBe("true");
    expect(defaultOf("No default here")).toBeUndefined();
  });

  it("names the setting a validator's message is about", () => {
    const known = new Set(["client", "client.dir", "doctor.ratchet"]);
    expect(problemPath('genesis.config.json: client: unknown setting "views" (known: dir)', known)).toBe("client.views");
    expect(problemPath("genesis.config.json: doctor.ratchet must be true", known)).toBe("doctor.ratchet");
  });
});

describe("the Config view", () => {
  it("shows each setting with its value, and keys Genesis doesn't describe", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({ packs: ["supabase"] }, { client: { dir: "src/client", views: "src/lib/views" }, mine: 1 }) });
    const view = await configView(root);
    expect(view.entries.find((e) => e.path === "doctor.packs")).toMatchObject({ set: true, value: ["supabase"], editor: "json" });
    expect(view.entries.find((e) => e.path === "client.dir")).toMatchObject({ set: true, value: "src/client", editor: "text" });
    expect(view.entries.find((e) => e.path === "doctor.network")).toMatchObject({ set: false, editor: "boolean" });
    expect(view.other.map((o) => o.path).sort()).toEqual(["client.views", "mine"]);
    expect(view.problem).toMatchObject({ path: "client.views" });
  });

  it("plans a change, refuses one the doctor's validators refuse, and fixes the key that broke the file", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({ packs: ["supabase"] }, { client: { dir: "src/client", views: "x" } }) });
    const { call } = host(root, []);
    // The doctor couldn't read the file: the state says why instead of failing.
    const before = await call("state");
    expect(before.status).toBe(200);
    expect(before.body.config.problem.path).toBe("client.views");

    const bad = await call("config.plan", { path: "doctor.ratchet", value: 5 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/ratchet/);

    // An edit elsewhere still plans on a file with one bad key.
    const other = await call("config.plan", { path: "doctor.rulesDoc", value: "RULES.md" });
    expect(other.status).toBe(200);

    const fix = await call("config.plan", { path: "client.views", remove: true });
    expect(fix.status).toBe(200);
    expect(fix.body.plan.files[0].diff).toMatch(/-\s+"views": "x"/);
    const applied = await call("apply", { fixId: fix.body.plan.fixId, expect: fix.body.plan.hash });
    expect(applied.status).toBe(200);
    expect(JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")).client).toEqual({ dir: "src/client" });
    expect((await call("state")).body.config.problem).toBeUndefined();
  });

  it("sends package settings to Values and refuses paths that aren't settings", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call } = host(root, []);
    expect((await call("config.plan", { path: "settings.github.repo", value: "x" })).body.error.message).toMatch(/Values/);
    expect((await call("config.plan", { path: "__proto__.x", value: 1 })).status).toBe(400);
    expect((await call("config.plan", { path: "../x", value: 1 })).status).toBe(400);
  });
});

describe("the Doctor view", () => {
  it("explains each rule and lists the app's exceptions", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({ allow: [{ rule: "raw-tag", file: "src/old.tsx", reason: "a legacy screen, replaced next" }] }) });
    const { call } = host(root, [finding({ rule: "raw-tag", subject: "button" }), finding({ rule: "stale-exception", level: "warn", file: "src/old.tsx", subject: "raw-tag", message: "the allow entry for raw-tag no longer matches anything; remove it" })]);
    const { body } = await call("state");
    expect(body.rules["raw-tag"]).toMatchObject({ rule: "raw-tag", pack: "design" });
    expect(body.rules["raw-tag"].why).toBeTruthy();
    expect(body.exceptions).toEqual([{ rule: "raw-tag", file: "src/old.tsx", reason: "a legacy screen, replaced next", index: 0, stale: true }]);
    expect(body.capabilities.openFiles).toBe(true);
    expect(body.doctor.source).toBe("live");
  });

  it("accepts an exception with a reason, and takes it back", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({ packs: ["design"] }) });
    const { call } = host(root, [finding({ rule: "raw-tag", subject: "input" })]);
    expect((await call("exception.plan", { rule: "raw-tag", file: "src/a.tsx", reason: "x" })).body.error.message).toMatch(/why/);
    const planned = await call("exception.plan", { rule: "raw-tag", file: "src/a.tsx", match: "input", reason: "No Genesis file input takes drag and drop yet" });
    expect(planned.status).toBe(200);
    await call("apply", { fixId: planned.body.plan.fixId, expect: planned.body.plan.hash });
    const allow = JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")).doctor.allow;
    expect(allow).toEqual([{ rule: "raw-tag", file: "src/a.tsx", match: "input", reason: "No Genesis file input takes drag and drop yet" }]);

    const removed = await call("exception.remove.plan", { index: 0, rule: "raw-tag", file: "src/a.tsx", match: "input" });
    await call("apply", { fixId: removed.body.plan.fixId, expect: removed.body.plan.hash });
    expect(JSON.parse(readFileSync(path.join(root, "genesis.config.json"), "utf8")).doctor.allow).toBeUndefined();
  });

  it("refuses an exception to a required guard", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call } = host(root, []);
    const res = await call("exception.plan", { rule: "extension-invalid", reason: "because I said so, really" });
    expect(res.status).toBe(400);
  });

  it("dismisses a recommendation on this computer only, never an error", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const info = finding({ rule: "actions/combine", level: "info", subject: "Archive" });
    const { call } = host(root, [info, finding({ rule: "raw-tag" })]);
    expect((await call("dismiss", { rule: "raw-tag", file: "src/a.tsx" })).status).toBe(400);
    expect((await call("dismiss", { rule: "actions/combine", file: "src/a.tsx", subject: "Archive", message: "actions/combine here", reason: "they differ on purpose" })).status).toBe(200);
    expect(readDismissed(root)).toMatchObject([{ rule: "actions/combine", subject: "Archive", reason: "they differ on purpose" }]);
    const state = (await call("state")).body;
    expect(state.findings.find((f: { rule: string }) => f.rule === "actions/combine").dismissed).toBe(true);
    // The repository is untouched.
    expect(readFileSync(path.join(root, "genesis.config.json"), "utf8")).toBe(CONFIG({}));
    await call("dismiss", { rule: "actions/combine", file: "src/a.tsx", subject: "Archive", message: "actions/combine here", undo: true });
    expect(readDismissed(root)).toEqual([]);
  });

  it("opens only a file inside the app", async () => {
    const root = makeApp(null, { "src/a.tsx": "export {}\n" });
    const opened: unknown[] = [];
    const { call } = host(root, [], { openFile: (_r, file, line) => (opened.push([file, line]), { editor: "test" }) });
    expect((await call("file.open", { file: "src/a.tsx", line: 3 })).status).toBe(200);
    expect((await call("file.open", { file: "../outside.txt" })).status).toBe(400);
    expect((await call("file.open", { file: "/etc/hosts" })).status).toBe(400);
    expect(opened).toEqual([["src/a.tsx", 3]]);
  });

  it("runs the editor with the file and line as arguments, no shell", () => {
    const root = makeApp(null, { "src/a.tsx": "export {}\n" });
    const calls: Array<[string, string[]]> = [];
    const fake = ((cmd: string, args: string[]) => (calls.push([cmd, args]), { on() {}, unref() {} })) as never;
    const prev = process.env.GENESIS_EDITOR;
    delete process.env.GENESIS_EDITOR;
    try {
      expect(openInEditor(root, "src/a.tsx", 3, { spawn: fake, has: (b) => b === "code" }).editor).toBe("code");
      expect(calls[0]![1]).toEqual(["-g", `${path.join(realpathSync(root), "src/a.tsx")}:3`]);
    } finally {
      if (prev !== undefined) process.env.GENESIS_EDITOR = prev;
    }
  });

  it("reuses the doctor's result while a watcher runs, until a file changes", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call, runs, watcher } = host(root, [finding({ rule: "actions/combine", level: "info" })], {}, true);
    expect((await call("state")).body.doctor.watching).toBe(true);
    await call("dismiss", { rule: "actions/combine", file: "src/a.tsx", message: "actions/combine here" });
    expect(runs()).toBe(1);
    watcher.changed(["src/a.tsx"]);
    await call("state");
    expect(runs()).toBe(2);
    // The watcher died: nothing reuses a result it can't vouch for any more.
    watcher.fail("ENOSPC");
    const state = (await call("state")).body;
    await call("state");
    expect(runs()).toBe(4);
    expect(state.doctor.watching).toBeUndefined();
  });

  it("runs the doctor afresh on every request without a watcher", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call, runs } = host(root, []);
    await call("state");
    await call("state");
    expect(runs()).toBe(2);
  });

  it("refuses the config paths that skip their own checks", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call } = host(root, []);
    for (const p of ["settings", "doctor", "doctor.allow"]) expect((await call("config.plan", { path: p, value: {} })).status).toBe(400);
    expect((await call("config.plan", { path: "doctor.network", value: true })).status).toBe(200);
  });

  it("lists the exceptions as written when the doctor refuses the config, and says where the refused paths change", async () => {
    const bad = { allow: [{ rule: "extension-invalid", file: "src/a.tsx", reason: "not allowed here" }] };
    const root = makeApp(null, { "genesis.config.json": CONFIG(bad) });
    const { call } = host(root, []);
    const state = (await call("state")).body;
    expect(state.exceptions).toMatchObject([{ index: 0, rule: "extension-invalid", file: "src/a.tsx" }]);
    expect((await call("exception.remove.plan", { index: 0, rule: "extension-invalid", file: "src/a.tsx" })).status).toBe(200);
    const managed = Object.fromEntries(state.config.entries.filter((e: { managedBy?: string }) => e.managedBy).map((e: { path: string; managedBy: string }) => [e.path, e.managedBy]));
    expect(managed).toMatchObject({ "doctor.allow": "doctor", settings: "values" });
  });

  it("removes a malformed exception the doctor refuses", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({ allow: [{ rul: "raw-tag", reason: "a typo in the key" }] }) });
    const { call } = host(root, []);
    const listed = (await call("state")).body.exceptions[0];
    const res = await call("exception.remove.plan", { index: listed.index, rule: listed.rule });
    expect(res.status).toBe(200);
    expect(res.body.plan.files[0].diff).toContain("rul");
  });

  it("refuses an exception to a rule about the config itself", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const { call } = host(root, []);
    expect((await call("exception.plan", { rule: "extension-invalid", file: "src/a.tsx", reason: "a perfectly good reason" })).status).toBe(400);
  });

  it("tells two recommendations of a rule in one file apart", async () => {
    const root = makeApp(null, { "genesis.config.json": CONFIG({}) });
    const a = finding({ rule: "actions/combine", level: "info", message: "Archive and Close do the same" });
    const b = finding({ rule: "actions/combine", level: "info", message: "Save and Submit do the same" });
    const { call } = host(root, [a, b]);
    await call("dismiss", { rule: "actions/combine", file: "src/a.tsx", message: a.message });
    const state = (await call("state")).body;
    expect(state.findings.map((f: { dismissed?: boolean }) => f.dismissed === true)).toEqual([true, false]);
  });

  it("marks only the exception whose own stale finding the doctor reported", () => {
    const allow = [
      { rule: "raw-tag", file: "src/a.tsx", reason: "r" },
      { rule: "raw-tag", file: "src/a.tsx", match: "div", reason: "r" },
      { rule: "acme/thing", reason: "r" },
    ];
    const findings = [
      finding({ rule: "stale-exception", level: "warn", file: "src/a.tsx", subject: "raw-tag", message: "the allow entry for raw-tag (div) no longer matches anything; remove it" }),
      // An unknown packageRules id: a stale-exception finding about something else.
      finding({ rule: "stale-exception", level: "warn", file: "genesis config", subject: "acme/thing", message: "packageRules names acme/thing, which no installed package declares" }),
    ];
    expect(exceptionsOf(allow, findings).map((x) => x.stale)).toEqual([false, true, false]);
  });

  it("tells a watcher when a file the doctor reads changes, not node_modules", async () => {
    const root = makeApp(null, { "src/a.tsx": "export {}\n" });
    const seen: string[][] = [];
    const stop = watchApp(root, (files) => seen.push(files), { debounceMs: 50 });
    try {
      await new Promise((r) => setTimeout(r, 100));
      writeFileSync(path.join(root, "node_modules", "x.js"), "1");
      writeFileSync(path.join(root, "src", "a.tsx"), "export const a = 1;\n");
      for (let i = 0; i < 40 && !seen.length; i++) await new Promise((r) => setTimeout(r, 50));
    } finally {
      stop();
    }
    expect(seen.flat()).toContain("src/a.tsx");
    expect(seen.flat().some((f) => f.startsWith("node_modules"))).toBe(false);
  });
});
