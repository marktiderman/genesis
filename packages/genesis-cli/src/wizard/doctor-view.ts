/**
 * The wizard's Doctor view, beyond the findings themselves (which are the doctor's own result,
 * host.ts): what each rule is for, the exceptions the app holds, recommendations the person has
 * dismissed, opening a finding's file in their editor, and re-running when files change.
 *
 * **Dismissed** recommendations (`info` findings only: they never fail a run) are kept on this
 * computer, outside the repository (`~/.cache/genesis/dismissed/<app>.json`): dismissing one hides
 * it in the wizard and changes nothing the doctor reports in CI or anywhere else.
 */
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { isFullyRequired, RULE_PACKS } from "../doctor/guards.js";
import type { AllowEntry, Finding } from "../doctor/types.js";
import type { DeclaringPackage } from "../doctor/package-rules.js";
import type { Fix } from "../fix/types.js";

/** What the view says about a rule: why it matters, what to use instead, its pack, whether it takes exceptions. */
export interface RuleInfo {
  rule: string;
  /** Every finding of the rule is dismissed (on this computer). */
  dismissed?: boolean;
  pack?: string;
  /** A required guard: no exception, no lower level. */
  required?: boolean;
  why?: string;
  use?: string;
  docs?: string;
  source?: "builtin" | "package" | "app";
}

/** Each rule's explanation, from the same source as `doctor_explain` (the package's README table, a package rule's own `why`, the app's pattern). */
export async function rulesInfo(rules: Iterable<string>, ctx: { root: string; configPath?: string; packages: readonly DeclaringPackage[]; fixes: readonly Fix[] }): Promise<Record<string, RuleInfo>> {
  const { explainRule } = await import("../mcp/doctor.js");
  const out: Record<string, RuleInfo> = {};
  for (const rule of new Set(rules)) {
    const info: RuleInfo = { rule, ...(RULE_PACKS[rule] ? { pack: RULE_PACKS[rule] } : {}), ...(isFullyRequired(rule) ? { required: true } : {}) };
    try {
      const e = explainRule(rule, ctx) as { source?: RuleInfo["source"]; why?: string; description?: string; use?: string; docs?: string };
      if (e.source) info.source = e.source;
      const why = e.why ?? e.description;
      if (why && why !== "A built-in rule; its finding's message says what to do.") info.why = why;
      if (e.use) info.use = e.use;
      if (e.docs) info.docs = e.docs;
    } catch {
      /* a rule nothing explains: the finding's message is all there is */
    }
    out[rule] = info;
  }
  return out;
}

/** The app's exceptions, as written, each with whether it still matches a finding the doctor would report. */
export function exceptionsOf(allow: readonly AllowEntry[] | undefined, findings: readonly Finding[]): Array<AllowEntry & { index: number; stale: boolean }> {
  // stale-exception's finding: subject = the entry's rule, file = its file (or "genesis config"), the match in the message.
  const stale = findings.filter((f) => f.rule === "stale-exception");
  return (allow ?? []).map((a, index) => ({
    ...a,
    index,
    stale: stale.some((f) => f.subject === a.rule && f.file === (a.file ?? "genesis config") && (!a.match || f.message.includes(`(${a.match})`))),
  }));
}

/** One dismissed recommendation. */
export interface Dismissal {
  rule: string;
  /** Every finding of the rule (a recommendation rule only), not one. */
  all?: true;
  file?: string;
  subject?: string;
  reason?: string;
  at: string;
}

const dismissedFile = (root: string) => {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  const id = createHash("sha256").update(path.resolve(root)).digest("hex").slice(0, 16);
  return path.join(base, "genesis", "dismissed", `${id}.json`);
};

export function readDismissed(root: string): Dismissal[] {
  try {
    const list = JSON.parse(readFileSync(dismissedFile(root), "utf8")) as unknown;
    return Array.isArray(list) ? (list.filter((d) => d && typeof d === "object" && typeof (d as Dismissal).rule === "string") as Dismissal[]) : [];
  } catch {
    return [];
  }
}

export const sameDismissal = (a: Pick<Dismissal, "rule" | "file" | "subject">, b: Pick<Dismissal, "rule" | "file" | "subject">) => a.rule === b.rule && (a.file ?? "") === (b.file ?? "") && (a.subject ?? "") === (b.subject ?? "");

/** Whether a finding is dismissed: on its own, or with every finding of its rule. */
export const isDismissed = (list: readonly Dismissal[], f: Pick<Finding, "rule" | "file" | "subject">) =>
  list.some((d) => d.rule === f.rule && (d.all === true || (!d.all && sameDismissal(d, { rule: f.rule, file: f.file, ...(f.subject ? { subject: f.subject } : {}) }))));

/**
 * Dismiss a recommendation, or (`undo`) bring it back. Only an `info` finding can be dismissed;
 * with `all`, every finding of the rule, and only when every one of them is a recommendation.
 */
export function setDismissed(root: string, target: Pick<Dismissal, "rule" | "file" | "subject" | "reason" | "all">, findings: readonly Finding[], undo = false): Dismissal[] {
  const list = readDismissed(root).filter((d) => (target.all ? !(d.all && d.rule === target.rule) : d.all === true || !sameDismissal(d, target)));
  if (!undo && target.all) {
    const ofRule = findings.filter((f) => f.rule === target.rule);
    if (!ofRule.length) throw new DoctorViewError("That rule has no findings in the doctor's result any more: reload.");
    if (ofRule.some((f) => f.level !== "info")) throw new DoctorViewError("Only a rule whose findings are all recommendations (info) can be dismissed whole.");
    list.push({ rule: target.rule, all: true, ...(target.reason ? { reason: target.reason.slice(0, 300) } : {}), at: new Date().toISOString() });
  } else if (!undo) {
    const finding = findings.find((f) => sameDismissal({ rule: f.rule, file: f.file, ...(f.subject ? { subject: f.subject } : {}) }, target));
    if (!finding) throw new DoctorViewError("That finding isn't in the doctor's result any more: reload.");
    if (finding.level !== "info") throw new DoctorViewError("Only a recommendation (info) can be dismissed: an error or warning is fixed, or accepted as an exception with a reason.");
    list.push({ rule: target.rule, ...(target.file ? { file: target.file } : {}), ...(target.subject ? { subject: target.subject } : {}), ...(target.reason ? { reason: target.reason.slice(0, 300) } : {}), at: new Date().toISOString() });
  }
  const file = dismissedFile(root);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`);
  return list;
}

export class DoctorViewError extends Error {}

/** A file inside the app, or an error: never outside it (a symlink included), never a folder. */
export function appFile(root: string, file: unknown): string {
  if (typeof file !== "string" || !file || file.length > 1000 || file.includes("\0") || path.isAbsolute(file)) throw new DoctorViewError("file must be a path inside the app");
  const abs = path.resolve(root, file);
  const base = realpathSync(root);
  if (!existsSync(abs)) throw new DoctorViewError(`${file} isn't there`);
  const real = realpathSync(abs);
  if (real !== base && !real.startsWith(base + path.sep)) throw new DoctorViewError("file must be a path inside the app");
  if (!statSync(real).isFile()) throw new DoctorViewError(`${file} isn't a file`);
  return real;
}

const onPath = (bin: string) => spawnSync(process.platform === "win32" ? "where" : "which", [bin], { stdio: "ignore" }).status === 0;

/**
 * Open a file at a line in the person's editor: `GENESIS_EDITOR` (a command: `code`, `cursor`,
 * `zed`), else VS Code or Cursor when on the PATH (`-g file:line`), else the system's opener.
 * No shell: the command and the path go as arguments.
 */
export function openInEditor(root: string, file: unknown, line: unknown, deps: { spawn?: typeof spawn; has?: (bin: string) => boolean } = {}): { editor: string } {
  const abs = appFile(root, file);
  const n = typeof line === "number" && Number.isInteger(line) && line > 0 ? line : 0;
  const has = deps.has ?? onPath;
  const run = deps.spawn ?? spawn;
  const chosen = process.env.GENESIS_EDITOR?.trim();
  const goto = (bin: string) => [bin, ["-g", n ? `${abs}:${n}` : abs]] as const;
  let cmd: readonly [string, readonly string[]];
  if (chosen && /^[A-Za-z0-9._-]+$/.test(chosen)) cmd = ["code", "cursor", "codium", "windsurf"].includes(chosen) ? goto(chosen) : chosen === "zed" ? [chosen, [n ? `${abs}:${n}` : abs]] : [chosen, [abs]];
  else if (has("code")) cmd = goto("code");
  else if (has("cursor")) cmd = goto("cursor");
  else cmd = process.platform === "darwin" ? ["open", [abs]] : process.platform === "win32" ? ["explorer", [abs]] : ["xdg-open", [abs]];
  const child = run(cmd[0], [...cmd[1]], { detached: true, stdio: "ignore" });
  child.on?.("error", () => {});
  child.unref?.();
  return { editor: cmd[0] };
}

/** Folders a change in never re-runs the doctor. */
const IGNORED = /(^|[/\\])(node_modules|\.git|dist|build|\.turbo|\.next|\.expo|\.vercel|\.cache|coverage|ios|android)([/\\]|$)/;

/**
 * Call `onChange` (debounced) when a file the doctor reads changes. Returns a stop function. Where
 * the platform has no recursive watch, it watches nothing and says so through `onUnavailable`.
 */
export function watchApp(root: string, onChange: (files: string[]) => void, options: { debounceMs?: number; onUnavailable?: (why: string) => void } = {}): () => void {
  let watcher: FSWatcher | null = null;
  let timer: NodeJS.Timeout | undefined;
  const pending = new Set<string>();
  try {
    watcher = watch(root, { recursive: true }, (_event, name) => {
      const rel = typeof name === "string" ? name : name ? String(name) : "";
      if (!rel || IGNORED.test(rel)) return;
      pending.add(rel.split(path.sep).join("/"));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const files = [...pending];
        pending.clear();
        onChange(files);
      }, options.debounceMs ?? 600);
      timer.unref();
    });
    watcher.on("error", () => watcher?.close());
  } catch (err) {
    options.onUnavailable?.((err as Error).message);
  }
  return () => {
    if (timer) clearTimeout(timer);
    watcher?.close();
  };
}
