/**
 * `genesis upgrade`: move every `@marktiderman/genesis*` dependency to one
 * Genesis release together, then bring the files Genesis owns in the app up
 * to that release.
 *
 * 1. The release: the umbrella's `versions.json` for the version asked for
 *    (default npm `latest`), as the genesis-upgrade workflow reads it; the
 *    bump itself is the workflow's own code (bump-core.mjs).
 * 2. Codemods, only for a package that moves across a version a codemod is
 *    declared for (codemods.ts).
 * 3. Install (then, for pnpm, Genesis's release-age excludes become one entry of exact versions per
 *    package, which a frozen install reads, and a dedupe), then refresh owned files (templates, Edge Functions, skills,
 *    pgTAP tests) by a three-way decision (blocks/owned.ts), replace AGENTS.md
 *    fragments, copy skills a block gained, and report new package migrations
 *    (`genesis migrate` copies them).
 *    With Bun, bun.lock first drops nested copies of Genesis packages the root's version now
 *    satisfies (Bun keeps them across installs, so the app would run two copies) and the
 *    workspaces of overlays the upgrade deleted (blocks/bun-lock.ts), and the summary says to reinstall.
 * 4. What's generated from the installed packages: the agent guide (when the app has it) and
 *    `features build` (when it has a registry), and the exports the release gained that the app
 *    builds by hand, named ahead of the doctor's `shadowed-export`.
 * 5. The doctor, then a summary, or with `--pr` a branch, a commit and a pull request.
 *
 * It starts only with the app's dependencies installed: the installed packages are the base an
 * edited owned file merges against, and without them every edit would land in a .genesis-next.
 *
 * An app whose database files live elsewhere (genesis.config.json `supabase`) plans no
 * migrations and neither refreshes nor adds files under supabase/: the summary says where to
 * run genesis upgrade for them. Lock entries under supabase/ are left as they are.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { agentsFragment, ownedWrites, pinGenesisImports, registryFile, sourceMigrations } from "../blocks/add.js";
import { mergeFragment } from "../blocks/agents.js";
import { appFolderOf, folderSubstitutions, isRepositoryWorkflow, renderOwned, unprefixedTemplatePaths } from "../blocks/app-folder.js";
import { catalogBlocks, findBlock, installedGenesis, packageDir, packageVersion } from "../blocks/discover.js";
import { isPlainFolder } from "../doctor/config.js";
import { agentGuideState, writeAgentGuide } from "../doctor/primitives.js";
import { clearPackageRulesCache, discoverPackages } from "../doctor/package-rules.js";
import { appBlocksSwitchedOff, blockOfSource, switchedOffNote } from "../blocks/starter-features.js";
import { readApp, readPackageFile, replaceApp, sha256 } from "../blocks/files.js";
import { APP_FOLDER_PLACEHOLDER, starterIdentity } from "../blocks/init-native.js";
import { LOCK_FILE, parseSource, readLock, substitute, writeLock } from "../blocks/lock.js";
import { planMigrations, providingMigrations, TESTS_DIR } from "../blocks/migrations.js";
import { addThereCommand, databaseElsewhere, elsewhereNote, isSupabasePath, migrationsMissingThere } from "../blocks/database.js";
import { copyOwned, ownedKeyProblem, refreshOwned, type RefreshOutcome } from "../blocks/owned.js";
import { localPackageNames } from "../blocks/local.js";
import { dedupeCommand, detectPackageManager, findLockfile, installCommand, run, shellLine } from "../blocks/pm.js";
import { starterDir, templatesDir } from "../blocks/templates.js";
import { checkEasEnvironment, checkGithubLink, type EasEnvironmentState, type GithubLink } from "../blocks/eas-link.js";
import { adoptTemplates, bumpCallerPins, calledWorkflows, currentSource, githubLaneInPlace, githubLaneState, moveToEasHold, previewMoveHold, previewsInReleaseEnvironment, githubReleaseWorkflows, hasPushTrigger, MOVED_TEMPLATES, NATIVE_RELEASE_PATH, pushTriggeredEasWorkflows, competingReleaseWorkflows, isDedicatedWorkflow, lookupPin, missingTemplateSets, ownedDir, releaseContext, renderPin, repositoryRoot, resolveTemplateNames, TEMPLATE_SETS, type ReleasePin } from "../blocks/release.js";
import { renderRelease, type ReleaseContext } from "../blocks/release-render.js";

/** Whether a workflow pins its Genesis caller of `workflow` to `release` or a later one (by the `# @marktiderman/genesis@<version>` beside it, or the same commit). */
function pinsAtLeast(text: string, workflow: string, release: ReleasePin): boolean {
  const escaped = workflow.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const callers = [...text.matchAll(new RegExp(`/${escaped}@([0-9a-f]{40})\\s*#\\s*@marktiderman/genesis@(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)`, "g"))];
  return callers.length > 0 && callers.every((m) => (release.sha !== "" && m[1] === release.sha) || compareVersions(m[2]!, release.version) >= 0);
}

/** The old lane's push-triggered workflow, which the new lane's version replaces only on adoption. */
const OLD_LANE_FILE = ".eas/workflows/deploy-production.yml";
const PREVIEW_FILE = ".eas/workflows/pr-preview.yml";
import { bumpPackageJson, bumpSummary, compareVersions, normaliseReleaseAgeExcludes, pnpmReadsExactExcludes, pnpmWorkspaceFile, releaseAgeExcludeProblems, tidyLocked, UMBRELLA, type BumpChange, type BumpSkip } from "./bump-core.mjs";
import { breakLines, fetchChangelog, type ChangelogReader } from "./changelog.js";
import { codemodInstallNote, codemodsFor, uncoveredBreaks, CODEMODS, type Codemod } from "./codemods.js";
import { CONFIG_PACKAGE, FEATURES_RENAMED_CODEMOD } from "./rename-features.js";
import { componentValues, handBuiltSwaps, swapLines, type HandBuiltSwap } from "./new-exports.js";
import { applyOverlayPlans, gitUpstream, overlayChecklist, planOverlays, type OverlayLockEdit, type OverlayPlan, type UpstreamSource } from "./overlays.js";
import { BUN_LOCK, readBunLock, removeBunLockEntries, staleNestedEntries, type StaleNestedEntry } from "../blocks/bun-lock.js";

export interface ReleaseLookup extends ChangelogReader {
  /** The umbrella's version and versions.json for a version or dist-tag. */
  release(target: string): { version: string; packages: Record<string, string> };
  /** npm `latest` of a package the umbrella doesn't list, or null. */
  latest(name: string): string | null;
}

export interface UpgradeOptions {
  root: string;
  /** How the EAS project's GitHub link is checked before a move to EAS's release trigger (default: Expo's API, eas-link.ts). */
  checkGithubLink?: (root: string) => Promise<GithubLink>;
  /** How the previews' own EAS environment is checked before an old pr-preview.yml moves to it (default: Expo's API). */
  checkEasEnvironment?: (root: string, name: string) => Promise<EasEnvironmentState>;
  /** An exact umbrella version or a dist-tag. Default `latest`. */
  version?: string;
  /** Read the release from this versions.json instead of npm. */
  manifest?: string;
  dryRun?: boolean;
  /** Reinstall after the bump (default true), or install this way (tests). */
  install?: boolean | ((root: string) => void);
  /**
   * After the install, collapse duplicate installs (`pnpm dedupe`, `npm dedupe`; bun and yarn are
   * skipped). Default: on with the real install, off with an install function; or dedupe this way (tests).
   */
  dedupe?: boolean | ((root: string) => void);
  doctor?: boolean;
  /** Regenerate the agent guide after, when the app has it (default true). */
  agents?: boolean;
  /** Run `features build` after, when the app has a registry (default true). */
  featuresBuild?: boolean;
  /**
   * Make the app's registry build itself (a postinstall, and genesisRegistry() beside genesisDoctor()
   * in its Vite config), then rebuild it: packages bring collectors (default true).
   */
  registryBuild?: boolean;
  /** Leave every owned file the app changed as it is (the new text goes to .genesis-next), without merging. */
  keepMine?: boolean;
  /** Open a pull request. */
  pr?: boolean;
  lookup?: ReleaseLookup;
  codemods?: readonly Codemod[];
  /** Where overlays' upstream source is read (default: the Genesis repository's release tags). */
  upstream?: UpstreamSource;
  /** The Genesis repository whose tags hold overlays' upstream source (default: the public one). */
  genesisRepo?: string;
  /**
   * The commit a Genesis release is tagged at, written into the CI callers (`GENESIS_SHA`); null
   * when unknown. Default: the Genesis repository's tags (`git ls-remote`).
   */
  pin?: (version: string) => ReleasePin | null;
  /** The pnpm version the install ran (default: `pnpm --version` in the app); null when unknown. */
  pnpmVersion?: () => string | null;
  log?: (msg: string) => void;
}

export interface UpgradeReport {
  version: string;
  changes: BumpChange[];
  skipped: BumpSkip[];
  codemods: { id: string; files: string[] }[];
  breaks: BumpChange[];
  refreshed: RefreshOutcome[];
  added: string[];
  /** Locked blocks left out because their starter.config.ts switch is off, with why. */
  switchedOff: string[];
  newMigrations: string[];
  /** Exports the release gained that the app builds by hand, each a swap to make. */
  swaps: HandBuiltSwap[];
  doctor: "passed" | "failed" | "not run";
  files: string[];
  summary: string;
  pr?: string;
  /** Each overlay rebased onto the release (overlays.ts), with its checklist. */
  overlays: OverlayPlan[];
  /** Owned files the upgrade removed (with a dry run, would remove), as shown from the app: the GitHub release workflow an app retires for EAS's trigger. */
  removed?: string[];
  /** The app is on the old push-triggered EAS lane: its deploy-production.yml was held, and the summary says how to adopt the new lane. */
  oldLane?: boolean;
  /** The release the CI callers now pin. */
  pin?: ReleasePin;
  /** What the upgrade dropped from bun.lock (with a dry run, would drop): nested Genesis copies the root's version satisfies, and deleted overlays' workspaces. */
  bunLock?: { file: string; pruned: StaleNestedEntry[]; workspaces: string[]; reinstalled: boolean };
}

/** Drops bun.lock's stale nested Genesis copies (blocks/bun-lock.ts); what it dropped (with `dryRun`, would drop), or null. */
function pruneBunLock(root: string, want: (name: string) => string | null | undefined, dryRun: boolean): { file: string; pruned: StaleNestedEntry[] } | null {
  const found = findLockfile(root);
  if (found?.pm !== "bun") return null;
  const text = readBunLock(found.dir);
  if (text === null) return null;
  let pruned: StaleNestedEntry[];
  try {
    pruned = staleNestedEntries(text, want);
  } catch {
    return null; // a bun.lock this can't read: bun install reports it
  }
  if (!pruned.length) return null;
  if (!dryRun) writeFileSync(path.join(found.dir, BUN_LOCK), removeBunLockEntries(text, { packages: pruned.map((p) => p.key) }));
  return { file: path.relative(root, path.join(found.dir, BUN_LOCK)).split(path.sep).join("/"), pruned };
}

const EXACT_OR_TAG = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;

function npm(args: string[], cwd: string, timeout?: number): string {
  return execFileSync("npm", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...(timeout ? { timeout } : {}) }).trim();
}

/**
 * The workflow's lookup: npm view for the version, the published tarball for versions.json.
 * `timeoutMs` bounds each `npm view` of `latest` (genesis-behind's deadline); a timeout reads as unpublished.
 */
export function npmLookup(cwd: string, options: { timeoutMs?: number } = {}): ReleaseLookup {
  const latest = new Map<string, string | null>();
  return {
    release(target) {
      if (!EXACT_OR_TAG.test(target)) throw new Error(`--version must be an exact version or a dist-tag, not "${target}"`);
      const version = JSON.parse(npm(["view", `${UMBRELLA}@${target}`, "version", "--json"], cwd) || "null") as unknown;
      if (typeof version !== "string") throw new Error(`${UMBRELLA}@${target} is not one published version`);
      const tmp = mkdtempSync(path.join(tmpdir(), "genesis-umbrella-"));
      try {
        const [packed] = JSON.parse(npm(["pack", `${UMBRELLA}@${version}`, "--pack-destination", tmp, "--json"], cwd)) as { filename: string }[];
        execFileSync("tar", ["-xzf", path.join(tmp, packed!.filename), "-C", tmp, "package/dist/versions.json"]);
        const manifest = JSON.parse(readFileSync(path.join(tmp, "package/dist/versions.json"), "utf8")) as { version: string; packages: Record<string, string> };
        if (manifest.version !== version) throw new Error(`${UMBRELLA}@${version} ships a versions.json for ${manifest.version}`);
        return manifest;
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
    latest(name) {
      if (!latest.has(name)) {
        let v: unknown = null;
        try {
          v = JSON.parse(npm(["view", `${name}@latest`, "version", "--json"], cwd, options.timeoutMs) || "null");
        } catch {
          // Not published.
        }
        latest.set(name, typeof v === "string" ? v : null);
      }
      return latest.get(name)!;
    },
    changelog: fetchChangelog,
  };
}

/** Stops before anything is written when the app's dependencies aren't installed: a clear way on, not a failure further down. */
function checkInstalled(root: string, options: Pick<UpgradeOptions, "install" | "doctor" | "dryRun">): void {
  // Needed for the merge bases, or for a doctor no install will come before.
  const noInstall = options.install === false || options.dryRun;
  if (!Object.keys(readLock(root).files).length && !(noInstall && options.doctor !== false)) return;
  const text = readApp(root, "package.json");
  if (text === null) return;
  let pkg: Record<string, Record<string, string> | undefined>;
  try {
    pkg = JSON.parse(text) as typeof pkg;
  } catch {
    return; // The bump reports a package.json it can't read.
  }
  const declared = ["dependencies", "devDependencies", "optionalDependencies"].some((s) => Object.keys(pkg[s] ?? {}).some((name) => name.startsWith("@marktiderman/genesis")));
  if (!declared || installedGenesis(root).size) return;
  throw new Error(`This app's dependencies aren't installed: package.json lists Genesis packages, but none is in node_modules. Run \`${shellLine(installCommand(detectPackageManager(root)))}\`, then genesis upgrade again. Nothing was changed. (The upgrade merges your edits to owned files against the installed versions, and the doctor reads them.)`);
}

function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * Rewrites pnpm-workspace.yaml's Genesis release-age excludes as one entry of exact versions per
 * package, without the versions the lockfile beside it no longer holds; true when it changed.
 */
function tidyReleaseAgeExcludes(file: string): boolean {
  const before = readText(file);
  if (before === null) return false;
  const dir = path.dirname(file);
  const after = normaliseReleaseAgeExcludes(before, tidyLocked(before, readText(path.join(dir, "pnpm-lock.yaml")), readText(path.join(dir, ".npmrc"))));
  if (after === before) return false;
  writeFileSync(file, after);
  return true;
}

/** The repository's top level (its real path), or null outside git. */
function gitTopLevel(root: string): string | null {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return top ? realpathSync(top) : null;
  } catch {
    return null;
  }
}

/** The app's folder from the repository's root ("" at the root), or null outside git. */
function folderBelowTopLevel(root: string): string | null {
  const real = realpathSync(root);
  const top = gitTopLevel(real);
  return top === null ? null : path.relative(top, real).split(path.sep).join("/");
}

const inside = (dir: string, file: string) => {
  const rel = path.relative(dir, file);
  return rel === "" || (rel.split(path.sep)[0] !== ".." && !path.isAbsolute(rel));
};

/**
 * Where pnpm writes its excludes for an install in `root`: the nearest pnpm-workspace.yaml at or
 * above the app, as pnpm finds it, but never above the repository's top level (a file outside the
 * repository is neither rewritten nor committed by --pr); else beside the lockfile (a standalone
 * app, where pnpm creates it), or in the app when the lockfile is outside the repository.
 */
export function pnpmWorkspaceFileFor(root: string): string {
  const real = realpathSync(root);
  const top = gitTopLevel(real);
  const lockDir = findLockfile(real)?.dir;
  const fallback = lockDir && (!top || inside(top, lockDir)) ? lockDir : real;
  return pnpmWorkspaceFile(real, fallback, { exists: existsSync, join: path.join, dirname: path.dirname }, top ?? undefined);
}

/** `pnpm --version` in the app (its packageManager pin applies), or null. */
function pnpmVersionIn(root: string): string | null {
  try {
    return execFileSync("pnpm", ["--version"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

/** pnpm's strict-mode refusal: a version younger than minimumReleaseAge, which the app set itself. */
const NOT_MATURE = "ERR_PNPM_NO_MATURE_MATCHING_VERSION";

/** The install failed because pnpm's strict mode refused young Genesis versions: a clear way on. */
export function releaseAgeError(output: string): Error | null {
  if (!output.includes(NOT_MATURE)) return null;
  const young = [...new Set([...output.matchAll(/(@marktiderman\/genesis(?:-[a-z0-9-]+)?@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?) was published/g)].map((m) => m[1]!))];
  return new Error(
    [
      `pnpm refused the new Genesis versions (${NOT_MATURE}): they are younger than this app's \`minimumReleaseAge\`, and with \`minimumReleaseAge\` set, pnpm installs nothing younger (strict mode).`,
      ...(young.length ? ["", ...young.map((v) => `  ${v}`)] : []),
      "",
      "genesis upgrade doesn't loosen that for you. Either:",
      "- wait until those versions are old enough, then run genesis upgrade again; or",
      `- add them to \`minimumReleaseAgeExclude\` in pnpm-workspace.yaml, exact versions, one entry per package ('@marktiderman/genesis-ui@2.26.0 || 2.27.0'), and run genesis upgrade again.`,
      "",
      "The package.json files are already bumped; `git checkout` them to start over.",
    ].join("\n"),
  );
}

/** Runs the install with its output shown as it comes, keeping it to read pnpm's error. */
function runInstall(root: string, argv: string[]): Promise<void> {
  const [cmd, ...args] = argv;
  return new Promise((resolve, reject) => {
    const child = spawn(cmd!, args, { cwd: root, stdio: ["inherit", "pipe", "pipe"] });
    let output = "";
    const keep = (to: NodeJS.WriteStream) => (chunk: Buffer) => {
      to.write(chunk);
      if (output.length < 1_000_000) output += chunk.toString("utf8");
    };
    child.stdout.on("data", keep(process.stdout));
    child.stderr.on("data", keep(process.stderr));
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) return resolve();
      reject(releaseAgeError(output) ?? new Error(`${shellLine(argv)} failed (${signal ?? `exit code ${code}`})`));
    });
  });
}

/** Every tracked package.json at or below the app (git), or just its own outside git. */
function packageJsons(root: string): string[] {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--", ":(glob)**/package.json"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const files = out.split("\0").filter(Boolean);
    if (files.length) return files;
  } catch {
    // Not a git repository.
  }
  return existsSync(path.join(root, "package.json")) ? ["package.json"] : [];
}

/**
 * An owned file's source text now, with the app's substitutions applied; null when it can't be read.
 * A template also takes the app's `release` block and the release pin (blocks/release.ts).
 */
function sourceText(root: string, source: string, substitutions: Record<string, string> | undefined, render?: { release: ReleaseContext; pin: ReleasePin | null }): string | null {
  const { package: pkg, path: rel } = parseSource(source);
  const dir = packageDir(root, pkg);
  if (!dir) return null;
  try {
    if (pkg === "@marktiderman/genesis-cli" && rel.startsWith("templates/")) {
      const templates = templatesDir(dir);
      const name = rel.slice("templates/".length);
      // A template that moved: a CLI from before the move (installed before the upgrade, the base)
      // ships it at its old path.
      const oldName = Object.entries(MOVED_TEMPLATES).find(([, now]) => now === name)?.[0];
      const text = readPackageFile(templates, name) ?? (oldName ? readPackageFile(templates, oldName) : null);
      if (text === null) return null;
      return render ? renderPin(renderRelease(substitute(text, substitutions), render.release), render.pin) : substitute(text, substitutions);
    }
    const text = readPackageFile(dir, rel);
    if (text === null) return null;
    // An Edge Function's npm imports name the installed versions, as `genesis add` wrote them.
    return substitute(rel.startsWith("functions/") ? pinGenesisImports(root, text) : text, substitutions);
  } catch {
    return null;
  }
}

export async function runUpgrade(options: UpgradeOptions): Promise<UpgradeReport> {
  const root = path.resolve(options.root);
  const log = options.log ?? (() => {});
  checkInstalled(root, options);
  const lookup = options.lookup ?? npmLookup(root);
  const release = options.manifest
    ? (JSON.parse(readFileSync(path.resolve(options.manifest), "utf8")) as { version: string; packages: Record<string, string> })
    : lookup.release(options.version ?? "latest");
  const pinned: Record<string, string> = { [UMBRELLA]: release.version, ...release.packages };
  const wanted = (name: string) => pinned[name] ?? lookup.latest(name);
  // Checked before anything is written, so a --pr run that can't open a pull request changes nothing.
  const prBase = options.pr && !options.dryRun ? checkPullRequest(root, release.version) : undefined;
  const next = new Set<string>();

  // 1. The bump (the workflow's code).
  const changes: BumpChange[] = [];
  const skipped: BumpSkip[] = [];
  const bumped = new Map<string, string>();
  for (const file of packageJsons(root)) {
    const text = readApp(root, file);
    if (text === null) continue;
    const result = bumpPackageJson(file, text, wanted);
    changes.push(...result.changes);
    skipped.push(...result.skipped);
    if (result.text !== null) bumped.set(file, result.text);
  }
  // The rename to genesis-config needs a release that has genesis-config: an older release (a
  // historical --to) would get npm's latest genesis-config, outside the release asked for.
  const mods = codemodsFor(changes, options.codemods ?? CODEMODS, root).filter((mod) => {
    if (mod.id !== FEATURES_RENAMED_CODEMOD || pinned[CONFIG_PACKAGE]) return true;
    log(`codemod ${mod.id}: skipped, release ${release.version} has no ${CONFIG_PACKAGE}; it runs on an upgrade to a release that does`);
    return false;
  });
  const breaks = uncoveredBreaks(changes, options.codemods ?? CODEMODS);

  // Overlays: cleaned out and rebased onto the release, planned before anything is written, so a
  // conflict stops the upgrade with nothing changed.
  const upstream = options.upstream ?? gitUpstream(options.genesisRepo);
  let overlays: OverlayPlan[];
  try {
    overlays = planOverlays(root, wanted, upstream, packageJsons(root));
  } finally {
    upstream.close?.();
  }
  const conflicted = overlays.filter((o) => o.conflicts.length);
  if (conflicted.length && !options.dryRun) {
    throw new Error(
      [
        `The rebase of ${conflicted.map((o) => `${o.name} onto ${o.to}`).join(", ")} conflicts; nothing was changed. Rebase these by hand (or drop what Genesis now ships), then run genesis upgrade again:`,
        ...conflicted.flatMap((o) => o.conflicts.map((f) => `  ${o.rel}/${f}`)),
        ...overlayChecklist(overlays),
      ].join("\n"),
    );
  }
  // A rebased overlay's package.json is the rebase's to write.
  for (const o of overlays) if (!o.skipped) bumped.delete(`${o.rel}/package.json`);


  // Owned files' base text, from what is installed now (before the upgrade replaces it).
  const lock = readLock(root);
  // The lock as it was before the upgrade: the pull request carries it whenever anything in this
  // run changed it, whichever step wrote it.
  const lockTextBefore = readApp(root, LOCK_FILE);
  // Templates that moved (blocks/release.ts MOVED_TEMPLATES): the lock names them at their new path.
  for (const [file, entry] of Object.entries(lock.files)) {
    const now = currentSource(entry.source);
    if (now !== entry.source) lock.files[file] = { ...entry, source: now };
  }
  const home = databaseElsewhere(root);
  checkSubstitutions(lock.substitutions);
  const appFolder = appFolderOf(root);
  const written = folderSubstitutions(lock.substitutions, appFolder);
  // An app on GitHub's release trigger that doesn't name one keeps it, written down so it's seen:
  // the move to EAS's trigger is the app's choice (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger").
  let pinnedTrigger = false;
  {
    const configText = readApp(root, "genesis.config.json");
    let config: Record<string, unknown> | null = null;
    try {
      config = configText === null ? {} : (JSON.parse(configText) as Record<string, unknown>);
    } catch {
      config = null; // Not JSON: readGenesisConfig reports it.
    }
    const set = config && typeof config.release === "object" && config.release !== null ? (config.release as Record<string, unknown>) : null;
    if (config && set?.trigger === undefined && githubLaneInPlace(root, appFolder)) {
      config.release = { trigger: "github", ...(set ?? {}) };
      if (!options.dryRun) replaceApp(root, "genesis.config.json", `${JSON.stringify(config, null, 2)}\n`);
      pinnedTrigger = true;
    }
  }
  const releaseCtx = releaseContext(root);
  // The release pin: the lock's (what the files were written with) for the merge bases, the new
  // release's for the new text.
  const oldPin = lock.pin ?? null;
  // Looked up only for a release read from npm (a test's lookup or manifest names no real release).
  const pinLookup = options.pin ?? (options.lookup || options.manifest ? null : (v: string) => lookupPin(v, options.genesisRepo));
  const newPin = pinLookup ? pinLookup(release.version) : null;
  const ownedText = (file: string, source: string, pin: ReleasePin | null = oldPin) => {
    const text = sourceText(root, source, written, { release: releaseCtx, pin });
    return text === null ? null : renderOwned(file, text, appFolder);
  };
  const bases = new Map<string, string>();
  // Each owned template as installed before the upgrade (the old pin), whatever the lock says: to
  // tell whether this release changes it.
  const installedBefore = new Map<string, string>();
  const basesFromPending = new Set<string>();
  for (const [file, entry] of Object.entries(lock.files)) {
    if (ownedKeyProblem(file, entry.source, localPackageNames(root))) continue;
    const text = ownedText(file, entry.source);
    if (text === null) continue;
    // The lock's checksum is of this text, or of it before `appFolder` was set.
    const was = sourceText(root, entry.source, lock.substitutions, { release: releaseCtx, pin: oldPin });
    const taken = [sha256(text), ...(was === null ? [] : [sha256(was)])];
    // Or the last upgrade's .genesis-next was worked in and deleted, with no run in between: that
    // version is what the app's file was resolved against. Its being gone isn't enough (it's never
    // committed), so the app's file must have changed since it was written.
    const at = ownedDir(root, file, appFolder);
    const mine = entry.pending && entry.pendingMine && taken.includes(entry.pending) && readApp(at, `${file}.genesis-next`) === null ? readApp(at, file) : null;
    const resolved = mine !== null && sha256(mine) !== entry.pendingMine;
    installedBefore.set(file, text);
    if (taken.includes(entry.sha256)) bases.set(file, text);
    else if (resolved) {
      bases.set(file, text);
      basesFromPending.add(file);
    }
  }
  // The export names before the install, to see which ones the release adds.
  const valuesBefore = options.dryRun ? null : componentValues(root);

  const files = new Set<string>();
  if (pinnedTrigger) files.add("genesis.config.json");
  const lockEdits: OverlayLockEdit[] = [];
  const codemodRuns: UpgradeReport["codemods"] = [];
  if (!options.dryRun) {
    for (const [file, text] of bumped) {
      replaceApp(root, file, text);
      files.add(file);
    }
    for (const file of applyOverlayPlans(root, overlays, lockEdits)) files.add(file);
  }
  for (const mod of mods) {
    log(`codemod ${mod.id}: ${mod.description}`);
    const changed = await mod.run({ root, dryRun: Boolean(options.dryRun), log, wanted });
    codemodRuns.push({ id: mod.id, files: changed });
    for (const f of changed) files.add(f);
  }
  const codemodNeedsInstall = options.install === false ? codemodInstallNote(root, codemodRuns.flatMap((c) => c.files), Boolean(options.dryRun)) : null;

  // Bun keeps a nested copy of a Genesis package across installs even once the root's version
  // satisfies its parent, so drop those first (against the versions the release moves the root to).
  let bunLock: UpgradeReport["bunLock"];
  const prune = (want: (name: string) => string | null | undefined): number => {
    const result = pruneBunLock(root, want, Boolean(options.dryRun));
    if (!result) return 0;
    bunLock ??= { file: result.file, pruned: [], workspaces: [], reinstalled: false };
    for (const p of result.pruned) if (!bunLock.pruned.some((q) => q.key === p.key)) bunLock.pruned.push(p);
    if (!options.dryRun && !result.file.startsWith("..")) files.add(result.file);
    return result.pruned.length;
  };
  prune((name) => pinned[name] ?? null);
  for (const edit of lockEdits) {
    bunLock ??= { file: edit.file, pruned: [], workspaces: [], reinstalled: false };
    bunLock.workspaces.push(...edit.workspaces);
  }

  // 2. Install, keep pnpm's release-age excludes readable by a frozen install, and dedupe.
  const pm = detectPackageManager(root);
  let tidiedExcludes: string | null = null;
  const excludeWarnings: string[] = [];
  if (!options.dryRun && options.install !== false && (bumped.size || bunLock)) {
    const workspaceFile = pm === "pnpm" ? pnpmWorkspaceFileFor(root) : null;
    const relWorkspace = workspaceFile ? path.relative(realpathSync(root), workspaceFile) : null;
    const workspaceBefore = workspaceFile ? readText(workspaceFile) : null;
    const tidy = () => {
      if (!workspaceFile || !tidyReleaseAgeExcludes(workspaceFile)) return;
      tidiedExcludes = relWorkspace;
      log(`${tidiedExcludes}: minimumReleaseAgeExclude lists each Genesis package's pinned versions in one entry, exact versions the lockfile holds`);
    };
    const install = async () => {
      if (typeof options.install === "function") {
        try {
          options.install(root);
        } catch (err) {
          const e = err as { message?: unknown; stdout?: unknown; stderr?: unknown };
          throw releaseAgeError([e.message, e.stdout, e.stderr].map((x) => (x == null ? "" : String(x))).join("\n")) ?? err;
        }
      } else {
        log(`install: ${shellLine(installCommand(pm))}`);
        await runInstall(root, installCommand(pm));
      }
    };
    await install();
    // The install itself can leave one behind (a package the release doesn't pin): drop it and install once more.
    if (prune(() => null)) {
      log(`${bunLock!.file}: dropped nested Genesis copies the root's version satisfies; installing again`);
      await install();
    }
    if (bunLock) bunLock.reinstalled = true;
    tidy();
    const dedupe = options.dedupe ?? (typeof options.install === "function" ? false : true);
    const dedupeArgv = dedupeCommand(pm);
    if (typeof dedupe === "function") dedupe(root);
    else if (dedupe && dedupeArgv) {
      log(`dedupe: ${shellLine(dedupeArgv)}`);
      run(root, dedupeArgv);
    }
    if (dedupe) tidy();
    // pnpm writes its excludes here; the pull request must carry them, or CI's frozen install fails.
    if (relWorkspace && readText(workspaceFile!) !== workspaceBefore) files.add(relWorkspace);
    const after = workspaceFile ? readText(workspaceFile) : null;
    if (after !== null && /^minimumReleaseAgeExclude:/m.test(after)) {
      for (const p of releaseAgeExcludeProblems(after)) excludeWarnings.push(`${relWorkspace}: ${p}`);
      const version = (options.pnpmVersion ?? (() => pnpmVersionIn(root)))();
      if (!pnpmReadsExactExcludes(version)) {
        excludeWarnings.push(`pnpm ${version} reads minimumReleaseAgeExclude's exact versions ('name@1.0.0 || 1.1.0') as matching nothing; use pnpm 10.19 or later (packageManager in package.json), or the Genesis versions wait out minimumReleaseAge`);
      }
    }
  }

  // 3. The blocks: new migrations first (a pgTAP test isn't refreshed ahead of its migration),
  // then owned files, skills a block gained, and fragments.
  const added: string[] = [];
  const newMigrations: string[] = [];
  const warnings: string[] = [...excludeWarnings, ...(codemodNeedsInstall ? [codemodNeedsInstall] : [])];
  const manifests = [];
  // A block whose starter.config.ts switch is off is left out: no migrations planned, no files refreshed or added.
  const catalog = catalogBlocks();
  const off = appBlocksSwitchedOff(root, catalog, Object.keys(lock.blocks));
  const switchedOff: string[] = [];
  const offManifests = [];
  for (const [id, entry] of Object.entries(lock.blocks)) {
    const feature = off.get(id);
    if (feature) {
      switchedOff.push(switchedOffNote(id, feature));
      // Read only to know which owned files are its.
      try {
        offManifests.push((await findBlock(root, id, { package: entry.package })).manifest);
      } catch {
        offManifests.push(...catalog.filter((m) => m.id === id));
      }
      continue;
    }
    try {
      const { manifest } = await findBlock(root, id, { package: entry.package, warnings });
      manifests.push(manifest);
      if (!home) {
        for (const row of planMigrations(root, sourceMigrations(root, manifest), { now: new Date(), tests: false, ...(lock.migrations ? { copied: lock.migrations } : {}), providers: providingMigrations(catalog) }).rows) {
          if (row.state === "new") newMigrations.push(`${row.package} ${row.file}${row.unmet?.length ? ` (${row.unmet.join("; ")})` : ""}`);
        }
      }
      if (manifest.version && manifest.version !== entry.version) lock.blocks[id] = { ...entry, version: manifest.version };
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : String(err));
    }
  }
  // The database elsewhere: its new migrations are still listed, to apply in the app that holds it.
  if (home?.app) {
    const missing = migrationsMissingThere(home, manifests.map((m) => m.id), [...manifests, ...catalog]);
    if (!missing) warnings.push(`Can't read ${home.app}'s genesis.lock.json or migrations, so its new package migrations aren't listed.`);
    for (const m of missing ?? []) if (m.kind === "migration") newMigrations.push(`${m.what} (apply in ${home.app}: ${addThereCommand(m.block)})`);
  }
  const refreshed: RefreshOutcome[] = [];
  // release.trigger "eas" (the default, ADR 0026): deploy-production.yml takes the push trigger
  // and the GitHub lane's native-release.yml goes, in the same upgrade, or neither does. Held when
  // native-release.yml has the app's edits, or another workflow still releases on push: two lanes
  // would publish each release twice.
  const easLane = releaseCtx.release.trigger === "eas";
  const removed: string[] = [];
  let easHeld: string | null = null;
  let retireGithub = false;
  let keptNative: string | null = null;
  if (easLane && lock.files[OLD_LANE_FILE]) {
    const dispatcher = githubLaneState(root, { ...(written ? { substitutions: written } : {}), pin: oldPin });
    const others = [...githubReleaseWorkflows(root, appFolder), ...pushTriggeredEasWorkflows(root).filter((rel) => rel !== OLD_LANE_FILE)];
    const live = hasPushTrigger(readApp(ownedDir(root, NATIVE_RELEASE_PATH, appFolder), NATIVE_RELEASE_PATH) ?? "");
    if (dispatcher.state === "kept" && live) {
      easHeld = `release.trigger is "eas", but ${NATIVE_RELEASE_PATH} still starts each release from GitHub and ${dispatcher.why}: both stay as they are. Remove it and run \`genesis add template release\`, or set release.trigger to "github" in genesis.config.json (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger")`;
    } else if (others.length) {
      easHeld = `release.trigger is "eas", but ${others.join(", ")} still release${others.length === 1 ? "s" : ""} on every push: this file keeps its trigger until ${others.length === 1 ? "it is" : "they are"} removed (then \`genesis add template release --replace-rival\`)`;
    } else {
      // A live GitHub lane goes only once its replacement is confirmed: the EAS project's GitHub link, and the hook's token.
      if (live) easHeld = moveToEasHold(releaseCtx, await (options.checkGithubLink ?? checkGithubLink)(root));
      if (!easHeld) {
        retireGithub = dispatcher.state === "removable" || (dispatcher.state === "absent" && Boolean(lock.files[NATIVE_RELEASE_PATH]));
        if (dispatcher.state === "kept") keptNative = `kept: ${dispatcher.why}, so it isn't removed; it has no push trigger, so it doesn't release beside deploy-production.yml. Remove it yourself when you no longer need it`;
      }
    }
  }
  // Previews in the release's EAS environment (before label-only previews in their own) move only
  // once theirs exists, so they never stop silently.
  const previewHold = lock.files[PREVIEW_FILE] && previewsInReleaseEnvironment(root, releaseCtx) ? previewMoveHold(releaseCtx, await (options.checkEasEnvironment ?? checkEasEnvironment)(root, releaseCtx.release.previews.easEnvironment)) : null;
  const onOldLane = !easLane && Boolean(lock.files[OLD_LANE_FILE]?.source.startsWith("@marktiderman/genesis-cli:templates/")) && !lock.files[NATIVE_RELEASE_PATH];
  // The database's files are the other app's to refresh: entries under supabase/ are left alone.
  const elsewhereEntries = home ? Object.keys(lock.files).filter(isSupabasePath) : [];
  for (const [file, entry] of Object.entries(lock.files)) {
    if (home && isSupabasePath(file)) continue;
    if (offManifests.length && blockOfSource(entry.source, offManifests)) continue;
    if (!home && newMigrations.length && file.startsWith(`${TESTS_DIR}/`)) {
      refreshed.push({ path: file, outcome: "deferred", detail: "new package migrations are waiting: run genesis migrate, then genesis upgrade again" });
      continue;
    }
    // An app on the old lane (a push-triggered deploy-production.yml, no native-release.yml): the
    // new deploy-production.yml runs only when native-release.yml starts it, so taking it alone
    // would stop every release. The app moves when it chooses: `genesis add release`.
    // Decided after the loop, once deploy-production.yml's refresh is known.
    if (easLane && file === NATIVE_RELEASE_PATH) continue;
    if (file === PREVIEW_FILE && previewHold) {
      refreshed.push({ path: file, outcome: "held", detail: previewHold });
      continue;
    }
    if (easLane && file === OLD_LANE_FILE && easHeld) {
      refreshed.push({ path: file, outcome: "held", detail: easHeld });
      continue;
    }
    if (file === OLD_LANE_FILE && onOldLane) {
      refreshed.push({ path: file, outcome: "held", detail: "the native release lane changed: this file stays as it is until you adopt the new lane with `genesis add release` (docs/NATIVE-RELEASE.md, \"Adopting the lane\")" });
      continue;
    }
    const problem = ownedKeyProblem(file, entry.source, localPackageNames(root));
    const theirs = problem ? null : ownedText(file, entry.source, newPin ?? oldPin);
    const dir = problem ? null : packageDir(root, parseSource(entry.source).package);
    const version = dir ? packageVersion(dir) : undefined;
    // GitHub reads workflows from the repository's root, in a file that holds the rest of its CI:
    // nothing is written or merged, the template's change is only named, once. A workflow that is
    // Genesis's alone is refreshed there like any owned file.
    if (appFolder && !problem && isRepositoryWorkflow(file) && !isDedicatedWorkflow(file)) {
      // Its Genesis pin moves only when the template itself didn't change between the releases
      // (the old and new text, both with the old pin, are the same): a reusable workflow that
      // gained an input or a secret would otherwise break the app's CI on the upgrade.
      const newWithOldPin = ownedText(file, entry.source, oldPin);
      const base = bases.get(file) ?? null;
      // This release changes the template (from the one installed, whatever the lock records).
      const before = installedBefore.get(file);
      const changedNow = newWithOldPin === null || before === undefined || newWithOldPin !== before;
      // Nothing outstanding and nothing new: the pin may move by itself.
      const templateSame = !changedNow && !entry.awaiting && newWithOldPin !== null && base !== null && newWithOldPin === base;
      const repo = repositoryRoot(root, appFolder);
      const shownRepo = path.relative(root, path.join(repo, file)).split(path.sep).join("/");
      // Read and written through appPath: a symlink there is refused, never followed.
      let repoText: string | null = null;
      try {
        repoText = readApp(repo, file);
      } catch (err) {
        warnings.push(`${shownRepo}: ${err instanceof Error ? err.message : String(err)}; its Genesis pin wasn't moved.`);
      }
      const called = theirs === null ? [] : calledWorkflows(theirs);
      // The newest release whose template change the copy waits on: this one when it changes the
      // template (applying it applies every earlier one), else the one already recorded.
      // Without the release's commit (git ls-remote failed), its version still marks it.
      const thisRelease = newPin ?? { sha: "", version: release.version };
      const waitingOn = changedNow ? thisRelease : (entry.awaiting ?? thisRelease);
      // The app moved the pin itself, with that change: the copy pins that release or a later one.
      const appliedByHand = Boolean(repoText !== null && called.length && called.every((w) => pinsAtLeast(repoText!, w, waitingOn)));
      let pinned = false;
      if (newPin && templateSame && repoText !== null) {
        const after = bumpCallerPins(repoText, newPin, called);
        if (after !== repoText) {
          if (!options.dryRun) replaceApp(repo, file, after);
          files.add(shownRepo);
          pinned = true;
        }
      }
      if (theirs !== null && sha256(theirs) !== entry.sha256) {
        // The lock records only what reached the repository's copy: a template change still to
        // apply keeps the old checksum, so a later release can't move the pin past it.
        // A template that calls no Genesis workflow has no pin to wait on: it's named once.
        const applied = templateSame || appliedByHand || !called.length;
        if (applied) {
          const { awaiting: _done, ...rest } = entry;
          lock.files[file] = { ...rest, sha256: sha256(theirs), ...(version ? { version } : {}) };
        } else lock.files[file] = { ...entry, awaiting: waitingOn };
        refreshed.push(
          pinned
            ? { path: file, outcome: "updated", detail: `the repository's copy: its Genesis pin moved to ${newPin!.version} (${newPin!.sha.slice(0, 7)}); the template is otherwise unchanged` }
            : appliedByHand || templateSame
              ? { path: file, outcome: "updated", detail: "the repository's copy already has this release's changes" }
              : { path: file, outcome: "repository", detail: `the template changed; your copy is in the repository's own .github/workflows (with working-directory: ${appFolder}), so compare it with ${entry.source}${called.length ? `, and move its Genesis pin to ${waitingOn.version}${waitingOn.sha ? ` (${waitingOn.sha})` : ""} with those changes. Until its pin names ${waitingOn.version} or later, upgrades leave it and say so again` : ""}` },
        );
      } else refreshed.push({ path: file, outcome: "unchanged" });
      continue;
    }
    const at = ownedDir(root, file, appFolder);
    const outcome = refreshOwned(at, lock, { path: file, theirs, base: bases.get(file) ?? null, ...(basesFromPending.has(file) ? { baseIsPending: true } : {}), ...(version ? { version } : {}) }, { ...(options.dryRun ? { dryRun: true } : {}), ...(options.keepMine ? { keepMine: true } : {}) });
    refreshed.push(outcome);
    // Reported from the app: a dedicated workflow under appFolder is the repository's file.
    const shown = at === root ? file : path.relative(root, path.join(at, file)).split(path.sep).join("/");
    if (appFolder && outcome.outcome !== "updated" && !problem && at === root) {
      const template = sourceText(root, entry.source, written, { release: releaseCtx, pin: newPin ?? oldPin });
      const mine = template === null ? null : readApp(root, file);
      const stale = mine === null ? [] : unprefixedTemplatePaths(root, file, mine, template!, appFolder);
      if (stale.length) warnings.push(`${file} keeps your edits, so these paths are still from the app's folder and never match: ${stale.join(", ")}. Start them with ${appFolder}/ by hand.`);
    }
    if (outcome.outcome === "updated" || outcome.outcome === "merged") files.add(shown);
    if ((outcome.outcome === "conflict" || outcome.outcome === "kept-mine") && !outcome.detail?.includes("already there")) next.add(`${shown}.genesis-next`);
  }

  // The GitHub lane goes only once deploy-production.yml has taken the push trigger (written,
  // merged or already so): with it left in a .genesis-next, removing native-release.yml would leave
  // a merge starting nothing.
  if (easLane && (lock.files[NATIVE_RELEASE_PATH] || retireGithub)) {
    const file = NATIVE_RELEASE_PATH;
    const at = ownedDir(root, file, appFolder);
    const shown = at === root ? file : path.relative(root, path.join(at, file)).split(path.sep).join("/");
    const deploy = refreshed.find((r) => r.path === OLD_LANE_FILE);
    // Written, merged, resolved by hand or already so, and (on disk) with the push trigger.
    // The push trigger in the text the file has after this run: what the refresh wrote, or in a dry
    // run would write (the new text, or the same three-way merge), else the file on disk. Dry run
    // and real run agree.
    const after = deploy?.written ?? readApp(root, OLD_LANE_FILE) ?? "";
    const taken = deploy && ["updated", "merged", "unchanged", "resolved"].includes(deploy.outcome) && hasPushTrigger(after);
    if (retireGithub && taken) {
      // Only a file that's there is a deletion to stage; an absent one only leaves the lock.
      const there = existsSync(path.join(at, file));
      if (!options.dryRun && there) rmSync(path.join(at, file));
      delete lock.files[file];
      if (there) removed.push(shown);
      refreshed.push({ path: file, outcome: "removed", detail: "release.trigger is \"eas\": deploy-production.yml now starts each release on EAS, so the GitHub lane is retired (the old text is in git)" });
    } else if (lock.files[file]) {
      refreshed.push({ path: file, outcome: "held", detail: easHeld ?? keptNative ?? "kept until deploy-production.yml takes the push trigger: merge its .genesis-next, then run genesis add template release, which retires this file" });
    }
  }

  // Owned workflows took the new release's pin with their text (or kept the app's, merged); the lock
  // records the pin they were written with.
  if (newPin) {
    if (Object.values(lock.files).some((e) => /:templates\/(?:ci|vercel)\//.test(e.source))) lock.pin = newPin;
  } else if (pinLookup && Object.values(lock.files).some((e) => /:templates\/ci\//.test(e.source))) {
    warnings.push(`Couldn't find the commit of @marktiderman/genesis@${release.version} (git ls-remote), so the workflows' Genesis pins weren't moved; docs/APP-CI.md, "Which ref to call".`);
  }

  // Templates the app has none of yet: named, never added (genesis add template adds them).
  let missingSets: string[] = [];
  try {
    missingSets = missingTemplateSets(root, lock);
  } catch {
    // Templates this CLI can't read: nothing to name.
  }
  // A workflow edited only for the app's folder conflicts on every template change: say what ends that.
  const folderInRepo = appFolder ? null : folderBelowTopLevel(root);
  if (folderInRepo && refreshed.some((r) => (r.outcome === "conflict" || r.outcome === "kept-mine") && /^\.(?:eas|github)\/workflows\//.test(r.path))) {
    warnings.push(`This app sits in ${folderInRepo}/ in its repository. Set "appFolder": "${folderInRepo}" in genesis.config.json, and the next upgrade writes the EAS workflows' paths from the repository root, so they stop conflicting.`);
  }
  if (appFolder) {
    const actual = folderBelowTopLevel(root);
    if (actual !== null && actual !== appFolder) warnings.push(`genesis.config.json says "appFolder": "${appFolder}", but this app is at ${actual || "the repository's root"}.`);
  }
  const functionsLeft: string[] = [];
  for (const manifest of manifests) {
    for (const w of ownedWrites(root, manifest, warnings)) {
      if (lock.files[w.path] || (home && isSupabasePath(w.path))) continue;
      // An Edge Function the lock never had is genesis add's to copy, with its config.toml section
      // and deploy steps (or it's superseded, as push's sender is where notifications provides its
      // migration): a new file in a function the app has is still added.
      const fnDir = /^supabase\/functions\/([^/]+)\//.exec(w.path)?.[1];
      if (fnDir && !Object.keys(lock.files).some((f) => f.startsWith(`supabase/functions/${fnDir}/`))) {
        if (!functionsLeft.includes(`${fnDir} (${manifest.id})`)) functionsLeft.push(`${fnDir} (${manifest.id})`);
        continue;
      }
      const outcome = copyOwned(root, lock, { ...w, content: substitute(w.content, lock.substitutions) }, options.dryRun);
      if (outcome === "created") {
        added.push(w.path);
        files.add(w.path);
      }
    }
    const fragment = agentsFragment(root, manifest);
    if (fragment) {
      const before = readApp(root, "AGENTS.md");
      const after = mergeFragment(before, manifest.id, fragment.text, fragment.source);
      if (after !== before) {
        if (!options.dryRun) replaceApp(root, "AGENTS.md", after);
        files.add("AGENTS.md");
      }
    }
  }
  if (!options.dryRun) {
    writeLock(root, lock);
    if (readApp(root, LOCK_FILE) !== lockTextBefore) files.add(LOCK_FILE);
  }

  // 4. What's generated from the packages now installed, and what the release added that the app hand-builds.
  const generated = new Set<string>();
  const autorun: string[] = [];
  if (!options.dryRun) {
    clearPackageRulesCache();
    if (options.agents !== false) {
      try {
        const packages = discoverPackages(root);
        const state = agentGuideState(root, packages);
        // An app that hasn't adopted the guide is left alone, as the doctor leaves it; `genesis agents` adopts it.
        if (state.skill !== "missing" || state.agents !== "missing") {
          const broken = packages.filter((p) => p.error);
          if (broken.length) warnings.push(`The agent guide wasn't regenerated: ${broken.map((p) => p.error).join("; ")}`);
          else for (const f of writeAgentGuide(root, packages)) generated.add(f);
        }
      } catch (err) {
        warnings.push(`genesis agents failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (options.featuresBuild !== false && registryFile(root)) {
      try {
        const { writeAppFeatures } = await import("../features.js");
        for (const f of await writeAppFeatures(root, detectPackageManager(root))) generated.add(f);
      } catch (err) {
        warnings.push(`features build failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (options.registryBuild !== false) {
      const { spawnRegistryBuild, writeRegistryAutorun } = await import("../registry-autorun.js");
      try {
        const wired = writeRegistryAutorun(root);
        for (const f of wired.files) {
          autorun.push(f);
          files.add(f);
        }
        warnings.push(...wired.notes);
      } catch (err) {
        warnings.push(`The registry's install and Vite hooks weren't written: ${err instanceof Error ? err.message : String(err)}`);
      }
      // Never fails the upgrade: the last registry stays, and the next install or dev server rebuilds it.
      const run = await spawnRegistryBuild(root);
      if (!run.ok) log(`genesis registry build didn't run (the last registry stays): ${run.output}`);
    }
  }
  for (const f of generated) files.add(f);
  const swaps = handBuiltSwaps(root, valuesBefore);
  if (swaps.length) log(["", `This release adds exports the app builds by hand; genesis doctor's shadowed-export reports each:`, ...swapLines(swaps), ""].join("\n"));

  // 5. The doctor.
  let doctor: UpgradeReport["doctor"] = "not run";
  let doctorProblem: string | undefined;
  if (options.doctor !== false) {
    try {
      const { runDoctor, formatReport } = await import("../doctor/index.js");
      const result = await runDoctor({ root, figma: false });
      log(formatReport(result));
      doctor = result.ok ? "passed" : "failed";
    } catch (err) {
      doctorProblem = err instanceof Error ? err.message : String(err);
      log(`genesis doctor couldn't run: ${doctorProblem}`);
      doctor = "failed";
    }
  }

  // `git add` refuses an ignored path by name, which would stop --pr part way through.
  const ignored = options.pr && !options.dryRun ? gitIgnored(root, [...files, ...lockfilesFor(root)]) : [];
  for (const f of ignored) files.delete(f);

  const lines = [bumpSummary(release.version, changes, skipped)];
  if (ignored.length) lines.push("", `Changed but gitignored, so not in the pull request: ${ignored.join(", ")}.`);
  if (codemodRuns.length) lines.push("", "Codemods:", "", ...codemodRuns.map((c) => `- ${c.id}${c.files.length ? `: ${c.files.join(", ")}` : ""}`));
  if (breaks.length) lines.push("", "Major moves with no codemod:", "", ...(await breakLines(root, breaks, lookup)));
  if (swaps.length) lines.push("", "New exports this app builds by hand (`shadowed-export` reports each until it's swapped or renamed):", "", ...swapLines(swaps));
  if (generated.size) lines.push("", `Regenerated from the installed packages: ${[...generated].join(", ")}.`);
  if (autorun.length) {
    const when = autorun.some((f) => f.startsWith("vite.config.")) ? "on install, in vite dev and at every build" : "on install";
    lines.push("", `The registry builds itself from now on (${when}): ${autorun.join(", ")}.`);
  }
  const touched = refreshed.filter((r) => r.outcome !== "unchanged");
  if (touched.length || added.length) {
    lines.push("", options.dryRun ? "Files Genesis owns (against the packages installed now; a real run compares with the new versions after the install):" : "Files Genesis owns:", "", ...touched.map((r) => `- ${r.path}: ${r.outcome}${r.detail ? ` (${r.detail})` : ""}`), ...added.map((a) => `- ${a}: added`));
  }
  if (pinnedTrigger) {
    lines.push(
      "",
      "This app's releases start on GitHub Actions (native-release.yml), so genesis.config.json now says so (`\"release\": { \"trigger\": \"github\" }`) and nothing about them changed. Genesis's default is now EAS's own trigger (ADR 0026), which keeps releasing when GitHub Actions can't run. To move: `genesis add template release --trigger eas` (docs/NATIVE-RELEASE.md, \"Moving to EAS's trigger\").",
    );
  }
  if (removed.length) {
    lines.push(
      "",
      "The native release lane now starts on EAS (release.trigger \"eas\", ADR 0026): deploy-production.yml runs on every push to main, through the EAS project's GitHub link, and GitHub Actions no longer takes part. Before merging this change:",
      "",
      "- connect the GitHub repository to the EAS project (expo.dev, project settings, GitHub), if it isn't yet;",
      `- add EXPO_TOKEN${releaseCtx.release.sentry ? ", SENTRY_AUTH_TOKEN" : ""}${releaseCtx.release.pushHook?.secrets.length ? ` and ${releaseCtx.release.pushHook.secrets.join(", ")}` : ""} to the EAS environment "${releaseCtx.release.easEnvironment}", if they're only in GitHub;`,
      "- expect JavaScript-only updates to wait for an EAS worker (minutes on a paid plan's priority queue, longer on the free plan) instead of a GitHub runner;",
      "- to release from GitHub Actions again, run `genesis add template release --trigger github` (it writes native-release.yml back and makes deploy-production.yml dispatch-only).",
    );
  }
  if (onOldLane) {
    lines.push(
      "",
      "A new native release lane is available (docs/NATIVE-RELEASE.md): JavaScript-only merges publish from GitHub in minutes, and EAS builds only when native code changed. This app is on the old one, which keeps working; adopt the new one when you're ready:",
      "",
      "- put your choices (platforms, paths, Sentry, a release hook) in genesis.config.json `release`;",
      `- run \`genesis add release\` (\`--replace\` over files you edited by hand);`,
      `- add EXPO_TOKEN to the GitHub environment "${releaseCtx.release.environment}" before merging that change.`,
    );
  }
  if (next.size) lines.push("", "Review and delete these before merging (not committed by --pr):", "", ...[...next].map((n) => `- ${n}`));
  if (missingSets.length) lines.push("", "Templates this app doesn't have (add with `genesis add template <set>`):", "", ...missingSets.map((m) => `- ${m}: ${TEMPLATE_SETS[m]!.summary}`));
  if (lock.substitutions && Object.keys(lock.substitutions).length) lines.push("", `Templates renamed with genesis.lock.json's substitutions: ${Object.entries(lock.substitutions).map(([a, b]) => `${a} → ${b}`).join(", ")}.`);
  if (switchedOff.length) lines.push("", "Blocks switched off (left out):", "", ...switchedOff.map((s) => `- ${s}`));
  if (newMigrations.length) lines.push("", home ? `New package migrations (in ${home.app ?? "the app that holds the database"}, not here):` : "New package migrations (run `genesis migrate` to copy them):", "", ...newMigrations.map((m) => `- ${m}`));
  if (functionsLeft.length) lines.push("", "Edge Functions the app never had, not added (genesis add <block> adds one with its config.toml section, where it isn't superseded):", "", ...functionsLeft.map((f) => `- ${f}`));
  if (home) {
    lines.push("", `Database files: ${elsewhereNote(home, "genesis upgrade (then genesis migrate)")}`);
    if (elsewhereEntries.length) lines.push("", `genesis.lock.json still lists ${elsewhereEntries.length} file${elsewhereEntries.length === 1 ? "" : "s"} under supabase/; they're left alone and can be deleted from the lock (and the folder).`);
  }
  if (tidiedExcludes) lines.push("", `pnpm pinned the new Genesis versions in \`${tidiedExcludes}\`'s \`minimumReleaseAgeExclude\` (they are younger than \`minimumReleaseAge\`). Each Genesis package now has one entry listing its exact versions in the lockfile (\`'name@1.0.0 || 1.1.0'\`), which \`pnpm install --frozen-lockfile\` honours; versions the lockfile no longer holds were dropped. Never a pattern, so a future Genesis release still waits out \`minimumReleaseAge\`. Other entries are as they were.`);
  if (bunLock) {
    lines.push("", `${bunLock.file}:`, "");
    for (const p of bunLock.pruned) lines.push(`- ${options.dryRun ? "would drop" : "dropped"} the nested copy of ${p.name}@${p.version} under ${p.parent} (\`${p.key}\`): the root's ${p.root} satisfies its ${p.range}, and two copies are two module instances`);
    for (const w of bunLock.workspaces) lines.push(`- dropped the workspace ${w}: the overlay there was deleted, and \`bun install\` stops on a workspace that isn't there`);
    lines.push(bunLock.reinstalled ? "- reinstalled (`bun install`), so the lockfile and node_modules match" : "- reinstall now: `bun install` (then `genesis doctor`), so node_modules holds one copy of each");
  }
  lines.push(...overlayChecklist(overlays));
  if (warnings.length) lines.push("", "Warnings:", "", ...warnings.map((w) => `- ${w}`));
  lines.push("", doctorProblem ? `\`genesis doctor\` couldn't run after the upgrade: ${doctorProblem}` : `\`genesis doctor\` ${doctor === "not run" ? "was not run" : doctor} after the upgrade.`);
  const summary = lines.join("\n");

  const report: UpgradeReport = { version: release.version, changes, skipped, codemods: codemodRuns, breaks, refreshed, added, switchedOff, newMigrations, swaps, doctor, files: [...files].sort(), summary, overlays, ...(bunLock ? { bunLock } : {}), ...(onOldLane ? { oldLane: true } : {}), ...(removed.length ? { removed } : {}), ...(newPin ? { pin: newPin } : {}) };
  if (options.pr && !options.dryRun && files.size) report.pr = openPullRequest(root, release.version, report, prBase!);
  return report;
}

const SUBSTITUTION_VALUE = /^[A-Za-z0-9][A-Za-z0-9 .+-]{0,59}$/;

/**
 * The lock's substitutions rename templates, so only the starter's own values
 * (read from the starter this CLI ships), each with a plain name, and the EAS
 * workflows' app-folder placeholder, with a plain relative path, may be replaced.
 */
export function checkSubstitutions(substitutions: Record<string, string> | undefined): void {
  if (!substitutions || !Object.keys(substitutions).length) return;
  let names: string[];
  try {
    const was = starterIdentity(readFileSync(path.join(starterDir(), "starter.config.ts"), "utf8"));
    names = [was.name, was.slug, was.scheme, was.bundleId];
  } catch {
    names = [];
  }
  for (const [from, to] of Object.entries(substitutions)) {
    if (from === APP_FOLDER_PLACEHOLDER) {
      if (!isPlainFolder(to)) throw new Error(`genesis.lock.json: the substitution ${from} → ${JSON.stringify(to)} isn't a plain folder inside the repository (src, or apps/web); fix the lock by hand.`);
    } else if (!names.includes(from) || !SUBSTITUTION_VALUE.test(to)) {
      throw new Error(`genesis.lock.json: the substitution ${JSON.stringify(from)} → ${JSON.stringify(to)} isn't one of the starter's names with a plain value; fix the lock by hand.`);
    }
  }
}

/** The lockfiles a pull request carries, app-relative: possibly in a folder above the app (a workspace), up to the repository's root. */
function lockfilesFor(root: string): string[] {
  const top = gitTopLevel(root);
  const lockfiles: string[] = [];
  for (let dir = realpathSync(root); ; dir = path.dirname(dir)) {
    for (const f of ["pnpm-lock.yaml", "bun.lock", "bun.lockb", "package-lock.json", "yarn.lock"]) if (existsSync(path.join(dir, f))) lockfiles.push(path.relative(realpathSync(root), path.join(dir, f)));
    if (lockfiles.length || dir === top || path.dirname(dir) === dir) break;
  }
  return lockfiles;
}

/** Those of `files` git ignores (a tracked file never counts: `git add` takes it). */
function gitIgnored(root: string, files: readonly string[]): string[] {
  if (!files.length) return [];
  const result = spawnSync("git", ["check-ignore", "--stdin", "-z"], { cwd: root, input: files.join("\0"), encoding: "utf8" });
  return result.status === 0 ? result.stdout.split("\0").filter(Boolean) : [];
}

/** Before anything is written: a --pr run needs a clean tree, a branch to start from, and a free branch name. */
function checkPullRequest(root: string, version: string): string {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  if (git("status", "--porcelain")) throw new Error("--pr needs a clean working tree (commit or stash your changes first).");
  const base = git("rev-parse", "--abbrev-ref", "HEAD");
  if (base === "HEAD") throw new Error("--pr needs a branch checked out, not a detached HEAD.");
  const branch = `genesis-upgrade/${version}`;
  git("check-ref-format", "--branch", branch);
  let exists = true;
  try {
    git("rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);
  } catch {
    exists = false;
  }
  if (exists) throw new Error(`The branch ${branch} already exists; delete it or merge its pull request first.`);
  return base;
}

/** A branch of its own, one commit of the upgrade's files and the lockfile, pushed, and a pull request. */
function openPullRequest(root: string, version: string, report: UpgradeReport, base: string): string {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const branch = `genesis-upgrade/${version}`;
  git("switch", "-c", branch);
  const lockfiles = lockfilesFor(root);
  const ignoredLocks = gitIgnored(root, lockfiles);
  const paths = [...report.files.filter((f) => existsSync(path.join(root, f))), ...lockfiles.filter((f) => !ignoredLocks.includes(f))];
  git("add", "--", ...paths);
  // What the overlay rebase deleted (a file gone upstream, or the whole overlay), staged as deletions.
  const overlayDirs = report.overlays.filter((o) => !o.skipped && !o.conflicts.length && (o.remove || [...o.writes.values()].includes(null))).map((o) => o.rel);
  if (overlayDirs.length) git("add", "-A", "--", ...overlayDirs);
  // Owned files the upgrade removed (the GitHub release workflow, for EAS's trigger), staged as deletions.
  if (report.removed?.length) git("add", "-A", "--", ...report.removed);
  git("commit", "-q", "-m", `chore(deps): upgrade Genesis to ${version}`);
  git("push", "-u", "origin", branch);
  const body = path.join(mkdtempSync(path.join(tmpdir(), "genesis-pr-")), "body.md");
  writeFileSync(body, `${report.summary}\n\nOpened by \`genesis upgrade --pr\`.\n`);
  return execFileSync("gh", ["pr", "create", "--base", base, "--head", branch, "--title", `chore(deps): upgrade Genesis to ${version}`, "--body-file", body], { cwd: root, encoding: "utf8" }).trim();
}
