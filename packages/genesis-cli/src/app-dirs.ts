import { existsSync } from "node:fs";
import * as path from "node:path";

/** Installs and build output: never the app's own code. */
export const APP_SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "build", "coverage"]);

/**
 * Dot-folders that hold a tool's state or output, never code the app wrote. Other dot-folders
 * (`.storybook`, `.github`, …) are the app's own and are walked.
 */
export const TOOL_DOT_DIRS: ReadonlySet<string> = new Set([
  ".git",
  ".claude",
  ".vercel",
  ".netlify",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".expo",
  ".wrangler",
  ".cache",
  ".yarn",
  ".pnpm-store",
  ".idea",
  ".vscode",
]);

/**
 * Whether a walk over an app's files leaves this folder out: installs and build output, tool
 * dot-folders (`.git`, `.claude`, `.vercel`, `.next`, …), and any folder holding its own checkout
 * (a `.git` file or folder: a git worktree or a nested repository), which is someone else's copy
 * of code, not the app's. An app that keeps agent worktrees under `.claude/worktrees` would
 * otherwise have every copy read, and their build output with them.
 */
export function skipAppDir(name: string, abs: string, extra?: ReadonlySet<string>): boolean {
  if (APP_SKIP_DIRS.has(name) || TOOL_DOT_DIRS.has(name) || extra?.has(name)) return true;
  return existsSync(path.join(abs, ".git"));
}
