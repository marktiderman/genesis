/**
 * The primitives catalog: for each need ("a list screen", "a record view",
 * "data access"), the Genesis primitive to use, its import and its docs. Built
 * from every installed package's `genesis.doctor` declaration plus a short
 * static core, so the guidance agents read and the rules the doctor enforces
 * come from one place and can't drift.
 *
 * - `genesis catalog` prints it (`genesis primitives` is its old name).
 * - `genesis agents` writes it as `.claude/skills/genesis/SKILL.md` and a
 *   marked block in the app's AGENTS.md.
 * - `agent-guide-stale` warns when either no longer matches the installed packages.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { preferRules, type DeclaringPackage } from "./package-rules.js";
import type { DoctorContext } from "./types.js";

const GENESIS_DOCS = "https://github.com/marktiderman/genesis/blob/main/docs";

const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);

/**
 * The CLAUDE.md written when an app has none, so tools that read only CLAUDE.md (reviewers,
 * cloud project threads) load the same AGENTS.md every other agent reads.
 */
export const CLAUDE_IMPORT = "@AGENTS.md\n";

/** Whether anything sits at the path, a dangling link or another case of the name included, so a write never lands beside it. */
function pathTaken(file: string): boolean {
  try {
    lstatSync(file);
    return true;
  } catch {
    try {
      return readdirSync(path.dirname(file)).some((n) => n.toLowerCase() === path.basename(file).toLowerCase());
    } catch {
      return false;
    }
  }
}

/** One row of the catalog. */
export interface PrimitiveRow {
  need: string;
  use: string;
  import?: string;
  docs?: string;
  /** The rule that enforces it, when one does. */
  rule?: string;
  /** Where the row comes from: a package name, or `genesis-cli` for the static core. */
  from: string;
}

/** What every Genesis app shares, whatever is installed. */
const CORE: PrimitiveRow[] = [
  {
    need: "anything, before building it",
    use: "at planning, ask the registry: `genesis registry find <need>` (everything the app and its installed packages have, used or not) and `genesis registry show <id>` for how to configure it; then `genesis features find <term>`, this catalog, and the \"Available but unused\" list in `genesis doctor --verbose`. Check the install is current first (`genesis upgrade --dry-run`): an old one hides pieces that exist",
    docs: `${GENESIS_DOCS}/FRAMEWORK.md`,
    from: "genesis-cli",
  },
  {
    need: "running the app, or a pull request, on this computer",
    use: "`genesis dev` (this checkout at http://<app>.localhost:3999, after the app's `preview.stack.up`) and `genesis preview up <number>` (a pull request in its own worktree at http://pr-<number>.localhost:3999), configured by genesis.config.json `preview`; never a hand-written dev script, proxy or worktree runner",
    docs: `${GENESIS_DOCS}/LOCAL-PREVIEWS.md`,
    from: "genesis-cli",
  },
  {
    need: "a page inside the app shell",
    use: "a Genesis page layout (`DashboardPage`, `SettingsPage`, `FormPage`, `DetailPage`, from `@marktiderman/genesis-ui`) or `ResourceView` / `RecordView` (from `@marktiderman/genesis-ui/data`)",
    import: "@marktiderman/genesis-ui",
    rule: "page-layout",
    from: "genesis-cli",
  },
  {
    need: "a button, input, table, dialog or other component",
    use: "the Genesis component, never the raw tag or a local copy",
    import: "@marktiderman/genesis-ui/<component>",
    rule: "raw-tag",
    from: "genesis-cli",
  },
  {
    need: "colors and spacing",
    use: "semantic tokens (`bg-primary`, `text-muted-foreground`), never literal colors",
    import: "@marktiderman/genesis-design-system",
    rule: "raw-color",
    from: "genesis-cli",
  },
  {
    need: "a Genesis piece that is close but doesn't quite fit",
    use: "extend it: a prop, a variant, a slot, or your own component that wraps it; never a parallel copy beside it",
    docs: `${GENESIS_DOCS}/FRAMEWORK.md`,
    from: "genesis-cli",
  },
  {
    need: "something no primitive covers",
    use: "invent it in the app, on Genesis tokens and primitives; Genesis asks for no write-up first. You may add it to `docs/genesis-upstream.md` (`genesis upstream`) if you think Genesis should have it",
    docs: `${GENESIS_DOCS}/FRAMEWORK.md`,
    from: "genesis-cli",
  },
];

/** The catalog: the static core, then each package's rules and primitives, in package order. */
export function primitivesCatalog(packages: readonly DeclaringPackage[]): PrimitiveRow[] {
  const rows = [...CORE];
  for (const rule of preferRules(packages)) {
    rows.push({
      need: rule.need ?? rule.id.replace(/-/g, " "),
      use: rule.use,
      ...(rule.import ? { import: rule.import } : {}),
      ...(rule.docs ? { docs: rule.docs } : {}),
      rule: rule.ruleId,
      from: rule.package,
    });
  }
  for (const p of packages) {
    for (const e of p.declaration?.primitives ?? []) {
      rows.push({ need: e.need, use: e.use, ...(e.import ? { import: e.import } : {}), ...(e.docs ? { docs: e.docs } : {}), from: p.name });
    }
  }
  return rows;
}

/** How many rules the packages declare, and how many packages declare at least one. */
export function primitivesSummary(packages: readonly DeclaringPackage[]): { rules: number; packages: number } {
  const rules = preferRules(packages);
  const withPlugin = packages.filter((p) => p.declaration?.plugin);
  return { rules: rules.length + withPlugin.length, packages: new Set([...rules.map((r) => r.package), ...withPlugin.map((p) => p.name)]).size };
}

/** A Markdown table cell: pipes escaped, one line, and `<Name>` written as code so it isn't read as an HTML tag. */
const cell = (s: string | undefined) =>
  (s ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ")
    .replace(/(`[^`]*`)|<([A-Za-z][\w.]*)>/g, (m, code: string | undefined, name: string | undefined) => code ?? `\`<${name}>\``);

/** An import as one Markdown code span: pipes escaped, one line, no backticks of its own. */
const importCell = (s: string) => `\`${s.replace(/`/g, "").replace(/\|/g, "\\|").replace(/\n/g, " ")}\``;

/** The catalog as a Markdown table. */
export function catalogTable(rows: readonly PrimitiveRow[], options: { docs?: boolean } = {}): string {
  const head = options.docs ? "| Need | Use | Import | Enforced by | Docs |\n| --- | --- | --- | --- | --- |" : "| Need | Use | Import |\n| --- | --- | --- |";
  const body = rows.map((r) =>
    options.docs
      ? `| ${cell(r.need)} | ${cell(r.use)} | ${r.import ? importCell(r.import) : ""} | ${r.rule ? `\`${r.rule}\`` : ""} | ${r.docs ? `[docs](${r.docs})` : ""} |`
      : `| ${cell(r.need)} | ${cell(r.use)} | ${r.import ? importCell(r.import) : ""} |`,
  );
  return [head, ...body].join("\n");
}

/** `genesis catalog` (and its old name, `genesis primitives`): the catalog for a terminal. */
export function formatPrimitives(rows: readonly PrimitiveRow[]): string {
  const lines: string[] = ["Genesis catalog: what to use for each need (reuse, then extend, then invent).", ""];
  for (const r of rows) {
    lines.push(`- ${r.need}: ${r.use}`);
    if (r.import) lines.push(`    import  ${r.import}`);
    if (r.rule) lines.push(`    rule    ${r.rule}`);
    if (r.docs) lines.push(`    docs    ${r.docs}`);
  }
  return lines.join("\n");
}

export const SKILL_PATH = ".claude/skills/genesis/SKILL.md";
export const AGENTS_START = "<!-- genesis-primitives:start -->";
export const AGENTS_END = "<!-- genesis-primitives:end -->";

/** The rules every agent follows, in both generated files. */
const RULES = [
  `Use the Genesis primitive for the need first: reuse, then extend, then invent (G1 to G6 in ${GENESIS_DOCS}/FRAMEWORK.md).`,
  "At planning, before you build anything, run `genesis registry find <need>`: it lists what the app and its installed packages already have, used or not, and `genesis registry show <id>` gives a piece's options and an example.",
  "Before deciding Genesis lacks a piece, look at all of it (the registry, the catalog below, `genesis features find <term>`) and check the installed packages are current (`genesis upgrade --dry-run`). An old install hides pieces that exist; upgrade before building around a gap that is already closed.",
  "Never copy an older screen as a template. Old screens predate the primitives (the doctor's design pack flags what they did, when the app turns it on).",
  "A list screen is a view (`defineView`) rendered by `ResourceView`; a record view is `RecordView`; on the phone, `NativeResourceView`.",
  "Screens never call the database client (`supabase.from`, `.rpc`) directly: reads go through a view or a named data function, writes through the resource's provider rules.",
  `Data access is declared: the Supabase provider runs with \`access: "declared"\`; each resource reads through a view or a function (\`source\`) and writes through named database functions (\`writes\`, \`actions\`) that hold the access rule; a table is touched only with \`table: { …, why }\`. Every declared function gets an access-rule test (\`accessRules\`), and one test (\`expectAccessRulesCover\`) fails for any declared function whose name no spec carries: it compares names only, so give it the same specs the cases are registered from. See ${GENESIS_DOCS}/DATA-ACCESS.md.`,
  "When a Genesis piece is close and does the same job, extend it: a prop, a variant, a slot, or your own component that wraps it. Never build a parallel copy beside it.",
  "When no Genesis piece does the job, invent it in the app: your own screens and components, on Genesis tokens and primitives. Genesis asks for no write-up or approval first (your app's own design review still applies); you may add it to `docs/genesis-upstream.md` if you think Genesis should have it.",
  "Run `genesis doctor` before you finish. It enforces the guards Genesis requires and the packs this app turned on; `genesis guards` lists them, and where each is set.",
];

/** An installed package's own agent guide: its `SKILL.md`, which matches the installed version. */
export interface PackageGuide {
  package: string;
  /** Relative to the app root, POSIX separators: `node_modules/<package>/SKILL.md`, or a local package's own folder. */
  path: string;
  /** When to read it, from the guide's `description`. */
  when: string;
}

/** The `description` in a SKILL.md's frontmatter, with a folded (`>`, `>-`) or literal (`|`) value joined into one line. */
export function skillDescription(text: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
  if (!fm) return "";
  const lines = fm.split(/\r?\n/);
  const i = lines.findIndex((l) => /^description:/.test(l));
  if (i < 0) return "";
  const first = lines[i]!.replace(/^description:\s*/, "").trim();
  if (first && !/^[>|][+-]?$/.test(first)) return first.replace(/^["']|["']$/g, "");
  const more: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (!/^\s+\S/.test(l)) break;
    more.push(l.trim());
  }
  return more.join(" ");
}

/** How many folders above the app the guide search looks, when no repo or workspace root stops it first. */
const GUIDE_SEARCH_LEVELS = 4;

/**
 * Where a package's guide sits at a path that stays put: `node_modules/<package>/SKILL.md` at the app
 * or, for a workspace that hoists dependencies, in a folder above it, up to the repo root. The nearest
 * copy is the one Node resolves; it counts only when it is the copy the app has (`p.dir`), so a
 * hoisted copy of another version is never listed.
 */
function stableGuidePath(root: string, p: DeclaringPackage): string | null {
  const real = (f: string) => {
    try {
      return realpathSync(f);
    } catch {
      return null;
    }
  };
  const want = real(p.dir);
  for (let dir = root, level = 0; level <= GUIDE_SEARCH_LEVELS; level++) {
    const found = path.join(dir, "node_modules", p.name);
    if (existsSync(found)) {
      const file = path.join(found, "SKILL.md");
      return want !== null && real(found) === want && existsSync(file) ? file : null;
    }
    if (existsSync(path.join(dir, ".git")) || existsSync(path.join(dir, "pnpm-workspace.yaml"))) return null;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
  return null;
}

/**
 * The `SKILL.md` each installed package ships, so agents read the version the app actually has. Only
 * paths that stay put are listed: a local package's folder, or `node_modules/<package>/SKILL.md` at
 * the app or a workspace folder above it. A package reached only through the umbrella lives in
 * pnpm's store under a path that changes with unrelated dependency bumps, so it's left out rather
 * than going stale; `unlistedGuides` names those.
 */
export function packageGuides(root: string, packages: readonly DeclaringPackage[]): PackageGuide[] {
  const guides: PackageGuide[] = [];
  for (const p of packages) {
    const stable = p.local ? path.join(p.dir, "SKILL.md") : stableGuidePath(root, p);
    const text = stable === null ? null : read(stable);
    if (stable === null || text === null) continue;
    const description = skillDescription(text);
    const at = description.indexOf("Load before");
    guides.push({ package: p.name, path: path.relative(root, stable).split(path.sep).join("/"), when: at >= 0 ? description.slice(at) : description });
  }
  return guides.sort((a, b) => a.package.localeCompare(b.package));
}

/** Packages that ship a guide the agent guide can't point at, because it's only inside pnpm's store. */
export function unlistedGuides(root: string, packages: readonly DeclaringPackage[]): string[] {
  const listed = new Set(packageGuides(root, packages).map((g) => g.package));
  return packages.filter((p) => !p.local && !listed.has(p.name) && existsSync(path.join(p.dir, "SKILL.md"))).map((p) => p.name).sort();
}

/** The package guides as a short list, or nothing when no installed package ships one. */
function guidesSection(guides: readonly PackageGuide[]): string[] {
  if (!guides.length) return [];
  return [
    "### Package guides (they match the installed versions)",
    "",
    "Before using a package's primitives, read its guide:",
    "",
    ...guides.map((g) => `- \`${g.path}\` (${g.package}): ${g.when}`),
    "",
  ];
}

/** The rules every agent follows, for callers outside this file (the subagent hook). */
export function agentRules(): readonly string[] {
  return RULES;
}

/** `.claude/skills/genesis/SKILL.md`, generated. */
export function renderSkill(rows: readonly PrimitiveRow[], guides: readonly PackageGuide[] = []): string {
  return [
    "---",
    "name: genesis",
    "description: Which Genesis primitive to use for each need (list screens, record views, forms, data access, dates and more), with its import and docs. Load before writing any screen, list, form or data access in a Genesis app.",
    "---",
    "",
    "<!-- Generated by `genesis agents` from the installed Genesis packages. Don't edit; run `genesis agents` after upgrading Genesis. -->",
    "",
    "# Genesis primitives",
    "",
    ...RULES.map((r) => `- ${r}`),
    "",
    ...guidesSection(guides),
    "## What to use for each need",
    "",
    catalogTable(rows, { docs: true }),
    "",
    "`genesis catalog` prints the same list; `genesis doctor` enforces the rules named above.",
    "",
  ].join("\n");
}

/** The AGENTS.md block, generated (markers included). */
export function renderAgentsBlock(rows: readonly PrimitiveRow[], guides: readonly PackageGuide[] = []): string {
  return [
    AGENTS_START,
    "## Building with Genesis",
    "",
    "Generated by `genesis agents` from the installed Genesis packages. Don't edit this block; run `genesis agents` after upgrading Genesis.",
    "",
    `Before writing a screen, read \`${SKILL_PATH}\` (or run \`genesis catalog\`).`,
    "",
    ...RULES.map((r) => `- ${r}`),
    "",
    ...guidesSection(guides),
    catalogTable(rows),
    AGENTS_END,
  ].join("\n");
}

/** Where the block's markers are: absent (neither), broken (one, or out of order), or the block's span. */
function blockSpan(text: string): "absent" | "broken" | { start: number; end: number } {
  const s = text.indexOf(AGENTS_START);
  const e = text.indexOf(AGENTS_END);
  if (s < 0 && e < 0) return "absent";
  // Exactly one of each, in order: a copied marker would otherwise pair with the wrong one and the write would eat the text between.
  if (s < 0 || e < 0 || e < s || text.indexOf(AGENTS_START, s + 1) >= 0 || text.indexOf(AGENTS_END, e + 1) >= 0) return "broken";
  return { start: s, end: e + AGENTS_END.length };
}

/** The AGENTS.md text with the block in place: replaced between its markers, or appended, in the file's own line endings. */
export function mergeAgentsBlock(agents: string | null, block: string): string {
  const text = agents ?? "# Agent notes\n";
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const own = block.replace(/\n/g, eol);
  const span = blockSpan(text);
  if (span === "broken") throw new Error(`AGENTS.md has a broken ${AGENTS_START} … ${AGENTS_END} block; fix it by hand.`);
  if (span === "absent") return `${text.replace(/\s*$/, "")}${eol}${eol}${own}${eol}`;
  return `${text.slice(0, span.start)}${own}${text.slice(span.end)}`;
}

/** The block currently in AGENTS.md (markers included, line endings as `\n`), "broken" when a marker is missing or out of order, or null. */
export function currentAgentsBlock(agents: string | null): string | "broken" | null {
  if (!agents) return null;
  const span = blockSpan(agents);
  if (span === "absent") return null;
  if (span === "broken") return "broken";
  return agents.slice(span.start, span.end).replace(/\r\n/g, "\n");
}

/** `genesis agents`: write the skill and the AGENTS.md block. Returns the files it changed. Writes nothing when AGENTS.md's block is broken. */
export function writeAgentGuide(root: string, packages: readonly DeclaringPackage[], agentsFile = "AGENTS.md"): string[] {
  const edits = agentGuideEdits(root, packages, agentsFile);
  for (const e of edits) {
    mkdirSync(path.dirname(path.join(root, e.path)), { recursive: true });
    writeFileSync(path.join(root, e.path), e.content);
  }
  return edits.map((e) => e.path);
}

/**
 * What `genesis agents` would write, without writing it: the skill, AGENTS.md with its block, and
 * a CLAUDE.md when the app has none. App-relative paths. Throws when AGENTS.md's block is broken.
 */
export function agentGuideEdits(root: string, packages: readonly DeclaringPackage[], agentsFile = "AGENTS.md"): Array<{ path: string; content: string }> {
  const rows = primitivesCatalog(packages);
  const guides = packageGuides(root, packages);
  const edits: Array<{ path: string; content: string }> = [];
  const before = read(path.join(root, agentsFile));
  // Merge first: a broken block throws before either file is planned.
  const after = mergeAgentsBlock(before, renderAgentsBlock(rows, guides));
  const skillText = renderSkill(rows, guides);
  if (read(path.join(root, SKILL_PATH))?.replace(/\r\n/g, "\n") !== skillText) edits.push({ path: SKILL_PATH, content: skillText });
  if (before !== after) edits.push({ path: agentsFile, content: after });
  if (agentsFile === "AGENTS.md" && !pathTaken(path.join(root, "CLAUDE.md"))) edits.push({ path: "CLAUDE.md", content: CLAUDE_IMPORT });
  return edits;
}

/**
 * The app's CLAUDE.md: missing; blocked (something else is in its place, which `genesis agents` won't
 * write over: another case of the name, a dangling link, a folder or an unreadable file); present
 * without importing AGENTS.md; or ok (it imports AGENTS.md, or is a link to it). The folder's real
 * names are compared, so macOS and Linux report the same state.
 */
function claudeState(root: string): "ok" | "missing" | "blocked" | "no-import" {
  const file = path.join(root, "CLAUDE.md");
  let names: string[] = [];
  try {
    names = readdirSync(root);
  } catch {
    /* no folder: missing */
  }
  if (!names.includes("CLAUDE.md")) return names.some((n) => n.toLowerCase() === "claude.md") ? "blocked" : "missing";
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return "blocked";
  }
  if (/^@AGENTS\.md\b/m.test(text)) return "ok";
  try {
    if (realpathSync(file) === realpathSync(path.join(root, "AGENTS.md"))) return "ok";
  } catch {
    /* no AGENTS.md to compare with */
  }
  return "no-import";
}

/** What `agent-guide-stale` found: the generated files that are missing or differ. */
export function agentGuideState(
  root: string,
  packages: readonly DeclaringPackage[],
  agentsFile = "AGENTS.md",
): { skill: "ok" | "missing" | "stale"; agents: "ok" | "missing" | "stale" | "broken"; claude: "ok" | "missing" | "blocked" | "no-import" } {
  const rows = primitivesCatalog(packages);
  const guides = packageGuides(root, packages);
  const skill = read(path.join(root, SKILL_PATH))?.replace(/\r\n/g, "\n") ?? null;
  const block = currentAgentsBlock(read(path.join(root, agentsFile)));
  return {
    skill: skill === null ? "missing" : skill === renderSkill(rows, guides) ? "ok" : "stale",
    agents: block === null || block === "broken" ? (block ?? "missing") : block === renderAgentsBlock(rows, guides) ? "ok" : "stale",
    // Only the default AGENTS.md gets a CLAUDE.md written for it, so only then is a missing one reported.
    claude: agentsFile !== "AGENTS.md" ? "ok" : claudeState(root),
  };
}

/**
 * `agent-guide-stale`: the generated skill or AGENTS.md block doesn't match the installed packages,
 * one of the two is missing, or there's no CLAUDE.md (reviewers and cloud project threads read only
 * CLAUDE.md). A CLAUDE.md that doesn't import AGENTS.md is an info. An app with neither generated
 * file is left alone.
 */
export function checkAgentGuide(ctx: DoctorContext): void {
  const state = agentGuideState(ctx.root, ctx.packages);
  // An app that hasn't adopted the guide yet isn't nagged on every run; `genesis agents` adopts it.
  if (state.skill === "missing" && state.agents === "missing") return;
  const fix = "run genesis agents and commit the result";
  if (state.skill !== "ok") {
    ctx.report({ rule: "agent-guide-stale", level: "warn", file: SKILL_PATH, message: `${state.skill === "missing" ? "is missing" : "doesn't match the installed Genesis packages"}; ${fix}` });
  }
  if (state.agents !== "ok") {
    const message = {
      missing: `has no genesis-primitives block; ${fix}`,
      broken: `has a broken genesis-primitives block (a ${AGENTS_START} or ${AGENTS_END} marker is missing, repeated or out of order); fix the markers by hand, then ${fix}`,
      stale: `has a genesis-primitives block that doesn't match the installed Genesis packages; ${fix}`,
    }[state.agents];
    ctx.report({ rule: "agent-guide-stale", level: "warn", file: "AGENTS.md", message });
  }
  if (state.claude === "no-import") {
    ctx.report({ rule: "agent-guide-stale", level: "info", file: "CLAUDE.md", message: "doesn't import AGENTS.md (`@AGENTS.md`), so reviewers and cloud project threads that read only CLAUDE.md don't see the Genesis guide" });
  }
  if (state.claude === "missing") {
    ctx.report({ rule: "agent-guide-stale", level: "warn", file: "CLAUDE.md", message: `is missing, so reviewers and cloud project threads that read only CLAUDE.md never see AGENTS.md; ${fix} (it writes \`@AGENTS.md\`)` });
  }
  if (state.claude === "blocked") {
    ctx.report({ rule: "agent-guide-stale", level: "warn", file: "CLAUDE.md", message: `can't be read: something else is in its place (another case of the name such as claude.md, a dangling link, a folder or an unreadable file), and genesis agents won't write over it; ${BLOCKED_FIX}` });
  }
  const unlisted = unlistedGuides(ctx.root, ctx.packages);
  if (unlisted.length) {
    ctx.report({ rule: "agent-guide-stale", level: "info", file: "AGENTS.md", message: `leaves out the guide of ${unlisted.join(", ")}: it's only inside pnpm's store, under a path that changes with unrelated bumps. Add the package as a direct dependency to list its guide.` });
  }
}

/** The fix for a blocked CLAUDE.md, which `genesis agents` can't make itself. */
export const BLOCKED_FIX = "rename or replace it with a CLAUDE.md file (or remove the dangling link), then run genesis agents";
