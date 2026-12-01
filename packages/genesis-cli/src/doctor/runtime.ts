/**
 * Which runtime an app's own doctor plugins (`doctor.plugins`) run in.
 *
 * A plugin is the app's code, so it runs in the app's runtime. Under Node, a TypeScript plugin
 * loads through jiti (plugins.ts), which handles the TypeScript that Node's type stripping can't
 * (parameter properties, namespaces, extensionless relative imports). What no loader can give a
 * plugin under Node is Bun's own API (`Bun.*`, `import.meta.dir`). So in a Bun workspace (a
 * `bun.lock` or `bun.lockb` at or above the config) whose config declares a TypeScript plugin, a
 * command run that loads the plugins hands itself to Bun (`bun --bun genesis …`) when a `bun` of
 * at least MIN_BUN_VERSION is on the PATH, and says so. A plain JavaScript plugin stays on Node.
 *
 * - `GENESIS_RUNTIME=node` stays on Node.
 * - The child runs with `GENESIS_BUN_HANDOFF=1`: a process that sees it never hands off again,
 *   and says so when it still isn't under Bun (a `bun` on the PATH that runs Node).
 * - A hand-off that can't start exits 2 ("could not run") for doctor and fix, whose 1 means
 *   "found problems".
 *
 * Where it can't hand off (no `bun`, or the doctor called as a library, as the Vite plugin does),
 * a plugin that fails to load says why and what to run.
 */
import { spawn, spawnSync, type SpawnOptions } from "node:child_process";
import { existsSync } from "node:fs";
import { constants } from "node:os";
import * as path from "node:path";
import { findLockfile, shellLine } from "../blocks/pm.js";
import { loadConfig } from "./config.js";
import { typescriptPlugins } from "./plugin-files.js";

/** Set on the child of a hand-off: that process never hands off again. */
export const HANDOFF_ENV = "GENESIS_BUN_HANDOFF";
/** `GENESIS_RUNTIME=node` keeps a command on Node. */
export const RUNTIME_ENV = "GENESIS_RUNTIME";
/** The oldest Bun a command hands itself to: 1.2 made the text `bun.lock` the default. */
export const MIN_BUN_VERSION = "1.2.0";

/** The CLI commands that can load the app's doctor plugins. */
export const PLUGIN_COMMANDS: ReadonlySet<string> = new Set(["doctor", "setup", "fix", "upgrade", "mcp"]);

/** Whether this run of `command` loads the app's doctor plugins: `doctor --print-genesis` and `upgrade --no-doctor` don't. */
export function loadsPlugins(command: string, opts: Readonly<Record<string, unknown>>): boolean {
  if (!PLUGIN_COMMANDS.has(command)) return false;
  if (command === "doctor") return opts.printGenesis !== true;
  if (command === "upgrade") return opts.doctor !== false;
  return true;
}

/** Whether this process runs under Bun. */
export function underBun(versions: NodeJS.ProcessVersions = process.versions): boolean {
  return typeof (versions as { bun?: unknown }).bun === "string";
}

/** The Bun lockfile at or above `dir` (the app is a Bun workspace), or null. */
export function bunLockfile(dir: string): string | null {
  const found = findLockfile(dir);
  if (found?.pm !== "bun") return null;
  const text = path.join(found.dir, "bun.lock");
  return existsSync(text) ? text : path.join(found.dir, "bun.lockb");
}

/**
 * The command that runs this one under Bun: this run's own arguments when it is the genesis CLI
 * running a command that loads plugins, else `bun --bun genesis doctor` (the doctor as a library).
 */
export function bunCommand(argv: readonly string[] = process.argv): string {
  const args = argv.slice(2);
  const ours = /(?:^|[\\/])(?:genesis|cli\.[cm]?[jt]s)$/.test(argv[1] ?? "") && args.length > 0 && PLUGIN_COMMANDS.has(args[0] as string);
  return `bun --bun genesis ${ours ? shellLine(args) : "doctor"}`;
}

/**
 * What "could not load <plugin>" adds when the plugin may need Bun: the app is a Bun workspace,
 * or the error names Bun. Empty under Bun, and when neither holds.
 */
export function bunLoadHint(configDir: string, message: string, versions: NodeJS.ProcessVersions = process.versions, argv: readonly string[] = process.argv): string {
  if (underBun(versions)) return "";
  const lockfile = bunLockfile(configDir);
  if (!lockfile && !/\bBun\b/.test(message)) return "";
  const app = lockfile ? `This app runs on Bun (${lockfile}) and this ran under Node. ` : "";
  return `. ${app}A plugin that uses Bun's API (Bun.*, import.meta.dir) loads only under Bun: run ${bunCommand(argv)} (the genesis CLI does it for you when bun ${MIN_BUN_VERSION} or later is on the PATH, unless ${RUNTIME_ENV}=node)`;
}

/** Whether a `bun --version` output is at least `min`. Anything that isn't a version isn't. */
export function bunVersionAtLeast(version: string, min: string = MIN_BUN_VERSION): boolean {
  const parse = (v: string) => /^(\d+)\.(\d+)\.(\d+)/.exec(v.trim())?.slice(1).map(Number) ?? null;
  const have = parse(version);
  const want = parse(min);
  if (!have || !want) return false;
  for (let i = 0; i < 3; i++) if (have[i] !== want[i]) return (have[i] as number) > (want[i] as number);
  return true;
}

export interface RuntimePlanInput {
  /** The app's folder (`--dir`). */
  root: string;
  /** `--config`, when given. */
  configPath?: string;
  versions?: NodeJS.ProcessVersions;
  env?: Readonly<Record<string, string | undefined>>;
  /** `bun --version`, or null when `bun` doesn't run. Default: runs it. */
  bunVersion?: () => string | null;
}

/** Hand the command to Bun for this reason; stay on Node and print this; or stay quietly (null). */
export type RuntimePlan = { handoff: string } | { stay: string } | null;

/**
 * Whether the command should run under Bun: it runs under Node, `GENESIS_RUNTIME` isn't `node`,
 * the app's config declares a TypeScript plugin, the app is a Bun workspace, and a `bun` of at
 * least MIN_BUN_VERSION runs. A config the doctor can't read stays, so the command reports it.
 * A process that is itself a hand-off's child never hands off again, and says so.
 */
export function runtimePlan(input: RuntimePlanInput): RuntimePlan {
  const versions = input.versions ?? process.versions;
  if (underBun(versions)) return null;
  const env = input.env ?? process.env;
  if (env[RUNTIME_ENV] === "node") return null;
  let typed: string[];
  let configDir: string;
  try {
    const loaded = loadConfig(input.root, input.configPath);
    configDir = loaded.dir;
    typed = typescriptPlugins(loaded.config.plugins, configDir);
  } catch {
    return null;
  }
  if (!typed.length) return null;
  const lockfile = bunLockfile(configDir);
  if (!lockfile) return null;
  if (env[HANDOFF_ENV] === "1") {
    return { stay: `genesis: ✗ this run was handed to bun (${HANDOFF_ENV}=1) and still runs under Node ${versions.node}: the bun on the PATH doesn't run Bun. Not handing off again; a plugin that uses Bun's API won't load. Put Bun on the PATH, or set ${RUNTIME_ENV}=node to run under Node.` };
  }
  const version = (input.bunVersion ?? probeBunVersion)();
  if (version === null) return null;
  if (!bunVersionAtLeast(version)) {
    return { stay: `genesis: ! this app runs on Bun (${lockfile}), but bun ${version.trim()} is older than ${MIN_BUN_VERSION}: its doctor.plugins run under Node. Run bun upgrade, or set ${RUNTIME_ENV}=node to stay on Node without this notice.` };
  }
  return { handoff: `this app runs on Bun (${lockfile}) and its doctor.plugins are TypeScript (${typed.join(", ")}), so they run under Bun` };
}

function probeBunVersion(): string | null {
  const r = spawnSync("bun", ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return r.status === 0 ? r.stdout : null;
}

/** The part of a child process a hand-off uses. */
export interface ChildLike {
  kill(signal: NodeJS.Signals): boolean;
  on(event: "error", listener: (err: Error) => void): unknown;
  on(event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
}

export interface HandoffDeps {
  /** Default: node:child_process spawn. */
  spawn?: (command: string, args: readonly string[], options: SpawnOptions) => ChildLike;
  /** Where signals arrive. Default: this process. */
  signals?: { on(signal: NodeJS.Signals, listener: () => void): unknown; off(signal: NodeJS.Signals, listener: () => void): unknown };
  env?: Readonly<Record<string, string | undefined>>;
}

/** The child's exit code (128 + the signal's number when a signal ended it), or why it couldn't start. */
export type HandoffOutcome = { code: number } | { failed: string };

/** Passed on to the child. SIGINT isn't: the terminal sends Ctrl-C to the whole foreground process group, the child included. */
export const FORWARDED_SIGNALS: readonly NodeJS.Signals[] = ["SIGTERM", "SIGHUP"];

/** Runs this CLI again under Bun with the same arguments and the terminal, marked as a hand-off. */
export function runUnderBun(cli: string, args: readonly string[], deps: HandoffDeps = {}): Promise<HandoffOutcome> {
  const start = deps.spawn ?? ((command, argv, options) => spawn(command, [...argv], options));
  const host = deps.signals ?? process;
  return new Promise((resolve) => {
    let child: ChildLike;
    try {
      child = start("bun", ["--bun", cli, ...args], { stdio: "inherit", env: { ...(deps.env ?? process.env), [HANDOFF_ENV]: "1" } });
    } catch (err) {
      resolve({ failed: (err as Error).message });
      return;
    }
    const forward = (signal: NodeJS.Signals) => () => void child.kill(signal);
    const forwarders = FORWARDED_SIGNALS.map((s) => [s, forward(s)] as const);
    // Ctrl-C reaches the child from the terminal; this process waits for its exit code instead of dying first.
    const waitForChild = () => {};
    for (const [s, f] of forwarders) host.on(s, f);
    host.on("SIGINT", waitForChild);
    let settled = false;
    const done = (outcome: HandoffOutcome) => {
      if (settled) return;
      settled = true;
      for (const [s, f] of forwarders) host.off(s, f);
      host.off("SIGINT", waitForChild);
      resolve(outcome);
    };
    child.on("error", (err) => done({ failed: err.message }));
    child.on("exit", (code, signal) => done({ code: code ?? 128 + (signal ? (constants.signals[signal] ?? 0) : 0) }));
  });
}

/** The exit code for a hand-off: the child's own, or, when it couldn't start, 2 ("could not run") for doctor and fix and 1 for the rest. */
export function handoffExitCode(command: string, outcome: HandoffOutcome): number {
  if ("code" in outcome) return outcome.code;
  return command === "doctor" || command === "fix" ? 2 : 1;
}

export interface HandOffInput extends RuntimePlanInput, HandoffDeps {
  /** This CLI's entry (process.argv[1]). */
  cli: string;
  /** Its arguments (process.argv.slice(2)). */
  args: readonly string[];
  /** Default: stderr. */
  log?: (line: string) => void;
}

/**
 * Runs `command` under Bun when runtimePlan says to, and returns its exit code; null when the
 * command runs here (after printing why it stays, when there is a reason worth saying).
 */
export async function handOffToBun(command: string, opts: Readonly<Record<string, unknown>>, input: HandOffInput): Promise<number | null> {
  if (!loadsPlugins(command, opts)) return null;
  const log = input.log ?? ((line: string) => console.error(line));
  const plan = runtimePlan(input);
  if (!plan) return null;
  if ("stay" in plan) {
    log(plan.stay);
    return null;
  }
  log(`genesis: ${plan.handoff}; running bun --bun genesis ${command}`);
  const outcome = await runUnderBun(input.cli, input.args, input);
  if ("failed" in outcome) log(`genesis: ✗ could not run bun --bun genesis ${command}: ${outcome.failed}. Set ${RUNTIME_ENV}=node to run it under Node.`);
  return handoffExitCode(command, outcome);
}
