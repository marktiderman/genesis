/**
 * `genesis guards`: every guard in the app and its repository, required or chosen, where each is
 * set and how to change it. A listing: it never fails on what it finds.
 *
 * It reads the doctor config and packs, the required set (guards.ts), the app's own rules, and,
 * outside the doctor: `.github/workflows/*` jobs, the repository's rulesets (through `gh`, when
 * online), `.claude/settings*.json` hooks and deny rules, git hooks, the Vite plugin and
 * `vercel.json`'s build and ignore commands, and the release lane's approval before a store build
 * (`release.approveBuilds`). Workflow jobs aren't classified; they are listed so
 * nothing that can block a merge is hidden.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { parse as parseYaml } from "yaml";
import { loadConfig, readGenesisConfig } from "./config.js";
import { detectSurfaces } from "./surfaces.js";
import { activePacks, NOTICE_RULES, RECOMMENDATION_RULES, POLICY_PACKS, REQUIRED_GUARDS, RULE_PACKS, SECURITY_PACKAGE_RULES, VALIDATION_RULES, type GuardSurface, type RequiredGuard } from "./guards.js";
import { discoverPackages, preferRules } from "./package-rules.js";
import type { AllowEntry, DoctorPack, RuleSetting } from "./types.js";

export interface GuardsDeps {
  /** Run a command and return its stdout, or throw. Default: execFileSync with a timeout. */
  run?: (cmd: string, args: string[], cwd: string) => string;
  /** Reach GitHub for the rulesets. Default true; `--offline` turns it off. */
  network?: boolean;
}

export interface RequiredRow extends RequiredGuard {
  /** Why it applies to this app, or null when its surface isn't this app's. */
  appliesBecause: string | null;
  exceptions: AllowEntry[];
}

export interface RuleRow {
  rule: string;
  pack: DoctorPack;
  /** Its level here, or "off". */
  level: RuleSetting | "default";
  /** Where that comes from. */
  setBy: string;
}

export interface OtherGuard {
  kind: "workflow" | "ruleset" | "claude-hook" | "claude-deny" | "git-hook" | "vite-plugin" | "vercel" | "release";
  name: string;
  where: string;
  detail?: string;
}

export interface GuardsReport {
  surfaces: Array<{ surface: GuardSurface; because: string }>;
  required: RequiredRow[];
  validation: string[];
  notices: string[];
  /** Recommendation rules: always on, always info, never block (only `doctor.rules: "off"` changes them). */
  recommendations: string[];
  packs: Array<{ pack: DoctorPack; on: boolean; rules: RuleRow[] }>;
  appRules: Array<{ rule: string; where: string }>;
  exceptions: AllowEntry[];
  ratchet: boolean | string[] | undefined;
  other: OtherGuard[];
  notes: string[];
}

const SURFACE_PACKS: readonly DoctorPack[] = ["supabase", "native", "packages", "security"];

function defaultRun(cmd: string, args: string[], cwd: string): string {
  return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 });
}

/** Build the listing for the app at `root`. */
export function guardsReport(root: string, options: { configPath?: string } & GuardsDeps = {}): GuardsReport {
  const run = options.run ?? defaultRun;
  const loaded = loadConfig(root, options.configPath);
  const config = loaded.config;
  const file = "file" in loaded ? loaded.file : null;
  const configName = file ? path.relative(root, file) || path.basename(file) : "genesis.config.json";
  const surfaces = detectSurfaces(root, config);
  const packs = activePacks(config);
  const allow = config.allow ?? [];
  const notes: string[] = [];

  const required: RequiredRow[] = REQUIRED_GUARDS.map((g) => ({
    ...g,
    appliesBecause: surfaces.get(g.surface) ?? null,
    exceptions: allow.filter((a) => a.rule === g.id),
  }));

  const packages = discoverPackages(root);
  const genesisRules = preferRules(packages.filter((p) => !p.local));
  const requiredIds = new Set(REQUIRED_GUARDS.map((g) => g.id));
  const rows = new Map<DoctorPack, RuleRow[]>();
  const add = (rule: string, pack: DoctorPack) => {
    const set = config.rules?.[rule] ?? config.packageRules?.[rule]?.level;
    const level: RuleRow["level"] = set ?? (packs.has(pack) ? "default" : "off");
    const setBy = set
      ? `${config.rules?.[rule] ? "doctor.rules" : "doctor.packageRules"}["${rule}"] in ${configName}`
      : packs.has(pack)
        ? `doctor.packs ("${pack}") in ${configName}`
        : `off: add "${pack}" to doctor.packs, or set doctor.rules["${rule}"]`;
    const list = rows.get(pack) ?? [];
    list.push({ rule, pack, level, setBy });
    rows.set(pack, list);
  };
  for (const [rule, pack] of Object.entries(RULE_PACKS)) add(rule, pack);
  for (const r of genesisRules) if (!requiredIds.has(r.ruleId)) add(r.ruleId, SECURITY_PACKAGE_RULES.has(r.ruleId) ? "security" : "design");

  const packList: GuardsReport["packs"] = [...POLICY_PACKS, ...SURFACE_PACKS].map((pack) => ({ pack, on: packs.has(pack), rules: (rows.get(pack) ?? []).sort((a, b) => a.rule.localeCompare(b.rule)) }));

  const appRules: GuardsReport["appRules"] = [
    ...(config.patterns ?? []).map((p) => ({ rule: p.id, where: `doctor.patterns in ${configName}` })),
    ...(config.plugins ?? []).map((p) => ({ rule: typeof p === "string" ? p : p[0], where: `doctor.plugins in ${configName}` })),
    ...preferRules(packages.filter((p) => p.local)).map((r) => ({ rule: r.ruleId, where: `${r.package} (a local package's rules)` })),
  ];

  return {
    surfaces: [...surfaces].map(([surface, because]) => ({ surface, because })),
    required,
    validation: [...VALIDATION_RULES],
    notices: [...NOTICE_RULES],
    recommendations: [...RECOMMENDATION_RULES],
    packs: packList,
    appRules,
    exceptions: allow,
    ratchet: config.ratchet,
    other: otherGuards(root, run, options.network ?? true, notes),
    notes,
  };
}

function otherGuards(root: string, run: NonNullable<GuardsDeps["run"]>, network: boolean, notes: string[]): OtherGuard[] {
  const out: OtherGuard[] = [];
  const repoRoot = (() => {
    try {
      return run("git", ["rev-parse", "--show-toplevel"], root).trim() || root;
    } catch {
      return root;
    }
  })();
  const rel = (abs: string) => path.relative(root, abs).split(path.sep).join("/") || ".";

  // Workflow jobs: listed, not classified.
  const workflows = path.join(repoRoot, ".github", "workflows");
  if (existsSync(workflows)) {
    for (const name of readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f)).sort()) {
      const where = rel(path.join(workflows, name));
      try {
        const doc = parseYaml(readFileSync(path.join(workflows, name), "utf8")) as { jobs?: Record<string, { name?: unknown }> } | null;
        for (const [id, job] of Object.entries(doc?.jobs ?? {})) {
          out.push({ kind: "workflow", name: typeof job?.name === "string" ? job.name : id, where, detail: `job ${id}` });
        }
      } catch {
        notes.push(`${where} isn't valid YAML; its jobs aren't listed`);
      }
    }
  }

  // Rulesets: what GitHub requires before a merge.
  if (network) {
    try {
      const remote = run("git", ["remote", "get-url", "origin"], repoRoot).trim();
      const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote);
      if (!m) throw new Error("origin isn't a GitHub repository");
      const repo = `${m[1]}/${m[2]}`;
      const list = JSON.parse(run("gh", ["api", `repos/${repo}/rulesets`], repoRoot)) as Array<{ id: number; name: string }>;
      for (const r of list) {
        const detail = JSON.parse(run("gh", ["api", `repos/${repo}/rulesets/${r.id}`], repoRoot)) as {
          enforcement?: string;
          conditions?: { ref_name?: { include?: string[] } };
          rules?: Array<{ type: string; parameters?: { required_status_checks?: Array<{ context: string }> } }>;
        };
        const branches = detail.conditions?.ref_name?.include?.join(", ") ?? "";
        for (const rule of detail.rules ?? []) {
          const checks = rule.parameters?.required_status_checks?.map((c) => c.context);
          out.push({
            kind: "ruleset",
            name: checks?.length ? `required checks: ${checks.join(", ")}` : rule.type,
            where: `ruleset "${r.name}" (${r.id}) on ${branches || "?"}`,
            detail: `${detail.enforcement ?? "?"}; change it in the repository's Settings › Rules, or genesis repo protect`,
          });
        }
      }
    } catch (err) {
      notes.push(`rulesets not read (${(err as Error).message.split("\n")[0]}); run with gh signed in, or see the repository's Settings › Rules`);
    }
  } else {
    notes.push("rulesets not read (--offline)");
  }

  // Claude Code hooks and deny rules.
  for (const name of ["settings.json", "settings.local.json"]) {
    const file = path.join(repoRoot, ".claude", name);
    if (!existsSync(file)) continue;
    try {
      const json = JSON.parse(readFileSync(file, "utf8")) as { hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ command?: string }> }>>; permissions?: { deny?: string[] } };
      for (const [event, entries] of Object.entries(json.hooks ?? {})) {
        for (const e of entries ?? []) {
          for (const h of e.hooks ?? []) out.push({ kind: "claude-hook", name: `${event}${e.matcher ? ` (${e.matcher})` : ""}`, where: rel(file), ...(h.command ? { detail: h.command } : {}) });
        }
      }
      for (const d of json.permissions?.deny ?? []) out.push({ kind: "claude-deny", name: d, where: rel(file) });
    } catch {
      notes.push(`${rel(file)} isn't valid JSON`);
    }
  }

  // Git hooks.
  try {
    const hooksPath = run("git", ["config", "--get", "core.hooksPath"], repoRoot).trim();
    if (hooksPath) {
      const dir = path.resolve(repoRoot, hooksPath);
      const hooks = existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith(".")) : [];
      for (const h of hooks) out.push({ kind: "git-hook", name: h, where: rel(path.join(dir, h)), detail: "core.hooksPath" });
    }
  } catch {
    // No hooksPath set: git's own .git/hooks, which a clone doesn't share.
  }

  // The Vite plugin.
  for (const name of ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"]) {
    const file = path.join(root, name);
    if (existsSync(file) && /genesisDoctor\s*\(/.test(readFileSync(file, "utf8"))) {
      out.push({ kind: "vite-plugin", name: "genesisDoctor()", where: name, detail: "vite build fails on a required guard's error only (strict: true fails on every finding); remove the plugin to stop it" });
    }
  }

  // The release lane's approval before a store build: an opt-in gate the app set.
  try {
    if (readGenesisConfig(root)?.release?.approveBuilds) {
      out.push({ kind: "release", name: "a store build waits for approval on expo.dev (updates never wait)", where: "genesis.config.json release.approveBuilds", detail: "set it false to build without asking (docs/NATIVE-RELEASE.md, \"Approving a build\")" });
    }
  } catch {
    // An unreadable genesis.config.json: genesis doctor reports it.
  }

  // Vercel's build and ignore commands.
  const vercel = path.join(root, "vercel.json");
  if (existsSync(vercel)) {
    try {
      const json = JSON.parse(readFileSync(vercel, "utf8")) as { buildCommand?: string; ignoreCommand?: string };
      if (json.buildCommand) out.push({ kind: "vercel", name: "buildCommand", where: "vercel.json", detail: json.buildCommand });
      if (json.ignoreCommand) out.push({ kind: "vercel", name: "ignoreCommand", where: "vercel.json", detail: json.ignoreCommand });
    } catch {
      notes.push("vercel.json isn't valid JSON");
    }
  }
  return out;
}

/** The human-readable listing. */
export function formatGuards(report: GuardsReport): string {
  const lines: string[] = [];
  lines.push(`Surfaces: ${report.surfaces.map((s) => `${s.surface} (${s.because})`).join("; ")}`);
  lines.push("", "Required by Genesis (can't be switched off; one finding can be excepted with doctor.allow and a reason):");
  for (const surface of ["always", "database", "native"] as const) {
    const rows = report.required.filter((r) => r.surface === surface);
    const applies = rows[0]?.appliesBecause;
    lines.push(`  ${surface === "always" ? "Every app" : surface === "database" ? "Apps with a database" : "Native apps"}${applies ? "" : " (not this app)"}:`);
    for (const r of rows) {
      const ex = r.exceptions.length ? ` [${r.exceptions.length} exception${r.exceptions.length === 1 ? "" : "s"}]` : "";
      lines.push(`    ${r.id}${r.only === "errors" ? " (its errors)" : ""}: ${r.harm}. ${r.enforcedBy === "doctor" ? "genesis doctor" : (r.where ?? r.enforcedBy)}${ex}`);
    }
  }
  lines.push("", `Config validation (always on): ${report.validation.join(", ")}`);
  lines.push(`Notices (always on, info): ${report.notices.join(", ")}`);
  lines.push(`Recommendations (always on, info, never block; doctor.rules can switch one off): ${report.recommendations.join(", ")}`);
  lines.push("", "Opt-in doctor rules, by pack (doctor.packs turns a pack on; doctor.rules sets one rule):");
  for (const p of report.packs) {
    const on = p.rules.filter((r) => r.level !== "off");
    lines.push(`  ${p.pack}: ${p.on ? "on" : "off"}${p.rules.length ? ` (${on.length} of ${p.rules.length} rules running)` : ""}`);
    for (const r of p.rules) if (r.level !== "off" || p.on) lines.push(`    ${r.rule}: ${r.level === "default" ? "its default level" : r.level}, ${r.setBy}`);
  }
  if (report.appRules.length) {
    lines.push("", "The app's own rules (always run; the app wrote them):");
    for (const r of report.appRules) lines.push(`  ${r.rule}: ${r.where}`);
  }
  if (report.exceptions.length) {
    lines.push("", "Exceptions (doctor.allow):");
    for (const a of report.exceptions) lines.push(`  ${a.rule}${a.file ? ` in ${a.file}` : ""}${a.match ? ` (${a.match})` : ""}: ${a.reason}`);
  }
  if (report.ratchet) lines.push("", `Ratchet: ${report.ratchet === true ? "every rule" : report.ratchet.join(", ")} (doctor.ratchet): under --base, a rule's findings in unchanged files report as info`);
  const kinds: Array<[OtherGuard["kind"], string]> = [
    ["ruleset", "Repository rulesets"],
    ["workflow", "Workflow jobs (not classified: each can fail a check)"],
    ["claude-hook", "Claude Code hooks"],
    ["claude-deny", "Claude Code deny rules"],
    ["git-hook", "Git hooks"],
    ["vite-plugin", "Vite"],
    ["vercel", "Vercel"],
    ["release", "Native release"],
  ];
  for (const [kind, title] of kinds) {
    const items = report.other.filter((o) => o.kind === kind);
    if (!items.length) continue;
    lines.push("", `${title}:`);
    for (const o of items) lines.push(`  ${o.name}  (${o.where}${o.detail ? `; ${o.detail}` : ""})`);
  }
  for (const n of report.notes) lines.push(`! ${n}`);
  return lines.join("\n");
}
