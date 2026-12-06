/**
 * `genesis doctor`: checks an app against the installed Genesis — local
 * primitives, forbidden imports, raw tags Genesis has components for,
 * literal colors, undefined tokens, shadowed exports, duplicate Genesis
 * installs and structural copies (hand-rolled sub-nav, local copies of
 * Genesis components, pages without a Genesis layout) — plus the app's own
 * pattern rules and rule plugins. The CLI and the Vite plugin both call
 * `runDoctor`.
 */
import * as path from "node:path";
import { buildCommands, runBuild } from "./build.js";
import { DoctorConfigError, loadConfig, META_RULES } from "./config.js";
import { globToRegExp } from "./glob.js";
import { loadGenesis } from "./genesis.js";
import { loadPatternRules } from "./patterns.js";
import { loadPlugins } from "./plugins.js";
import {
  BUILTIN_RULES,
  checkColors,
  checkImports,
  checkProjectLayout,
  checkRawTags,
  checkShadowedExports,
  checkTokens,
  unusedComponents,
} from "./rules.js";
import { checkNativePack } from "./native.js";
import { scanFiles } from "./scan.js";
import { checkPackagesPack } from "./packages.js";
import { checkSecurityPack, checkSupabasePack } from "./supabase.js";
import { checkVersionSkew } from "./versions.js";
import { checkDuplicatePackages, checkPeerRanges } from "./installs.js";
import { checkHandRolledSubNav, checkLocalGenesisCopies, checkPageLayouts } from "./structure.js";
import { checkIsoDateSlices } from "./dates.js";
import { checkRemovedScopeNames, checkStudioServerImports, checkTreeViews } from "./api-usage.js";
import { checkAppParts } from "./custom-views.js";
import { checkClientLayer } from "./client-layer.js";
import { checkDataAccess } from "./data-access.js";
import { checkRecommendations } from "./recommend.js";
import { checkStabilityImports } from "./stability.js";
import { discoverPackages, packageRuleIds, packageRulesPlugins, preferRules, unknownPackageRuleSettings } from "./package-rules.js";
import { allowGrew, applyRatchet, changedSince, configAtBase, countFindings, countKey, extensionsAdded, isRatcheted, originsSince, rulesWeakened, snapshotAtBase, touched } from "./ratchet.js";
import { applyExtensions, dedupeFindings } from "./extensions.js";
import { checkContracts } from "./contracts.js";
import { checkAgentGuide, primitivesSummary } from "./primitives.js";
import { checkAgentHooks } from "./agent-hooks.js";
import { checkOverlays } from "./overlays.js";
import { checkLockFiles } from "./lock-files.js";
import { checkDatabaseHome } from "./database.js";
import { checkConfigKeys, settingsCheck, type SettingsCheckOptions } from "./settings.js";
import { checkFigmaRoutesRule } from "./figma-routes.js";
import { checkMigrationDrift } from "./migration-drift.js";
import { missedValueCheck, STALE_DECLINED } from "./missed-value.js";
import { genesisBehindCheck } from "./behind.js";
import { allFixes, builtinFixes } from "../fix/registry.js";
import { attachFixes } from "../fix/engine.js";
import type { RegistryDeps } from "../upgrade/registry.js";
import { existsSync } from "node:fs";
import { detectSurfaces } from "./surfaces.js";
import { activePacks, NOTICE_RULES, packOf, RECOMMENDATION_RULES, requiredFinding, requiredRule, VALIDATION_RULES, type GuardSurface } from "./guards.js";
import type { DoctorConfig, DoctorContext, DoctorPack, DoctorPlugin, DoctorResult, Finding, FindingInput, ExtensionEntry, GenesisFacts, Level } from "./types.js";

/** Built-in rules ratcheted under --base without config (a deprecation, or a config Genesis now wants changed, lands on existing code). */
const RATCHETED_BY_DEFAULT = ["deprecated-import"] as const;

export type * from "./types.js";
export {
  DoctorConfigError,
  GenesisConfigError,
  loadConfig,
  readGenesisConfig,
  validateConfig,
  validateLinks,
  validateRepo,
  type GenesisConfigFile,
  type GenesisRepo,
  type GenesisLinks,
  type GenesisSupabase,
} from "./config.js";
export { loadGenesis, findPackageDir, parseExportNames, readPackageExports } from "./genesis.js";
export { parseRulesMarkdown } from "./patterns.js";
export { defineDoctorPlugin } from "./plugins.js";
export { BUILTIN_RULES } from "./rules.js";
export { globToRegExp } from "./glob.js";
export { nativeLayouts } from "./native.js";
export { sqlStatements } from "./supabase.js";
export { readReleaseManifest, type ReleaseManifest } from "./versions.js";
export { genesisInstalls, type GenesisInstall } from "./installs.js";
export { satisfies } from "./semver.js";
export { webRoutes, routesDir, type RouteFile } from "./routes.js";
export {
  discoverPackages,
  preferRules,
  ruleNamespace,
  validateDeclaration,
  clearPackageRulesCache,
  PackageDeclarationError,
  type DeclaringPackage,
  type PackageDeclaration,
  type PreferRule,
  type PrimitiveEntry,
  type ResolvedPreferRule,
} from "./package-rules.js";
export {
  primitivesCatalog,
  primitivesSummary,
  formatPrimitives,
  catalogTable,
  renderSkill,
  renderAgentsBlock,
  packageGuides,
  skillDescription,
  type PackageGuide,
  agentRules,
  CLAUDE_IMPORT,
  writeAgentGuide,
  agentGuideState,
  agentGuideEdits,
  BLOCKED_FIX,
  unlistedGuides,
  SKILL_PATH,
  type PrimitiveRow,
} from "./primitives.js";
export { changedSince } from "./ratchet.js";
export {
  REQUIRED_GUARDS,
  RULE_PACKS,
  VALIDATION_RULES,
  NOTICE_RULES,
  RECOMMENDATION_RULES,
  POLICY_PACKS,
  DEFAULT_PACKS,
  type RequiredGuard,
  type GuardSurface,
  type GuardEnforcer,
} from "./guards.js";
export { detectSurfaces } from "./surfaces.js";
export { guardsReport, formatGuards, type GuardsReport, type GuardsDeps } from "./guards-report.js";
export { applyExtensions, dedupeFindings, extensionProblem } from "./extensions.js";
export { postgresContract, postgresSource } from "./contracts.js";

export interface RunDoctorOptions {
  /** The app root. Default `process.cwd()`. */
  root?: string;
  /** Explicit config file (otherwise genesis.config.json, then package.json `genesis`). */
  configPath?: string;
  /** Use this config instead of reading one. Relative plugin paths resolve from `root`. */
  config?: DoctorConfig;
  /** Treat warnings as failures. */
  strict?: boolean;
  /** Run the app's typecheck and build after the checks. */
  build?: boolean;
  /** Pipe build output instead of inheriting the terminal (for --json). */
  quietBuild?: boolean;
  /** Reuse facts read earlier (the Vite dev server caches them). */
  genesis?: GenesisFacts;
  /** The git ref change checks compare against (`--base`): the packages pack's change gate and the ratchet. */
  base?: string;
  /** Files changed since `base`, app-relative, instead of asking git (tests, or a CI that already knows). */
  changedFiles?: string[];
  /** Run the supabase pack's contract check (it reads the database). Default true; the Vite plugin (build and dev) passes false. */
  contracts?: boolean;
  /** Run the figma-routes check (it reads the Figma file) when the config has a figma block. Default true; the Vite plugin passes false. */
  figma?: boolean;
  /**
   * Let `genesis-behind` reach npm and the advisory endpoints. Default false: the CLI turns it on
   * (not with `--offline`); the Vite plugin and tests leave it off, and the rule reads only its cache.
   */
  network?: boolean;
  /**
   * Load the fixes packages declare (`genesis.doctor.fixes`), which runs their modules. Default
   * true; the Vite plugin passes false and attaches the built-in fixes only.
   */
  packageFixes?: boolean;
  /** Test seams for `genesis-behind` (the npm lookups, fetch, gh, the clock, the cache file). */
  registry?: Omit<RegistryDeps, "network">;
  /**
   * Read the settings' database layer through the linked project (`--database`). Left out, it is
   * read when the app is linked and `network` is on.
   */
  database?: boolean;
  /** Test seam for the `settings` check's secret status and database reads (supabase, gh, eas). */
  stores?: Pick<SettingsCheckOptions, "run">;
}

export async function runDoctor(options: RunDoctorOptions = {}): Promise<DoctorResult> {
  const root = path.resolve(options.root ?? process.cwd());
  const loaded = options.config ? { config: options.config, dir: root } : loadConfig(root, options.configPath);
  const config = loaded.config;
  const genesis = options.genesis ?? loadGenesis(root, config);
  const files = scanFiles(root, config);

  const patterns = loadPatternRules(root, config.patterns, config.rulesDoc);
  const plugins = await loadPlugins(config.plugins, loaded.dir);
  const packages = discoverPackages(root);
  const packagePlugins = await packageRulesPlugins(packages);
  const fixes = options.packageFixes === false ? { fixes: builtinFixes(), problems: [] } : await allFixes(packages);
  const builtinIds = new Set<string>(BUILTIN_RULES);
  for (const p of config.patterns ?? []) {
    if (builtinIds.has(p.id) || META_RULES.has(p.id)) throw new DoctorConfigError(`doctor.patterns: "${p.id}" is a built-in rule id; pick another`);
  }

  const raw: FindingInput[] = [];
  const ctx: DoctorContext = { root, files, genesis, config, packages, ...(options.base ? { base: options.base } : {}), ...(options.strict ? { strict: true } : {}), report: (f) => raw.push(f) };
  const appChecks = [...packagePlugins, ...(patterns ? [patterns.plugin] : []), ...plugins];
  const surfaces = detectSurfaces(root, config);
  // doctor.network: false is --offline for good: genesis-behind reads only its cache.
  const behind = { ...options.registry, network: (options.network ?? false) && config.network !== false };
  const settings: SettingsCheckOptions = { network: behind.network, ...(options.database !== undefined ? { database: options.database } : {}), ...options.stores };
  await runChecks(ctx, [...builtinChecks(config, { contracts: options.contracts ?? true, figma: options.figma ?? true, behind, settings, surfaces }), ...appChecks]);
  for (const p of fixes.problems) raw.push({ rule: "package-rules-invalid", level: "warn", file: `${p.package}/package.json`, subject: p.package, message: `genesis.doctor.fixes: ${p.message}` });

  if (options.build) {
    const failure = runBuild(root, buildCommands(root, config), options.quietBuild ?? false);
    if (failure) raw.push(failure);
  }

  raw.push(...unknownPackageRuleSettings(config, packages, raw));

  // Under --base: the ratchet's changed files, and the config's allow, rules and packageRules against
  // the base's. When git can't compare, one ratchet-skipped notice: a warning when only the ratchet
  // was skipped (every rule ran at its full level), an error when the config went uncompared.
  // Built-in rules that land on existing code ratchet by default, so a Genesis upgrade never fails an
  // app's strict CI on files nobody touched: deprecations are moved file by file.
  const newOnly = new Set([...RATCHETED_BY_DEFAULT, ...(patterns?.newOnly ?? []), ...preferRules(packages).filter((r) => r.newOnly).map((r) => r.ruleId)]);
  let changed: Set<string> | null = null;
  let skipped = false;
  // A default-ratcheted rule asks git only when it found something, so an app with no deprecated
  // imports never sees a ratchet-skipped notice where git can't compare.
  const ratchetNeeded = newOnly.size > RATCHETED_BY_DEFAULT.length || raw.some((f) => (RATCHETED_BY_DEFAULT as readonly string[]).includes(f.rule));
  if (options.base && (ratchetNeeded || config.ratchet || config.extend?.length)) {
    changed = options.changedFiles ? new Set(options.changedFiles) : changedSince(root, options.base);
    skipped ||= !changed;
  }
  const configFile = "file" in loaded ? loaded.file : null;
  const guarded = (config.allow?.length ?? 0) + (config.extend?.length ?? 0) + Object.keys(config.rules ?? {}).length + Object.keys(config.packageRules ?? {}).length > 0;
  let configSkipped = false;
  let baseExtend: ExtensionEntry[] = [];
  if (options.base && configFile) {
    const before = configAtBase(root, options.base, options.configPath !== undefined ? configFile : undefined);
    if (before && before !== "absent") baseExtend = before.extend;
    // No doctor settings at the base (adopting the doctor): nothing to compare allow and rules with,
    // but every extension is new, and the review sees each.
    if (before === "absent") raw.push(...extensionsAdded(config.extend ?? [], [], options.base));
    if (before && before !== "absent") {
      raw.push(...allowGrew(config.allow ?? [], before.allow, options.base));
      raw.push(...rulesWeakened(config, before, options.base));
      raw.push(...extensionsAdded(config.extend ?? [], before.extend, options.base));
    }
    // Uncompared: an error when the config holds something to compare; nothing to say when it holds
    // none (no allow, extend, rules or packageRules can have weakened or grown).
    configSkipped = !before && guarded;
  }
  if (skipped || configSkipped) {
    raw.push(
      configSkipped
        ? { rule: "ratchet-skipped", level: "error", file: "genesis config", message: `couldn't compare allow, extend, rules and packageRules against ${options.base} (not a git repository, or the ref isn't fetched; in CI check out with fetch-depth: 0)` }
        : { rule: "ratchet-skipped", level: "warn", file: "genesis config", message: `couldn't compare against ${options.base} (not a git repository, or the ref isn't fetched); every rule ran at its full level` },
    );
  }
  const packageIds = packageRuleIds(packages);
  const gate: Gate = { surfaces: new Set(surfaces.keys()), packs: activePacks(config), namespaces: new Set(packages.filter((p) => !p.local).map((p) => p.namespace)) };
  const extensionCtx = { config, files, packages, raw };
  const configured = applyConfig(raw, config, packageIds, gate);
  let findings = applyExtensions(configured, extensionCtx);
  if (options.base && changed) {
    const isAppPath = (f: string) => existsSync(path.join(root, f));
    const origins = options.changedFiles ? new Map<string, string>() : originsSince(root, options.base);
    const originOf = (f: string) => origins.get(f) ?? f;
    // A changed file keeps a ratcheted rule's findings at their level only when it is new or has
    // more of them than at the merge base, and an extension the base had covers only the findings
    // its file had there: count them at the merge base, from the files as they were.
    const dueRules = new Set(findings.filter((f) => f.level !== "info" && isRatcheted(f.rule, config, newOnly) && isAppPath(f.file) && touched(f.file, changed!)).map((f) => f.rule));
    const heldExtensions = (config.extend ?? []).filter((e) => touched(e.file, changed!) && baseExtend.some((b) => b.rule === e.rule && (b.file === e.file || b.file === originOf(e.file))));
    for (const e of heldExtensions) dueRules.add(e.rule);
    const snapshot = dueRules.size ? snapshotAtBase(root, options.base, files, changed, originOf) : null;
    let baseCounts: Map<string, number> | undefined;
    if (snapshot) {
      const before: FindingInput[] = [];
      await runChecks({ ...ctx, files: snapshot.files, report: (f) => before.push(f) }, baseChecks(dueRules, packageIds, packagePlugins, () => [...builtinChecks(config, { contracts: false, figma: false, surfaces }).filter((c) => !HEAD_CONFIG_CHECKS.has(c.name)), ...appChecks]));
      // Counted before extensions: what an extension covers is what its file had.
      baseCounts = countFindings(applyConfig(before, config, packageIds, gate));
      if (heldExtensions.length) {
        const counts = baseCounts;
        const held = new Set(heldExtensions);
        findings = applyExtensions(configured, { ...extensionCtx, limit: (e) => (held.has(e) ? (counts.get(countKey(originOf(e.file), e.rule)) ?? 0) : undefined) });
      }
    }
    findings = applyRatchet(findings, { config, newOnly, changed, base: options.base, isAppPath, originOf, ...(snapshot && baseCounts ? { baseCounts, existedAtBase: snapshot.existed } : {}) });
  }
  // Every finding declares its fix: a registered one, or manual:<rule>.
  findings = attachFixes(dedupeFindings(findings), fixes.fixes, { root });
  const extensionsNew = (config.extend ?? []).filter((e) => findings.some((f) => f.rule === "extension-added" && f.file === e.file && f.subject === e.rule));
  const errors = findings.filter((f) => f.level === "error").length;
  const warnings = findings.filter((f) => f.level === "warn").length;
  const infos = findings.length - errors - warnings;
  return {
    ok: errors === 0 && !(options.strict && warnings > 0),
    root,
    genesis,
    findings,
    unused: unusedComponents(ctx),
    ruleCount: (patterns?.count ?? 0) + plugins.length,
    primitives: primitivesSummary(packages),
    errors,
    warnings,
    infos,
    ...(extensionsNew.length ? { extensionsAdded: extensionsNew } : {}),
  };
}

/**
 * Checks that read genesis.config.json from disk, the head's, not the merge base's: run at the base
 * they would count the head's findings as old, and ratchet a new `invalid-setting` down to info. They
 * stay out of the base pass, so each of their findings keeps its level.
 */
const HEAD_CONFIG_CHECKS: ReadonlySet<string> = new Set(["settings", "genesis-config-keys"]);

/**
 * The checks the merge base's pass runs: only the package rules when every rule it counts is a
 * package `prefer` rule (the usual case), else every check that reads the app's files.
 */
function baseChecks(rules: ReadonlySet<string>, preferIds: ReadonlySet<string>, packagePlugins: DoctorPlugin[], all: () => DoctorPlugin[]): DoctorPlugin[] {
  if ([...rules].every((r) => preferIds.has(r))) return packagePlugins.filter((p) => p.name === "package-rules");
  return all();
}

/** Run each check, turning a plugin's crash into a `plugin-error` finding (a config error still throws). */
async function runChecks(ctx: DoctorContext, checks: DoctorPlugin[]): Promise<void> {
  for (const plugin of checks) {
    try {
      await plugin.check(ctx);
    } catch (err) {
      if (err instanceof DoctorConfigError) throw err;
      ctx.report({ rule: "plugin-error", file: plugin.name, message: `rule plugin "${plugin.name}" threw: ${(err as Error).message}` });
    }
  }
}

/**
 * The built-in checks, in the order they run. A new built-in rule is a check
 * here plus its ids in BUILTIN_RULES (rules.ts); a pack's checks run only when
 * `packs` lists it.
 */
export function builtinChecks(config: DoctorConfig, options: { contracts?: boolean; figma?: boolean; behind?: RegistryDeps; settings?: SettingsCheckOptions; surfaces?: ReadonlyMap<GuardSurface, string> } = {}): DoctorPlugin[] {
  const listed = new Set(config.packs ?? []);
  // A surface the app didn't list as a pack runs for its required rules only (applyConfig drops the
  // rest). If the app isn't set up for the pack after all, it says the required guards didn't run, as a warning.
  const detected = (name: string, check: (ctx: DoctorContext) => void): DoctorPlugin => ({
    name,
    check: (ctx) => {
      try {
        check(ctx);
      } catch (err) {
        if (!(err instanceof DoctorConfigError)) throw err;
        ctx.report({ rule: "invalid-setting", level: "warn", file: "genesis config", subject: name, message: `the ${name} guards Genesis requires didn't run: ${err.message}` });
      }
    },
  });
  const surfacePacks: DoctorPlugin[] = [
    ...(listed.has("native") ? [{ name: "native", check: checkNativePack }] : options.surfaces?.has("native") ? [detected("native", checkNativePack)] : []),
    ...(listed.has("supabase") ? [{ name: "supabase", check: checkSupabasePack }] : options.surfaces?.has("database") ? [detected("supabase", checkSupabasePack)] : []),
    ...(listed.has("packages") ? [{ name: "packages", check: checkPackagesPack }] : []),
    ...(listed.has("security") ? [{ name: "security", check: checkSecurityPack }] : []),
  ];
  return [
    { name: "layout", check: checkProjectLayout },
    { name: "imports", check: checkImports },
    { name: "raw-tags", check: checkRawTags },
    { name: "colors", check: checkColors },
    { name: "tokens", check: checkTokens },
    { name: "shadowed-exports", check: checkShadowedExports },
    { name: "version-skew", check: checkVersionSkew },
    { name: "duplicate-packages", check: checkDuplicatePackages },
    { name: "peer-ranges", check: checkPeerRanges },
    { name: "hand-rolled-sub-nav", check: checkHandRolledSubNav },
    { name: "local-genesis-copies", check: checkLocalGenesisCopies },
    { name: "page-layouts", check: checkPageLayouts },
    { name: "iso-date-slices", check: checkIsoDateSlices },
    { name: "resource-view-trees", check: checkTreeViews },
    { name: "studio-server-imports", check: checkStudioServerImports },
    { name: "removed-scope-names", check: checkRemovedScopeNames },
    { name: "app-parts", check: checkAppParts },
    { name: "client-layer", check: checkClientLayer },
    { name: "data-access", check: checkDataAccess },
    { name: "recommendations", check: checkRecommendations },
    { name: "stability-imports", check: checkStabilityImports },
    { name: "agent-guide", check: (ctx: DoctorContext) => { checkAgentGuide(ctx); checkAgentHooks(ctx); } },
    { name: "overlays", check: (ctx: DoctorContext) => checkOverlays(ctx) },
    { name: "lock-files", check: checkLockFiles },
    { name: "database-elsewhere", check: checkDatabaseHome },
    { name: "settings", check: settingsCheck(options.settings ?? {}) },
    { name: "genesis-config-keys", check: checkConfigKeys },
    { name: "migration-drift", check: checkMigrationDrift },
    ...(config.rules?.["missed-value"] === "off" ? [] : [{ name: "missed-value", check: missedValueCheck() }]),
    // Its advisories are required, so it always runs (doctor.network: false reads only its cache).
    { name: "genesis-behind", check: genesisBehindCheck(options.behind ?? { network: false }) },
    ...surfacePacks,
    ...(options.figma !== false ? [{ name: "figma-routes", check: checkFigmaRoutesRule }] : []),
    ...(config.packs?.includes("supabase") && config.contracts && options.contracts !== false ? [{ name: "contracts", check: (ctx: DoctorContext) => checkContracts(ctx) }] : []),
  ];
}

/** What decides whether an opt-in rule runs: the app's surfaces, its packs and the Genesis packages' rule namespaces. */
interface Gate {
  surfaces: ReadonlySet<GuardSurface>;
  packs: ReadonlySet<DoctorPack>;
  namespaces: ReadonlySet<string>;
}

/**
 * Apply the recipe and the config: a required guard's findings (guards.ts) keep their level, and
 * config can't lower them; a validation rule's too. Any other built-in or Genesis package rule runs
 * only when its pack is on or `rules`/`packageRules` sets its level; the app's own rules always run.
 * Then `allow` exceptions, and exceptions that no longer match anything.
 */
function applyConfig(raw: FindingInput[], config: DoctorConfig, _packageIds: ReadonlySet<string>, gate: Gate): Finding[] {
  const allow = (config.allow ?? []).map((entry) => ({ entry, file: entry.file ? globToRegExp(entry.file) : null, used: false }));
  const out: Finding[] = [];
  const setLevel = (rule: string) => (META_RULES.has(rule) ? undefined : (config.rules?.[rule] ?? config.packageRules?.[rule]?.level));
  // Undefined: the rule doesn't run. Otherwise its level and whether it is required.
  const resolve = (input: FindingInput): { level: Level; required?: true } | undefined => {
    const reported = input.level ?? "error";
    const required = requiredFinding(input.rule, reported, gate.surfaces);
    if (required) return { level: required.escalate ? "error" : reported, required: true };
    if (VALIDATION_RULES.has(input.rule) || META_RULES.has(input.rule)) return { level: reported, required: true };
    if (NOTICE_RULES.has(input.rule)) return { level: reported };
    const setting = setLevel(input.rule);
    // A recommendation is info whatever config says: `off` drops it, and no level can make it fail.
    if (RECOMMENDATION_RULES.has(input.rule)) return setting === "off" ? undefined : { level: "info" };
    if (setting === "off") return undefined;
    if (setting) return { level: setting };
    const pack = packOf(input.rule, gate.namespaces);
    if (pack !== "app" && !gate.packs.has(pack)) return undefined;
    return { level: reported };
  };
  const resolvedFindings: Array<{ finding: Finding; exception: (typeof allow)[number] | undefined }> = [];
  for (const input of raw) {
    const resolved = resolve(input);
    if (!resolved) continue;
    const finding: Finding = {
      rule: input.rule,
      level: resolved.level,
      file: input.file,
      line: input.line ?? 0,
      message: input.message,
      ...(input.subject !== undefined ? { subject: input.subject } : {}),
      ...(resolved.required ? { required: true as const } : {}),
    };
    const exception = allow.find(
      (a) => !META_RULES.has(finding.rule) && !VALIDATION_RULES.has(finding.rule) && a.entry.rule === finding.rule && (!a.file || a.file.test(finding.file)) && (a.entry.match === undefined || a.entry.match === finding.subject),
    );
    resolvedFindings.push({ finding, exception });
  }
  // A required guard is excepted one finding at a time: an entry that would cover more than one of its
  // findings (a folder, or a file that holds several) covers none, and says so.
  const requiredCovered = new Map<(typeof allow)[number], number>();
  for (const { finding, exception } of resolvedFindings) {
    if (exception && finding.required && requiredRule(finding.rule)) requiredCovered.set(exception, (requiredCovered.get(exception) ?? 0) + 1);
  }
  for (const [a, count] of requiredCovered) {
    if (count < 2) continue;
    a.used = true;
    out.push({
      rule: "invalid-setting",
      level: "error",
      required: true,
      file: a.entry.file ?? "genesis config",
      line: 0,
      subject: a.entry.rule,
      message: `the allow entry for ${a.entry.rule} covers ${count} of its findings; Genesis requires this rule, so an exception names one finding: add its "match"`,
    });
  }
  for (const { finding, exception } of resolvedFindings) {
    if (exception && !((requiredCovered.get(exception) ?? 0) > 1 && finding.required && requiredRule(finding.rule))) {
      exception.used = true;
      continue;
    }
    out.push(finding);
  }
  // stale-exception is a rule of the process pack: on with it, or when `rules` sets its level.
  const staleLevel = config.rules?.["stale-exception"] ?? (gate.packs.has("process") ? undefined : "off");
  // Whether a rule runs at all here: an exception for a rule that doesn't run isn't stale, only idle.
  const runs = (rule: string) => {
    const g = requiredRule(rule);
    if (g && gate.surfaces.has(g.surface)) return true;
    const setting = setLevel(rule);
    if (setting) return setting !== "off";
    if (g) return false;
    const pack = packOf(rule, gate.namespaces);
    return pack === "app" || gate.packs.has(pack);
  };
  for (const a of allow) {
    if (staleLevel === "off" || a.used || !runs(a.entry.rule)) continue;
    out.push({
      rule: "stale-exception",
      level: staleLevel ?? "warn",
      file: a.entry.file ?? "genesis config",
      line: 0,
      subject: a.entry.rule,
      message: `the allow entry for ${a.entry.rule}${a.entry.match ? ` (${a.entry.match})` : ""} no longer matches anything; remove it`,
    });
  }
  return out.sort((x, y) => x.file.localeCompare(y.file) || x.line - y.line || x.rule.localeCompare(y.rule));
}

/** The human-readable report. `verbose` lists the components no file imports and each opportunity (`actions/*`); otherwise only their counts. */
export function formatReport(result: DoctorResult, options: { verbose?: boolean } = {}): string {
  const g = result.genesis;
  const lines = [
    `Genesis doctor: ${g.uiPackage}@${g.uiVersion}, ${g.components.length} components, ${g.tokens.size} tokens, ` +
      `${result.ruleCount} app rules; raw tags checked: ${[...g.rawTags.keys()].join(", ") || "none"}`,
  ];
  const opportunities = result.findings.filter((f) => RECOMMENDATION_RULES.has(f.rule));
  for (const f of result.findings) {
    if (RECOMMENDATION_RULES.has(f.rule)) continue;
    lines.push(`${f.level.toUpperCase().padEnd(5)} ${f.file}${f.line ? `:${f.line}` : ""}  [${(f.rules ?? [f.rule]).join(", ")}] ${f.message}${f.fix?.command ? `  → ${f.fix.command}` : ""}`);
  }
  lines.push(options.verbose ? `Available but unused (${result.unused.length}): ${result.unused.join(", ") || "none"}` : `Available but unused: ${result.unused.length} (genesis doctor --verbose lists them)`);
  // Features only: a stale doctor.declined entry is listed above but isn't one to adopt.
  const missed = [...new Set(result.findings.filter((f) => f.rule === "missed-value" && !(f.subject ?? "").startsWith(STALE_DECLINED)).map((f) => f.subject ?? f.file))];
  lines.push(
    missed.length
      ? `Missed value: ${missed.length} Genesis ${missed.length === 1 ? "feature" : "features"} unused or switched off: ${missed.join(", ")} (each is listed above with how to adopt it, or decline it in doctor.declined)`
      : "Missed value: none",
  );
  if (opportunities.length) {
    // One count per rule; each finding only with --verbose (an app can have hundreds, and this
    // report is also the message a failing doctor test prints).
    const byRule = new Map<string, number>();
    for (const f of opportunities) byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1);
    const counts = [...byRule].sort(([a], [b]) => a.localeCompare(b)).map(([rule, n]) => `${rule} ${n}`).join(", ");
    lines.push(
      `Opportunities (info, never fail a run): ${counts}; run genesis inventory for the list` +
        (options.verbose ? ":" : " (genesis doctor --verbose lists each)"),
    );
    if (options.verbose) for (const f of opportunities) lines.push(`  ${f.file}${f.line ? `:${f.line}` : ""}  [${f.rule}] ${f.message}`);
  }
  lines.push(`Primitives: ${result.primitives.rules} rules from ${result.primitives.packages} packages; see genesis catalog`);
  if (result.extensionsAdded?.length) {
    lines.push(`Extensions added on this branch (${result.extensionsAdded.length}); the pull request's review accepts each:`);
    for (const e of result.extensionsAdded) lines.push(`  ${e.file}  [${e.rule}] builds on ${e.buildsOn}: ${e.reason}${e.upstream ? ` (upstream: ${e.upstream})` : ""}`);
  }
  const info = result.infos ? `, ${result.infos} info` : "";
  lines.push(result.ok ? `PASS (${result.warnings} warnings${info})` : `FAIL (${result.errors} errors, ${result.warnings} warnings${info})`);
  return lines.join("\n");
}

/** The `--json` report: plain data, sets turned into sorted lists. */
export function toJson(result: DoctorResult) {
  return {
    ok: result.ok,
    genesis: `${result.genesis.uiPackage}@${result.genesis.uiVersion}`,
    errors: result.errors,
    warnings: result.warnings,
    infos: result.infos,
    findings: result.findings,
    unused: result.unused,
    primitives: result.primitives,
    ...(result.extensionsAdded ? { extensionsAdded: result.extensionsAdded } : {}),
  };
}

/** What `--print-genesis` shows: the facts every rule is derived from. */
export function genesisSummary(g: GenesisFacts) {
  return {
    package: `${g.uiPackage}@${g.uiVersion}`,
    components: g.components,
    tokens: [...g.tokens].sort(),
    rawTags: Object.fromEntries(g.rawTags),
    palette: g.palette,
    companions: Object.fromEntries(g.companions.map((c) => [`${c.package}@${c.version}`, c.components])),
  };
}

export { subagentContext, subagentHookOutput, mergeAgentHooks, writeAgentHooks, agentHooksEdit, agentHooksState, SETTINGS_PATH, SUBAGENT_HOOK_COMMAND, SESSION_START_HOOK_COMMAND, PRE_TOOL_USE_HOOK_COMMAND, DENY_RULES } from "./agent-hooks.js";
export { sessionStartContext, preToolUseContext, classifyNewFile, hookOutput, type HookInput, type NewPiece } from "./registry-hooks.js";
export { loadRegistry, cliRegistryQuery, queryHits, registryFilePath, type RegistryLite, type RegistryNodeLite, type RegistryQuery } from "./registry-port.js";
export { readUpgradeStatus, type UpgradeStatus, type Advisory, type RegistryDeps } from "../upgrade/registry.js";
export { defineFix, builtinFixes, loadFixes, allFixes } from "../fix/registry.js";
export { applyPlan, attachFixes, planFix, StalePlanError, FileConflictError, FixError } from "../fix/engine.js";
export type { Fix, FixPlan, FixPlanDraft, FixContext, ApplyContext, PlannedFile, PlannedCommand, VerifyResult } from "../fix/types.js";
