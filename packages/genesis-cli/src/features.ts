/**
 * `genesis features build|check|find`: load the repo's feature registry (a
 * TypeScript file that running code imports) and its settings, then write,
 * check or search what is generated from it. The logic lives in
 * `@marktiderman/genesis-config/node`; this file finds and loads things.
 *
 * Settings come from the `features` block of `genesis.config.json`, then
 * `package.json` → `"genesisFeatures"` (any `FeatureProjectOptions` field that
 * is a path, a list or a switch, plus `registry` and `flagsFile`); command-line
 * options win over both.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { createJiti } from "jiti";
import {
  buildFeatureOutputs,
  checkFeatureOutputs,
  summarizeCheck,
  type FeatureCheckResult,
  type FeaturePrEvidence,
  type FeatureProjectOptions,
} from "@marktiderman/genesis-config/node";
import {
  FEATURE_KINDS,
  FEATURE_PLATFORMS,
  FEATURE_STATUSES,
  featureKind,
  findFeatures,
  PACKAGE_LAYERS,
  type FeaturePackage,
  type FeatureRecord,
  type Features,
  type FindOptions,
  type Flags,
  type PackageLayer,
} from "@marktiderman/genesis-config";

type Settings = Omit<FeatureProjectOptions, "root" | "features" | "flags" | "labels" | "today" | "evidence">;

/** Runs `gh` with these arguments in `cwd` and returns its stdout; throws when it can't. */
export type GhRunner = (args: string[], cwd: string) => string;

export interface FeaturesCommandOptions extends Settings {
  /** The repo root. */
  dir: string;
  /** The registry file. Default: src/features.ts, then features.ts. */
  registry?: string;
  /** A separate flags file exporting `flags`. Default: the registry's own `flags` export, if any. */
  flagsFile?: string;
  /** The PR's labels, for `check`. */
  labels?: string[];
  /** `check`: also read merged PRs labelled `feature:<id>` for planned features, with `gh`. */
  prs?: boolean;
  /** How `--prs` runs `gh`. Tests pass a fake. */
  gh?: GhRunner;
}

const DEFAULT_REGISTRIES = ["src/features.ts", "features.ts"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readObject(file: string, key: string): Record<string, unknown> {
  try {
    const json = JSON.parse(readFileSync(file, "utf-8")) as Record<string, unknown>;
    return isObject(json[key]) ? json[key] : {};
  } catch {
    return {};
  }
}

/**
 * The registry settings, strongest first: the command line, the `features`
 * block of genesis.config.json (the app's one Genesis config, beside
 * `doctor`), then package.json's older "genesisFeatures".
 */
function settings(root: string, options: FeaturesCommandOptions): FeaturesCommandOptions {
  const fromPackage = readObject(path.join(root, "package.json"), "genesisFeatures");
  const fromConfig = readObject(path.join(root, "genesis.config.json"), "features");
  const given = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
  return { ...fromPackage, ...fromConfig, ...given } as FeaturesCommandOptions;
}

/** The separate flags file the app's settings name (`features.flagsFile`), app-relative; undefined when the flags are in the registry. */
export function flagsFileOf(input: FeaturesCommandOptions): string | undefined {
  const file = settings(path.resolve(input.dir), input).flagsFile;
  return file ? file.split(path.sep).join("/") : undefined;
}

export async function loadRegistry(input: FeaturesCommandOptions) {
  const root = path.resolve(input.dir);
  const options = settings(root, input);
  const registry = options.registry ?? DEFAULT_REGISTRIES.find((p) => existsSync(path.join(root, p)));
  if (!registry || !existsSync(path.join(root, registry))) {
    throw new Error(`No feature registry found. Looked for ${options.registry ?? DEFAULT_REGISTRIES.join(" and ")}; pass --registry.`);
  }
  const jiti = createJiti(path.join(root, "package.json"), { moduleCache: false });
  const load = async (file: string) => (await jiti.import(path.join(root, file))) as Record<string, unknown>;

  const mod = await load(registry);
  const features = mod.features ?? mod.default;
  if (!isObject(features)) throw new Error(`${registry} must export \`features\` (from defineFeatures).`);
  const flags = options.flagsFile ? (await load(options.flagsFile)).flags : mod.flags;
  if (flags !== undefined && !isObject(flags)) {
    throw new Error(`${options.flagsFile ?? registry}'s \`flags\` export must be an object (from defineFlags).`);
  }
  const { dir: _dir, registry: _registry, flagsFile: _flagsFile, prs: _prs, gh: _gh, ...rest } = options;
  const project: FeatureProjectOptions = {
    ...rest,
    root,
    source: options.source ?? registry.split(path.sep).join("/"),
    features: features as Features,
    flags: flags as Flags | undefined,
  };
  return project;
}

export async function runFeaturesBuild(options: FeaturesCommandOptions): Promise<string[]> {
  return buildFeatureOutputs(await loadRegistry(options));
}

/** `genesis features build` however it is run (`npx`, `pnpm exec`, `bunx`, a pinned version). */
const GENESIS_FEATURES_BUILD = /(?:^|[\s/])genesis(?:-cli)?(?:@\S+)?\s+features\s+build\b/;

/**
 * The app's own `features:build` script, when it builds the feature outputs its own way (a
 * script that calls `buildFeatureOutputs` with its own registry and flags), or null when it has
 * none or the script is `genesis features build`.
 */
export function ownFeaturesBuildScript(root: string): string | null {
  try {
    const script = (JSON.parse(readFileSync(path.join(root, "package.json"), "utf-8")) as { scripts?: Record<string, unknown> }).scripts?.["features:build"];
    return typeof script === "string" && script.trim() && !GENESIS_FEATURES_BUILD.test(script) ? script : null;
  } catch {
    return null;
  }
}

/** Every file a features build can write here, from the app's settings (the defaults otherwise). */
function featureOutputFiles(root: string): string[] {
  const s = settings(root, { dir: root });
  const pick = (value: string | false | undefined, fallback: string) => (value === false ? [] : [value ?? fallback]);
  return [
    ...pick(s.agents, "AGENTS.md"),
    ...pick(s.json, "features.json"),
    ...pick(s.openfeature, "flags.json"),
    ...pick(s.skill, ".claude/skills/features/SKILL.md"),
    ...(s.marketing ? [s.marketing] : []),
  ];
}

/**
 * The features build `genesis upgrade` and `genesis add` run for an app: the app's own
 * `features:build` script when it has one of its own, so the outputs come out exactly as the app's
 * build and check write them (its registry, its flags, its order); `genesis features build`
 * otherwise. Returns the files it changed.
 */
export async function writeAppFeatures(root: string, pm: "pnpm" | "bun" | "yarn" | "npm"): Promise<string[]> {
  if (!ownFeaturesBuildScript(root)) return runFeaturesBuild({ dir: root });
  const files = featureOutputFiles(root);
  const text = (file: string) => {
    try {
      return readFileSync(path.join(root, file), "utf-8");
    } catch {
      return null;
    }
  };
  const before = new Map(files.map((f) => [f, text(f)]));
  try {
    execFileSync(pm, ["run", "features:build"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr?.trim().split("\n").find(Boolean);
    throw new Error(`\`${pm} run features:build\` failed${stderr ? `: ${stderr}` : ""}`);
  }
  return files.filter((f) => text(f) !== before.get(f));
}

const runGh: GhRunner = (args, cwd) =>
  execFileSync("gh", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000 });

/** Labels per `gh` search: a comma list is an OR, and GitHub caps a query's length. */
const LABELS_PER_SEARCH = 10;

/** Why `gh` failed, in one line: not installed, timed out, or the first line it printed. */
function ghFailure(error: unknown): string {
  const e = error as NodeJS.ErrnoException & { stderr?: string | Buffer; signal?: string };
  if (e?.code === "ENOENT") return "gh is not installed";
  if (e?.code === "ETIMEDOUT" || e?.signal === "SIGTERM") return "gh timed out";
  const stderr = e?.stderr?.toString().trim();
  return (stderr || String(error instanceof Error ? error.message : error)).split("\n")[0]!;
}

/**
 * Merged PRs labelled `feature:<id>`, for each planned feature's id and
 * aliases, read with one `gh` search per ten labels. Only planned features
 * are asked about: that is all the evidence is for. When `gh` is missing or
 * fails, stops and says so once.
 */
export function gatherPrEvidence(project: FeatureProjectOptions, gh: GhRunner = runGh): { prs: Record<string, FeaturePrEvidence[]>; warning?: string } {
  const prs: Record<string, FeaturePrEvidence[]> = {};
  const names = Object.entries(project.features)
    .filter(([, f]) => f.status === "planned")
    .flatMap(([id, f]) => [id, ...(f.aliases ?? [])]);
  for (let i = 0; i < names.length; i += LABELS_PER_SEARCH) {
    const batch = names.slice(i, i + LABELS_PER_SEARCH);
    const search = `label:${batch.map((n) => `"feature:${n}"`).join(",")}`;
    try {
      const out = gh(["pr", "list", "--state", "merged", "--search", search, "--limit", "1000", "--json", "number,title,labels"], project.root);
      for (const { number, title, labels } of JSON.parse(out) as (FeaturePrEvidence & { labels: { name: string }[] })[]) {
        for (const { name: label } of labels) {
          const name = label.startsWith("feature:") ? label.slice("feature:".length) : null;
          if (name && batch.includes(name)) (prs[name] ??= []).push({ number, title });
        }
      }
    } catch (error) {
      return { prs, warning: `--prs: couldn't read merged PRs with gh (${ghFailure(error)}), so only changesets were checked for shipped work` };
    }
  }
  return { prs };
}

export async function runFeaturesCheck(options: FeaturesCommandOptions): Promise<FeatureCheckResult & { summary: string }> {
  const project = await loadRegistry(options);
  const evidence = options.prs ? gatherPrEvidence(project, options.gh) : undefined;
  const result = checkFeatureOutputs({ ...project, evidence: evidence && { prs: evidence.prs } });
  let summary = summarizeCheck(result, project.features);
  if (evidence?.warning) {
    result.warnings.push(evidence.warning);
    summary = `${summarizeCheck(result, project.features)}\n- ${evidence.warning}.`;
  }
  return { ...result, summary };
}

/**
 * The packages a feature can belong to, with their layers: this repo's own
 * `packages/*` and the installed `@marktiderman/*` packages, read from each
 * package.json's `genesis.layer`.
 */
export function readFeaturePackages(root: string): FeaturePackage[] {
  const found: FeaturePackage[] = [];
  const read = (dir: string, inRepo: boolean) => {
    const file = path.join(dir, "package.json");
    if (!existsSync(file)) return;
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8")) as { name?: unknown; genesis?: { layer?: unknown } };
      const layer = pkg.genesis?.layer;
      if (typeof pkg.name !== "string" || !(PACKAGE_LAYERS as readonly unknown[]).includes(layer)) return;
      if (found.some((p) => p.name === pkg.name)) return;
      found.push({ name: pkg.name, layer: layer as PackageLayer, ...(inRepo ? { dir: path.relative(root, dir).split(path.sep).join("/") } : {}) });
    } catch {
      // An unreadable package.json owns no features.
    }
  };
  for (const [base, inRepo] of [
    [path.join(root, "packages"), true],
    [path.join(root, "node_modules", "@marktiderman"), false],
  ] as const) {
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) read(path.join(base, name), inRepo);
  }
  return found;
}

/**
 * `genesis features find`'s filter flags, checked. Until the next major,
 * `--layer` also takes a kind (its old meaning; `primitive` is the element
 * kind there), with a warning; otherwise it is the owning package's layer
 * (foundation, module or tooling).
 */
export function findFilters(flags: { platform?: string; kind?: string; layer?: string; status?: string }): { filters: FindOptions; warning?: string } {
  const pick = <T extends string>(name: string, value: string | undefined, allowed: readonly T[]): T | undefined => {
    if (value === undefined) return undefined;
    if ((allowed as readonly string[]).includes(value)) return value as T;
    throw new Error(`--${name} must be one of ${allowed.join(", ")}`);
  };
  const { layer } = flags;
  const layerKind = layer === "primitive" ? "element" : (FEATURE_KINDS as readonly string[]).includes(layer ?? "") ? layer : undefined;
  if (layerKind && flags.kind && layerKind !== flags.kind) throw new Error(`--layer ${layer} and --kind ${flags.kind} disagree; use --kind alone`);
  return {
    filters: {
      platform: pick("platform", flags.platform, FEATURE_PLATFORMS),
      kind: pick("kind", flags.kind ?? layerKind, FEATURE_KINDS),
      packageLayer: layerKind ? undefined : pick("layer", layer, PACKAGE_LAYERS.filter((l) => l !== "primitive")),
      status: pick("status", flags.status, FEATURE_STATUSES),
    },
    ...(layerKind ? { warning: `--layer ${layer} is deprecated for a kind: use --kind ${layerKind}` } : {}),
  };
}

export async function runFeaturesFind(options: FeaturesCommandOptions, term: string, filters: FindOptions = {}): Promise<FeatureRecord[]> {
  const project = await loadRegistry(options);
  const packages = filters.packageLayer && !filters.packages ? readFeaturePackages(project.root) : filters.packages;
  if (filters.packageLayer && !packages?.length) {
    throw new Error("--layer needs package layers, and no package here declares one (genesis.layer in packages/* or node_modules/@marktiderman/*)");
  }
  return findFeatures(project.features, term, project.flags, { ...filters, ...(packages ? { packages } : {}) });
}

/** One search hit, for the terminal. */
export function formatFeature(r: FeatureRecord): string {
  const kindOf = featureKind(r);
  const kind = kindOf ? ` ${kindOf}` : "";
  const lines = [`${r.id} — ${r.name} [${r.status}${r.horizon ? `, ${r.horizon}` : ""}]${kind} (${r.owner})`, `  ${r.summary}`];
  if (r.platforms) lines.push(`  platforms: ${Object.entries(r.platforms).map(([p, s]) => `${p} ${s}`).join(", ")}`);
  if (r.entry) lines.push(`  import: ${Object.entries(r.entry).map(([p, e]) => `${e} (${p})`).join(", ")}`);
  if (r.extends) lines.push(`  variant of: ${r.extends}`);
  if (r.slots?.length) lines.push(`  slots: ${r.slots.join(", ")}`);
  if (r.requires?.length) lines.push(`  requires: ${r.requires.join(", ")}`);
  if (r.links?.code?.length) lines.push(`  code: ${r.links.code.join(", ")}`);
  if (r.flags.length) lines.push(`  flags: ${r.flags.join(", ")}`);
  if (r.claimedBy) lines.push(`  being built by ${r.claimedBy}`);
  return lines.join("\n");
}
