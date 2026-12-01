// @feat:cli-doctor
/**
 * Doctor plugins written in TypeScript, and the runtime they run in (src/doctor/plugins.ts,
 * src/doctor/runtime.ts): TypeScript that Node's type stripping can't take loads through jiti;
 * a plugin that needs Bun's API runs under Bun in a Bun workspace, or fails saying why and what
 * to run.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runDoctor } from "../src/doctor/index.js";
import { bunHandoffReason, bunLoadHint } from "../src/doctor/runtime.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

afterAll(cleanupApps);

const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");
const bun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;

/** A plugin in the TypeScript that Node's type stripping refuses: parameter properties, a namespace, an enum, an extensionless relative import. */
const TYPED_PLUGIN = {
  "rules/typed.ts": [
    'import { word } from "./lib/word";',
    "namespace Rules {",
    '  export const id = "typed-word";',
    "}",
    'enum Level { Warn = "warn" }',
    "class Finder {",
    "  constructor(private readonly needle: string) {}",
    "  at(text: string): number { return text.indexOf(this.needle); }",
    "}",
    "export default {",
    '  name: "typed",',
    "  check({ files, report }: { files: { path: string; text: string }[]; report: (f: object) => void }) {",
    "    const finder = new Finder(word);",
    '    for (const file of files) if (finder.at(file.text) >= 0) report({ rule: Rules.id, level: Level.Warn, file: file.path, message: "has the word" });',
    "  },",
    "};",
    "",
  ].join("\n"),
  "rules/lib/word.ts": 'export const word: string = "TODO";\n',
  "src/page.tsx": "export const copy = 'TODO';\n",
};

/** A plugin that needs Bun's API when it loads. */
const BUN_PLUGIN = {
  "rules/bun-only.ts": [
    'import { join } from "node:path";',
    'const here: string = join(import.meta.dir, ".");',
    "export default {",
    '  name: "bun-only",',
    "  check({ report }: { report: (f: object) => void }) {",
    '    report({ rule: "bun-only", level: "warn", file: "src/page.tsx", message: `ran under Bun ${Bun.version} from ${here.length > 0}` });',
    "  },",
    "};",
    "",
  ].join("\n"),
  "src/page.tsx": "export const copy = 'hi';\n",
};

describe("TypeScript doctor plugins", () => {
  it("load through a real TypeScript loader: parameter properties, a namespace, an enum and extensionless imports", async () => {
    const r = await runDoctor({ root: makeApp(null, TYPED_PLUGIN), config: { plugins: ["./rules/typed.ts"] } });
    const found = r.findings.filter((f) => f.rule === "typed-word");
    expect(found.map((f) => `${f.file} ${f.level}`)).toEqual(["src/page.tsx warn"]);
  });

  it.skipIf(!existsSync(cli))("load under plain Node from the built CLI", () => {
    const root = makeApp(null, { ...TYPED_PLUGIN, "genesis.config.json": JSON.stringify({ doctor: { plugins: ["./rules/typed.ts"] } }) });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8" });
    expect(r.stderr).not.toContain("could not load");
    expect(r.stdout).toContain("typed-word");
  });
});

describe("a plugin that needs Bun", () => {
  it("in a Bun workspace under Node, fails naming the cause and the command to run", async () => {
    const root = makeApp(null, { ...BUN_PLUGIN, "bun.lock": "{}\n" });
    const err = await runDoctor({ root, config: { plugins: ["./rules/bun-only.ts"] } }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const message = (err as Error).message;
    expect(message).toContain("doctor.plugins: could not load ./rules/bun-only.ts");
    expect(message).toContain(`This app runs on Bun (${path.join(root, "bun.lock")}) and this ran under Node`);
    expect(message).toContain("run bun --bun genesis <command>");
  });

  it("names Bun when the error does, with no Bun lockfile; says nothing extra otherwise, or under Bun", () => {
    const root = makeApp(null);
    expect(bunLoadHint(root, "Bun is not defined")).toContain("loads only under Bun");
    expect(bunLoadHint(root, "Unexpected token")).toBe("");
    expect(bunLoadHint(root, "Bun is not defined", { ...process.versions, bun: "1.3.0" } as NodeJS.ProcessVersions)).toBe("");
  });

  it("hands the command to Bun only under Node, with plugins, in a Bun workspace, with bun on the PATH", () => {
    const config = JSON.stringify({ doctor: { plugins: ["./rules/bun-only.ts"] } });
    const bunApp = makeApp(null, { ...BUN_PLUGIN, "genesis.config.json": config, "bun.lock": "{}\n" });
    const yes = () => true;
    expect(bunHandoffReason({ root: bunApp, bunAvailable: yes })).toBe(`this app runs on Bun (${path.join(bunApp, "bun.lock")}), so its doctor.plugins run under Bun`);
    expect(bunHandoffReason({ root: bunApp, bunAvailable: () => false })).toBeNull();
    expect(bunHandoffReason({ root: bunApp, bunAvailable: yes, versions: { ...process.versions, bun: "1.3.0" } as NodeJS.ProcessVersions })).toBeNull();
    expect(bunHandoffReason({ root: makeApp(null, { ...BUN_PLUGIN, "genesis.config.json": config }), bunAvailable: yes })).toBeNull();
    expect(bunHandoffReason({ root: makeApp(null, { "genesis.config.json": "{}", "bun.lock": "{}\n" }), bunAvailable: yes })).toBeNull();
    expect(bunHandoffReason({ root: makeApp(null, { "genesis.config.json": "{ not json", "bun.lock": "{}\n" }), bunAvailable: yes })).toBeNull();
  });

  it.skipIf(!existsSync(cli) || !bun)("runs under Bun when the CLI starts under Node, and says so", () => {
    const root = makeApp(null, { ...BUN_PLUGIN, "genesis.config.json": JSON.stringify({ doctor: { plugins: ["./rules/bun-only.ts"] } }), "bun.lock": "{}\n" });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8" });
    expect(r.stderr).toContain("so its doctor.plugins run under Bun; running bun --bun genesis doctor");
    expect(r.stderr).not.toContain("could not load");
    expect(r.stdout).toContain("ran under Bun");
  });
});
