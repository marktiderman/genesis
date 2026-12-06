/**
 * The registry runs itself: install, dev and build rebuild it, and nothing they do ever fails
 * because of it.
 *
 * - `runRegistryBuild` is the one call into the registry engine (`genesis registry build`). The
 *   Vite plugin (`genesisRegistry()`, vite.ts) and `genesis upgrade` call it; repoint it here if the
 *   engine's entry moves. It runs the CLI in a child process, so a hung collector is killed past
 *   the time budget and a crash can't take the dev server down. It never throws.
 * - `registryAutorunEdits` is what `genesis init` and `genesis upgrade` write into an app: a
 *   `postinstall` that builds it and always exits 0, the `.gitignore` line for an output outside
 *   `node_modules`, and `genesisRegistry()` beside `genesisDoctor()` in a Vite config that has it.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

/** Where the engine writes the registry unless `genesis.config.json` → `registry.out` says otherwise. */
export const REGISTRY_DEFAULT_OUT = "node_modules/.genesis/registry.json";
/** The engine's own time budget (`--budget`), in ms. */
export const REGISTRY_BUDGET_MS = 20_000;
/** The install hook. `|| true`: an install without the CLI (a production-only install) still succeeds. */
export const REGISTRY_POSTINSTALL = "genesis registry build || true";

/** The registry's output path, app-relative (POSIX), from `genesis.config.json` → `registry.out`. */
export function registryOut(root: string, configPath?: string): string {
  try {
    const file = path.resolve(root, configPath ?? "genesis.config.json");
    const out = (JSON.parse(readFileSync(file, "utf8")) as { registry?: { out?: unknown } }).registry?.out;
    if (typeof out === "string" && out.trim()) return path.relative(root, path.resolve(root, out)).split(path.sep).join("/");
  } catch {
    // No config, or one the doctor reports: the default.
  }
  return REGISTRY_DEFAULT_OUT;
}

export interface RegistryRunOptions {
  configPath?: string;
  /** The engine's time budget. The child is killed 5 s past it. */
  budgetMs?: number;
}

export interface RegistryRun {
  /** The engine ran and exited 0. False is never a failure of the caller: the last good registry stays. */
  ok: boolean;
  /** What the engine printed (its summary), or why it didn't run. */
  output: string;
}

const CLI = fileURLToPath(new URL("./cli.js", import.meta.url));

/** Build the registry: `genesis registry build`, in a child process with a hard time limit. Never throws. */
export function runRegistryBuild(root: string, options: RegistryRunOptions = {}): Promise<RegistryRun> {
  const budget = options.budgetMs ?? REGISTRY_BUDGET_MS;
  if (!existsSync(CLI)) return Promise.resolve({ ok: false, output: `the Genesis CLI isn't built (${CLI})` });
  const args = [CLI, "registry", "build", "-d", root, "--budget", String(budget), ...(options.configPath ? ["-c", options.configPath] : [])];
  return new Promise((resolve) => {
    let output = "";
    let done = false;
    const finish = (run: RegistryRun) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(run);
    };
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0" } });
    child.stdout.on("data", (b: Buffer) => (output += b.toString()));
    child.stderr.on("data", (b: Buffer) => (output += b.toString()));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({ ok: false, output: `stopped after ${budget + 5000} ms; the last registry stays` });
    }, budget + 5000);
    timer.unref?.();
    child.on("error", (err) => finish({ ok: false, output: err.message }));
    child.on("close", (code) => finish({ ok: code === 0, output: output.trim() }));
  });
}

const VITE_CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];
/** Every file `registryAutorunEdits` reads. */
export const REGISTRY_AUTORUN_READS = ["package.json", "genesis.config.json", ".gitignore", ...VITE_CONFIGS];

export interface AutorunEdit {
  path: string;
  content: string;
  why: string;
}

/**
 * The edits that make an app rebuild its registry by itself; empty when it already does. `read`
 * returns an app-relative file's text, or null. Nothing is created that isn't there: no
 * package.json, no .gitignore, no Vite config.
 */
export function registryAutorunEdits(read: (rel: string) => string | null): { edits: AutorunEdit[]; notes: string[] } {
  const edits: AutorunEdit[] = [];
  const notes: string[] = [];

  const pkgText = read("package.json");
  if (pkgText !== null) {
    try {
      const pkg = JSON.parse(pkgText) as { scripts?: Record<string, string> };
      const current = pkg.scripts?.postinstall;
      if (!current?.includes("genesis registry build")) {
        // Before the app's own step, whose exit status the script keeps.
        const postinstall = current ? `${REGISTRY_POSTINSTALL}; ${current}` : REGISTRY_POSTINSTALL;
        const scripts = pkg.scripts ? { ...pkg.scripts, postinstall } : { postinstall };
        const indent = /^\{\n([ \t]+)"/.exec(pkgText)?.[1] ?? "  ";
        edits.push({ path: "package.json", content: `${JSON.stringify({ ...pkg, scripts }, null, indent)}\n`, why: "postinstall builds the registry (genesis registry build), and never fails the install" });
      }
    } catch {
      notes.push("package.json can't be read: add the script \"postinstall\": \"genesis registry build || true\" by hand.");
    }
  }

  // The default output is under node_modules, which every app ignores already.
  let config: string | null = null;
  try {
    const cfg = read("genesis.config.json");
    const out = cfg === null ? undefined : (JSON.parse(cfg) as { registry?: { out?: unknown } }).registry?.out;
    if (typeof out === "string" && out.trim()) config = path.posix.normalize(out.trim().replace(/^\.\//, ""));
  } catch {
    // The doctor reports a broken config.
  }
  if (config && !config.startsWith("node_modules/") && !config.startsWith("../")) {
    const ignore = read(".gitignore");
    const listed = (ignore ?? "").split(/\r?\n/).some((l) => l.trim() === config || l.trim() === `/${config}`);
    if (!listed) {
      const base = ignore === null || ignore === "" ? "" : ignore.endsWith("\n") ? ignore : `${ignore}\n`;
      edits.push({ path: ".gitignore", content: `${base}${base ? "\n" : ""}# The registry: generated by genesis registry build, never committed\n/${config}\n`, why: "the registry is a build output, not a kept file" });
    }
  }

  for (const rel of VITE_CONFIGS) {
    const text = read(rel);
    if (text === null || !/\bgenesisDoctor\s*\(/.test(text) || /\bgenesisRegistry\b/.test(text)) continue;
    const next = withRegistryPlugin(text);
    if (next) edits.push({ path: rel, content: next, why: "genesisRegistry() rebuilds the registry in vite dev and at every build, beside genesisDoctor()" });
    else notes.push(`${rel}: add genesisRegistry() (from @marktiderman/genesis-cli/vite) beside genesisDoctor() by hand.`);
  }
  return { edits, notes };
}

/** The Vite config with `genesisRegistry()` imported and called right after `genesisDoctor(…)`; null when its shape isn't the usual one. */
export function withRegistryPlugin(text: string): string | null {
  const imp = /import\s*\{([^}]*)\}\s*from\s*(["'])@marktiderman\/genesis-cli\/vite\2/.exec(text);
  if (!imp || !/(^|[\s,])genesisDoctor(\s*,|\s*$)/.test(imp[1]!)) return null;
  const call = /\bgenesisDoctor\s*\(/g;
  call.lastIndex = imp.index + imp[0].length;
  const at = call.exec(text);
  if (!at) return null;
  let depth = 0;
  let end = -1;
  for (let i = at.index + at[0].length - 1; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  if (end < 0) return null;
  const names = imp[1]!.trimEnd();
  const specifiers = `${names}${names.endsWith(",") ? "" : ","} genesisRegistry${imp[1]!.slice(names.length)}`;
  const withCall = `${text.slice(0, end)}, genesisRegistry()${text.slice(end)}`;
  const start = imp.index + imp[0].indexOf("{") + 1;
  return `${withCall.slice(0, start)}${specifiers}${withCall.slice(start + imp[1]!.length)}`;
}

/** Apply `registryAutorunEdits` to an app on disk. Returns the files written. */
export function writeRegistryAutorun(root: string): { files: string[]; notes: string[] } {
  const read = (rel: string) => {
    try {
      return readFileSync(path.join(root, rel), "utf8");
    } catch {
      return null;
    }
  };
  const { edits, notes } = registryAutorunEdits(read);
  for (const e of edits) writeFileSync(path.join(root, e.path), e.content);
  return { files: edits.map((e) => e.path), notes };
}
