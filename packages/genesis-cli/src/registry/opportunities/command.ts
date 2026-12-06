/**
 * `genesis registry opportunities [--json] [--report]`: reads the built registry, finds the
 * opportunities, and prints them (text, or `--json`) or sends them to the configured reporter
 * (`--report`; `stdout` when none is configured).
 *
 * A report, not a gate: it always exits 0. What it can't do (no registry, a `registry.reporter` of
 * the wrong shape, a reporter that can't be loaded or throws) is a note on stderr.
 */
import { existsSync } from "node:fs";
import * as path from "node:path";
import { readGenesisConfig } from "../../doctor/config.js";
import { readRegistry, registryPath } from "../build.js";
import { BUILTIN_REPORTERS, toOpportunityText, type OpportunityReporter } from "./reporter.js";
import { resolveOpportunities } from "./resolve.js";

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

/** A caught value's message, whatever was thrown (an Error, a string, null, undefined). */
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Runs the command. Never throws and never fails: what it couldn't do is a note through `error`. */
export async function runOpportunitiesCommand(opts: OpportunitiesCommandOptions): Promise<void> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const error = opts.error ?? ((l: string) => console.error(l));
  let block: Record<string, unknown> = {};
  try {
    block = registryBlock(opts.root);
  } catch (err) {
    error(`! ${messageOf(err)}; reading the default registry.`);
  }
  const registry = readRegistry(opts.root, opts.from);
  if (!registry) {
    error(`! No registry at ${registryPath(opts.root, opts.from)}: run \`genesis registry build\` first (or pass --from <file>).`);
    return;
  }
  let opportunities: ReturnType<typeof resolveOpportunities>;
  try {
    opportunities = resolveOpportunities(registry, { scope: opts.all ? "all" : "app" });
  } catch (err) {
    error(`! The registry at ${registryPath(opts.root, opts.from)} couldn't be read for opportunities: ${messageOf(err)}`);
    return;
  }
  if (!opts.report) {
    log(opts.json ? JSON.stringify(opportunities, null, 2) : toOpportunityText(opportunities).trimEnd());
    return;
  }
  let spec: ReporterSpec;
  let reporter: OpportunityReporter;
  try {
    spec = toReporterSpec(block.reporter ?? (opts.json ? "json" : "stdout"));
    reporter = await loadReporter(opts.root, spec);
  } catch (err) {
    error(`! ${messageOf(err)}; nothing was reported.`);
    return;
  }
  try {
    await reporter.report(opportunities, {
      root: opts.root,
      options: Object.freeze({ ...(Array.isArray(spec) ? spec[1] : {}) }),
      registry: { app: registry.app ?? null, hash: registry.inputs?.hash ?? null },
      log,
    });
  } catch (err) {
    error(`! The ${reporter.name} reporter failed: ${messageOf(err)}`);
  }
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
