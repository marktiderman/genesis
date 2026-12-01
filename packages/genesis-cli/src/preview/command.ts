/**
 * `genesis preview` and `genesis dev` (docs/LOCAL-PREVIEWS.md).
 *
 * - `genesis preview router` runs the router in the foreground. Every other command starts it in
 *   the background when it isn't running, so `genesis preview up 12` (or `genesis dev`, and then
 *   opening http://pr-12.localhost:3999) is all it takes.
 * - `genesis preview list | up <n> | refresh <n> | stop <n> | prune` talk to it over its API, with
 *   the token it leaves in the state folder.
 * - `genesis dev` brings up the app's declared local stack (`preview.stack.up`), then runs this
 *   checkout's dev server in the foreground with the same explicit environment, served by the same
 *   router at `<name>.localhost`.
 * - `genesis preview init` writes the block with what it found, for an app that wants to edit it.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { findLockfile } from "../blocks/pm.js";
import { readGenesisConfig } from "../doctor/config.js";
import { checkPreview, hostFor, previewEnv, resolvePreview, secretFor, type GenesisPreview, type PreviewFacts, type ResolvedPreview } from "./config.js";
import { readRouterHandle, startRouter, type RouterHandle } from "./router.js";
import { PreviewSupervisor, freePort, pidAlive, stateDirFor, type PreviewRecord } from "./supervisor.js";

export interface PreviewCommandOptions {
  /** The app's folder. */
  dir: string;
  /** A JSON file holding the block (at its top level or under `preview`) instead of genesis.config.json's. */
  config?: string;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

interface Loaded {
  config: ResolvedPreview;
  stateDir: string;
}

function git(args: string[]): string | undefined {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

/** The block: from `--config`, else genesis.config.json's `preview`, else none (every default). */
export function readPreviewBlock(appRoot: string, configPath?: string): GenesisPreview | undefined {
  if (!configPath) return readGenesisConfig(appRoot)?.preview;
  const file = path.resolve(appRoot, configPath);
  if (!existsSync(file)) throw new Error(`Config file not found: ${configPath}`);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  const block = (json as { preview?: unknown } | null)?.preview ?? json;
  return checkPreview(block, (msg) => {
    throw new Error(`${file}: preview.${msg}`);
  });
}

/** What resolvePreview needs, read from the app's folder, its git repository and its lockfile. */
export function gatherFacts(appRoot: string, remote = "origin"): PreviewFacts {
  const top = git(["-C", appRoot, "rev-parse", "--show-toplevel"]);
  if (!top) throw new Error(`${appRoot} isn't in a git repository; genesis preview builds pull requests from git`);
  const repoRoot = realpathSync(top);
  const app = realpathSync(appRoot);
  const rel = (p: string) => path.relative(repoRoot, p).split(path.sep).join("/");
  const pkgFile = path.join(app, "package.json");
  const pkg = existsSync(pkgFile) ? (JSON.parse(readFileSync(pkgFile, "utf8")) as { name?: string; scripts?: Record<string, string> }) : {};
  const lock = findLockfile(app);
  const lockDir = lock ? rel(realpathSync(lock.dir)) : null;
  const remoteUrl = git(["-C", repoRoot, "remote", "get-url", remote]);
  return {
    repoRoot,
    appDir: rel(app),
    ...(pkg.name ? { packageName: pkg.name } : {}),
    hasDevScript: typeof pkg.scripts?.dev === "string",
    // A lockfile above the repository (a parent folder's) isn't the app's: install at the app.
    lockfile: lock && lockDir !== null && !lockDir.startsWith("..") ? { pm: lock.pm, dir: lockDir } : null,
    ...(remoteUrl ? { remoteUrl } : {}),
  };
}

export function loadPreview(options: Pick<PreviewCommandOptions, "dir" | "config">): Loaded {
  const appRoot = path.resolve(options.dir);
  const block = readPreviewBlock(appRoot, options.config);
  const config = resolvePreview(block, gatherFacts(appRoot, block?.remote));
  return { config, stateDir: stateDirFor(config.repoRoot) };
}

/** The running router, started in the background when there is none. */
export async function ensureRouter(loaded: Loaded, options: Pick<PreviewCommandOptions, "dir" | "config">, log: (line: string) => void): Promise<RouterHandle> {
  const running = readRouterHandle(loaded.stateDir);
  if (running) {
    if (running.port !== loaded.config.port) log(`! The router for this repository is running on port ${running.port}, not ${loaded.config.port}; using it.`);
    return running;
  }
  mkdirSync(path.join(loaded.stateDir, "logs"), { recursive: true });
  const logFile = path.join(loaded.stateDir, "logs", "router.log");
  const fd = openSync(logFile, "a");
  // Started the way this CLI was: the same node, the same entry.
  const args = [process.argv[1]!, "preview", "router", "--dir", path.resolve(options.dir), ...(options.config ? ["--config", path.resolve(options.dir, options.config)] : [])];
  const child = spawn(process.execPath, args, { detached: true, stdio: ["ignore", fd, fd], env: process.env });
  child.unref();
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const handle = readRouterHandle(loaded.stateDir);
    if (handle) {
      log(`✔ Started the preview router on http://localhost:${handle.port}/ (log: ${logFile})`);
      return handle;
    }
    if (child.exitCode !== null || !pidAlive(child.pid)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const tail = existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n").slice(-8).join("\n") : "";
  throw new Error(`The preview router didn't start. Its log (${logFile}):\n${tail}`);
}

async function call<T>(handle: RouterHandle, route: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${handle.port}${route}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${handle.token}`, accept: "application/json", ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch (err) {
    throw new Error(`The preview router on port ${handle.port} didn't answer: ${(err as Error).message}`);
  }
  const body = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || body.ok === false) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  return body;
}

type Listed = PreviewRecord & { url: string };

function row(p: Listed): string {
  return [p.kind === "pr" ? `#${p.key}` : p.key, p.status.padEnd(10), (p.sha ?? "").slice(0, 10).padEnd(10), p.url, p.port ? `:${p.port}` : "", p.title ?? "", p.error ?? ""].join("  ").trimEnd();
}

export type PreviewAction = "list" | "up" | "refresh" | "stop" | "prune";

/** `genesis preview list | up | refresh | stop | prune`. Returns the exit code. */
export async function runPreviewAction(action: PreviewAction, key: string | undefined, options: PreviewCommandOptions): Promise<number> {
  const out = options.out ?? ((l) => console.log(l));
  const err = options.err ?? ((l) => console.error(l));
  const loaded = loadPreview(options);
  const id = key?.replace(/^#/, "");
  if (action === "list") {
    const handle = readRouterHandle(loaded.stateDir);
    // With no router running, the saved state, read as it is.
    const list = handle ? await call<Listed[]>(handle, "/api/list") : new PreviewSupervisor(loaded.config, loaded.stateDir).all().map((p) => ({ ...p, url: `http://${p.host}:${loaded.config.port}` }));
    if (!handle) out("The preview router isn't running (genesis preview router runs it; genesis preview up and genesis dev start it).");
    if (!list.length) out("No previews.");
    for (const p of list) out(row(p));
    return 0;
  }
  const handle = await ensureRouter(loaded, options, out);
  if (action === "prune") {
    const r = await call<{ pruned: string[] }>(handle, "/api/prune", { method: "POST" });
    out(r.pruned.length ? r.pruned.join("\n") : "Nothing to remove.");
    return 0;
  }
  if (action === "stop") {
    await call(handle, `/api/stop/${encodeURIComponent(id!)}`, { method: "POST" });
    out(`✔ Stopped ${id}.`);
    return 0;
  }
  await call(handle, `/api/${action}/${encodeURIComponent(id!)}`, { method: "POST" });
  let last = "";
  for (;;) {
    const p = (await call<Listed[]>(handle, "/api/list")).find((x) => x.key === id);
    const line = p ? `${p.status}: ${p.error ?? p.stage ?? ""}` : "waiting";
    if (line !== last) out(line);
    last = line;
    if (p?.status === "ready") {
      out(`✔ ${p.url}`);
      return 0;
    }
    if (p?.status === "failed") {
      err(`✗ The preview failed. Its log: ${path.join(loaded.stateDir, "logs", `${id}.log`)}`);
      return 1;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** `genesis preview router`: the router in the foreground until Ctrl-C. */
export async function runPreviewRouter(options: PreviewCommandOptions): Promise<number> {
  const out = options.out ?? ((l) => console.log(l));
  const loaded = loadPreview(options);
  if (readRouterHandle(loaded.stateDir)) {
    (options.err ?? ((l) => console.error(l)))(`✗ A preview router for ${loaded.config.repoRoot} is already running (${path.join(loaded.stateDir, "router.json")}).`);
    return 1;
  }
  const c = loaded.config;
  const router = await startRouter({ supervisor: new PreviewSupervisor(c, loaded.stateDir), log: out });
  const branches = Object.keys(c.branches).map((b) => `http://${hostFor("branch", b)}:${router.port}`);
  out(`Genesis preview router on http://localhost:${router.port}/`);
  out(`  Pull requests: http://pr-<number>.localhost:${router.port}${branches.length ? `  Branches: ${branches.join(", ")}` : ""}`);
  out(`  genesis dev serves a checkout at http://${hostFor("local", c.name)}:${router.port}`);
  out(`  State and logs: ${loaded.stateDir}. Ctrl-C stops the router and its previews.`);
  const stop = () => void router.close();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  await router.closed;
  out("The preview router stopped.");
  return 0;
}

/** `genesis dev`: the stack, then this checkout's dev server behind the router at `<name>.localhost`. */
export async function runDev(options: PreviewCommandOptions & { stack?: boolean }): Promise<number> {
  const out = options.out ?? ((l) => console.log(l));
  const err = options.err ?? ((l) => console.error(l));
  const loaded = loadPreview(options);
  const c = loaded.config;
  if (options.stack !== false && c.stack.up) {
    out(`→ ${c.stack.up.join(" ")}  (preview.stack.up, in ${c.repoRoot})`);
    const r = spawnSync(c.stack.up[0]!, c.stack.up.slice(1), { cwd: c.repoRoot, stdio: "inherit", env: process.env });
    if (r.error || r.status !== 0) {
      err(`✗ ${c.stack.up.join(" ")} ${r.error ? `couldn't run: ${r.error.message}` : `exited ${r.status ?? r.signal}`}.`);
      return 1;
    }
  }
  for (const s of c.stack.services) {
    try {
      const r = await fetch(s.url, { signal: AbortSignal.timeout(3000) });
      await r.body?.cancel();
      out(`${r.status < 500 ? "✔" : "!"} ${s.name} ${r.status}  (${s.url})`);
    } catch {
      out(`! ${s.name} is down (${s.url})${c.stack.up ? "" : "; preview.stack.up can start it"}`);
    }
  }
  const handle = await ensureRouter(loaded, options, out);
  const routed = { ...c, port: handle.port };
  const port = await freePort(routed, c.name);
  const host = hostFor("local", c.name);
  const env = previewEnv(routed, { kind: "local", key: c.name, host, port, secret: secretFor(c.repoRoot, c.name) }, process.env);
  const appDir = path.join(c.repoRoot, c.dir);
  out(`→ ${c.dev.join(" ")} on :${port}  (in ${appDir}, with preview.env and nothing else from this shell)`);
  const child = spawn(c.dev[0]!, c.dev.slice(1), { cwd: appDir, env, stdio: "inherit" });
  const started = await new Promise<boolean>((resolve) => {
    child.once("spawn", () => resolve(true));
    child.once("error", (e) => {
      err(`✗ Couldn't start ${c.dev[0]}: ${e.message}`);
      resolve(false);
    });
  });
  if (!started) return 1;
  // Ctrl-C reaches the dev server (its process group is this one); wait for it to exit.
  const ignore = () => {};
  process.on("SIGINT", ignore);
  process.on("SIGTERM", ignore);
  const exited = new Promise<number>((resolve) => child.once("exit", (code, signal) => resolve(code ?? (signal ? 0 : 1))));
  try {
    const branch = git(["-C", c.repoRoot, "branch", "--show-current"]);
    const sha = git(["-C", c.repoRoot, "rev-parse", "HEAD"]);
    const r = await call<{ url: string }>(handle, "/api/register", { method: "POST", body: { key: c.name, port, pid: child.pid, worktree: c.repoRoot, ...(branch ? { branch } : {}), ...(sha ? { sha } : {}) } });
    out(`✔ This checkout: ${r.url}  (and http://localhost:${port} directly)`);
  } catch (e) {
    err(`! The router didn't take this checkout (${(e as Error).message}); it is still at http://localhost:${port}`);
  }
  const code = await exited;
  process.off("SIGINT", ignore);
  process.off("SIGTERM", ignore);
  await call(handle, `/api/stop/${encodeURIComponent(c.name)}`, { method: "POST" }).catch(() => {});
  return code;
}

/** `genesis preview init`: the block genesis.config.json gets, with each value found for the app written out. */
export function planPreviewInit(config: ResolvedPreview): GenesisPreview & { $comment: string } {
  return {
    $comment: "genesis preview and genesis dev (docs/LOCAL-PREVIEWS.md). Every key is optional; these are the values found for this app. env is the dev server's whole environment besides PATH, HOME and its port.",
    name: config.name,
    dev: config.dev,
    install: config.install,
    readyPath: config.readyPath,
    port: config.port,
    branches: config.branches,
    env: config.env,
    localOnly: config.localOnly,
    stack: { ...(config.stack.up ? { up: config.stack.up } : {}), services: config.stack.services },
  };
}

export async function runPreviewInit(options: PreviewCommandOptions & { force?: boolean }): Promise<number> {
  const out = options.out ?? ((l) => console.log(l));
  // init writes genesis.config.json's block; it never reads or writes another file.
  if (options.config) throw new Error(`genesis preview init writes genesis.config.json and doesn't take --config (got ${options.config}); copy the block it writes into that file yourself`);
  const appRoot = path.resolve(options.dir);
  const existing = readGenesisConfig(appRoot);
  if (existing?.preview && !options.force) {
    (options.err ?? ((l) => console.error(l)))("✗ genesis.config.json already has a preview block; pass --force to write it again with the values found.");
    return 1;
  }
  const config = resolvePreview(existing?.preview, gatherFacts(appRoot, existing?.preview?.remote));
  writeFileSync(path.join(appRoot, "genesis.config.json"), `${JSON.stringify({ ...(existing?.raw ?? {}), preview: planPreviewInit(config) }, null, 2)}\n`);
  out(`✔ genesis.config.json (preview): ${config.dev.join(" ")} at http://${hostFor("local", config.name)}:${config.port}`);
  out("→ Add what the dev server needs to preview.env (it inherits nothing else from the shell), and the local stack to preview.stack.");
  out("→ genesis dev runs this checkout; genesis preview up <number> runs a pull request.");
  return 0;
}
