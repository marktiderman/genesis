import { mkdirSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// This file checks the real default (no packs), not the all-packs one the other doctor tests use.
vi.unmock("../src/doctor/guards.js");

const { runDoctor, validateConfig, BUILTIN_RULES, REQUIRED_GUARDS, RULE_PACKS, VALIDATION_RULES, NOTICE_RULES, RECOMMENDATION_RULES, guardsReport, formatGuards } = await import("../src/doctor/index.js");
const { cleanupApps, makeApp } = await import("./doctor-helpers.js");

afterAll(cleanupApps);

const rulesOf = (findings: Array<{ rule: string }>) => [...new Set(findings.map((f) => f.rule))].sort();

describe("the recipe: required guards, everything else opt-in", () => {
  it("runs no opt-in rule until the app lists its pack", async () => {
    const root = makeApp("raw-tag");
    expect((await runDoctor({ root })).findings.filter((f) => f.rule === "raw-tag")).toEqual([]);
    const on = await runDoctor({ root, config: { packs: ["design"] } });
    expect(on.findings.some((f) => f.rule === "raw-tag" && f.level === "error" && !f.required)).toBe(true);
    // One rule on its own, without its pack.
    const one = await runDoctor({ root, config: { rules: { "raw-tag": "warn" } } });
    expect(one.findings.filter((f) => f.rule === "raw-tag").every((f) => f.level === "warn")).toBe(true);
  });

  it("runs the database guards in an app with a migrations folder, listed or not, and only those", async () => {
    const root = makeApp("supabase");
    const result = await runDoctor({ root });
    const found = rulesOf(result.findings);
    expect(found).toContain("migration-rls");
    for (const f of result.findings) expect(REQUIRED_GUARDS.some((g) => g.id === f.rule) || VALIDATION_RULES.has(f.rule) || NOTICE_RULES.has(f.rule)).toBe(true);
    expect(result.findings.filter((f) => f.rule === "migration-rls").every((f) => f.required)).toBe(true);
    expect(result.ok).toBe(false);
  });

  it("lets one finding of a required guard be excepted with a reason, never switched off in rules", async () => {
    const root = makeApp("supabase");
    const all = (await runDoctor({ root })).findings.filter((f) => f.rule === "migration-rls");
    expect(all.length).toBeGreaterThan(0);
    const excepted = await runDoctor({ root, config: { allow: all.map((f) => ({ rule: "migration-rls", match: f.subject!, reason: "a test" })) } });
    expect(excepted.findings.filter((f) => f.rule === "migration-rls")).toEqual([]);
    expect(() => validateConfig({ rules: { "migration-rls": "off" } })).toThrow(/Genesis requires it/);
    expect(() => validateConfig({ packageRules: { "ai/ai-server-on-server": { level: "off", reason: "x" } } })).toThrow(/Genesis requires/);
    // A rule only partly required (its errors) can still be set: the setting reaches its other findings.
    expect(() => validateConfig({ rules: { "genesis-behind": "off", "release-lane-live": "info" } })).not.toThrow();
  });

  it("excepts a required guard one finding at a time, never with a broad entry", () => {
    expect(() => validateConfig({ allow: [{ rule: "migration-rls", reason: "x" }] })).toThrow(/names one finding/);
    expect(() => validateConfig({ allow: [{ rule: "migration-rls", file: "**", reason: "x" }] })).toThrow(/names one finding/);
    expect(() => validateConfig({ allow: [{ rule: "migration-rls", file: "supabase/migrations/", reason: "x" }] })).toThrow(/names one finding/);
    expect(() => validateConfig({ allow: [{ rule: "migration-rls", file: "supabase/migrations/0001.sql", reason: "x" }] })).not.toThrow();
    expect(() => validateConfig({ allow: [{ rule: "raw-tag", reason: "x" }] })).not.toThrow();
    expect(() => validateConfig({ allow: [{ rule: "invalid-setting", match: "x", reason: "x" }] })).toThrow(/checks the config itself/);
  });

  it("refuses a one-file exception that covers several findings of a required guard", async () => {
    const root = makeApp("supabase");
    writeFileSync(path.join(root, "supabase", "migrations", "0099_two_tables.sql"), "create table public.one (id int);\ncreate table public.two (id int);\n");
    const all = (await runDoctor({ root })).findings.filter((f) => f.rule === "migration-rls");
    const byFile = new Map<string, number>();
    for (const f of all) byFile.set(f.file, (byFile.get(f.file) ?? 0) + 1);
    const [file] = [...byFile].find(([, n]) => n > 1) ?? [];
    expect(file).toBeDefined();
    const r = await runDoctor({ root, config: { allow: [{ rule: "migration-rls", file: file!, reason: "a test" }] } });
    expect(r.findings.filter((f) => f.rule === "migration-rls" && f.file === file)).toHaveLength(byFile.get(file!)!);
    expect(r.findings.some((f) => f.rule === "invalid-setting" && f.level === "error" && /covers \d+ of its findings/.test(f.message))).toBe(true);
  });

  it("never ratchets a required guard", async () => {
    const { isRatcheted } = await import("../src/doctor/ratchet.js");
    expect(isRatcheted("migration-rls", { ratchet: true }, new Set())).toBe(false);
    expect(isRatcheted("ai/ai-server-on-server", {}, new Set(["ai/ai-server-on-server"]))).toBe(false);
    expect(isRatcheted("raw-tag", { ratchet: true }, new Set())).toBe(true);
  });

  it("keeps a merged finding required when a required one folds into an opt-in one", async () => {
    const { dedupeFindings } = await import("../src/doctor/extensions.js");
    const base = { file: "src/a.tsx", line: 3, subject: "X", message: "m" };
    const [merged] = dedupeFindings([
      { ...base, rule: "app/own", level: "error" },
      { ...base, rule: "studio-server/handler-on-server", level: "error", required: true },
    ]);
    expect(merged).toMatchObject({ rule: "studio-server/handler-on-server", required: true });
  });

  it("calls an exception stale only when its rule runs", async () => {
    const root = makeApp("raw-tag");
    const off = await runDoctor({ root, config: { packs: ["process"], allow: [{ rule: "raw-color", file: "src/nowhere.ts", reason: "a test" }] } });
    expect(off.findings.filter((f) => f.rule === "stale-exception")).toEqual([]);
    const on = await runDoctor({ root, config: { packs: ["process", "design"], allow: [{ rule: "raw-color", file: "src/nowhere.ts", reason: "a test" }] } });
    expect(on.findings.filter((f) => f.rule === "stale-exception")).toHaveLength(1);
  });

  it("classifies every built-in rule: required, validation, a notice, a recommendation or a pack", () => {
    const required = new Set(REQUIRED_GUARDS.filter((g) => g.enforcedBy === "doctor").map((g) => g.id));
    const unclassified = BUILTIN_RULES.filter((r) => !required.has(r) && !VALIDATION_RULES.has(r) && !NOTICE_RULES.has(r) && !RECOMMENDATION_RULES.has(r) && !RULE_PACKS[r]);
    expect(unclassified).toEqual([]);
    const builtins = new Set<string>(BUILTIN_RULES);
    expect(Object.keys(RULE_PACKS).filter((r) => !builtins.has(r))).toEqual([]);
    for (const g of REQUIRED_GUARDS) expect(g.harm.length).toBeGreaterThan(0);
  });
});

describe("genesis guards", () => {
  it("lists the required set, the packs, exceptions and what blocks outside the doctor", () => {
    const root = makeApp(null, {
      "genesis.config.json": JSON.stringify({ doctor: { packs: ["design"], rules: { "iso-date-slice": "warn" }, allow: [{ rule: "raw-color", file: "src/x.ts", reason: "a test" }] }, release: { approveBuilds: true } }),
      ".github/workflows/ci.yml": "on: push\njobs:\n  test:\n    name: Build and test\n    runs-on: ubuntu-latest\n    steps: []\n",
      ".claude/settings.json": JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "node check.mjs" }] }] }, permissions: { deny: ["Read(./.env)"] } }),
      "vite.config.ts": "import { genesisDoctor } from '@marktiderman/genesis-cli/vite';\nexport default { plugins: [genesisDoctor()] };\n",
      "vercel.json": JSON.stringify({ buildCommand: "node build.mjs" }),
    });
    mkdirSync(path.join(root, "supabase", "migrations"), { recursive: true });
    writeFileSync(path.join(root, "supabase", "migrations", "0001.sql"), "select 1;\n");
    const run = (cmd: string, args: string[]) => {
      if (cmd === "git" && args[0] === "rev-parse") return `${root}\n`;
      throw new Error(`${cmd} not available`);
    };
    const report = guardsReport(root, { run, network: false });
    expect(report.surfaces.map((s) => s.surface)).toEqual(["always", "database"]);
    expect(report.required.find((r) => r.id === "migration-rls")?.appliesBecause).toBe("supabase/migrations exists");
    expect(report.required.find((r) => r.id === "release-lane-twice")?.appliesBecause).toBeNull();
    const design = report.packs.find((p) => p.pack === "design")!;
    expect(design.on).toBe(true);
    expect(design.rules.find((r) => r.rule === "raw-tag")?.setBy).toContain('doctor.packs ("design")');
    const recommended = report.packs.find((p) => p.pack === "recommended")!;
    expect(recommended.on).toBe(false);
    expect(recommended.rules.find((r) => r.rule === "iso-date-slice")).toMatchObject({ level: "warn" });
    expect(recommended.rules.find((r) => r.rule === "undefined-token")?.setBy).toContain('add "recommended" to doctor.packs');
    expect(report.exceptions).toHaveLength(1);
    expect(report.other.map((o) => `${o.kind} ${o.name}`)).toEqual([
      "workflow Build and test",
      "claude-hook PreToolUse (Edit)",
      "claude-deny Read(./.env)",
      "vite-plugin genesisDoctor()",
      "release a store build waits for approval on expo.dev (updates never wait)",
      "vercel buildCommand",
    ]);
    expect(report.notes).toContain("rulesets not read (--offline)");
    const text = formatGuards(report);
    expect(text).toContain("Required by Genesis");
    expect(text).toContain("Native apps (not this app)");
    expect(text).toContain("design: on");
    expect(text).toContain("Native release:\n  a store build waits for approval on expo.dev (updates never wait)  (genesis.config.json release.approveBuilds;");
  });
});
