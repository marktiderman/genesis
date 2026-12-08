/**
 * `genesis add <block>`: add a block to an app, from what its package
 * declares (see manifest.ts). In order: install its packages at the pinned
 * Genesis version; copy its migrations in as new timestamped files (see
 * migrations.ts) and their pgTAP tests; copy its Edge Functions, skills and
 * AGENTS.md fragment; write stubs for routes the app doesn't have; add its
 * feature entry to the registry; run `features build`; and print what's left
 * by hand. It never overwrites a file the app has: an existing file with other
 * text is reported and left alone.
 *
 * Everything goes through a plan first, so `--dry-run` prints exactly what a
 * real run does, and a run without `--yes` asks before it writes.
 *
 * In an app whose database files live elsewhere (genesis.config.json
 * `supabase`), the block's migrations, pgTAP tests, Edge Functions and
 * config.toml sections are neither planned nor written: a step says to add the
 * block in the app that holds the database, unless that app's lock has it.
 */
import { localPackageNames } from "./local.js";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { fragmentMarkers, mergeFragment, skillName } from "./agents.js";
import { allBlocks, catalogBlocks, findBlock, packageDir, packageVersion, type FoundBlock } from "./discover.js";
import { createApp, readApp, readPackageDir, readPackageFile, replaceApp, sha256 } from "./files.js";
import { LOCK_FILE, readLock, substitute, writeLock, type GenesisLock } from "./lock.js";
import type { BlockManifest } from "./manifest.js";
import { applyMigrationPlan, formatMigrationRows, needsAttention, planMigrations, providingMigrations, rememberMigrationCopies, supersededFunctions, type MigrationPlan, type SourceMigration } from "./migrations.js";
import { addThereCommand, blocksMissingThere, databaseElsewhere, elsewhereNote, isSupabasePath } from "./database.js";
import { copyOwned, type OwnedWrite } from "./owned.js";
import { addCommand, detectPackageManager, pinnedVersion, run, shellLine } from "./pm.js";
import { addFeatureEntry, featureKindField, featureSnippet } from "./registry-edit.js";
import { planRouteStubs, routeStub } from "./routes.js";
import { planInstaller, type InstallerPlan } from "./installer/run.js";
import { readInstallConfig } from "./installer/context.js";
import { featureOwner, writeInstallProfile } from "./installer/profile.js";

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
}

export interface AddOptions {
  root: string;
  block: string;
  /** Pick the declaring package when two declare the id. */
  package?: string;
  dryRun?: boolean;
  /** Don't ask before writing. */
  yes?: boolean;
  /** Install packages (default true). */
  install?: boolean;
  /** Run `features build` after (default true). */
  featuresBuild?: boolean;
  now?: Date;
  log?: Logger;
  /** Asked before writing when `yes` is off; again when the plan changed after the install. */
  confirm?: (question: string) => Promise<boolean>;
  /**
   * Only the block's database side: its migrations, pgTAP tests, Edge Functions and config.toml
   * sections, and the packages they're read from. No other installs, routes, skills, AGENTS.md
   * fragment, feature entry or lock block: for the app that holds another app's database (a phone
   * app's push, run in the web app beside it).
   */
  databaseOnly?: boolean;
}

export interface AddReport {
  block: BlockManifest;
  /** The install commands: the packages, then the dev-only ones. */
  install: string[][];
  migrations: MigrationPlan;
  created: string[];
  kept: { path: string; why: string }[];
  edited: string[];
  steps: string[];
  featureSnippet?: string;
  warnings: string[];
}

const SILENT: Logger = { info() {}, warn() {} };

function appDependencies(root: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    return { ...pkg["dependencies"], ...pkg["devDependencies"], ...pkg["optionalDependencies"] };
  } catch {
    return {};
  }
}

/** The registry file, as `genesis features` finds it. */
export function registryFile(root: string): string | null {
  const read = (file: string, key: string): string | undefined => {
    try {
      const v = (JSON.parse(readFileSync(path.join(root, file), "utf8")) as Record<string, { registry?: string } | undefined>)[key]?.registry;
      return typeof v === "string" ? v : undefined;
    } catch {
      return undefined;
    }
  };
  const named = read("genesis.config.json", "features") ?? read("package.json", "genesisFeatures");
  for (const candidate of named ? [named] : ["src/features.ts", "features.ts"]) if (existsSync(path.join(root, candidate))) return candidate;
  return null;
}

async function registryIds(root: string, file: string): Promise<Set<string> | null> {
  try {
    const { loadRegistry } = await import("../features.js");
    return new Set(Object.keys((await loadRegistry({ dir: root, registry: file })).features));
  } catch {
    return null;
  }
}

/** The package migrations of a block, with their text read from the installed package. */
export function sourceMigrations(root: string, manifest: BlockManifest): SourceMigration[] {
  return manifest.migrations.map((m) => {
    const dir = packageDir(root, m.package);
    return {
      ...m,
      block: manifest.id,
      source: dir ? readPackageFile(dir, m.file) : null,
      ...(m.test ? { testSource: dir ? readPackageFile(dir, m.test) : null } : {}),
    };
  });
}

/** The owned files a block brings: Edge Functions and skills. */
const NPM_GENESIS_IMPORT = /\bnpm:(@marktiderman\/genesis-[a-z0-9-]+)@([^/"'`\s]+)/g;

/**
 * An Edge Function imports Genesis packages from npm (`npm:@marktiderman/genesis-notifications@^0.3.0`):
 * each is pinned to the version the app has installed, so the deployed function runs the same
 * code as the app. A package that isn't installed keeps the range its file names.
 */
export function pinGenesisImports(root: string, text: string): string {
  const versions = new Map<string, string | undefined>();
  return text.replace(NPM_GENESIS_IMPORT, (whole, name: string) => {
    if (!versions.has(name)) {
      const dir = packageDir(root, name);
      versions.set(name, dir ? packageVersion(dir) : undefined);
    }
    const version = versions.get(name);
    return version ? `npm:${name}@^${version}` : whole;
  });
}

export function ownedWrites(root: string, manifest: BlockManifest, warnings: string[]): OwnedWrite[] {
  const out: OwnedWrite[] = [];
  for (const fn of manifest.functions) {
    const dir = packageDir(root, fn.package);
    const skipped: string[] = [];
    const files = dir ? readPackageDir(dir, fn.dir, skipped) : null;
    if (skipped.length) warnings.push(`${fn.package} ${fn.dir}: only its own files are copied; left out ${skipped.join(", ")}.`);
    const name = fn.dir.split("/").pop()!;
    if (!files) {
      warnings.push(`${fn.package} ${fn.dir}: can't read it (not installed?); the ${name} function wasn't copied.`);
      continue;
    }
    const version = packageVersion(dir!);
    for (const f of files) out.push({ path: `supabase/functions/${name}/${f.name}`, source: `${fn.package}:${fn.dir}/${f.name}`, content: pinGenesisImports(root, f.content), ...(version ? { version } : {}) });
  }
  for (const skill of manifest.skills) {
    const dir = packageDir(root, skill.package);
    const content = dir ? readPackageFile(dir, skill.path) : null;
    if (!dir || content === null) {
      warnings.push(`${skill.package} ${skill.path}: can't read it (not installed?); the skill wasn't copied.`);
      continue;
    }
    const version = packageVersion(dir);
    const name = skillName(content, skill.path);
    const folder = skill.path.split("/").slice(0, -1).join("/");
    // A skill in its own folder brings that folder's other files (references); one at the package root only itself.
    const files = folder ? (readPackageDir(dir, folder) ?? []) : [{ name: "SKILL.md", content }];
    for (const f of files) out.push({ path: `.claude/skills/${name}/${f.name}`, source: `${skill.package}:${folder ? `${folder}/` : ""}${f.name}`, content: f.content, ...(version ? { version } : {}) });
  }
  return out;
}

/** The block's AGENTS.md fragment, read from its package. */
export function agentsFragment(root: string, manifest: BlockManifest): { text: string; source: string } | null {
  if (!manifest.agents) return null;
  const dir = packageDir(root, manifest.agents.package);
  const text = dir ? readPackageFile(dir, manifest.agents.path) : null;
  return text === null ? null : { text, source: `${manifest.agents.package}/${manifest.agents.path}` };
}

/** Append `[functions.<name>] verify_jwt = false` sections config.toml lacks. */
function configTomlEdit(root: string, manifest: BlockManifest, tomlWarnings: string[] = []): { content: string; names: string[] } | null {
  const config = readApp(root, "supabase/config.toml");
  if (config === null) return null;
  const names = manifest.functions
    .filter((f) => f.verifyJwt === false)
    .map((f) => f.dir.split("/").pop()!)
    // [functions.name] or [functions."name"], indented or not.
    .filter((name) => !new RegExp(`^\\s*\\[\\s*functions\\.("?)${name.replace(/[-_]/g, "\\$&")}\\1\\s*\\]`, "m").test(config));
  // A section the app already has keeps its own settings; say so when it may still check JWTs.
  for (const f of manifest.functions.filter((fn) => fn.verifyJwt === false)) {
    const name = f.dir.split("/").pop()!;
    if (!names.includes(name) && !new RegExp(`\\[\\s*functions\\.("?)${name.replace(/[-_]/g, "\\$&")}\\1\\s*\\][^[]*verify_jwt\\s*=\\s*false`).test(config)) {
      tomlWarnings.push(`supabase/config.toml has [functions.${name}] without verify_jwt = false; ${name} checks its caller itself, so set it (left as it is).`);
    }
  }
  if (!names.length) return null;
  const add = names.map((n) => `\n# Added by \`genesis add ${manifest.id}\`: the function checks its caller itself.\n[functions.${n}]\nverify_jwt = false\n`).join("");
  return { content: `${config.replace(/\s*$/, "\n")}${add}`, names };
}

export async function runAdd(options: AddOptions): Promise<AddReport> {
  const root = path.resolve(options.root);
  const log = options.log ?? SILENT;
  const now = options.now ?? new Date();
  const warnings: string[] = [];
  const install = options.install !== false;
  let found: FoundBlock = await findBlock(root, options.block, { ...(options.package ? { package: options.package } : {}), warnings });
  const lock = readLock(root);
  const home = databaseElsewhere(root);
  const databaseOnly = options.databaseOnly === true;
  if (databaseOnly && home) throw new Error(`--database-only adds a block's database files, and ${home.app ? `this app's are in ${home.app}` : "this app has none"} (genesis.config.json supabase): run it there.`);
  if (databaseOnly && !found.manifest.migrations.length && !found.manifest.functions.length) throw new Error(`${found.manifest.id} has no database files (migrations or Edge Functions); --database-only has nothing to add.`);

  // 1. Packages. Database only: just the packages its migrations and functions are read from.
  const deps = appDependencies(root);
  const pm = detectPackageManager(root);
  const specs: string[] = [];
  const devSpecs: string[] = [];
  const local = localPackageNames(root);
  const needed = databaseOnly ? [...new Set([...found.manifest.migrations.map((m) => m.package), ...found.manifest.functions.map((f) => f.package)])] : found.manifest.packages;
  for (const name of needed) {
    // A local package lives in the app's repository: nothing to install.
    if (deps[name] || local.has(name)) continue;
    const pin = pinnedVersion(root, name);
    specs.push(pin ? `${name}@${pin.version}` : name);
  }
  for (const name of databaseOnly ? [] : (found.manifest.devPackages ?? [])) {
    if (deps[name] || local.has(name)) continue;
    const pin = pinnedVersion(root, name);
    devSpecs.push(pin ? `${name}@${pin.version}` : name);
  }
  for (const spec of databaseOnly ? [] : found.manifest.install) {
    const name = spec.startsWith("@") ? `@${spec.slice(1).split("@")[0]}` : spec.split("@")[0]!;
    if (!deps[name]) specs.push(spec);
  }
  const commands = [...(specs.length ? [addCommand(pm, specs)] : []), ...(devSpecs.length ? [addCommand(pm, devSpecs, true)] : [])];

  // 2. Requirements: other blocks or app features that must be there.
  const registry = registryFile(root);
  const ids = registry ? await registryIds(root, registry) : null;
  const blockIds = new Set((await allBlocks(root)).map((b) => b.manifest.id));
  // --database-only never records a block in the lock, so a requirement added that way can't be
  // seen here, and a plain `genesis add <req>` would install its app parts: no warning.
  for (const req of databaseOnly ? [] : found.manifest.requires) {
    if (lock.blocks[req] || ids?.has(req)) continue;
    warnings.push(blockIds.has(req) ? `${options.block} requires the ${req} block: add it too (genesis add ${req}), unless the app already has it.` : `${options.block} requires the ${req} feature; make sure the app has it.`);
  }

  // Where the block's screens go and how they're guarded: the app's install profile. Without one,
  // offer to write it first (from what Genesis can detect); a run that doesn't ask says how.
  let profile = readInstallConfig(root);
  if (!profile && !databaseOnly && found.manifest.installer) {
    const ask = !options.dryRun && !options.yes && options.confirm;
    if (ask && (await ask(`This app has no install profile (genesis.config.json "install": where screens go and how they're guarded). Write one now from what Genesis detects (genesis install init)?`))) {
      const written = writeInstallProfile(root, { registry: registryFile(root) });
      for (const line of written.lines) log.info(`  ${line}`);
      profile = readInstallConfig(root);
    } else warnings.push(`No install profile (genesis.config.json "install"): screens for signed-in people or admins aren't installed until it says where they go and how they're guarded. Run genesis install init.`);
  }

  const steps: string[] = [];
  const kept: AddReport["kept"] = [];
  const created: string[] = [];
  const edited: string[] = [];

  /** Everything the run will write, from what can be read now; printed before anything happens. */
  const makePlan = (full: BlockManifest, from: FoundBlock["from"], installer: InstallerPlan | null) => {
    const planWarnings: string[] = [];
    const catalog = catalogBlocks();
    const providers = providingMigrations([full, ...catalog]);
    // The database side lives in another app (or nowhere): nothing of it is planned here.
    const migrations: MigrationPlan = home
      ? { rows: [], creates: [] }
      : planMigrations(root, sourceMigrations(root, full), { now, ...(lock.migrations ? { copied: lock.migrations } : {}), providers });
    // A function whose migration another provides calls what only that migration creates: it's
    // superseded (push's genesis-push-send, where notifications' 0001 provides 0005).
    const superseded = supersededFunctions(migrations.rows, providers);
    // A new migration that calls a hook no migration defines yet fails when applied: say so now.
    for (const r of migrations.rows) for (const u of r.unmet ?? []) planWarnings.push(`${r.package} ${r.file} ${u}`);
    const replaced = full.functions
      .filter((fn) => superseded.has(`${fn.package}:${fn.dir}`))
      .map((fn) => {
        const by = superseded.get(`${fn.package}:${fn.dir}`)!;
        const block = providers.find((p) => p.package === by.package && p.file === by.file)?.block;
        const instead = (block ? catalog.find((b) => b.id === block)?.functions : undefined)?.map((f) => f.dir.split("/").pop()!) ?? [];
        return { name: fn.dir.split("/").pop()!, by, block, instead };
      });
    const manifest: BlockManifest = { ...full, functions: full.functions.filter((fn) => !superseded.has(`${fn.package}:${fn.dir}`)) };
    // Owned files carry the app's renames, the same way upgrade refreshes them.
    const owned = ownedWrites(root, databaseOnly ? { ...manifest, skills: [] } : manifest, planWarnings)
      .filter((w) => !home || !isSupabasePath(w.path))
      .map((w) => ({ ...w, content: substitute(w.content, lock.substitutions) }));
    const fragment = databaseOnly ? null : agentsFragment(root, manifest);
    if (!databaseOnly && manifest.agents && !fragment) planWarnings.push(`${manifest.agents.package} ${manifest.agents.path}: can't read it; AGENTS.md wasn't changed.`);
    // A block whose installer ran writes its own screens; route stubs are for blocks without one.
    const installed = !databaseOnly && installer?.ran ? installer.ops : null;
    const { routerRoot, stubs } = databaseOnly || installed ? { routerRoot: null, stubs: [] as ReturnType<typeof planRouteStubs>["stubs"] } : planRouteStubs(root, manifest.routes);
    const toml = home ? null : configTomlEdit(root, manifest, planWarnings);
    let snippet: string | undefined;
    let registryEdit: string | null = null;
    if (!databaseOnly && !ids?.has(manifest.id)) {
      snippet = featureSnippet(manifest, featureOwner(root, registry, profile), featureKindField(root));
      if (registry) registryEdit = addFeatureEntry(readApp(root, registry) ?? "", snippet);
    }
    // What it will write, line by line: printed, and compared after the install.
    const lines: string[] = [];
    const say = (line: string) => {
      lines.push(line);
      log.info(line);
    };
    const print = (mark: string, p: string, note = "") => say(`  ${mark} ${p}${note ? ` ${note}` : ""}`);
    log.info(`${manifest.id}${databaseOnly ? " (database only)" : ""}: from ${manifest.package}${manifest.version ? ` ${manifest.version}` : ""} (${from === "local" ? "local package" : from === "installed" ? "installed" : "not installed yet: files are read after the install"})`);
    for (const command of commands) log.info(`  install: ${shellLine(command)}${install ? "" : " (skipped: --no-install)"}`);
    say(`  ${home ? elsewhereNote(home, addThereCommand(manifest.id)) : formatMigrationRows(migrations.rows).replace(/^/gm, "  ").trimStart()}`);
    for (const c of migrations.creates) if (c.kind === "test") print("+", c.path, "(pgTAP test)");
    for (const w of owned) {
      const existing = readApp(root, w.path);
      print(existing === null ? "+" : existing === w.content ? "=" : "!", w.path, existing !== null && existing !== w.content ? "exists with other text; left alone" : "");
    }
    for (const s of stubs) if (s.file) print(readApp(root, s.file) === null ? "+" : "=", s.file, "(route stub)");
    for (const op of installed ?? []) {
      if (op.kind === "create") print("+", op.path, `(${op.note ?? "the block's file"})`);
      if (op.kind === "edit") print("~", op.path, `(${op.note})`);
    }
    if (!databaseOnly && installer && !installer.ran && from !== "catalog") planWarnings.push(`${full.id}'s installer didn't run: ${installer.why}. The steps say what to do instead.`);
    if (toml) print("~", "supabase/config.toml", `([functions.${toml.names.join("], [functions.")}] verify_jwt = false)`);
    if (fragment) print("~", "AGENTS.md", `(${fragmentMarkers(manifest.id).start})`);
    if (registryEdit && registry) print("~", registry, `(adds ${manifest.id})`);
    for (const r of replaced) print("-", `supabase/functions/${r.name}`, `(superseded: ${r.by.package} ${r.by.file} provides its migration)`);
    for (const step of installed?.flatMap((op) => (op.kind === "step" ? [op.text] : [])) ?? []) lines.push(`  step: ${step}`);
    return { manifest, migrations, owned, fragment, routerRoot, stubs, toml, snippet, registryEdit, planWarnings, replaced, installed, lines };
  };

  let plan = makePlan(found.manifest, found.from, await planInstaller(root, found.manifest, { config: profile }));
  if (!options.dryRun && !options.yes) {
    const ok = options.confirm ? await options.confirm(`Add ${found.manifest.id} to ${root}?`) : false;
    if (!ok) throw new Error("Nothing written. Pass --yes to add without asking, or --dry-run to see the plan.");
  }
  if (commands.length && install && !options.dryRun) {
    for (const command of commands) run(root, command);
    found = await findBlock(root, options.block, { package: found.manifest.package, warnings });
    log.info("After the install:");
    const before = plan.lines.join("\n");
    plan = makePlan(found.manifest, found.from, await planInstaller(root, found.manifest, { config: profile }));
    // The installed packages' files can plan more (or other) changes than were accepted: ask again.
    if (plan.lines.join("\n") !== before && !options.yes) {
      const ok = options.confirm ? await options.confirm(`The plan changed now that the packages are installed (above). Write it?`) : false;
      if (!ok) throw new Error(`Packages installed; nothing written. Run genesis add ${found.manifest.id} again to see the plan.`);
    }
  }
  warnings.push(...plan.planWarnings);
  if (found.from === "catalog") warnings.push(`${found.manifest.package} isn't installed, so its files can't be read yet: migrations, functions and skills are listed, not copied. Install it and run genesis add ${found.manifest.id} again.`);
  const { manifest, migrations, owned, fragment, routerRoot, stubs, toml, snippet, registryEdit, replaced, installed } = plan;

  for (const row of migrations.rows) {
    if (needsAttention(row)) kept.push({ path: row.copy ?? row.file, why: `${row.state}: ${row.detail}. Run genesis migrate --forward to add a forward migration.` });
  }
  for (const stub of stubs) {
    if (stub.existing) continue;
    if (!stub.file) steps.push(`Add a ${stub.route.path} screen to your router${stub.route.description ? ` (${stub.route.description})` : ""}${stub.route.signedIn ? ", for signed-in people only" : ""}.`);
  }
  const database = manifest.migrations.length > 0 || manifest.functions.length > 0;
  if (home && database) {
    const there = blocksMissingThere(home, [manifest.id], [manifest, ...catalogBlocks()]);
    if (!home.app) steps.push(`${manifest.id} ships database files (migrations or Edge Functions); ${elsewhereNote(home)}`);
    else if (there && !there.length) steps.push(`${manifest.id}'s database files: ${home.app} already has every one of its migrations and Edge Functions, so nothing to add there.`);
    else {
      if (!there) warnings.push(`Can't read ${home.app}'s genesis.lock.json or migrations, so whether it has ${manifest.id}'s database files is unknown.`);
      steps.push(`Add ${manifest.id}'s database files in ${home.app}, which holds this app's database: ${addThereCommand(manifest.id)} there (genesis.config.json supabase.app).`);
    }
  }
  for (const fn of home ? [] : manifest.functions) {
    const name = fn.dir.split("/").pop()!;
    if (fn.verifyJwt === false && !readApp(root, "supabase/config.toml")) steps.push(`Deploy ${name} without the gateway's JWT check: supabase functions deploy ${name} --no-verify-jwt`);
    if (fn.secrets?.length) steps.push(`Set the ${name} function's secrets: supabase secrets set ${fn.secrets.map((s) => `${s}=…`).join(" ")}`);
  }
  for (const r of home ? [] : replaced) {
    const instead = r.instead.length ? `${r.instead.join(" and ")} (the ${r.block} block's Edge Function${r.instead.length === 1 ? "" : "s"}) sends instead: deploy ${r.instead.length === 1 ? "it" : "them"} as its steps say` : `${r.by.package}'s own functions send instead`;
    steps.push(`${r.name} isn't copied or deployed: ${r.by.package} ${r.by.file} is in this app and provides the migration it needs, so ${instead}.`);
  }
  if (migrations.creates.some((c) => c.kind === "migration")) steps.push("Review the new migrations in supabase/migrations, then apply them (supabase db push, or open a pull request).");
  // Database only: the block's own steps are for the app that uses it, not the one holding its database.
  // An installer that ran says what's left itself; otherwise the block's steps are the install.
  if (installed) steps.push(...installed.flatMap((op) => (op.kind === "step" ? [op.text] : [])));
  else if (!databaseOnly) steps.push(...manifest.steps);
  if (!databaseOnly && manifest.privacy?.collects?.length) steps.push(`Update the App Store privacy label and Play data safety form: ${manifest.id} collects ${manifest.privacy.collects.map((c) => c.type).join(", ")}.`);
  if (snippet && registry && !registryEdit) steps.push(`Add ${manifest.id} to ${registry} (the edit wasn't safe to make automatically):\n${snippet}`);
  if (snippet && !registry) steps.push(`No feature registry (features.ts) here; when you add one, list ${manifest.id}:\n${snippet}`);

  if (options.dryRun) return { block: manifest, install: commands, migrations, created, kept, edited, steps, ...(snippet ? { featureSnippet: snippet } : {}), warnings };

  // 5. Write.
  created.push(...applyMigrationPlan(root, migrations));
  for (const c of migrations.creates) if (c.kind === "test" && c.source) recordOwned(lock, c.path, `${c.source.package}:${c.source.file}`, c.content, root, c.source.package);
  rememberMigrationCopies(lock, migrations);
  for (const w of owned) {
    const outcome = copyOwned(root, lock, w);
    if (outcome === "created") created.push(w.path);
    if (outcome === "kept") kept.push({ path: w.path, why: `exists with other text; the package's version wasn't copied` });
  }
  for (const s of stubs) {
    if (!s.file || readApp(root, s.file) !== null) continue;
    createApp(root, s.file, routeStub(manifest.id, s.route));
    created.push(s.file);
    steps.push(`Fill in the ${s.route.path} stub (${s.file}) with the block's screen.`);
  }
  // What an installer writes is the app's own from then on (its header says so): upgrade doesn't
  // refresh it, as it can't without running the installer again, so it isn't recorded as owned.
  for (const op of installed ?? []) {
    if (op.kind === "create") {
      if (readApp(root, op.path) === null) {
        createApp(root, op.path, op.content);
        created.push(op.path);
      } else kept.push({ path: op.path, why: "exists; the block's version wasn't written" });
    } else if (op.kind === "edit") {
      replaceApp(root, op.path, op.content);
      edited.push(op.path);
    }
  }
  if (toml) {
    replaceApp(root, "supabase/config.toml", toml.content);
    edited.push("supabase/config.toml");
  }
  if (fragment) {
    const before = readApp(root, "AGENTS.md");
    const after = mergeFragment(before, manifest.id, fragment.text, fragment.source);
    if (after !== before) {
      replaceApp(root, "AGENTS.md", after);
      edited.push("AGENTS.md");
    }
  }
  if (registryEdit && registry) {
    const before = readApp(root, registry)!;
    replaceApp(root, registry, registryEdit);
    // The edit must still load; if it doesn't, put the file back and hand over the snippet.
    if (!(await registryIds(root, registry))?.has(manifest.id)) {
      replaceApp(root, registry, before);
      steps.push(`Add ${manifest.id} to ${registry} (the automatic edit didn't load, so it was undone):\n${snippet}`);
    } else edited.push(registry);
  }
  // Recorded only once its files could be read: a block added before its package is installed isn't added yet.
  // Database only: the block belongs to the app that uses it; here its copies are tracked by header and lock entry.
  if (databaseOnly) {
    if (found.from === "catalog") steps.unshift(`Install ${needed.join(" and ")}, then run genesis add ${manifest.id} --database-only again to copy its files.`);
  } else if (found.from === "installed" || found.from === "local") lock.blocks[manifest.id] = { package: manifest.package, ...(manifest.version ? { version: manifest.version } : {}) };
  else steps.unshift(`Install ${manifest.packages.join(" and ")}, then run genesis add ${manifest.id} again to copy its files.`);
  const lockBefore = readApp(root, LOCK_FILE);
  writeLock(root, lock);
  if (readApp(root, LOCK_FILE) !== lockBefore) edited.push(LOCK_FILE);

  if (!databaseOnly && registry && options.featuresBuild !== false) {
    try {
      const { writeAppFeatures } = await import("../features.js");
      const changed = await writeAppFeatures(root, pm);
      edited.push(...changed);
    } catch (err) {
      warnings.push(`features build failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (!databaseOnly && !installed && !routerRoot && manifest.routes.length) warnings.push("No Expo Router root (a _layout.tsx in src/app or app), so no route stubs were written; the steps list the screens.");
  return { block: manifest, install: commands, migrations, created, kept, edited, steps, ...(snippet ? { featureSnippet: snippet } : {}), warnings };
}

/** Record a file the migration plan created (a pgTAP test) as owned, like copyOwned does. */
export function recordOwned(lock: GenesisLock, appRel: string, source: string, content: string, root: string, pkg: string): void {
  const dir = packageDir(root, pkg);
  const version = dir ? packageVersion(dir) : undefined;
  lock.files[appRel] = { source, sha256: sha256(content), ...(version ? { version } : {}) };
}
