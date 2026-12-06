/**
 * `genesis registry opportunities [--json] [--report]`: reads the built registry, finds the
 * opportunities, and prints them (text, or `--json`) or sends them to the configured reporter
 * (`--report`; `stdout` when none is configured).
 *
 * A report, not a gate: what it finds never fails it. It exits non-zero only when it can't do what
 * was asked (a reporter that can't be loaded or throws, a `registry.reporter` of the wrong shape).
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { readGenesisConfig } from "../../doctor/config.js";
import type { RegistryLike } from "./contract.js";
import { BUILTIN_REPORTERS, toOpportunityText, type OpportunityReporter } from "./reporter.js";
import { resolveOpportunities } from "./resolve.js";

/** Where the registry build writes by default (REGISTRY-CONTRACT: `node_modules/.genesis/registry.json`). */
export const DEFAULT_REGISTRY_PATH = "node_modules/.genesis/registry.json";

export interface OpportunitiesCommandOptions {
  root: string;
  json?: boolean;
  report?: boolean;
  /** A registry file to read instead of the built one. */
  from?: string;
  /** Include pairs inside the installed packages (`scope: "all"`). */
  all?: boolean;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

/** `registry.reporter` in genesis.config.json: a built-in name or a module path, alone or with options. */
export type ReporterSpec = string | [string, Record<string, unknown>];

/** Runs the command; returns the exit code. */
export async function runOpportunitiesCommand(opts: OpportunitiesCommandOptions): Promise<number> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const error = opts.error ?? ((l: string) => console.error(l));
  let block: Record<string, unknown>;
  try {
    block = registryBlock(opts.root);
  } catch (err) {
    error(`✗ ${(err as Error).message}`);
    return 2;
  }
  const file = path.resolve(opts.root, opts.from ?? (typeof block.out === "string" ? block.out : DEFAULT_REGISTRY_PATH));
  const registry = readRegistryFile(file);
  if (!registry) {
    error(`No registry at ${path.relative(opts.root, file) || file}: run \`genesis registry build\` first (or pass --from <file>).`);
    return opts.from ? 1 : 0;
  }
  const opportunities = resolveOpportunities(registry, { scope: opts.all ? "all" : "app" });
  if (!opts.report) {
    log(opts.json ? JSON.stringify(opportunities, null, 2) : toOpportunityText(opportunities).trimEnd());
    return 0;
  }
  let spec: ReporterSpec;
  let reporter: OpportunityReporter;
  try {
    spec = toReporterSpec(block.reporter ?? (opts.json ? "json" : "stdout"));
    reporter = await loadReporter(opts.root, spec);
  } catch (err) {
    error(`✗ ${(err as Error).message}`);
    return 2;
  }
  try {
    await reporter.report(opportunities, {
      root: opts.root,
      options: Object.freeze({ ...(Array.isArray(spec) ? spec[1] : {}) }),
      registry: { app: registry.app ?? null, hash: registry.inputs?.hash ?? null },
      log,
    });
  } catch (err) {
    error(`✗ The ${reporter.name} reporter failed: ${(err as Error).message}`);
    return 1;
  }
  return 0;
}

function registryBlock(root: string): Record<string, unknown> {
  const raw = readGenesisConfig(root)?.raw.registry;
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error('genesis.config.json: "registry" must be an object');
  return raw as Record<string, unknown>;
}

/** Check a `registry.reporter` value: a name or path, or `[path, options]`. */
export function toReporterSpec(v: unknown): ReporterSpec {
  if (typeof v === "string" && v.trim()) return v;
  if (Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && v[0].trim() && v[1] && typeof v[1] === "object" && !Array.isArray(v[1])) {
    return [v[0], v[1] as Record<string, unknown>];
  }
  throw new Error(`genesis.config.json: "registry.reporter" must be "stdout", "json", a module path, or [path, options] (got ${JSON.stringify(v)})`);
}

async function loadReporter(root: string, spec: ReporterSpec): Promise<OpportunityReporter> {
  const name = Array.isArray(spec) ? spec[0] : spec;
  const builtin = BUILTIN_REPORTERS[name];
  if (builtin) return builtin;
  const file = path.resolve(root, name);
  if (!existsSync(file)) throw new Error(`registry.reporter: ${name} not found (a built-in is "stdout" or "json")`);
  const { createJiti } = await import("jiti");
  const mod = (await createJiti(file, { moduleCache: false }).import(file)) as { default?: unknown; reporter?: unknown };
  const r = (mod.reporter ?? mod.default) as Partial<OpportunityReporter> | undefined;
  if (!r || typeof r.report !== "function") throw new Error(`registry.reporter: ${name} exports no reporter (export defineOpportunityReporter({ name, report }) as default or as \`reporter\`)`);
  return { name: typeof r.name === "string" ? r.name : name, report: r.report.bind(r) };
}

function readRegistryFile(file: string): RegistryLike | null {
  if (!existsSync(file)) return null;
  try {
    const r = JSON.parse(readFileSync(file, "utf8")) as RegistryLike;
    return Array.isArray(r?.nodes) ? r : null;
  } catch {
    return null;
  }
}
