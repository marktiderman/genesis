/**
 * Agent hooks that `genesis agents --hooks` writes into an app's `.claude/settings.json`.
 *
 * - A `SubagentStart` hook for Claude Code's Explore and Plan subagents, which start without the
 *   app's CLAUDE.md and AGENTS.md: it gives them the same Genesis rules and package guides the
 *   main agent reads (`genesis agents --hook subagent-start` prints them as hook output).
 * - The registry hooks (`registry-hooks.ts`): a `SessionStart` brief of what the app already has,
 *   and on a `Write` or `Edit` that creates a new view, route, component, migration or `define*`
 *   file, the closest existing pieces. They inform and never block.
 * - `permissions.deny` rules for secret files, which apply in cloud sessions too, with no install.
 *
 * Everything else in the settings file is the app's own and is left as it is.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import type { DeclaringPackage } from "./package-rules.js";
import type { DoctorContext } from "./types.js";
import { agentRules, packageGuides } from "./primitives.js";

export const SETTINGS_PATH = ".claude/settings.json";

/**
 * The command the hook runs. `--dir` points it at the app, so a session started in a subfolder still
 * gets the package guides. It fails open: with no install, the subagent simply starts without the rules.
 */
export const SUBAGENT_HOOK_COMMAND = '"$CLAUDE_PROJECT_DIR"/node_modules/.bin/genesis agents --hook subagent-start --dir "$CLAUDE_PROJECT_DIR" 2>/dev/null || true';

/** The registry hooks' commands: the same fail-open shape as the subagent hook. */
export const SESSION_START_HOOK_COMMAND = '"$CLAUDE_PROJECT_DIR"/node_modules/.bin/genesis agents --hook session-start --dir "$CLAUDE_PROJECT_DIR" 2>/dev/null || true';
export const PRE_TOOL_USE_HOOK_COMMAND = '"$CLAUDE_PROJECT_DIR"/node_modules/.bin/genesis agents --hook pre-tool-use --dir "$CLAUDE_PROJECT_DIR" 2>/dev/null || true';

/** The tools whose new files the PreToolUse hook looks at. */
export const PRE_TOOL_USE_MATCHER = "Write|Edit";

/** Seconds Claude Code waits for a registry hook before going on without it. */
export const REGISTRY_HOOK_TIMEOUT = 10;

/** The subagents that start without CLAUDE.md, so they need the rules handed to them. */
export const SUBAGENT_MATCHER = "Explore|Plan";

/** Secret files no agent should read: the deny rules apply everywhere, cloud sessions included. */
export const DENY_RULES = ["Read(./.env)", "Read(./.env.*)"];

/** The text a subagent receives: the rules, then where each installed package's guide is. */
export function subagentContext(root: string, packages: readonly DeclaringPackage[]): string {
  const guides = packageGuides(root, packages);
  return [
    "This is a Genesis app. Follow these rules (the app's AGENTS.md has the full guide):",
    ...agentRules().map((r) => `- ${r}`),
    ...(guides.length ? ["", "Package guides (they match the installed versions):", ...guides.map((g) => `- ${g.path}: ${g.when}`)] : []),
  ].join("\n");
}

/** `genesis agents --hook subagent-start`: the hook's JSON output. */
export function subagentHookOutput(root: string, packages: readonly DeclaringPackage[]): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: "SubagentStart", additionalContext: subagentContext(root, packages) } });
}

type HookEntry = { matcher?: string; hooks: { type: string; command?: string; timeout?: number }[] };
type Settings = {
  hooks?: Record<string, HookEntry[]>;
  permissions?: { deny?: string[]; [k: string]: unknown };
  [k: string]: unknown;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isGenesisHook = (h: { command?: string }) => typeof h.command === "string" && h.command.includes("genesis agents --hook");

/** Genesis's entry for each hook event it writes. */
const GENESIS_ENTRIES: Record<string, HookEntry> = {
  SubagentStart: { matcher: SUBAGENT_MATCHER, hooks: [{ type: "command", command: SUBAGENT_HOOK_COMMAND }] },
  SessionStart: { hooks: [{ type: "command", command: SESSION_START_HOOK_COMMAND, timeout: REGISTRY_HOOK_TIMEOUT }] },
  PreToolUse: { matcher: PRE_TOOL_USE_MATCHER, hooks: [{ type: "command", command: PRE_TOOL_USE_HOOK_COMMAND, timeout: REGISTRY_HOOK_TIMEOUT }] },
};
const GENESIS_EVENTS = Object.keys(GENESIS_ENTRIES);

/** Refuse a settings file whose shape we'd have to guess at, before anything is written. */
export function checkSettingsShape(settings: unknown): asserts settings is Settings {
  const fail = (msg: string): never => {
    throw new Error(`${SETTINGS_PATH}: ${msg}; fix it by hand, then run genesis agents --hooks again.`);
  };
  if (!isObject(settings)) fail("must be a JSON object");
  const s = settings as Record<string, unknown>;
  if (s.hooks !== undefined) {
    if (!isObject(s.hooks)) fail('"hooks" must be an object');
    for (const event of GENESIS_EVENTS) {
      const list = (s.hooks as Record<string, unknown>)[event];
      if (list === undefined) continue;
      if (!Array.isArray(list)) fail(`"hooks.${event}" must be a list`);
      for (const e of list as unknown[]) if (!isObject(e) || !Array.isArray(e.hooks) || !e.hooks.every(isObject)) fail(`each "hooks.${event}" entry needs a "hooks" list of objects`);
    }
  }
  if (s.permissions !== undefined) {
    if (!isObject(s.permissions)) fail('"permissions" must be an object');
    const deny = (s.permissions as Record<string, unknown>).deny;
    if (deny !== undefined && (!Array.isArray(deny) || !deny.every((d) => typeof d === "string"))) fail('"permissions.deny" must be a list of strings');
  }
}

/** The settings with Genesis's hook and deny rules in place; nothing of the app's own is removed. */
export function mergeAgentHooks(settings: Settings): Settings {
  checkSettingsShape(settings);
  const out: Settings = structuredClone(settings);
  const hooks = (out.hooks ??= {});
  for (const event of GENESIS_EVENTS) {
    // Remove only Genesis's own hook commands; an app hook sharing an entry with one stays.
    const others = (hooks[event] ?? [])
      .map((e) => ({ ...e, hooks: e.hooks.filter((h) => !isGenesisHook(h)) }))
      .filter((e) => e.hooks.length > 0);
    hooks[event] = [...others, structuredClone(GENESIS_ENTRIES[event]!)];
  }
  const permissions = (out.permissions ??= {});
  const deny = permissions.deny ?? [];
  permissions.deny = [...deny, ...DENY_RULES.filter((r) => !deny.includes(r))];
  return out;
}

/** `genesis agents --hooks`: write the hook and deny rules into `.claude/settings.json`. Returns the files it changed. */
export function writeAgentHooks(root: string): string[] {
  const content = agentHooksEdit(root);
  if (content === null) return [];
  const file = path.join(root, SETTINGS_PATH);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return [SETTINGS_PATH];
}

/** The `.claude/settings.json` text `genesis agents --hooks` would write, or null when it already holds it. Writes nothing. */
export function agentHooksEdit(root: string): string | null {
  const file = path.join(root, SETTINGS_PATH);
  const before = existsSync(file) ? readFileSync(file, "utf8") : null;
  let current: unknown = {};
  if (before !== null) {
    try {
      current = JSON.parse(before);
    } catch {
      throw new Error(`${SETTINGS_PATH} isn't valid JSON; fix it by hand, then run genesis agents --hooks again.`);
    }
  }
  checkSettingsShape(current);
  const after = `${JSON.stringify(mergeAgentHooks(current), null, 2)}\n`;
  if (before !== null && JSON.stringify(JSON.parse(before)) === JSON.stringify(JSON.parse(after))) return null;
  return after;
}

/**
 * Whether the app has Genesis's hook, and whether it's the current command: an app that adopted an
 * older one keeps it until `genesis agents --hooks` runs again. A settings file that can't be read is "none".
 */
export function agentHooksState(root: string): "none" | "ok" | "stale" {
  let settings: unknown;
  try {
    settings = JSON.parse(readFileSync(path.join(root, SETTINGS_PATH), "utf8"));
  } catch {
    return "none";
  }
  const start = isObject(settings) && isObject(settings.hooks) ? settings.hooks["SubagentStart"] : undefined;
  const commands = (Array.isArray(start) ? start : [])
    .flatMap((e) => (isObject(e) && Array.isArray(e.hooks) ? e.hooks : []))
    .filter((h): h is { command: string } => isObject(h) && isGenesisHook(h as { command?: string }))
    .map((h) => h.command);
  if (!commands.length) return "none";
  return commands.every((c) => c === SUBAGENT_HOOK_COMMAND) ? "ok" : "stale";
}

/** `agent-guide-stale`, for the hooks: an older Genesis hook command in `.claude/settings.json`. */
export function checkAgentHooks(ctx: DoctorContext): void {
  if (agentHooksState(ctx.root) === "stale") {
    ctx.report({ rule: "agent-guide-stale", level: "warn", file: SETTINGS_PATH, message: "has an older Genesis SubagentStart hook command; run genesis agents --hooks and commit the result" });
  }
}
