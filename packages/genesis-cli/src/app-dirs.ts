import { existsSync } from "node:fs";
import * as path from "node:path";

/** Installs and build output: never the app's own code. */
export const APP_SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "build", "coverage"]);

/**
 * Whether a walk over an app's files leaves this folder out: installs and build output, every
 * dot-folder (`.git`, `.claude`, `.vercel`, `.next`, `.expo`, …), and any folder holding its own
 * checkout (a `.git` file or folder: a git worktree or a nested repository), which is someone
 * else's copy of code, not the app's. An app that keeps agent worktrees under `.claude/worktrees`
 * would otherwise have every copy read, and their build output with them.
 */
export function skipAppDir(name: string, abs: string, extra?: ReadonlySet<string>): boolean {
  if (name.startsWith(".") || APP_SKIP_DIRS.has(name) || extra?.has(name)) return true;
  return existsSync(path.join(abs, ".git"));
}
