/**
 * The reporter port: where opportunities go. Genesis ships `stdout` and `json`; an app names its own
 * module in genesis.config.json (`registry.reporter`), for example one that files each opportunity
 * as a decision in a work tracker. Genesis depends on no reporter.
 */
import type { Opportunity } from "./resolve.js";

export interface OpportunityReportContext {
  /** The app's folder. */
  root: string;
  /** The options given beside the module in the config (`["./reporter.ts", { … }]`), or `{}`. */
  options: Readonly<Record<string, unknown>>;
  /** The registry the opportunities were read from: its app name and input hash. */
  registry: { app: string | null; hash: string | null };
  /** Print a line (to stdout). */
  log(line: string): void;
}

export interface OpportunityReporter {
  /** Shown when the report is sent. */
  name: string;
  /**
   * Receives every opportunity of one run, each with its stable `id`: a reporter that files them
   * skips the ids it has already filed. It decides nothing and merges nothing.
   */
  report(opportunities: readonly Opportunity[], context: OpportunityReportContext): void | Promise<void>;
}

/** Declare a reporter: export it as the module's default (or as `reporter`). */
export function defineOpportunityReporter(reporter: OpportunityReporter): Readonly<OpportunityReporter> {
  if (!reporter || typeof reporter.report !== "function") throw new TypeError("defineOpportunityReporter: report(opportunities, context) must be a function");
  if (typeof reporter.name !== "string" || !reporter.name.trim()) throw new TypeError("defineOpportunityReporter: name must be a non-empty string");
  return Object.freeze({ ...reporter });
}

/** The opportunities as plain text, one block each, most confident first. */
export function toOpportunityText(opportunities: readonly Opportunity[]): string {
  if (opportunities.length === 0) return "No opportunities: nothing in the registry looks like the same concept under another name.\n";
  const lines = [`${opportunities.length} ${opportunities.length === 1 ? "opportunity" : "opportunities"} to merge (each one is a decision; nothing merges on its own):`, ""];
  for (const o of opportunities) {
    lines.push(`${o.id}  (confidence ${o.confidence.toFixed(2)})`);
    lines.push(`  ${o.proposal}`);
    for (const e of o.evidence) lines.push(`  - ${e.node}${e.at ? ` (${e.at})` : ""}: ${e.detail}`);
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export const stdoutReporter = defineOpportunityReporter({
  name: "stdout",
  report(opportunities, { log }) {
    log(toOpportunityText(opportunities).trimEnd());
  },
});

export const jsonReporter = defineOpportunityReporter({
  name: "json",
  report(opportunities, { log }) {
    log(JSON.stringify(opportunities, null, 2));
  },
});

export const BUILTIN_REPORTERS: Readonly<Record<string, Readonly<OpportunityReporter>>> = { stdout: stdoutReporter, json: jsonReporter };
