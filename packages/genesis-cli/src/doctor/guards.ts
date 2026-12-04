/**
 * The recipe: which guards every Genesis app follows, and which an app chooses.
 *
 * - **Required** ({@link REQUIRED_GUARDS}): a short list, each with the concrete harm it prevents (a
 *   security hole, production data loss, a broken production release) and where it is enforced.
 *   The doctor's required rules run in every app whose surface they apply to (`always`, an app
 *   with a database, a native app), whatever `packs` says, and config can't lower or switch them
 *   off; one finding can still be excepted with an `allow` entry and its reason. The list changes
 *   only in a major release, with the harm stated.
 * - **Validation** ({@link VALIDATION_RULES}): the config itself is readable. Always on.
 * - **Everything else** is opt-in. Each built-in rule belongs to one pack ({@link RULE_PACKS}); a
 *   rule runs when its pack is in `doctor.packs` or `doctor.rules` sets its level. Rules the app
 *   wrote itself (patterns, plugins, its local packages' rules) always run: the app chose them.
 *
 * `genesis guards` prints all of it, with where each is set and how to change it.
 */
import { existsSync } from "node:fs";
import * as path from "node:path";
import { databaseElsewhere } from "../blocks/database.js";
import { findPackageDir, NATIVE_UI_PACKAGE } from "./genesis.js";
import type { DoctorConfig, DoctorPack, Level } from "./types.js";

/** Where a required guard applies: every app, an app with a database, a native (Expo) app. */
export type GuardSurface = "always" | "database" | "native";

/** What enforces a required guard. */
export type GuardEnforcer = "doctor" | "runtime" | "ci-template" | "repo-protect" | "agent-hooks";

export interface RequiredGuard {
  /** The doctor rule id, a package rule id (`ai/ai-server-on-server`), or a name for a guard outside the doctor. */
  id: string;
  surface: GuardSurface;
  enforcedBy: GuardEnforcer;
  /** Only the findings the check reports at `error` are required; its other findings follow the rule's pack. */
  only?: "errors";
  /** Report every finding at `error` (a package rule declared at `warn`). */
  escalate?: true;
  /** The concrete harm it prevents. */
  harm: string;
  /** The incident or change behind it, when there is one. */
  incident?: string;
  /** Where it is switched (for guards outside the doctor). */
  where?: string;
}

/** Every guard Genesis requires. Changed only in a major release, with the harm stated. */
export const REQUIRED_GUARDS: readonly RequiredGuard[] = [
  // Every app.
  { id: "duplicate-genesis-package", surface: "always", enforcedBy: "doctor", only: "errors", harm: "two copies of a Genesis package ship: a provider from one is invisible to hooks from the other, so screens break at run time", incident: "#303" },
  { id: "resource-view-tree", surface: "always", enforcedBy: "doctor", harm: "a tree view with server or cursor paging throws on the screen" },
  { id: "studio-server-auth-import", surface: "always", enforcedBy: "doctor", harm: "a deep or CommonJS import of studio-server fails at run time (ERR_PACKAGE_PATH_NOT_EXPORTED)" },
  { id: "removed-scope-name", surface: "always", enforcedBy: "doctor", harm: "a view using a removed scope name refuses to load" },
  { id: "migration-pending", surface: "always", enforcedBy: "doctor", harm: "a block's package migration isn't in the app, so the deployed database lacks what the installed package needs" },
  { id: "genesis-behind", surface: "always", enforcedBy: "doctor", only: "errors", harm: "the installed Genesis has a high or critical security advisory" },
  { id: "ai/ai-server-on-server", surface: "always", enforcedBy: "doctor", escalate: true, harm: "AI server code in the browser bundle leaks model keys and prompts" },
  { id: "data-server/handler-on-server", surface: "always", enforcedBy: "doctor", escalate: true, harm: "the data server handler in the browser bundle exposes server-only code and credentials" },
  { id: "studio-server/handler-on-server", surface: "always", enforcedBy: "doctor", escalate: true, harm: "the studio server handler in the browser bundle exposes server-only code and credentials" },
  { id: "ai consent", surface: "always", enforcedBy: "runtime", harm: "personal data sent to a model vendor for someone who hasn't consented", where: "genesis-ai: a task's `consent` (refuses with no_consent)" },
  { id: "ai reads as the caller", surface: "always", enforcedBy: "runtime", harm: "a task reading data the caller can't see", where: "genesis-ai: `load` runs as the caller (refuses with forbidden)" },
  { id: "blocks write inside the app", surface: "always", enforcedBy: "runtime", harm: "path traversal: a block writing into .git, through a symlink or out of the app", where: "genesis-cli blocks/files.ts" },
  { id: "fetch guard", surface: "always", enforcedBy: "runtime", harm: "server-side request forgery: fetching private addresses, or unbounded bodies", where: "genesis-media fetchGuarded, the calendar feed fetch" },
  { id: "agents can't read .env", surface: "always", enforcedBy: "agent-hooks", harm: "a coding agent reading the app's secret files", where: "`genesis agents --hooks` writes permissions.deny into .claude/settings.json" },
  { id: "app CI: typecheck and test", surface: "always", enforcedBy: "ci-template", harm: "a pull request that doesn't build or pass its tests reaches production", where: "app-ci.yml (an empty script input skips a step)" },
  { id: "app CI: no pull_request_target", surface: "always", enforcedBy: "ci-template", harm: "pull request code running with the base repository's token", where: "app-ci.yml, supabase-ci.yml, genesis-upgrade.yml" },
  { id: "repo protect: no deletion or force push", surface: "always", enforcedBy: "repo-protect", harm: "history on the default branch lost or rewritten", where: "`genesis repo protect` (runs only when asked)" },
  { id: "repo protect: build and test required", surface: "always", enforcedBy: "repo-protect", harm: "a merge that doesn't build or pass reaches production", where: "`genesis repo protect` (runs only when asked)" },
  // An app with a database.
  { id: "migration-grants", surface: "database", enforcedBy: "doctor", harm: "a blanket function grant re-grants functions an earlier migration revoked, or exposes an unexposed function to anon or public" },
  { id: "migration-rls", surface: "database", enforcedBy: "doctor", harm: "an exposed table with row level security off is readable through the API (Supabase lint 0013, ERROR)" },
  { id: "migration-view-rls", surface: "database", enforcedBy: "doctor", harm: "an exposed view without security_invoker reads past row level security (Supabase lint 0010, ERROR)" },
  { id: "migration-definer-search-path", surface: "database", enforcedBy: "doctor", harm: "a SECURITY DEFINER function without a search_path can be hijacked to run as its owner (stricter than Supabase's WARN lint 0011, which covers every function)" },
  { id: "migration-testing-kit", surface: "database", enforcedBy: "doctor", harm: "the testing kit in a migration lets anyone sign in as anyone in production", incident: "#312" },
  { id: "migration-edited", surface: "database", enforcedBy: "doctor", harm: "an edited applied migration: the production schema silently diverges from the repository" },
  { id: "pgTAP in CI", surface: "database", enforcedBy: "ci-template", harm: "database tests (access rules, data integrity) not run before merge", where: "supabase-ci.yml (`pgtap: false` skips it)" },
  // A native app.
  { id: "release-lane-twice", surface: "native", enforcedBy: "doctor", harm: "two workflows release on the same push, so every release goes out twice" },
  { id: "release-lane-live", surface: "native", enforcedBy: "doctor", only: "errors", harm: "the release lane can't start, so a merge ships nothing" },
  { id: "preview-environment", surface: "native", enforcedBy: "doctor", harm: "pull request previews read the release's secrets (EXPO_TOKEN and others)" },
  { id: "eas-workflow-size", surface: "native", enforcedBy: "doctor", harm: "EAS refuses a workflow over 16 KiB, so the release never runs" },
  { id: "expo-native-deps", surface: "native", enforcedBy: "doctor", only: "errors", harm: "react-native or expo-modules-core outside the SDK's range crashes the app at launch" },
  { id: "native release: main's reviewed commit", surface: "native", enforcedBy: "ci-template", harm: "releasing a commit that wasn't reviewed, or a dirty checkout", where: "native-release.yml, deploy-production.yml" },
  { id: "native rollout health", surface: "native", enforcedBy: "ci-template", harm: "promoting an update that crashes (under 200 launches or over 1% failures)", where: "rollout.yml and rollout-health.mjs" },
];

/** Rules about the config being readable: always on, never lowered. */
export const VALIDATION_RULES: ReadonlySet<string> = new Set(["invalid-setting", "extension-invalid", "plugin-error", "package-rules-invalid", "build"]);

/** The opt-in policy packs (beside the surface packs `supabase`, `native`, `packages` and `security`). */
export const POLICY_PACKS = ["recommended", "design", "process"] as const;

/**
 * Packs an app gets when `doctor.packs` is left out: none. Everything outside the required set is
 * the app's choice.
 */
export const DEFAULT_PACKS: readonly DoctorPack[] = [];

/** Which pack each built-in rule belongs to (its non-required findings, for a required rule with `only`). */
export const RULE_PACKS: Readonly<Record<string, DoctorPack>> = {
  // recommended: correctness, few false positives
  "undefined-token": "recommended",
  "iso-date-slice": "recommended",
  "version-skew": "recommended",
  "peer-range-mismatch": "recommended",
  "deprecated-import": "recommended",
  "migration-drift": "recommended",
  "setting-requires": "recommended",
  "secret-missing": "recommended",
  "platform-admin-missing": "recommended",
  "genesis-config-unknown-key": "recommended",
  "database-elsewhere": "recommended",
  "genesis-behind": "recommended",
  "duplicate-genesis-package": "recommended",
  // design: how screens are built
  "local-primitives": "design",
  "figma-routes": "design",
  "forbidden-import": "design",
  "raw-tag": "design",
  "palette-color": "design",
  "arbitrary-color": "design",
  "raw-color": "design",
  "shadowed-export": "design",
  "hand-rolled-sub-nav": "design",
  "local-genesis-copy": "design",
  "page-layout": "design",
  "app-part-colors": "design",
  "app-part-name": "design",
  "custom-view-states": "design",
  "client/layer": "design",
  "client/one-view-per-resource": "design",
  // process: the repository's own housekeeping, and the ratchet over the config
  "missed-value": "process",
  "agent-guide-stale": "process",
  "overlay-unmarked": "process",
  "overlay-invalid": "process",
  "overlay-behind": "process",
  "lock-files": "process",
  "ratchet-skipped": "process",
  "allow-grew": "process",
  "rules-weakened": "process",
  "extension-added": "process",
  "stale-extension": "process",
  "stale-exception": "process",
  // security: opt-in security rules
  "data-api-schemas": "security",
  "security-skipped": "security",
  "data/declared-access": "security",
  "data/access-rule-tests": "security",
  // supabase pack (its required rules are above)
  "exposed-schema-created-later": "supabase",
  "contracts-stale": "supabase",
  // native pack
  "native-raw-primitive": "native",
  "native-literal-color": "native",
  "native-custom-header": "native",
  "native-screen-layout": "native",
  "store-readiness": "native",
  "eas-placeholder": "native",
  "fingerprint-plugin-files": "native",
  "release-lane-live": "native",
  "expo-native-deps": "native",
  // packages pack
  "package-app-import": "packages",
  "package-undeclared-dependency": "packages",
  "package-migration-test": "packages",
  "package-migration-number": "packages",
  "package-migration-edited": "packages",
  "package-export-missing": "packages",
  "package-block-invalid": "packages",
  "package-doctor-declaration": "packages",
};

/** Genesis package rules that belong to the security pack; the others belong to design. */
export const SECURITY_PACKAGE_RULES: ReadonlySet<string> = new Set(["forms/server-check-on-server", "connect/secrets-use-connect", "supabase/client-from-genesis"]);

const REQUIRED_BY_ID = new Map(REQUIRED_GUARDS.filter((g) => g.enforcedBy === "doctor").map((g) => [g.id, g]));

/** The required doctor rule with this id, whatever the surface. */
export function requiredRule(rule: string): RequiredGuard | undefined {
  return REQUIRED_BY_ID.get(rule);
}

/** A rule whose every finding is required: config can't set it at all. */
export function isFullyRequired(rule: string): boolean {
  const g = REQUIRED_BY_ID.get(rule);
  return g !== undefined && g.only === undefined;
}

/** The required guard a finding falls under in an app with these surfaces, if any. */
export function requiredFinding(rule: string, level: Level, surfaces: ReadonlySet<GuardSurface>): RequiredGuard | undefined {
  const g = REQUIRED_BY_ID.get(rule);
  if (!g || !surfaces.has(g.surface)) return undefined;
  if (g.only === "errors" && level !== "error") return undefined;
  return g;
}

/**
 * The pack a rule belongs to: a built-in's from {@link RULE_PACKS}, a Genesis package rule's
 * (its namespace is a Genesis package's) `security` or `design`, or `"app"` for the app's own rules.
 */
export function packOf(rule: string, genesisNamespaces: ReadonlySet<string>): DoctorPack | "app" {
  const builtin = RULE_PACKS[rule];
  if (builtin) return builtin;
  const slash = rule.indexOf("/");
  if (slash > 0 && genesisNamespaces.has(rule.slice(0, slash))) return SECURITY_PACKAGE_RULES.has(rule) ? "security" : "design";
  return "app";
}

/** The packs an app runs: `doctor.packs`, or {@link DEFAULT_PACKS} when it is left out. */
export function activePacks(config: Pick<DoctorConfig, "packs">): ReadonlySet<DoctorPack> {
  return new Set(config.packs ?? DEFAULT_PACKS);
}

/** Why each surface applies to this app, or nothing when it doesn't. */
export function detectSurfaces(root: string, config: Pick<DoctorConfig, "packs" | "supabase">): Map<GuardSurface, string> {
  const out = new Map<GuardSurface, string>([["always", "every Genesis app"]]);
  const packs = config.packs ?? [];
  const migrations = config.supabase?.migrations ?? "supabase/migrations";
  if (packs.includes("supabase")) out.set("database", `"supabase" is in doctor.packs`);
  else if (existsSync(path.join(root, migrations)) && !databaseElsewhere(root)) out.set("database", `${migrations} exists`);
  if (packs.includes("native")) out.set("native", `"native" is in doctor.packs`);
  else if (existsSync(path.join(root, "eas.json")) && findPackageDir(root, NATIVE_UI_PACKAGE)) out.set("native", `eas.json exists and ${NATIVE_UI_PACKAGE} is installed`);
  return out;
}
