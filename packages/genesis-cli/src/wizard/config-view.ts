/**
 * The wizard's Config view and its writes: every `genesis.config.json` setting with its value,
 * default and meaning (config-docs.ts, from the config types' own comments), and the fixes that
 * change one (`config.set`), accept a doctor exception (`doctor.allow`) and take one back.
 *
 * A write is checked by the same validators the doctor reads the file with (parseGenesisConfig,
 * validateConfig, the figma and localPackages checks): a change they refuse is never planned,
 * unless the file was already refused for that same reason (an edit elsewhere still works on a
 * file with one bad key, so the bad key itself can be fixed here).
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { GenesisConfigError, META_RULES, parseGenesisConfig, validateConfig } from "../doctor/config.js";
import { isFullyRequired } from "../doctor/guards.js";
import { validateFigmaConfig } from "../figma/routes.js";
import { validateLocalPackages } from "../blocks/local.js";
import { plannedFile } from "../fix/engine.js";
import type { Fix, FixPlanDraft } from "../fix/types.js";
import type { AllowEntry } from "../doctor/types.js";
import type { ConfigDoc } from "./config-docs.js";
import { ProposalError } from "../mcp/settings.js";

export const CONFIG_FILE = "genesis.config.json";
export const CONFIG_SET_ID = "config.set";
export const ALLOW_ADD_ID = "doctor.allow-add";
export const ALLOW_REMOVE_ID = "doctor.allow-remove";

let docsCache: ConfigDoc[] | null = null;

/** The config docs: the build's `dist/genesis-config-docs.json`, else read from the source (tests, a run from source). */
export async function loadConfigDocs(): Promise<ConfigDoc[]> {
  if (docsCache) return docsCache;
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const candidate of [path.join(here, "genesis-config-docs.json"), path.join(here, "..", "genesis-config-docs.json"), path.join(here, "..", "..", "dist", "genesis-config-docs.json")]) {
    if (existsSync(candidate)) return (docsCache = JSON.parse(readFileSync(candidate, "utf8")) as ConfigDoc[]);
  }
  const src = path.join(here, "..", "..");
  if (existsSync(path.join(src, "src", "doctor", "config.ts"))) {
    const { buildConfigDocs } = await import("./config-docs.js");
    return (docsCache = await buildConfigDocs(src));
  }
  return (docsCache = []);
}

/** One setting as the view shows it. */
export interface ConfigEntry extends ConfigDoc {
  /** Present in the file. */
  set: boolean;
  /** Its value in the file, when set. */
  value?: unknown;
  /** How the view edits it: a typed control, or the JSON text. */
  editor: "text" | "boolean" | "list" | "choice" | "json";
  /** Changed elsewhere, with its own checks: the Values tab (`settings`) or the Doctor view (`doctor.allow`). */
  managedBy?: "values" | "doctor";
  /** A `choice` editor's options. */
  options?: string[];
}

export interface ConfigViewState {
  file: string;
  exists: boolean;
  entries: ConfigEntry[];
  /** Keys in the file Genesis doesn't describe (an app's own block, a typo), with their values. */
  other: Array<{ path: string; value: unknown }>;
  /** Why the doctor can't read the file, when it can't; `path` is the setting it names, when it names one. */
  problem?: { message: string; path?: string };
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

function readRaw(root: string): { json: Json; text: string | null } {
  const abs = path.join(root, CONFIG_FILE);
  if (!existsSync(abs)) return { json: {}, text: null };
  const text = readFileSync(abs, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new ProposalError(`${CONFIG_FILE} isn't valid JSON (${(err as Error).message}); fix it in an editor first`);
  }
  if (!isObj(parsed)) throw new ProposalError(`${CONFIG_FILE} isn't a JSON object`);
  return { json: parsed, text };
}

const at = (json: unknown, keys: readonly string[]): { found: boolean; value?: unknown } => {
  let cur: unknown = json;
  for (const k of keys) {
    if (!isObj(cur) || !Object.prototype.hasOwnProperty.call(cur, k)) return { found: false };
    cur = cur[k];
  }
  return { found: true, value: cur };
};

/**
 * Why these validators refuse the file, block by block (each top-level key checked on its own, so
 * one bad block doesn't hide another), or an empty list. The doctor reads it with the same ones.
 */
export function configProblems(raw: Json): string[] {
  const out: string[] = [];
  const check = (f: () => unknown) => {
    try {
      f();
    } catch (err) {
      out.push((err as Error).message);
    }
  };
  for (const [key, value] of Object.entries(raw)) {
    if (key === "doctor") check(() => validateConfig(value, CONFIG_FILE));
    else if (key === "figma") check(() => validateFigmaConfig(value, CONFIG_FILE));
    else if (key === "localPackages") check(() => validateLocalPackages(value, CONFIG_FILE));
    else check(() => parseGenesisConfig({ [key]: value }, CONFIG_FILE));
  }
  return out;
}

/** The first reason the file is refused, or null. */
export function configProblem(raw: Json): string | null {
  return configProblems(raw)[0] ?? null;
}

/** The setting a validator's message names: `client: unknown setting "views"` → `client.views`. */
export function problemPath(message: string, known: ReadonlySet<string>): string | undefined {
  const unknown = /(?:^|:\s)([A-Za-z]+(?:\.[A-Za-z]+)*): unknown (?:setting|key) "([^"]+)"/.exec(message);
  if (unknown) return `${unknown[1]}.${unknown[2]}`;
  const paths = [...message.matchAll(/\b([a-z][A-Za-z]*(?:\.[A-Za-z]+)+)\b/g)].map((m) => m[1]!).filter((p) => known.has(p));
  if (paths.length) return paths[0];
  const top = /^[^:]*:\s*"?([a-z][A-Za-z]*)"?[\s:]/.exec(message.replace(/^.*genesis\.config\.json:\s*/, ""));
  return top && known.has(top[1]!) ? top[1] : undefined;
}

function editorFor(doc: ConfigDoc): Pick<ConfigEntry, "editor" | "options"> {
  const t = doc.type.replace(/\s+/g, " ").trim();
  if (t === "string" || t === "SettingsPreset") return t === "SettingsPreset" ? { editor: "choice", options: ["max", "standard", "min"] } : { editor: "text" };
  if (t === "boolean") return { editor: "boolean" };
  if (t === "string[]") return { editor: "list" };
  const literals = t.split(" | ").map((p) => /^"([^"]+)"$/.exec(p)?.[1]);
  if (literals.length > 1 && literals.every(Boolean)) return { editor: "choice", options: literals as string[] };
  return { editor: "json" };
}

/** Where a setting the Config view can't write is changed instead (config.plan refuses these). */
export function managedByOf(dotted: string): "values" | "doctor" | undefined {
  const keys = dotted.split(".");
  if (keys[0] === "settings") return "values";
  if (keys[0] === "doctor" && (keys.length === 1 || keys[1] === "allow")) return "doctor";
  return undefined;
}

/** An exception as the view lists it, whatever the file holds (a malformed one too): what Remove names it by. */
function listedEntry(a: unknown): AllowEntry {
  const o = isObj(a) ? a : {};
  const s = (k: string) => (typeof o[k] === "string" && o[k] ? (o[k] as string) : undefined);
  return { rule: s("rule") ?? (JSON.stringify(a) ?? String(a)).slice(0, 120), ...(s("file") ? { file: s("file")! } : {}), ...(s("match") ? { match: s("match")! } : {}), reason: s("reason") ?? "" };
}

/**
 * The exceptions as written in the file, for when the doctor's validator refuses the config (an
 * exception it won't take included): the Doctor view still lists them, so a bad one can be removed.
 */
export function rawAllow(root: string): AllowEntry[] {
  try {
    const allow = at(readRaw(root).json, ["doctor", "allow"]).value;
    return Array.isArray(allow) ? allow.map(listedEntry) : [];
  } catch {
    return [];
  }
}

/** The Config view's state for the app at `root`. */
export async function configView(root: string): Promise<ConfigViewState> {
  const docs = await loadConfigDocs();
  let json: Json = {};
  let exists = false;
  let problem: ConfigViewState["problem"];
  try {
    const r = readRaw(root);
    json = r.json;
    exists = r.text !== null;
  } catch (err) {
    problem = { message: (err as Error).message };
  }
  const known = new Set(docs.map((d) => d.path));
  const entries: ConfigEntry[] = docs.map((d) => {
    const found = at(json, d.path.split("."));
    const managedBy = managedByOf(d.path);
    return { ...d, set: found.found, ...(found.found ? { value: found.value } : {}), ...editorFor(d), ...(managedBy ? { managedBy } : {}) };
  });
  // Keys the docs don't describe, two levels down (a described block's unknown key, an app's own block).
  const other: ConfigViewState["other"] = [];
  for (const [k, v] of Object.entries(json)) {
    if (k.startsWith("$")) continue;
    if (!known.has(k)) {
      other.push({ path: k, value: v });
      continue;
    }
    const hasChildren = docs.some((d) => d.path.startsWith(`${k}.`));
    if (hasChildren && isObj(v)) for (const [c, cv] of Object.entries(v)) if (!c.startsWith("$") && !known.has(`${k}.${c}`)) other.push({ path: `${k}.${c}`, value: cv });
  }
  if (!problem && exists) {
    const message = configProblem(json);
    if (message) problem = { message, ...(problemPath(message, new Set([...known, ...other.map((o) => o.path)])) ? { path: problemPath(message, new Set([...known, ...other.map((o) => o.path)]))! } : {}) };
  }
  return { file: CONFIG_FILE, exists, entries, other, ...(problem ? { problem } : {}) };
}

/** A path in the file: dot-separated keys, each a plain JSON key. */
export function parseConfigPath(p: unknown): string[] {
  if (typeof p !== "string" || !/^[A-Za-z$][A-Za-z0-9_$-]*(\.[A-Za-z0-9_$/-]+){0,4}$/.test(p)) throw new ProposalError(`"path" must be a setting's dotted path, such as doctor.rulesDoc`);
  const keys = p.split(".");
  if (keys.some((k) => k === "__proto__" || k === "constructor" || k === "prototype")) throw new ProposalError(`"${p}" isn't a setting`);
  return keys;
}

/** The file with one change: `value` set at `keys`, or the key removed (and a block it empties). */
function edited(json: Json, keys: readonly string[], change: { value: unknown } | { remove: true }): Json {
  const next = JSON.parse(JSON.stringify(json)) as Json;
  const parents: Json[] = [next];
  let cur = next;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(cur[k])) {
      if ("remove" in change) return next;
      if (cur[k] !== undefined) throw new ProposalError(`${keys.join(".")}: ${k} isn't a block in ${CONFIG_FILE}`);
      cur[k] = {};
    }
    cur = cur[k] as Json;
    parents.push(cur);
  }
  const last = keys[keys.length - 1]!;
  if ("remove" in change) {
    delete cur[last];
    for (let i = parents.length - 1; i > 0; i--) {
      if (Object.keys(parents[i]!).length) break;
      delete parents[i - 1]![keys[i - 1]!];
    }
  } else cur[last] = change.value;
  return next;
}

/** Write the whole file as it was indented, with its final newline. */
function fileText(json: Json, before: string | null): string {
  const indent = before ? (/^[ \t]+(?=")/m.exec(before)?.[0] ?? "  ") : "  ";
  return `${JSON.stringify(json, null, indent)}${before === null || before.endsWith("\n") ? "\n" : ""}`;
}

/** Check the edited file with the doctor's validators: refused unless it was already refused for the same reason. */
function checkEdited(before: Json, after: Json): void {
  const was = new Set(configProblems(before));
  const fresh = configProblems(after).find((p) => !was.has(p));
  if (fresh) throw new ProposalError(fresh.replace(`${CONFIG_FILE}: `, ""));
}

/** Set (or remove) one setting of genesis.config.json. `settings.*` keys are the Values tab's (settings.plan). */
export function configSetFix(keys: readonly string[], change: { value: unknown } | { remove: true }): Fix {
  const dotted = keys.join(".");
  return {
    id: CONFIG_SET_ID,
    kind: "auto",
    rules: [],
    title: "remove" in change ? `remove ${dotted} from ${CONFIG_FILE}` : `set ${dotted} in ${CONFIG_FILE}`,
    plan(ctx): FixPlanDraft {
      if (keys[0] === "settings") throw new ProposalError(`${dotted} holds package settings: change them in Values (each is checked against its package's declaration, and its lock is kept)`);
      // The exceptions have their own checks (a reason, a glob inside the app, no required guard): Doctor's Accept exception.
      if (keys[0] === "doctor" && (keys.length === 1 || keys[1] === "allow")) throw new ProposalError(`${dotted}: exceptions are added and removed from the Doctor view, where each is checked; change doctor's other settings one at a time`);
      const { json, text } = readRaw(ctx.root);
      const current = at(json, keys);
      if ("remove" in change && !current.found) return { summary: `${dotted} isn't in ${CONFIG_FILE}` };
      if (!("remove" in change) && current.found && JSON.stringify(current.value) === JSON.stringify(change.value)) return { summary: `${dotted} is already that` };
      const next = edited(json, keys, change);
      checkEdited(json, next);
      const what = "remove" in change ? `removes ${dotted}` : `sets ${dotted} to ${JSON.stringify(change.value).slice(0, 120)}`;
      return { summary: `${what} in ${CONFIG_FILE}`, files: [plannedFile(ctx.root, CONFIG_FILE, fileText(next, text), what)] };
    },
    verify(ctx) {
      const found = at(readRaw(ctx.root).json, keys);
      const ok = "remove" in change ? !found.found : found.found && JSON.stringify(found.value) === JSON.stringify(change.value);
      return ok ? { ok: true } : { ok: false, message: `${dotted} isn't what was planned in ${CONFIG_FILE}` };
    },
  };
}

/** Check an exception the person typed: a rule, an optional file glob and subject, and a reason. */
export function checkAllowEntry(raw: unknown): AllowEntry {
  if (!isObj(raw)) throw new ProposalError(`an exception is { rule, file?, match?, reason }`);
  const str = (k: string, max: number, optional = false): string | undefined => {
    const v = raw[k];
    if (v === undefined && optional) return undefined;
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new ProposalError(`${k} must be text${optional ? " when given" : ""} (at most ${max} characters)`);
    return v.trim();
  };
  const rule = str("rule", 120)!;
  const reason = str("reason", 500)!;
  if (reason.length < 8) throw new ProposalError("say why in a sentence: an exception nobody can explain is a bug");
  const file = str("file", 300, true);
  const match = str("match", 200, true);
  if (file && (file.startsWith("/") || file.split("/").includes(".."))) throw new ProposalError("file must be a glob inside the app");
  if (isFullyRequired(rule)) throw new ProposalError(`${rule} is a required guard: it takes no exception. Fix the finding instead`);
  if (META_RULES.has(rule)) throw new ProposalError(`${rule} checks the config itself: it takes no exception. Fix the finding instead`);
  return { rule, ...(file ? { file } : {}), ...(match ? { match } : {}), reason };
}

/** Add an exception to doctor.allow. */
export function allowAddFix(entry: AllowEntry): Fix {
  return {
    id: ALLOW_ADD_ID,
    kind: "auto",
    rules: [entry.rule],
    title: `accept an exception to ${entry.rule} in ${CONFIG_FILE}`,
    plan(ctx): FixPlanDraft {
      const { json, text } = readRaw(ctx.root);
      const doctor = json.doctor === undefined ? {} : json.doctor;
      if (!isObj(doctor)) throw new ProposalError(`${CONFIG_FILE} "doctor" isn't an object`);
      const allow = doctor.allow === undefined ? [] : doctor.allow;
      if (!Array.isArray(allow)) throw new ProposalError(`doctor.allow isn't a list`);
      const same = (a: unknown) => isObj(a) && a.rule === entry.rule && a.file === entry.file && a.match === entry.match;
      if (allow.some(same)) return { summary: `doctor.allow already has that exception` };
      const next = edited(json, ["doctor", "allow"], { value: [...allow, entry] });
      checkEdited(json, next);
      const where = [entry.file, entry.match ? `"${entry.match}"` : ""].filter(Boolean).join(" ");
      return {
        summary: `adds an exception to ${entry.rule}${where ? ` for ${where}` : ""} to doctor.allow: "${entry.reason}"`,
        files: [plannedFile(ctx.root, CONFIG_FILE, fileText(next, text), `the exception, with its reason (doctor.allow; under --base it counts as new debt)`)],
      };
    },
    verify(ctx) {
      const allow = at(readRaw(ctx.root).json, ["doctor", "allow"]).value;
      return Array.isArray(allow) && allow.some((a) => isObj(a) && a.rule === entry.rule && a.file === entry.file && a.match === entry.match) ? { ok: true } : { ok: false, message: "the exception isn't in doctor.allow" };
    },
  };
}

/** Take the exception at `index` out of doctor.allow (its rule, file and match must still be the ones shown). */
export function allowRemoveFix(index: number, expect: { rule: string; file?: string; match?: string }): Fix {
  return {
    id: ALLOW_REMOVE_ID,
    kind: "auto",
    rules: ["stale-exception"],
    title: `remove an exception to ${expect.rule} from ${CONFIG_FILE}`,
    plan(ctx): FixPlanDraft {
      const { json, text } = readRaw(ctx.root);
      const allow = at(json, ["doctor", "allow"]).value;
      const entry = Array.isArray(allow) && index < allow.length ? listedEntry(allow[index]) : undefined;
      // Compared as the view listed it, so a malformed entry (no rule, a typo) can be removed too.
      if (!entry || entry.rule !== expect.rule || entry.file !== expect.file || entry.match !== expect.match) throw new ProposalError("doctor.allow changed since it was shown: reload and try again");
      const rest = (allow as unknown[]).filter((_, i) => i !== index);
      const next = edited(json, ["doctor", "allow"], rest.length ? { value: rest } : { remove: true });
      checkEdited(json, next);
      return { summary: `removes the exception to ${expect.rule}${expect.file ? ` for ${expect.file}` : ""} from doctor.allow`, files: [plannedFile(ctx.root, CONFIG_FILE, fileText(next, text), "the exception goes: the rule applies there again")] };
    },
  };
}

export { GenesisConfigError };
