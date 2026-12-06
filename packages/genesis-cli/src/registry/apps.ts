/**
 * The apps nested in the app's repo: a folder under `apps/` with its own package.json (a phone app
 * beside the web app, say). Each has its own doctor config, source folders, tsconfig paths and
 * installed packages; the registry reads them as part of the app, with paths written from the root.
 */
import { existsSync, readdirSync } from "node:fs";
import * as path from "node:path";

/** Each nested app's folder, root-relative with a trailing slash (`apps/mobile/`), sorted. */
export function nestedApps(root: string): string[] {
  const dir = path.join(root, "apps");
  let entries: string[];
  try {
    entries = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
  return entries
    .filter((name) => existsSync(path.join(dir, name, "package.json")))
    .sort()
    .map((name) => `apps/${name}/`);
}

/** The nested app a root-relative file is in (`apps/mobile/`), or "" for the root app. */
export function appOf(file: string, apps: readonly string[]): string {
  return apps.find((a) => file.startsWith(a)) ?? "";
}
