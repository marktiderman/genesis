/**
 * Which runtime an app's own doctor plugins (`doctor.plugins`) run in.
 *
 * A plugin is the app's code, so it runs in the app's runtime. Under Node, a TypeScript plugin
 * loads through jiti (plugins.ts), which handles the TypeScript that Node's type stripping can't
 * (parameter properties, namespaces, extensionless relative imports). What no loader can give a
 * plugin under Node is Bun's own API (`Bun.*`, `import.meta.dir`). So in a Bun workspace (a
 * `bun.lock` or `bun.lockb` at or above the config), a command that loads the plugins hands
 * itself to Bun (`bun --bun genesis …`) when `bun` is on the PATH, and says so. Where it can't
 * (no `bun` on the PATH, or the doctor called as a library, as the Vite plugin does), a plugin
 * that fails to load says why and what to run.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { constants } from "node:os";
import * as path from "node:path";
import { findLockfile } from "../blocks/pm.js";
import { loadConfig } from "./config.js";

/** The CLI commands that load the app's doctor plugins. */
export const PLUGIN_COMMANDS: ReadonlySet<string> = new Set(["doctor", "setup", "fix", "upgrade", "mcp"]);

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
 * What "could not load <plugin>" adds when the plugin may need Bun: the app is a Bun workspace,
 * or the error names Bun. Empty under Bun, and when neither holds.
 */
export function bunLoadHint(configDir: string, message: string, versions: NodeJS.ProcessVersions = process.versions): string {
  if (underBun(versions)) return "";
  const lockfile = bunLockfile(configDir);
  if (!lockfile && !/\bBun\b/.test(message)) return "";
  const app = lockfile ? `This app runs on Bun (${lockfile}) and this ran under Node. ` : "";
  return `. ${app}A plugin that uses Bun's API (Bun.*, import.meta.dir) loads only under Bun: run bun --bun genesis <command> (the genesis CLI does it for you when bun is on the PATH)`;
}

export interface BunHandoffInput {
  /** The app's folder (`--dir`). */
  root: string;
  /** `--config`, when given. */
  configPath?: string;
  versions?: NodeJS.ProcessVersions;
  /** Whether `bun` runs. Default: `bun --version` exits 0. */
  bunAvailable?: () => boolean;
}

/**
 * Why the command should run under Bun, or null to stay where it is: it runs under Node, the
 * app's config declares doctor plugins, the app is a Bun workspace, and `bun` is on the PATH. A
 * config the doctor can't read stays, so the command reports it.
 */
export function bunHandoffReason(input: BunHandoffInput): string | null {
  if (underBun(input.versions)) return null;
  let configDir: string;
  try {
    const loaded = loadConfig(input.root, input.configPath);
    if (!loaded.config.plugins?.length) return null;
    configDir = loaded.dir;
  } catch {
    return null;
  }
  const lockfile = bunLockfile(configDir);
  if (!lockfile) return null;
  if (!(input.bunAvailable ?? bunOnPath)()) return null;
  return `this app runs on Bun (${lockfile}), so its doctor.plugins run under Bun`;
}

function bunOnPath(): boolean {
  return spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
}

/**
 * Runs this CLI again under Bun with the same arguments, the terminal and signals passed
 * through. Resolves with its exit code (128 + the signal's number when a signal ended it).
 */
export function runUnderBun(cli: string, args: readonly string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("bun", ["--bun", cli, ...args], { stdio: "inherit" });
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    for (const s of signals) process.on(s, forward);
    const done = (code: number) => {
      for (const s of signals) process.off(s, forward);
      resolve(code);
    };
    child.on("error", (err) => {
      console.error(`✗ could not start bun: ${err.message}`);
      done(1);
    });
    child.on("exit", (code, signal) => done(code ?? 128 + (signal ? constants.signals[signal] : 0)));
  });
}
