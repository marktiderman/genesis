/**
 * Runs previews: each one a git worktree at a pull request's head (or a branch), installed and
 * started with an explicit environment, on its own port. `genesis dev`'s checkout is registered
 * here too, so one router serves both. State and logs live in the repository's git folder
 * (`<git common dir>/genesis-preview/`), shared by every worktree of the repository and never
 * committed.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import * as net from "node:net";
import * as path from "node:path";
import { WORKTREE_PREFIX, hostFor, inheritedEnv, portCandidates, previewEnv, redactEnv, refFor, secretFor, worktreeName, type PreviewKind, type ResolvedPreview } from "./config.js";

export type PreviewStatus = "stopped" | "fetching" | "installing" | "starting" | "ready" | "failed";

export interface PreviewRecord {
  /** `12` for a pull request, a branch label, or the app's name for `genesis dev`. */
  key: string;
  kind: PreviewKind;
  host: string;
  /** The worktree (or, for `genesis dev`, the checkout) it runs from. */
  worktree: string;
  /** Only worktrees this tool created are ever moved or removed. */
  createdByTool: boolean;
  status: PreviewStatus;
  stage?: string;
  error?: string;
  port?: number;
  pid?: number;
  sha?: string;
  /** The head last seen on the remote; the router's page flags a preview behind it. */
  remoteSha?: string;
  title?: string;
  branch?: string;
  lockHash?: string;
  startedAt?: number;
  lastRequest?: number;
}

/** `<git common dir>/genesis-preview` for the repository at `repoRoot`. */
export function stateDirFor(repoRoot: string): string {
  const r = spawnSync("git", ["-C", repoRoot, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`preview: ${repoRoot} isn't in a git repository (${(r.stderr || "").trim()})`);
  return path.join(r.stdout.trim(), "genesis-preview");
}

export function pidAlive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A fetch or worktree command's limit: long enough for a large repository's first fetch. */
const GIT_TIMEOUT_MS = 10 * 60_000;
/** A query's limit (`gh pr view`, `git ls-remote`): it reads one small answer. */
const QUERY_TIMEOUT_MS = 60_000;
/**
 * git runs in its own process group, away from the terminal, so it must never wait on a credential
 * prompt: it fails instead (as `genesis upgrade`'s git does).
 */
const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };

export interface RunResult {
  status: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  error?: Error;
  timedOut: boolean;
}

/** How to stop each command {@link runAsync} has running, in this process: see {@link killRunningCommands}. */
const running = new Set<(closing: boolean) => void>();

/**
 * Stop every command {@link runAsync} has running in this process (every supervisor's), with what
 * it started: SIGTERM to its process group, SIGKILL 5 s later if the group is still there, and its
 * result settles once it has exited. Each runs in its own process group, out of reach of the
 * terminal's Ctrl+C, so the router stops them itself when it closes, and this process stays up
 * until each group is gone or has had its SIGKILL.
 */
export function killRunningCommands(): void {
  for (const stop of [...running]) stop(true);
}

/** How many commands {@link runAsync} still has registered for {@link killRunningCommands} (for tests). */
export function runningCommandCount(): number {
  return running.size;
}

/**
 * Run a command without blocking the event loop, so the router keeps serving every other preview
 * (HTTP, WebSockets, control requests) while a fetch, `gh` or `ls-remote` waits on the network.
 * Past `timeoutMs` its whole process group is killed (git's `git-remote-https` with it) and the
 * result, which says `timedOut`, comes once the command has exited, even while something it started
 * still holds its output open.
 *
 * A command that exits 0 but leaves something it started holding its output (a daemon it spawned)
 * reports `timedOut` with status 0 once the limit passes: its result waits for the output to close,
 * and only the time limit ends that wait. `env` is added to this process's environment.
 */
export function runAsync(cmd: string, args: string[], options: { timeoutMs: number; cwd?: string; maxBuffer?: number; env?: Record<string, string> }): Promise<RunResult> {
  const max = options.maxBuffer ?? 64 * 1024 * 1024;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let error: Error | undefined;
    let exited: { status: number | null; signal: NodeJS.Signals | null } | undefined;
    let settled = false;
    /** Set once it is being stopped (its time limit, or the router closing): it settles on exit. */
    let stopping = false;
    let killTimer: NodeJS.Timeout | undefined;
    /** Set once the router is closing: the SIGKILL check then keeps this process up until it's done. */
    let closingNow = false;
    // Its own process group (detached), so the time limit reaches what it starts, too.
    const group = process.platform !== "win32";
    const child = spawn(cmd, args, { cwd: options.cwd, env: options.env ? { ...process.env, ...options.env } : process.env, stdio: ["ignore", "pipe", "pipe"], detached: group });
    const kill = (signal: NodeJS.Signals): void => {
      try {
        if (group && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // Already gone.
      }
    };
    const settle = (status: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Once stopped, it stays registered until its group is gone or has had SIGKILL (see stop).
      if (!stopping) running.delete(stop);
      resolve({ status: error ? null : status, signal, stdout, stderr, ...(error ? { error } : {}), timedOut });
    };
    /** Being stopped with the command gone: settle without waiting for its output to close. */
    const abandon = (): void => {
      if (!exited) return;
      child.stdout.destroy();
      child.stderr.destroy();
      settle(exited.status, exited.signal);
    };
    /** Whether its process group (or, without groups, the command) is still there. */
    const alive = (): boolean => {
      if (!group || !child.pid) return child.exitCode === null && child.signalCode === null;
      try {
        process.kill(-child.pid, 0);
        return true;
      } catch (err) {
        return (err as NodeJS.ErrnoException).code === "EPERM";
      }
    };
    /**
     * SIGTERM to the group now, then SIGKILL 5 s later for a helper that ignores SIGTERM, checked
     * every 250 ms and dropped once the group is gone, so a group id reused later is never hit.
     * It stays in `running` until then, even after its result settles, so the router closing during
     * those 5 s still reaches it. When the router is closing (`closing`, now or on a later call) the
     * check keeps this process up until it's done.
     */
    function stop(closing: boolean): void {
      if (closing && !closingNow) {
        closingNow = true;
        killTimer?.ref();
      }
      if (stopping) return;
      stopping = true;
      kill("SIGTERM");
      const deadline = Date.now() + 5000;
      const done = (): void => {
        running.delete(stop);
      };
      const check = (): void => {
        if (!alive()) return done();
        if (Date.now() >= deadline) {
          kill("SIGKILL");
          return done();
        }
        killTimer = setTimeout(check, 250);
        if (!closingNow) killTimer.unref();
      };
      check();
      abandon();
    }
    running.add(stop);
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      if (stdout.length < max) stdout += d;
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => {
      if (stderr.length < max) stderr += d;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      stop(false);
    }, options.timeoutMs);
    child.once("error", (err) => {
      error = err;
    });
    child.once("exit", (status, signal) => {
      exited = { status, signal };
      if (stopping) abandon();
    });
    child.once("close", (status, signal) => {
      // Its output closed on its own, not stopped: nothing is left to SIGKILL. (Once stopped, the
      // check above ends by itself when the group is gone.)
      if (!stopping) clearTimeout(killTimer);
      settle(status, signal);
    });
  });
}

/** A preview's port: its first candidate that isn't the router's, taken by another preview, or listening. */
export async function freePort(config: Pick<ResolvedPreview, "port" | "portBase" | "portSpan">, key: string, taken: ReadonlySet<number> = new Set()): Promise<number> {
  for (const port of portCandidates(key, config.portBase, config.portSpan)) {
    if (port === config.port || taken.has(port)) continue;
    if (!(await portInUse(port))) return port;
  }
  throw new Error(`no free port from ${config.portBase} to ${config.portBase + config.portSpan - 1}`);
}

/** Prune touches a worktree only when this tool made it and it is a `genesis-preview-*` folder directly in worktreeDir. */
export function isPrunable(p: Pick<PreviewRecord, "createdByTool" | "worktree" | "kind">, worktreeHome: string): boolean {
  return p.kind !== "local" && p.createdByTool && path.basename(p.worktree).startsWith(WORKTREE_PREFIX) && path.dirname(path.resolve(p.worktree)) === path.resolve(worktreeHome);
}

export class PreviewSupervisor {
  readonly logDir: string;
  private readonly stateFile: string;
  private state: Record<string, PreviewRecord>;
  private readonly inflight = new Map<string, Promise<void>>();
  /** Keys whose worktree prune is removing, settled when it's done. */
  private readonly pruning = new Map<string, Promise<void>>();

  constructor(
    readonly config: ResolvedPreview,
    readonly stateDir: string,
    private readonly inherited: Record<string, string | undefined> = process.env,
  ) {
    this.logDir = path.join(stateDir, "logs");
    mkdirSync(this.logDir, { recursive: true });
    this.stateFile = path.join(stateDir, "state.json");
    this.state = existsSync(this.stateFile) ? (JSON.parse(readFileSync(this.stateFile, "utf8")) as Record<string, PreviewRecord>) : {};
  }

  save(): void {
    // Write, then rename, so a reader never sees half a file.
    const tmp = `${this.stateFile}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.state, null, 2)}\n`);
    renameSync(tmp, this.stateFile);
  }

  all(): PreviewRecord[] {
    return Object.values(this.state).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  }

  get(key: string): PreviewRecord | undefined {
    return Object.hasOwn(this.state, key) ? this.state[key] : undefined;
  }

  locals(): string[] {
    return this.all().filter((p) => p.kind === "local").map((p) => p.key);
  }

  urlFor(p: Pick<PreviewRecord, "host">): string {
    return `http://${p.host}:${this.config.port}`;
  }

  logFile(key: string): string {
    return path.join(this.logDir, `${key.replace(/[^\w-]/g, "_")}.log`);
  }

  log(key: string, line: string): void {
    appendFileSync(this.logFile(key), `[${new Date().toISOString()}] ${line}\n`);
  }

  tail(key: string, lines = 40): string {
    const file = this.logFile(key);
    if (!existsSync(file)) return "";
    return readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
  }

  /** A stopped record for a pull request number or a branch label, neither kept nor saved. */
  draft(key: string): PreviewRecord {
    let kind: "pr" | "branch";
    if (/^\d{1,9}$/.test(key)) kind = "pr";
    else if (Object.hasOwn(this.config.branches, key)) kind = "branch";
    else throw new Error(`no preview "${key}": give a pull request number or a branch preview (${Object.keys(this.config.branches).join(", ") || "none configured"})`);
    return { key, kind, host: hostFor(kind, key), worktree: path.join(this.config.repoRoot, this.config.worktreeDir, worktreeName(kind, key)), createdByTool: false, status: "stopped" };
  }

  /** The record for a pull request number or a branch label, made (and saved) on first use. */
  ensure(key: string): PreviewRecord {
    const existing = this.get(key);
    if (existing) return existing;
    const record = this.draft(key);
    this.state[key] = record;
    this.save();
    return record;
  }

  /** Fetch, check out, install, start. Concurrent callers share one run. */
  up(key: string, options: { refresh?: boolean } = {}): Promise<void> {
    // A prune removing this key's worktree finishes first; the preview then starts from a fresh record.
    const pruning = this.pruning.get(key);
    if (pruning) return pruning.then(() => this.up(key, options));
    const p = this.ensure(key);
    if (p.kind === "local") return Promise.reject(new Error(`${key} is served by genesis dev in its own checkout; run it there`));
    if (!options.refresh && p.status === "ready" && pidAlive(p.pid)) return Promise.resolve();
    const running = this.inflight.get(key);
    if (running) return running;
    const job = this.build(p, options.refresh === true).finally(() => this.inflight.delete(key));
    this.inflight.set(key, job);
    return job;
  }

  /** Throw once {@link stopAll} has run, so nothing new starts while the router closes. */
  private halt(text: string): void {
    if (this.stopping) throw new Error(`stopped before ${text}: ${this.stopping}`);
  }

  private stage(p: PreviewRecord, status: PreviewStatus, text: string): void {
    this.halt(text);
    p.status = status;
    p.stage = text;
    delete p.error;
    this.save();
    this.log(p.key, `== ${text}`);
  }

  private async git(key: string, args: string[]): Promise<string> {
    this.halt(`git ${args[2] ?? args[0]}`);
    this.log(key, `$ git ${args.join(" ")}`);
    const r = await runAsync("git", args, { timeoutMs: GIT_TIMEOUT_MS, env: GIT_ENV });
    if (r.stdout) appendFileSync(this.logFile(key), r.stdout);
    if (r.stderr) appendFileSync(this.logFile(key), r.stderr);
    if (r.timedOut) throw new Error(`git ${args[2] ?? args[0]} took longer than ${GIT_TIMEOUT_MS / 1000}s; see the log`);
    if (r.status !== 0) throw new Error(`git ${args[2] ?? args[0]} exited ${r.status ?? r.signal}; see the log`);
    return r.stdout.trim();
  }

  private async exec(key: string, argv: string[], cwd: string, env: Record<string, string>): Promise<void> {
    this.log(key, `$ ${argv.join(" ")}  (in ${cwd})`);
    const fd = openSync(this.logFile(key), "a");
    try {
      const child = spawn(argv[0]!, argv.slice(1), { cwd, env, stdio: ["ignore", fd, fd] });
      const code = await new Promise<number>((resolve) => {
        child.once("error", (err) => {
          appendFileSync(this.logFile(key), `${err.message}\n`);
          resolve(127);
        });
        child.once("exit", (c) => resolve(c ?? 1));
      });
      if (code !== 0) throw new Error(`${argv.join(" ")} exited ${code}; see the log`);
    } finally {
      closeSync(fd);
    }
  }

  private lockHash(worktree: string): string {
    const h = createHash("sha256");
    for (const name of ["pnpm-lock.yaml", "bun.lock", "bun.lockb", "yarn.lock", "package-lock.json"]) {
      const file = path.join(worktree, this.config.installDir, name);
      if (existsSync(file)) h.update(name).update(readFileSync(file));
    }
    return h.digest("hex");
  }

  private pickPort(key: string): Promise<number> {
    const taken = new Set(this.all().filter((p) => p.key !== key && p.port && pidAlive(p.pid)).map((p) => p.port!));
    return freePort(this.config, key, taken);
  }

  private async title(p: PreviewRecord): Promise<void> {
    if (p.kind !== "pr") {
      p.title ??= `branch ${this.config.branches[p.key]}`;
      p.branch = this.config.branches[p.key];
      return;
    }
    if (!this.config.github) {
      p.title ??= `PR #${p.key}`;
      return;
    }
    this.halt("gh pr view");
    const r = await runAsync("gh", ["pr", "view", p.key, "--repo", this.config.github, "--json", "title,headRefName"], { timeoutMs: QUERY_TIMEOUT_MS });
    if (r.status === 0) {
      const j = JSON.parse(r.stdout) as { title: string; headRefName: string };
      p.title = j.title;
      p.branch = j.headRefName;
    } else {
      p.title ??= "UNKNOWN (gh pr view failed)";
      this.log(p.key, `gh pr view failed: ${(r.timedOut ? `no answer in ${QUERY_TIMEOUT_MS / 1000}s` : r.stderr || r.error?.message || "").trim()}`);
    }
  }

  /** The remote's head for a preview, or undefined when it can't be read. */
  async remoteSha(p: PreviewRecord): Promise<string | undefined> {
    if (p.kind === "local") return undefined;
    const r = await runAsync("git", ["-C", this.config.repoRoot, "ls-remote", this.config.remote, refFor(p.kind, p.key, this.config.branches)], { timeoutMs: QUERY_TIMEOUT_MS, env: GIT_ENV });
    return r.status === 0 ? r.stdout.split(/\s/)[0] || undefined : undefined;
  }

  private async build(p: PreviewRecord, refresh: boolean): Promise<void> {
    const cfg = this.config;
    const root = cfg.repoRoot;
    try {
      if (refresh) this.stopProcess(p, "refresh");
      const ref = refFor(p.kind as "pr" | "branch", p.key, cfg.branches);
      const local = `refs/genesis-preview/${p.key}`;
      this.stage(p, "fetching", `fetching ${ref}`);
      await this.git(p.key, ["-C", root, "fetch", "--no-tags", cfg.remote, `+${ref}:${local}`]);
      const sha = await this.git(p.key, ["-C", root, "rev-parse", local]);
      await this.title(p);
      if (!existsSync(p.worktree)) {
        this.stage(p, "fetching", `creating the worktree ${p.worktree} at ${sha.slice(0, 10)}`);
        await this.git(p.key, ["-C", root, "worktree", "add", "--detach", p.worktree, sha]);
        p.createdByTool = true;
      } else {
        if (!p.createdByTool) throw new Error(`${p.worktree} exists and wasn't made by genesis preview; it is left alone (move it, or set preview.worktreeDir)`);
        if (p.sha !== sha) {
          this.stage(p, "fetching", `moving the worktree to ${sha.slice(0, 10)}`);
          await this.git(p.key, ["-C", p.worktree, "checkout", "--force", "--detach", sha]);
        }
      }
      p.sha = sha;
      p.remoteSha = sha;
      this.save();

      const hash = this.lockHash(p.worktree);
      if (hash !== p.lockHash || !existsSync(path.join(p.worktree, cfg.installDir, "node_modules"))) {
        this.stage(p, "installing", cfg.install.join(" "));
        const started = Date.now();
        await this.exec(p.key, cfg.install, path.join(p.worktree, cfg.installDir), inheritedEnv(this.inherited));
        this.log(p.key, `install took ${Math.round((Date.now() - started) / 1000)}s`);
        p.lockHash = this.lockHash(p.worktree);
        this.save();
      }

      const port = await this.pickPort(p.key);
      const env = previewEnv(cfg, { kind: p.kind, key: p.key, host: p.host, port, secret: secretFor(root, p.key) }, this.inherited);
      const appDir = path.join(p.worktree, cfg.dir);
      this.stage(p, "starting", `${cfg.dev.join(" ")} on :${port}`);
      this.log(p.key, `$ ${redactEnv(env)} ${cfg.dev.join(" ")}  (in ${appDir}; nothing else inherited)`);
      const fd = openSync(this.logFile(p.key), "a");
      // Its own process group (detached), so stopping it stops what it started.
      const child = spawn(cfg.dev[0]!, cfg.dev.slice(1), { cwd: appDir, env, stdio: ["ignore", fd, fd], detached: true });
      closeSync(fd);
      child.once("error", (err) => this.log(p.key, `couldn't start ${cfg.dev[0]}: ${err.message}`));
      child.unref();
      p.pid = child.pid;
      p.port = port;
      p.startedAt = Date.now();
      p.lastRequest = Date.now();
      this.save();
      child.once("exit", (code, signal) => {
        this.log(p.key, `the dev server exited (${code ?? signal})`);
        if (p.pid !== child.pid) return;
        delete p.pid;
        if (p.status !== "stopped") {
          p.status = "failed";
          p.error = `the dev server exited (${code ?? signal}); see the log`;
        }
        this.save();
      });

      this.stage(p, "starting", `waiting for GET ${cfg.readyPath} on :${port} (the first compile is slow)`);
      await this.waitReady(p, port);
    } catch (err) {
      if (this.stopping) {
        // The router closing stopped it: it didn't fail.
        p.status = "stopped";
        p.stage = this.stopping;
        delete p.error;
        this.save();
        this.log(p.key, `STOPPED: ${(err as Error).message}`);
        throw err;
      }
      p.status = "failed";
      p.error = (err as Error).message;
      this.save();
      this.log(p.key, `FAILED: ${p.error}`);
      throw err;
    }
  }

  private async waitReady(p: PreviewRecord, port: number): Promise<void> {
    const deadline = Date.now() + this.config.readyTimeoutSeconds * 1000;
    while (Date.now() < deadline) {
      if (!pidAlive(p.pid)) throw new Error("the dev server exited while starting; see the log");
      try {
        const r = await fetch(`http://127.0.0.1:${port}${this.config.readyPath}`, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
        await r.body?.cancel();
        if (r.status < 500) {
          this.stage(p, "ready", `ready (GET ${this.config.readyPath} → ${r.status})`);
          return;
        }
        this.log(p.key, `not ready: GET ${this.config.readyPath} → ${r.status}`);
      } catch {
        // Not listening yet.
      }
      await sleep(1500);
    }
    throw new Error(`not ready after ${this.config.readyTimeoutSeconds}s`);
  }

  /** `genesis dev`'s checkout: a dev server it started itself, served at the app's name. */
  register(entry: { key: string; port: number; pid: number; worktree: string; branch?: string; sha?: string }): PreviewRecord {
    if (typeof entry?.key !== "string" || !Number.isInteger(entry.port) || !Number.isInteger(entry.pid) || typeof entry.worktree !== "string") throw new Error("register takes { key, port, pid, worktree }");
    if (Object.hasOwn(this.config.branches, entry.key) || /^pr-\d+$/.test(entry.key)) throw new Error(`"${entry.key}" names a branch or pull request preview`);
    const existing = this.get(entry.key);
    if (existing && existing.kind !== "local") throw new Error(`"${entry.key}" is a ${existing.kind} preview's name`);
    if (existing && existing.pid !== entry.pid && pidAlive(existing.pid)) throw new Error(`${entry.key} is already served by genesis dev (pid ${existing.pid}) from ${existing.worktree}`);
    const record: PreviewRecord = {
      key: entry.key,
      kind: "local",
      host: hostFor("local", entry.key),
      worktree: entry.worktree,
      createdByTool: false,
      status: "ready",
      stage: "genesis dev",
      port: entry.port,
      pid: entry.pid,
      title: "this checkout (genesis dev)",
      ...(entry.branch ? { branch: entry.branch } : {}),
      ...(entry.sha ? { sha: entry.sha } : {}),
      startedAt: Date.now(),
      lastRequest: Date.now(),
    };
    this.state[entry.key] = record;
    this.save();
    return record;
  }

  private stopProcess(p: PreviewRecord, why: string): void {
    if (p.pid && pidAlive(p.pid)) {
      this.log(p.key, `stopping pid ${p.pid} (${why})`);
      try {
        process.kill(-p.pid, "SIGTERM");
      } catch {
        try {
          process.kill(p.pid, "SIGTERM");
        } catch {
          // Already gone.
        }
      }
    }
    delete p.pid;
  }

  stop(key: string, why = "stopped"): void {
    const p = this.get(key);
    if (!p) throw new Error(`no preview "${key}"`);
    // genesis dev owns its own process: the router only forgets it.
    if (p.kind === "local") {
      delete this.state[key];
      this.save();
      return;
    }
    this.stopProcess(p, why);
    p.status = "stopped";
    p.stage = why;
    this.save();
  }

  /** Set by {@link stopAll}: why every build stops at its next step. */
  private stopping: string | undefined;

  /** Stop every preview and every build in progress (its git or gh, and its next step): the router is closing. */
  stopAll(why: string): void {
    this.stopping = why;
    killRunningCommands();
    for (const p of this.all()) if (p.kind !== "local" && pidAlive(p.pid)) this.stop(p.key, why);
  }

  /** Remove the worktrees of stopped previews: only ones this tool made, only `genesis-preview-*` in worktreeDir. */
  async prune(): Promise<string[]> {
    const done: string[] = [];
    const home = path.join(this.config.repoRoot, this.config.worktreeDir);
    for (const p of this.all()) {
      if (p.kind === "local" || (p.status !== "stopped" && p.status !== "failed") || pidAlive(p.pid)) continue;
      if (!isPrunable(p, home)) {
        done.push(`${p.key}: kept ${p.worktree} (not made by genesis preview)`);
        continue;
      }
      // Skip a key that is running, that another prune (the page and the CLI at once) is removing,
      // or whose record was replaced since this prune listed it.
      if (this.inflight.has(p.key) || this.pruning.has(p.key) || this.get(p.key) !== p) continue;
      // While its worktree and ref are removed, up() for this key waits (see up), so a preview
      // started mid-prune is never dropped from the state with its dev server still running.
      let release!: () => void;
      const mark = new Promise<void>((r) => (release = r));
      this.pruning.set(p.key, mark);
      try {
        if (existsSync(p.worktree)) await this.git(p.key, ["-C", this.config.repoRoot, "worktree", "remove", "--force", p.worktree]);
        await runAsync("git", ["-C", this.config.repoRoot, "update-ref", "-d", `refs/genesis-preview/${p.key}`], { timeoutMs: QUERY_TIMEOUT_MS, env: GIT_ENV });
        delete this.state[p.key];
        this.save();
        done.push(`${p.key}: removed ${p.worktree}`);
      } finally {
        if (this.pruning.get(p.key) === mark) this.pruning.delete(p.key);
        release();
      }
    }
    this.save();
    return done;
  }

  /** When the router starts: keep previews whose dev server still runs, mark the rest stopped, forget ended `genesis dev`s. */
  reconcile(): void {
    for (const p of this.all()) {
      if (pidAlive(p.pid)) continue;
      if (p.kind === "local") {
        delete this.state[p.key];
        continue;
      }
      if (p.status !== "stopped") {
        p.status = "stopped";
        p.stage = "the router restarted";
      }
      delete p.pid;
    }
    this.save();
  }
}
