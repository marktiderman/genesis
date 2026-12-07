/**
 * The registry runs itself: install, dev and build rebuild it, and nothing they do ever fails
 * because of it.
 *
 * - `spawnRegistryBuild` runs the engine (`genesis registry build`, whose code is the engine's
 *   `runRegistryBuild`) for the Vite plugin (`genesisRegistry()`, vite.ts) and `genesis upgrade`.
 *   It runs the CLI in a child process, so a hung collector is killed past the time budget and a
 *   crash can't take the dev server down. It never throws.
 * - `registryAutorunEdits` is what `genesis init` and `genesis upgrade` write into an app: a
 *   `postinstall` that builds it and always exits 0, the `.gitignore` line for an output outside
 *   `node_modules`, and `genesisRegistry()` beside `genesisDoctor()` in a Vite config that has it.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { configuredRegistryOut, DEFAULT_BUDGET_MS } from "./registry/path.js";

/** The install hook. `|| true`: an install without the CLI (a production-only install) still succeeds. */
export const REGISTRY_POSTINSTALL = "genesis registry build || true";

export interface RegistryRunOptions {
  configPath?: string;
  /** The engine's time budget. The child is killed 5 s past it. */
  budgetMs?: number;
  /** The CLI to run. Default: this package's own `cli.js`. */
  cli?: string;
}

export interface RegistryRun {
  /** The engine ran and exited 0. False is never a failure of the caller: the last good registry stays. */
  ok: boolean;
  /** What the engine printed (its summary), or why it didn't run. */
  output: string;
}

const CLI = fileURLToPath(new URL("./cli.js", import.meta.url));

/**
 * Build the registry from a running dev server or build: `genesis registry build` (the engine's
 * `runRegistryBuild`) in a child process with a hard time limit. The engine scans files
 * synchronously, so in-process it could stall Vite's event loop; in a child, a hung collector is
 * killed and the dev server never waits on it. Never throws.
 */
export function spawnRegistryBuild(root: string, options: RegistryRunOptions = {}): Promise<RegistryRun> {
  const budget = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const cli = options.cli ?? CLI;
  if (!existsSync(cli)) return Promise.resolve({ ok: false, output: `the Genesis CLI isn't built (${cli})` });
  const args = [cli, "registry", "build", "-d", root, "--budget", String(budget), ...(options.configPath ? ["-c", options.configPath] : [])];
  return new Promise((resolve) => {
    let output = "";
    let done = false;
    const finish = (run: RegistryRun) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(run);
    };
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0", npm_lifecycle_event: undefined } }); // the child builds in-process, not as a postinstall again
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
export function registryAutorunEdits(
  read: (rel: string) => string | null,
  options: {
    /**
     * Whether the genesis-cli the app will run exports `genesisRegistry` from `/vite`. Default true
     * (`genesis init` installs this release); `genesis upgrade` checks the installed one.
     */
    vitePlugin?: boolean;
  } = {},
): { edits: AutorunEdit[]; notes: string[] } {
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
  const configured = configuredRegistryOut(read("genesis.config.json"));
  const config = configured ? path.posix.normalize(configured.replace(/^\.\//, "")) : null;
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
    if (text === null || /\bgenesisRegistry\b/.test(text)) continue;
    if (!/\bgenesisDoctor\s*\(/.test(text)) {
      notes.push(`${rel}: no genesisDoctor(), so genesisRegistry() wasn't added; add it (from @marktiderman/genesis-cli/vite) to the plugins by hand to rebuild the registry in vite dev and at every build.`);
      continue;
    }
    if (options.vitePlugin === false) {
      notes.push(`${rel}: the installed @marktiderman/genesis-cli has no genesisRegistry() yet, so the registry rebuilds only on install; after upgrading it, add genesisRegistry() beside genesisDoctor() by hand.`);
      continue;
    }
    const next = withRegistryPlugin(text);
    if (next) edits.push({ path: rel, content: next, why: "genesisRegistry() rebuilds the registry in vite dev and at every build, beside genesisDoctor()" });
    else notes.push(`${rel}: add genesisRegistry() (from @marktiderman/genesis-cli/vite) beside genesisDoctor() by hand.`);
  }
  return { edits, notes };
}

/**
 * The text with comments and string contents blanked to spaces (quotes and newlines kept), so a
 * scan for brackets and calls never reads one inside them. A light scan, not a parser.
 */
function blankCode(text: string): string {
  const out = text.split("");
  const blank = (from: number, to: number) => {
    for (let x = from; x < to && x < text.length; x++) if (text[x] !== "\n") out[x] = " ";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? text.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      blank(i, stop);
      i = stop - 1;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      let k = i + 1;
      for (; k < text.length; k++) {
        if (text[k] === "\\") k++;
        else if (text[k] === ch || (text[k] === "\n" && ch !== "`")) break;
      }
      blank(i + 1, k);
      i = k;
    }
  }
  return out.join("");
}

/**
 * The Vite config with `genesisRegistry()` imported and added right after `genesisDoctor(…)` in its
 * plugin array; null when its shape isn't the usual one (the call isn't an element of a
 * `plugins` array, say `const doctor = genesisDoctor()`), so the caller asks for it by hand.
 */
export function withRegistryPlugin(text: string): string | null {
  const code = blankCode(text);
  // The import is read from the text (its module name is a string); it must be code, not a comment.
  const importRe = /import\s*\{([^}]*)\}\s*from\s*(["'])@marktiderman\/genesis-cli\/vite\2/g;
  let imp: RegExpExecArray | null = null;
  for (let m = importRe.exec(text); m; m = importRe.exec(text)) {
    if (code.startsWith("import", m.index)) {
      imp = m;
      break;
    }
  }
  if (!imp || !/(^|[\s,])genesisDoctor(\s*,|\s*$)/.test(imp[1]!)) return null;
  const call = /\bgenesisDoctor\s*\(/g;
  call.lastIndex = imp.index + imp[0].length;
  const at = call.exec(code);
  if (!at) return null;
  let depth = 0;
  let end = -1;
  for (let i = at.index + at[0].length - 1; i < code.length; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")" && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  if (end < 0) return null;
  // Only an element of a plugin array: `plugins: [ …, genesisDoctor(…), … ]` (or `plugins = [ … ]`).
  const before = code.slice(0, at.index).trimEnd();
  const after = code.slice(end).trimStart();
  if (!/[[,]$/.test(before) || !/^[,\]]/.test(after)) return null;
  let open = -1;
  for (let i = at.index - 1, d = 0; i >= 0; i--) {
    const c = code[i]!;
    if (c === ")" || c === "]" || c === "}") d++;
    else if (c === "(" || c === "[" || c === "{") {
      if (d === 0) {
        open = i;
        break;
      }
      d--;
    }
  }
  if (open < 0 || code[open] !== "[" || !/\bplugins\s*[:=]\s*$/.test(code.slice(0, open))) return null;
  const names = imp[1]!.trimEnd();
  const specifiers = `${names}${names.endsWith(",") ? "" : ","} genesisRegistry${imp[1]!.slice(names.length)}`;
  const withCall = `${text.slice(0, end)}, genesisRegistry()${text.slice(end)}`;
  const start = imp.index + imp[0].indexOf("{") + 1;
  return `${withCall.slice(0, start)}${specifiers}${withCall.slice(start + imp[1]!.length)}`;
}

/**
 * Whether the app's installed genesis-cli has `genesisRegistry` in its `/vite` entry: an upgrade to
 * a release without it must not import it. False when the package can't be found or read.
 */
export function installedViteHasRegistry(root: string): boolean {
  try {
    // Found the way Node finds it (node_modules up the folders), without its `exports` map.
    let pkgFile: string | null = null;
    for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
      const candidate = path.join(dir, "node_modules", "@marktiderman", "genesis-cli", "package.json");
      if (existsSync(candidate)) {
        pkgFile = candidate;
        break;
      }
      if (path.dirname(dir) === dir) break;
    }
    if (!pkgFile) return false;
    const dir = path.dirname(pkgFile);
    const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as { exports?: Record<string, unknown> };
    const entry = pkg.exports?.["./vite"];
    const files = new Set<string>();
    const collect = (v: unknown) => {
      if (typeof v === "string") files.add(v);
      else if (v && typeof v === "object") for (const x of Object.values(v)) collect(x);
    };
    collect(entry);
    return [...files].some((f) => {
      try {
        return /\bgenesisRegistry\b/.test(readFileSync(path.join(dir, f), "utf8"));
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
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
  const { edits, notes } = registryAutorunEdits(read, { vitePlugin: installedViteHasRegistry(root) });
  for (const e of edits) writeFileSync(path.join(root, e.path), e.content);
  return { files: edits.map((e) => e.path), notes };
}
