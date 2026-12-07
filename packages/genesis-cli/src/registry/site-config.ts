/**
 * The site's crafted layer: the `site` block of genesis.config.json (or of package.json's
 * `genesis`), which names, groups and turns lists on and off over the generated manifest. It is the
 * app's own text, kept in code review; Site contents' switches write it through the dev server
 * (`genesisRegistry()`), and nothing writes it in production.
 *
 * Its shape is genesis-core's `SiteDefinition` (resource-view/site.ts), which reads it. The CLI
 * doesn't depend on genesis-core, so the one write it makes (`withListsHidden`) is written out here
 * too, and a test checks the two agree.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import * as path from "node:path";

export type SiteDefinitionJson = { lists?: Record<string, Record<string, unknown>> } & Record<string, unknown>;

/** What one call may change: a list id, and `true` off, `false` on, `null` back to its default. */
export type SiteHiddenChanges = Record<string, boolean | null>;

/** The file the crafted layer lives in: the explicit config, else genesis.config.json, else package.json's `genesis`, else a new genesis.config.json. */
export function siteConfigFile(root: string, configPath?: string): string {
  if (configPath) return path.resolve(root, configPath);
  const own = path.join(root, "genesis.config.json");
  if (existsSync(own)) return own;
  const pkg = path.join(root, "package.json");
  try {
    if (existsSync(pkg) && (JSON.parse(readFileSync(pkg, "utf8")) as { genesis?: unknown }).genesis) return pkg;
  } catch {
    // An unreadable package.json: write our own file.
  }
  return own;
}

const isPackageJson = (file: string) => path.basename(file) === "package.json";
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The `site` block, or `{}` when the file or the block is missing or unreadable. */
export function readSiteDefinition(file: string): SiteDefinitionJson {
  try {
    const json = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const holder = isPackageJson(file) ? json.genesis : json;
    const site = isObject(holder) ? holder.site : undefined;
    return isObject(site) ? (site as SiteDefinitionJson) : {};
  } catch {
    return {};
  }
}

/** genesis-core's `withListsHidden`: set or clear each list's `hidden`, dropping what's left empty. */
export function withListsHidden(site: SiteDefinitionJson, changes: SiteHiddenChanges): SiteDefinitionJson {
  const lists: Record<string, Record<string, unknown>> = { ...(site.lists ?? {}) };
  for (const [id, hidden] of Object.entries(changes)) {
    const { hidden: _old, ...rest } = lists[id] ?? {};
    const next = hidden === null ? rest : { ...rest, hidden };
    if (Object.keys(next).length) lists[id] = next;
    else delete lists[id];
  }
  const { lists: _lists, ...others } = site;
  return Object.keys(lists).length ? { ...others, lists } : others;
}

/** Whether a request body is a set of changes: list ids (at most 500, each under 300 characters) to a boolean or null. */
export function isSiteHiddenChanges(value: unknown): value is SiteHiddenChanges {
  if (!isObject(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.length <= 500 && entries.every(([id, v]) => id.length > 0 && id.length < 300 && (v === true || v === false || v === null));
}

/**
 * Turn lists on or off in the config file and return the new `site` block. Every other key, and the
 * file's indentation, is kept; an emptied block is removed. Written whole (a temporary file renamed
 * over it), so the dev server's watcher never reads half of it.
 */
export function writeListsHidden(file: string, changes: SiteHiddenChanges): SiteDefinitionJson {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "{}\n";
  const json = JSON.parse(text) as Record<string, unknown>;
  if (!isObject(json)) throw new Error(`${path.basename(file)} is not a JSON object`);
  const holder = isPackageJson(file) ? ((json.genesis = isObject(json.genesis) ? json.genesis : {}) as Record<string, unknown>) : json;
  const next = withListsHidden(isObject(holder.site) ? (holder.site as SiteDefinitionJson) : {}, changes);
  if (Object.keys(next).length) holder.site = next;
  else delete holder.site;
  const indent = /^[{[]\r?\n([ \t]+)/.exec(text)?.[1] ?? "  ";
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(json, null, indent)}\n`);
  renameSync(tmp, file);
  return next;
}
