/**
 * Asking the registry from the CLI and the MCP server: load the built registry (building it when
 * there is none, never failing), run a reader, and print its answer for a person.
 */
import * as path from "node:path";
import type { Command } from "commander";
import { buildRegistry, emptyRegistry, isCompleteRegistry, readRegistry, registryPath, writeRegistry } from "./build.js";
import type { Registry } from "./types.js";
import { resolveFind, resolveMap, resolveShow, resolveSimilar, resolveUses, type Dependent, type FeatureMap, type FindResult, type MapLink, type ShowResult } from "./query.js";

/** What kept a registry from being whole: its `collector-failed` and `time-budget` notes. */
function gaps(registry: Registry): string {
  return registry.notes
    .filter((n) => n.code === "collector-failed" || n.code === "time-budget")
    .map((n) => `[${n.by}] ${n.message}`)
    .join("; ");
}

/**
 * The app's registry: the built file, or a fresh build when there is none (written for next time,
 * only when every collector finished). Never throws; what went wrong, and what a registry that
 * isn't whole may be missing, is in `note`.
 */
export async function openRegistry(root: string, options: { configPath?: string } = {}): Promise<{ registry: Registry; note?: string }> {
  // One output for the read, the write and the message: the selected config's registry.out.
  const out = registryPath(root, undefined, options.configPath);
  const built = readRegistry(root, out);
  if (built) return isCompleteRegistry(built) ? { registry: built } : { registry: built, note: `The registry at ${out} isn't whole, so an answer may be missing something: ${gaps(built)}` };
  try {
    const { registry } = await buildRegistry(root, options);
    const whole = isCompleteRegistry(registry);
    // A partial build answers this query, but isn't kept: the next query builds again.
    if (registry.nodes.length && whole) {
      try {
        writeRegistry(root, registry, out);
      } catch {
        // Can't write it: answer from memory this time.
      }
    }
    return { registry, note: `No registry was built at ${out}; built it now.${whole ? "" : ` It isn't whole, so an answer may be missing something: ${gaps(registry)}`}` };
  } catch (err) {
    return { registry: emptyRegistry(null), note: `No registry was built, and building it failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

const where = (at: FindResult["at"]) => (!at ? "" : "file" in at ? `${at.file}:${at.line}` : "package" in at ? at.package : at.contract);

export function formatFind(need: string, answer: ReturnType<typeof resolveFind>): string {
  if (!answer.results.length) return `Nothing in the registry matches "${need}". Before building it, try other words or \`genesis catalog\`.`;
  const lines: string[] = [];
  for (const r of answer.results) {
    lines.push(`${r.id}${r.title && r.title !== r.name ? `  (${r.title})` : ""}${r.at ? `  ${where(r.at)}` : ""}`);
    if (r.purpose) lines.push(`  ${r.purpose}`);
    const options = r.options ?? [];
    if (options.length) lines.push(`  options: ${options.slice(0, 12).map((o) => `${o.name}${o.required ? "" : "?"}`).join(", ")}${options.length > 12 ? `, … (${options.length - 12} more)` : ""}`);
  }
  if (answer.more) lines.push(`… ${answer.more} more (--limit)`);
  lines.push("", "`genesis registry show <id>` says how to use one.");
  return lines.join("\n");
}

const notFound = (ref: string, candidates: string[]) =>
  `No node "${ref}" in the registry.${candidates.length ? ` Did you mean:\n${candidates.map((c) => `  ${c}`).join("\n")}` : " `genesis registry find <words>` searches it."}`;

export function formatShow(ref: string, answer: ReturnType<typeof resolveShow>): string {
  if (answer.id === null) return notFound(ref, answer.candidates);
  const a = answer as ShowResult;
  const lines = [`${a.id}${a.title && a.title !== a.name ? `  (${a.title})` : ""}`, `  type ${a.type}${a.variant ? ` (${a.variant})` : ""}, from ${a.layer}${a.at ? `, at ${where(a.at)}` : ""}`];
  if (a.purpose) lines.push("", a.purpose);
  if (a.options.length) {
    lines.push("", "Options:");
    // A setting whose default depends on the preset keeps them in data.defaults, by preset.
    const byPreset = a.data.defaults && typeof a.data.defaults === "object" && !Array.isArray(a.data.defaults) ? Object.entries(a.data.defaults as Record<string, unknown>) : [];
    for (const o of a.options) {
      const def =
        o.default !== undefined
          ? `default ${JSON.stringify(o.default)}`
          : o.kind === "setting" && byPreset.length
            ? `defaults by preset: ${byPreset.map(([preset, v]) => `${preset} ${JSON.stringify(v)}`).join(", ")}`
            : undefined;
      const bits = [o.kind, o.type, o.required ? "required" : undefined, def, o.values?.length ? `one of ${o.values.join(" | ")}` : undefined].filter(Boolean);
      lines.push(`  ${o.name}  ${bits.join(", ")}${o.description ? `: ${o.description}` : ""}`);
    }
  }
  if (a.example.code) lines.push("", "Example:", ...a.example.code.split("\n").map((l) => (l ? `  ${l}` : "")));
  if (a.example.seenAt.length) lines.push("", "In use at:", ...a.example.seenAt.map((s) => `  ${s.file}:${s.line}  (${s.id})`));
  if (a.uses.length) lines.push("", `Uses: ${a.uses.join(", ")}`);
  lines.push(`Used by ${a.usedBy} node${a.usedBy === 1 ? "" : "s"}${a.usedBy ? ` (\`genesis registry uses ${a.id}\`)` : ""}.`);
  return lines.join("\n");
}

export function formatUses(ref: string, answer: ReturnType<typeof resolveUses>): string {
  if (answer.id === null) return notFound(ref, answer.candidates);
  const { direct, indirect } = answer as { id: string; direct: Dependent[]; indirect: Dependent[] };
  if (!direct.length) return `Nothing in the registry depends on ${answer.id}.`;
  const line = (d: Dependent) => `  ${d.id}  ${d.edge}${d.confidence === "heuristic" ? " (heuristic)" : ""}${"file" in d.via ? `  ${d.via.file}:${d.via.line}` : ""}${d.through ? `  through ${d.through}` : ""}`;
  return [`What depends on ${answer.id}:`, ...direct.map(line), ...(indirect.length ? ["", "Through those:", ...indirect.map(line)] : [])].join("\n");
}

export function formatSimilar(ref: string, answer: ReturnType<typeof resolveSimilar>): string {
  if (answer.id === null) return notFound(ref, answer.candidates);
  if (!answer.results.length) return `Nothing in the registry looks like ${answer.id}.`;
  return [`Like ${answer.id}:`, ...answer.results.map((r) => `  ${r.id}  ${r.score.toFixed(2)}${r.reasons.length ? `  ${r.reasons.join("; ")}` : ""}`)].join("\n");
}

/** A link in a list: its id, marked when it is a guess (the JSON answer has every link's file and line). */
const item = (l: MapLink, name: string = l.id) => `${name}${l.confidence === "heuristic" ? " (heuristic)" : ""}`;
const at = (l: MapLink) => `${l.confidence === "heuristic" ? " (heuristic)" : ""}${"file" in l.via ? `  ${l.via.file}:${l.via.line}` : ""}`;

/** A feature's chain as an indented outline: routes → views and components, views → tables. */
export function formatMap(ref: string, answer: ReturnType<typeof resolveMap>): string {
  if (answer.id === null) return notFound(ref, answer.candidates);
  const m = answer as FeatureMap;
  const lines = [`${m.id}${m.title ? `  (${m.title})` : ""}`];
  if (m.purpose) lines.push(`  ${m.purpose}`);
  const counts = Object.entries(m.parts).sort(([a], [b]) => a.localeCompare(b)).map(([t, l]) => `${l.length} ${t}`);
  lines.push(`  Part of it: ${counts.length ? counts.join(", ") : "nothing yet"}.`);
  if (m.navItems.length) lines.push("", "Nav items:", ...m.navItems.map((n) => `  ${n.id}${at(n)}`));
  if (m.routes.length) {
    lines.push("", "Routes:");
    for (const r of m.routes) {
      lines.push(`  ${r.id}${at(r)}`);
      for (const v of r.views) lines.push(`    uses ${v.id}${at(v)}`);
      const genesis = r.components.filter((c) => c.id.startsWith("component:@"));
      const own = r.components.filter((c) => !c.id.startsWith("component:@"));
      if (own.length) lines.push(`    components: ${own.map((c) => item(c, c.title ?? c.id)).join(", ")}`);
      if (genesis.length) lines.push(`    Genesis: ${genesis.map((c) => item(c, c.title ?? c.id)).join(", ")}`);
    }
  }
  if (m.views.length) {
    lines.push("", "Views:");
    for (const v of m.views) {
      lines.push(`  ${v.id}${at(v)}`);
      if (v.tables.length) lines.push(`    reads ${v.tables.map((t) => item(t)).join(", ")}`);
      if (v.actions.length) lines.push(`    actions ${v.actions.map((a) => item(a, a.id.slice("action:".length))).join(", ")}`);
      if (v.renderedBy.length) lines.push(`    rendered by ${v.renderedBy.map((c) => item(c, c.title ?? c.id)).join(", ")}`);
    }
  }
  if (m.functions.length) lines.push("", "Database functions:", ...m.functions.map((f) => `  ${f.id}${at(f)}`));
  return lines.join("\n");
}

type AskOptions = { json: boolean; dir: string; config?: string };

/** Load, ask, print. Exit 0 whatever the answer: a query is never a gate. */
async function ask(opts: AskOptions, run: (registry: Registry) => unknown, format: (answer: never) => string): Promise<void> {
  const root = path.resolve(opts.dir);
  const { registry, note } = await openRegistry(root, opts.config ? { configPath: opts.config } : {});
  if (note) console.error(`! ${note}`);
  const answer = run(registry);
  console.log(opts.json ? JSON.stringify(answer, null, 2) : (format as (a: unknown) => string)(answer));
}

/** `genesis registry find|show|uses|similar|map`, added to the `registry` command. */
export function addRegistryQueries(registry: Command): void {
  const common = (command: Command) =>
    command
      .option("--json", "Print the answer as JSON", false)
      .option("-c, --config <path>", "Config file (default: genesis.config.json), for registry.out")
      .option("-d, --dir <dir>", "The app's folder", process.cwd());
  const count = (value: string) => Math.max(1, Number.parseInt(value, 10) || 10);

  common(registry.command("find <need...>").description("Does something like this exist? The registry's nodes that answer a need (\"a time of day picker\"), best first, with their options"))
    .option("-t, --type <type>", "Only nodes of this type (component, table, view…)")
    .option("-n, --limit <n>", "How many results", count, 10)
    .action(async (need: string[], opts: AskOptions & { type?: string; limit: number }) => {
      const text = need.join(" ");
      await ask(opts, (r) => resolveFind(r, text, { ...(opts.type ? { type: opts.type } : {}), limit: opts.limit }), (a) => formatFind(text, a));
    });

  common(registry.command("show <id>").description("How to use a node: its purpose, its options, an example, and where it is used today"))
    .action(async (id: string, opts: AskOptions) => ask(opts, (r) => resolveShow(r, id), (a) => formatShow(id, a)));

  common(registry.command("map <feature>").description("A feature's chain: its routes, the views and components they use, each view's tables and actions, its nav items"))
    .action(async (feature: string, opts: AskOptions) => ask(opts, (r) => resolveMap(r, feature), (a) => formatMap(feature, a)));

  common(registry.command("uses <id>").description("What depends on a node (a table's views, actions, routes and nav items), with file, line and confidence"))
    .option("--depth <n>", "How many hops to follow", count, 5)
    .action(async (id: string, opts: AskOptions & { depth: number }) => ask(opts, (r) => resolveUses(r, id, { depth: opts.depth }), (a) => formatUses(id, a)));

  common(registry.command("similar <id>").description("Nodes that look like this one: the same shape under another name"))
    .option("-n, --limit <n>", "How many results", count, 10)
    .action(async (id: string, opts: AskOptions & { limit: number }) => ask(opts, (r) => resolveSimilar(r, id, { limit: opts.limit }), (a) => formatSimilar(id, a)));
}
