// @feat:cli-doctor
/**
 * Doctor plugins written in TypeScript, and the runtime they run in (src/doctor/plugins.ts,
 * src/doctor/runtime.ts): TypeScript that Node's type stripping can't take loads through jiti;
 * a TypeScript plugin in a Bun workspace runs under Bun, or fails saying why and what to run.
 * The hand-off itself runs here against a fake spawn and a fake `bun`, so CI needs no Bun.
 */
import { spawnSync, type SpawnOptions } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { findLockfile } from "../src/blocks/pm.js";
import { runDoctor } from "../src/doctor/index.js";
import {
  bunCommand,
  bunLoadHint,
  bunVersionAtLeast,
  handOffToBun,
  handoffExitCode,
  HANDOFF_ENV,
  loadsPlugins,
  runtimePlan,
  runUnderBun,
  type ChildLike,
} from "../src/doctor/runtime.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

afterAll(cleanupApps);

const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");
const bun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
const NODE = { ...process.versions } as NodeJS.ProcessVersions;
const BUN = { ...process.versions, bun: "1.3.0" } as NodeJS.ProcessVersions;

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

/** A plain JavaScript plugin: it runs on Node, so it never needs a hand-off. */
const MJS_PLUGIN = {
  "rules/plain.mjs": 'export default { name: "plain", check({ report }) { report({ rule: "plain", level: "warn", file: "src/page.tsx", message: "ran" }); } };\n',
  "src/page.tsx": "export const copy = 'hi';\n",
};

const BUN_LOCK = { "bun.lock": "{}\n" };
const withPlugins = (...plugins: string[]) => ({ "genesis.config.json": JSON.stringify({ doctor: { plugins } }) });

describe("TypeScript doctor plugins", () => {
  it("load through a real TypeScript loader: parameter properties, a namespace, an enum and extensionless imports", async () => {
    const r = await runDoctor({ root: makeApp(null, TYPED_PLUGIN), config: { plugins: ["./rules/typed.ts"] } });
    const found = r.findings.filter((f) => f.rule === "typed-word");
    expect(found.map((f) => `${f.file} ${f.level}`)).toEqual(["src/page.tsx warn"]);
  });

  it("load a .tsx plugin that holds JSX", async () => {
    const root = makeApp(null, {
      "rules/jsx.tsx": [
        "/** @jsx h */",
        "const h = (tag: string, _props: unknown, ...children: string[]): string => `<${tag}>${children.join(\"\")}</${tag}>`;",
        "const banner: string = <b>bold</b>;",
        "export default {",
        '  name: "jsx",',
        '  check({ report }: { report: (f: object) => void }) { report({ rule: "jsx", level: "warn", file: "src/page.tsx", message: banner }); },',
        "};",
        "",
      ].join("\n"),
      "src/page.tsx": "export const copy = 'hi';\n",
    });
    const r = await runDoctor({ root, config: { plugins: ["./rules/jsx.tsx"] } });
    expect(r.findings.filter((f) => f.rule === "jsx").map((f) => f.message)).toEqual(["<b>bold</b>"]);
  });

  it.skipIf(!existsSync(cli))("load under plain Node from the built CLI", () => {
    const root = makeApp(null, { ...TYPED_PLUGIN, ...withPlugins("./rules/typed.ts") });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8" });
    expect(r.stderr).not.toContain("could not load");
    expect(r.stdout).toContain("typed-word");
  });
});

describe("a plugin that needs Bun, where the CLI can't hand off", () => {
  it("in a Bun workspace under Node, fails naming the cause and the command to run", async () => {
    const root = makeApp(null, { ...BUN_PLUGIN, ...BUN_LOCK });
    const err = await runDoctor({ root, config: { plugins: ["./rules/bun-only.ts"] } }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const message = (err as Error).message;
    expect(message).toContain("doctor.plugins: could not load ./rules/bun-only.ts");
    expect(message).toContain(`This app runs on Bun (${path.join(root, "bun.lock")}) and this ran under Node`);
    expect(message).toContain("run bun --bun genesis doctor (the genesis CLI does it for you when bun 1.2.0 or later is on the PATH, unless GENESIS_RUNTIME=node)");
  });

  it("names Bun when the error does, with no Bun lockfile; says nothing extra otherwise, or under Bun", () => {
    const root = makeApp(null);
    expect(bunLoadHint(root, "Bun is not defined", NODE)).toContain("loads only under Bun");
    expect(bunLoadHint(root, "Unexpected token", NODE)).toBe("");
    expect(bunLoadHint(root, "Bun is not defined", BUN)).toBe("");
  });

  it("names the command that was run, quoted for a shell", () => {
    expect(bunCommand(["/usr/bin/node", "/app/node_modules/.bin/genesis", "doctor", "--dir", "/my app", "--strict"])).toBe("bun --bun genesis doctor --dir '/my app' --strict");
    expect(bunCommand(["/usr/bin/node", "/x/genesis-cli/dist/cli.js", "setup", "--step", "supabase"])).toBe("bun --bun genesis setup --step supabase");
    expect(bunHintFor(["/usr/bin/node", "/app/node_modules/.bin/genesis", "fix", "--plan"])).toContain("run bun --bun genesis fix --plan (");
    // The doctor as a library (the Vite plugin), or a genesis command that loads no plugins.
    expect(bunCommand(["/usr/bin/node", "/app/node_modules/vite/bin/vite.js", "dev"])).toBe("bun --bun genesis doctor");
    expect(bunCommand(["/usr/bin/node", "/app/node_modules/.bin/genesis", "init", "x"])).toBe("bun --bun genesis doctor");
  });
});

function bunHintFor(argv: string[]): string {
  return bunLoadHint(makeApp(null, BUN_LOCK), "Bun is not defined", NODE, argv);
}

describe("which command runs load plugins", () => {
  it("doctor, setup, fix and mcp do; doctor --print-genesis and upgrade --no-doctor don't; nothing else does", () => {
    expect(loadsPlugins("doctor", {})).toBe(true);
    expect(loadsPlugins("doctor", { printGenesis: true })).toBe(false);
    expect(loadsPlugins("setup", {})).toBe(true);
    expect(loadsPlugins("fix", { plan: true })).toBe(true);
    expect(loadsPlugins("mcp", {})).toBe(true);
    expect(loadsPlugins("upgrade", { doctor: true, dryRun: true })).toBe(true);
    expect(loadsPlugins("upgrade", { doctor: false })).toBe(false);
    expect(loadsPlugins("init", {})).toBe(false);
    expect(loadsPlugins("features", {})).toBe(false);
  });
});

describe("the Bun version", () => {
  it("is at least 1.2.0, and anything that isn't a version isn't", () => {
    expect(bunVersionAtLeast("1.2.0")).toBe(true);
    expect(bunVersionAtLeast("1.3.14\n")).toBe(true);
    expect(bunVersionAtLeast("2.0.0")).toBe(true);
    expect(bunVersionAtLeast("1.1.38")).toBe(false);
    expect(bunVersionAtLeast("0.9.9")).toBe(false);
    expect(bunVersionAtLeast("v22.11.0")).toBe(false);
    expect(bunVersionAtLeast("")).toBe(false);
  });
});

describe("the runtime plan", () => {
  const typedBunApp = () => makeApp(null, { ...BUN_PLUGIN, ...withPlugins("./rules/bun-only.ts"), ...BUN_LOCK });
  const ok = () => "1.3.0\n";

  it("hands off under Node, with a TypeScript plugin, in a Bun workspace, with bun 1.2 or later", () => {
    const root = typedBunApp();
    expect(runtimePlan({ root, versions: NODE, env: {}, bunVersion: ok })).toEqual({
      handoff: `this app runs on Bun (${path.join(root, "bun.lock")}) and its doctor.plugins are TypeScript (./rules/bun-only.ts), so they run under Bun`,
    });
  });

  it("stays quietly under Bun, with GENESIS_RUNTIME=node, without bun, without a Bun lockfile, without plugins, with a bad config", () => {
    const root = typedBunApp();
    expect(runtimePlan({ root, versions: BUN, env: {}, bunVersion: ok })).toBeNull();
    expect(runtimePlan({ root, versions: NODE, env: { GENESIS_RUNTIME: "node" }, bunVersion: ok })).toBeNull();
    expect(runtimePlan({ root, versions: NODE, env: {}, bunVersion: () => null })).toBeNull();
    expect(runtimePlan({ root: makeApp(null, { ...BUN_PLUGIN, ...withPlugins("./rules/bun-only.ts") }), versions: NODE, env: {}, bunVersion: ok })).toBeNull();
    expect(runtimePlan({ root: makeApp(null, { "genesis.config.json": "{}", ...BUN_LOCK }), versions: NODE, env: {}, bunVersion: ok })).toBeNull();
    expect(runtimePlan({ root: makeApp(null, { "genesis.config.json": "{ not json", ...BUN_LOCK }), versions: NODE, env: {}, bunVersion: ok })).toBeNull();
  });

  it("stays on Node for a plain .mjs plugin, or a plugin it can't find (loading it reports that)", () => {
    expect(runtimePlan({ root: makeApp(null, { ...MJS_PLUGIN, ...withPlugins("./rules/plain.mjs"), ...BUN_LOCK }), versions: NODE, env: {}, bunVersion: ok })).toBeNull();
    expect(runtimePlan({ root: makeApp(null, { ...withPlugins("./rules/missing.ts"), ...BUN_LOCK }), versions: NODE, env: {}, bunVersion: ok })).toBeNull();
  });

  it("stays, and says why, with a bun older than 1.2", () => {
    const plan = runtimePlan({ root: typedBunApp(), versions: NODE, env: {}, bunVersion: () => "1.1.38\n" });
    expect(plan).toEqual({ stay: expect.stringContaining("but bun 1.1.38 is older than 1.2.0: its doctor.plugins run under Node. Run bun upgrade") });
  });

  it("never hands off again from a hand-off's child, and says loudly that it still isn't under Bun", () => {
    let probed = false;
    const plan = runtimePlan({ root: typedBunApp(), versions: NODE, env: { [HANDOFF_ENV]: "1" }, bunVersion: () => ((probed = true), "1.3.0") });
    expect(plan).toEqual({ stay: expect.stringContaining(`this run was handed to bun (${HANDOFF_ENV}=1) and still runs under Node ${NODE.node}: the bun on the PATH doesn't run Bun. Not handing off again`) });
    expect(probed).toBe(false);
  });
});

/** A child process and the process it was spawned from, both fake. */
function fakes(behave: (child: FakeChild) => void = () => {}) {
  const host = new EventEmitter();
  const spawned: { command: string; args: readonly string[]; options: SpawnOptions }[] = [];
  let child: FakeChild | undefined;
  const spawn = (command: string, args: readonly string[], options: SpawnOptions): ChildLike => {
    spawned.push({ command, args, options });
    child = new FakeChild();
    const made = child;
    queueMicrotask(() => behave(made));
    return made;
  };
  return { host, spawned, spawn, child: () => child as FakeChild, deps: { spawn, signals: host as unknown as NonNullable<Parameters<typeof runUnderBun>[2]>["signals"], env: { PATH: "/bin" } } };
}

class FakeChild extends EventEmitter implements ChildLike {
  killed: NodeJS.Signals[] = [];
  kill(signal: NodeJS.Signals): boolean {
    this.killed.push(signal);
    return true;
  }
}

describe("the hand-off", () => {
  it("runs the same arguments under bun --bun, marked so the child never hands off again", async () => {
    const f = fakes((c) => c.emit("exit", 0, null));
    expect(await runUnderBun("/x/cli.js", ["doctor", "--dir", "/app"], f.deps)).toEqual({ code: 0 });
    expect(f.spawned).toHaveLength(1);
    expect(f.spawned[0]?.command).toBe("bun");
    expect(f.spawned[0]?.args).toEqual(["--bun", "/x/cli.js", "doctor", "--dir", "/app"]);
    expect(f.spawned[0]?.options.stdio).toBe("inherit");
    expect(f.spawned[0]?.options.env).toEqual({ PATH: "/bin", [HANDOFF_ENV]: "1" });
  });

  it("passes on SIGTERM and SIGHUP; Ctrl-C isn't passed on (the terminal sends it to the child), and this process waits for the child", async () => {
    const f = fakes();
    const run = runUnderBun("/x/cli.js", ["doctor"], f.deps);
    await Promise.resolve();
    expect(f.host.listenerCount("SIGINT")).toBe(1);
    f.host.emit("SIGINT");
    f.host.emit("SIGTERM");
    f.host.emit("SIGHUP");
    expect(f.child().killed).toEqual(["SIGTERM", "SIGHUP"]);
    f.child().emit("exit", null, "SIGINT");
    expect(await run).toEqual({ code: 130 });
    for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) expect(f.host.listenerCount(s)).toBe(0);
  });

  it("gives the child's exit code, 128 + the signal's number when a signal ended it", async () => {
    expect(await runUnderBun("/x/cli.js", [], fakes((c) => c.emit("exit", 1, null)).deps)).toEqual({ code: 1 });
    expect(await runUnderBun("/x/cli.js", [], fakes((c) => c.emit("exit", null, "SIGTERM")).deps)).toEqual({ code: 143 });
  });

  it("says why when bun can't start, whether spawn throws or the child errors", async () => {
    expect(await runUnderBun("/x/cli.js", [], fakes((c) => c.emit("error", new Error("spawn bun ENOENT"))).deps)).toEqual({ failed: "spawn bun ENOENT" });
    const throws = { ...fakes().deps, spawn: () => { throw new Error("EAGAIN"); } };
    expect(await runUnderBun("/x/cli.js", [], throws)).toEqual({ failed: "EAGAIN" });
  });

  it("exits 2 (could not run) when the hand-off fails on doctor or fix, 1 elsewhere, and the child's code otherwise", () => {
    expect(handoffExitCode("doctor", { failed: "x" })).toBe(2);
    expect(handoffExitCode("fix", { failed: "x" })).toBe(2);
    expect(handoffExitCode("setup", { failed: "x" })).toBe(1);
    expect(handoffExitCode("doctor", { code: 1 })).toBe(1);
    expect(handoffExitCode("doctor", { code: 0 })).toBe(0);
  });
});

describe("handOffToBun, as the CLI calls it", () => {
  const run = (command: string, opts: Record<string, unknown>, root: string, env: Record<string, string | undefined>, behave?: (c: FakeChild) => void) => {
    const f = fakes(behave);
    const lines: string[] = [];
    const code = handOffToBun(command, opts, { ...f.deps, root, cli: "/x/cli.js", args: [command], versions: NODE, env, bunVersion: () => "1.3.0", log: (l) => lines.push(l) });
    return { code, lines, f };
  };
  const typedBunApp = () => makeApp(null, { ...BUN_PLUGIN, ...withPlugins("./rules/bun-only.ts"), ...BUN_LOCK });

  it("runs under Bun, says so, and gives the child's exit code", async () => {
    const r = run("doctor", {}, typedBunApp(), {}, (c) => c.emit("exit", 1, null));
    expect(await r.code).toBe(1);
    expect(r.lines).toEqual([expect.stringMatching(/so they run under Bun; running bun --bun genesis doctor$/)]);
  });

  it("exits 2 when bun can't start for doctor, and says what to do", async () => {
    const r = run("doctor", {}, typedBunApp(), {}, (c) => c.emit("error", new Error("spawn bun ENOENT")));
    expect(await r.code).toBe(2);
    expect(r.lines[1]).toBe("genesis: ✗ could not run bun --bun genesis doctor: spawn bun ENOENT. Set GENESIS_RUNTIME=node to run it under Node.");
  });

  it("runs here for doctor --print-genesis, upgrade --no-doctor, a .mjs plugin, and GENESIS_RUNTIME=node", async () => {
    for (const r of [
      run("doctor", { printGenesis: true }, typedBunApp(), {}),
      run("upgrade", { doctor: false }, typedBunApp(), {}),
      run("doctor", {}, makeApp(null, { ...MJS_PLUGIN, ...withPlugins("./rules/plain.mjs"), ...BUN_LOCK }), {}),
      run("doctor", {}, typedBunApp(), { GENESIS_RUNTIME: "node" }),
    ]) {
      expect(await r.code).toBeNull();
      expect(r.f.spawned).toEqual([]);
      expect(r.lines).toEqual([]);
    }
  });

  it("runs here from a hand-off's child, printing why", async () => {
    const r = run("doctor", {}, typedBunApp(), { [HANDOFF_ENV]: "1" });
    expect(await r.code).toBeNull();
    expect(r.f.spawned).toEqual([]);
    expect(r.lines).toEqual([expect.stringContaining("Not handing off again")]);
  });
});

describe("the Bun lockfile", () => {
  it("is looked for no higher than the git root, and never in the home folder unless the app is there", () => {
    const top = mkdtempSync(path.join(tmpdir(), "genesis-lockfile-"));
    const repo = path.join(top, "repo");
    mkdirSync(path.join(repo, ".git"), { recursive: true });
    writeFileSync(path.join(top, "bun.lock"), "{}\n");
    expect(findLockfile(path.join(repo, "app"), "/nowhere")).toBeNull();
    writeFileSync(path.join(repo, "bun.lock"), "{}\n");
    expect(findLockfile(path.join(repo, "app"), "/nowhere")).toEqual({ pm: "bun", dir: repo });

    const home = path.join(top, "home");
    mkdirSync(path.join(home, "app"), { recursive: true });
    writeFileSync(path.join(home, "bun.lockb"), "");
    expect(findLockfile(path.join(home, "app"), home)).toBeNull();
    expect(findLockfile(home, home)).toEqual({ pm: "bun", dir: home });
    rmSync(top, { recursive: true, force: true });
  });
});

describe("the built CLI", () => {
  const env = () => {
    const e: NodeJS.ProcessEnv = { ...process.env };
    delete e.GENESIS_RUNTIME;
    delete e[HANDOFF_ENV];
    return e;
  };

  it.skipIf(!existsSync(cli) || !bun)("runs under Bun when started under Node, and says so", () => {
    const root = makeApp(null, { ...BUN_PLUGIN, ...withPlugins("./rules/bun-only.ts"), ...BUN_LOCK });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8", env: env() });
    expect(r.stderr).toContain("so they run under Bun; running bun --bun genesis doctor");
    expect(r.stderr).not.toContain("could not load");
    expect(r.stdout).toContain("ran under Bun");
  });

  it.skipIf(!existsSync(cli) || process.platform === "win32")("hands off once to a bun that runs Node, then says so and stops: no loop", () => {
    const shims = mkdtempSync(path.join(tmpdir(), "genesis-fake-bun-"));
    const shim = path.join(shims, "bun");
    writeFileSync(shim, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo 1.3.0; exit 0; fi\nshift\nexec "${process.execPath}" "$@"\n`);
    chmodSync(shim, 0o755);
    const root = makeApp(null, { ...BUN_PLUGIN, ...withPlugins("./rules/bun-only.ts"), ...BUN_LOCK });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8", env: { ...env(), PATH: `${shims}${path.delimiter}${process.env.PATH ?? ""}` }, timeout: 60_000 });
    expect(r.signal).toBeNull();
    expect(r.stderr.match(/running bun --bun genesis doctor/g)).toHaveLength(1);
    expect(r.stderr).toContain("still runs under Node");
    expect(r.stderr).toContain("could not load ./rules/bun-only.ts");
    expect(r.status).toBe(2);
  });

  it.skipIf(!existsSync(cli))("stays on Node with GENESIS_RUNTIME=node", () => {
    const root = makeApp(null, { ...TYPED_PLUGIN, ...withPlugins("./rules/typed.ts"), ...BUN_LOCK });
    const r = spawnSync(process.execPath, [cli, "doctor", "--dir", root, "--offline"], { encoding: "utf8", env: { ...env(), GENESIS_RUNTIME: "node" } });
    expect(r.stderr).not.toContain("running bun");
    expect(r.stdout).toContain("typed-word");
  });
});
