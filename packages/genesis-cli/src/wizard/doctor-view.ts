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
import { META_RULES } from "../doctor/config.js";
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
  /** The rule takes no exception at all (a required guard, or a rule about the config itself). */
  noException?: boolean;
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
    const info: RuleInfo = {
      rule,
      ...(RULE_PACKS[rule] ? { pack: RULE_PACKS[rule] } : {}),
      ...(isFullyRequired(rule) ? { required: true } : {}),
      ...(isFullyRequired(rule) || META_RULES.has(rule) ? { noException: true } : {}),
    };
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
  // stale-exception's finding for an allow entry (src/doctor/index.ts): subject = the entry's rule,
  // file = its file (or "genesis config"), and this exact message. Other stale-exception findings
  // (an unknown packageRules id) are about something else.
  const stale = findings.filter((f) => f.rule === "stale-exception");
  const message = (a: AllowEntry) => `the allow entry for ${a.rule}${a.match ? ` (${a.match})` : ""} no longer matches anything; remove it`;
  return (allow ?? []).map((a, index) => ({
    ...a,
    index,
    stale: stale.some((f) => f.subject === a.rule && f.file === (a.file ?? "genesis config") && f.message === message(a)),
  }));
}

/** One dismissed recommendation. */
export interface Dismissal {
  rule: string;
  /** Every finding of the rule (a recommendation rule only), not one. */
  all?: true;
  file?: string;
  subject?: string;
  /** The finding's message: two findings of a rule in one file differ by it. */
  message?: string;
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

type DismissalKey = Pick<Dismissal, "rule" | "file" | "subject" | "message">;
export const sameDismissal = (a: DismissalKey, b: DismissalKey) =>
  a.rule === b.rule && (a.file ?? "") === (b.file ?? "") && (a.subject ?? "") === (b.subject ?? "") && (a.message ?? "") === (b.message ?? "");
const keyOf = (f: Pick<Finding, "rule" | "file" | "subject" | "message">): DismissalKey => ({ rule: f.rule, file: f.file, ...(f.subject ? { subject: f.subject } : {}), message: f.message });

/** Whether a finding is dismissed: on its own, or with every finding of its rule. */
export const isDismissed = (list: readonly Dismissal[], f: Pick<Finding, "rule" | "file" | "subject" | "message">) =>
  list.some((d) => d.rule === f.rule && (d.all === true || sameDismissal(d, keyOf(f))));

/**
 * Dismiss a recommendation, or (`undo`) bring it back. Only an `info` finding can be dismissed;
 * with `all`, every finding of the rule, and only when every one of them is a recommendation.
 */
export function setDismissed(root: string, target: Pick<Dismissal, "rule" | "file" | "subject" | "message" | "reason" | "all">, findings: readonly Finding[], undo = false): Dismissal[] {
  const list = readDismissed(root).filter((d) => (target.all ? !(d.all && d.rule === target.rule) : d.all === true || !sameDismissal(d, target)));
  if (!undo && target.all) {
    const ofRule = findings.filter((f) => f.rule === target.rule);
    if (!ofRule.length) throw new DoctorViewError("That rule has no findings in the doctor's result any more: reload.");
    if (ofRule.some((f) => f.level !== "info")) throw new DoctorViewError("Only a rule whose findings are all recommendations (info) can be dismissed whole.");
    list.push({ rule: target.rule, all: true, ...(target.reason ? { reason: target.reason.slice(0, 300) } : {}), at: new Date().toISOString() });
  } else if (!undo) {
    const finding = findings.find((f) => sameDismissal(keyOf(f), target));
    if (!finding) throw new DoctorViewError("That finding isn't in the doctor's result any more: reload.");
    if (finding.level !== "info") throw new DoctorViewError("Only a recommendation (info) can be dismissed: an error or warning is fixed, or accepted as an exception with a reason.");
    list.push({ rule: target.rule, ...(target.file ? { file: target.file } : {}), ...(target.subject ? { subject: target.subject } : {}), ...(target.message ? { message: target.message } : {}), ...(target.reason ? { reason: target.reason.slice(0, 300) } : {}), at: new Date().toISOString() });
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
  // `open -t`: the text editor, never the file's default app (a .command file would run).
  else cmd = process.platform === "darwin" ? ["open", ["-t", abs]] : process.platform === "win32" ? ["explorer", [abs]] : ["xdg-open", [abs]];
  const child = run(cmd[0], [...cmd[1]], { detached: true, stdio: "ignore" });
  child.on?.("error", () => {});
  child.unref?.();
  return { editor: cmd[0] };
}

/** The files git doesn't ignore (generated output, caches): a change in an ignored one never re-runs the doctor. Outside a repository, all of them. */
function notIgnored(root: string, files: string[]): string[] {
  const res = spawnSync("git", ["-C", root, "check-ignore", "--stdin"], { input: files.join("\n"), encoding: "utf8", timeout: 5000 });
  // 0: some are ignored; 1: none are; anything else (no git, not a repository): keep them all.
  if (res.status !== 0) return files;
  const ignored = new Set(res.stdout.split("\n").filter(Boolean));
  return files.filter((f) => !ignored.has(f));
}

/** Folders a change in never re-runs the doctor. */
const IGNORED = /(^|[/\\])(node_modules|\.git|\.claude|dist|build|out|tmp|\.turbo|\.next|\.expo|\.vercel|\.output|\.vinxi|\.tanstack|\.cache|coverage|ios|android)([/\\]|$)/;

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
        const files = notIgnored(root, [...pending]);
        pending.clear();
        if (files.length) onChange(files);
      }, options.debounceMs ?? 600);
      timer.unref();
    });
    // A watcher that dies (out of watches, the folder gone) says so: the host then stops reusing results.
    watcher.on("error", (err) => {
      watcher?.close();
      options.onUnavailable?.((err as Error).message);
    });
  } catch (err) {
    options.onUnavailable?.((err as Error).message);
  }
  return () => {
    if (timer) clearTimeout(timer);
    watcher?.close();
  };
}
