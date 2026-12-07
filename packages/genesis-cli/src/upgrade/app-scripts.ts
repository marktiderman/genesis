import { readdirSync, statSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { skipAppDir } from "../app-dirs.js";

/** Native projects: generated, never edited as the app's scripts. */
const NATIVE_DIRS = new Set(["ios", "android"]);
const SCRIPT = /\.(?:[cm]?[jt]sx?)$/;
const MAX_BYTES = 2 * 1024 * 1024;

/** The app's script files (tests and declarations included: they use the same names), app-relative and sorted. */
export function appScripts(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skipAppDir(entry.name, abs, NATIVE_DIRS)) walk(abs);
      } else if (entry.isFile() && SCRIPT.test(entry.name) && statSync(abs).size <= MAX_BYTES) {
        out.push(path.relative(root, abs).split(path.sep).join("/"));
      }
    }
  };
  walk(root);
  return out;
}

/**
 * A codemod's write: into `capture` when the fix engine plans (it writes nothing), else to disk
 * unless it's a dry run. `rel` is app-relative, POSIX separators.
 */
export function writeAppFile(context: { root: string; dryRun: boolean; capture?: Map<string, string> }, rel: string, text: string): void {
  if (context.capture) context.capture.set(rel, text);
  else if (!context.dryRun) writeFileSync(path.join(context.root, rel), text);
}
