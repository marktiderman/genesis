/**
 * Genesis CLI — `genesis init <consumer>` and friends.
 *
 * Wraps the pure scaffolder with a real `node:fs` filesystem +
 * `commander` argument parser. The command itself is intentionally
 * thin so the scaffolder logic stays unit-testable in isolation.
 *
 * Usage:
 *   npx @marktiderman/genesis-cli init <consumer-name> [--target <dir>] [--emit-conflicts]
 *   npx @marktiderman/genesis-cli doctor [--strict] [--json] [--build] [--config <path>] [--base <ref>] [--offline]
 *   npx @marktiderman/genesis-cli setup [--step <id>] [--port <p>] [--no-open] [--yes --preset max|standard|min --without <switches>]
 *   npx @marktiderman/genesis-cli fix [rule|fixId] [--plan] [--yes] [--expect <hash>] [--json] [--offline]
 *   npx @marktiderman/genesis-cli primitives [--json]
 *   npx @marktiderman/genesis-cli inventory [--json|--md] [--check --provider <module>] [-d <dir>]
 *   npx @marktiderman/genesis-cli registry [build] [--json] [--out <file>] [-d <dir>]
 *   npx @marktiderman/genesis-cli registry find|show|uses|similar <need or id> [--json] [-d <dir>]
 *   npx @marktiderman/genesis-cli registry opportunities [--json] [--report] [--all] [--from <file>] [-d <dir>]
 *   npx @marktiderman/genesis-cli agents [--check] [--hooks] [--mcp]
 *   npx @marktiderman/genesis-cli mcp [--offline]
 *   npx @marktiderman/genesis-cli features build|check|find [--registry <file>] [--flags-file <file>]
 *   npx @marktiderman/genesis-cli init <app> --template native [--bundle-id <id>] [--scheme <s>] [--without <switches>] [--beside <web-app>]
 *   npx @marktiderman/genesis-cli add <block> [--dry-run] [--yes] [--no-install]
 *   npx @marktiderman/genesis-cli migrate [--dry-run] [--forward]
 *   npx @marktiderman/genesis-cli upgrade [--version <v>] [--dry-run] [--pr]
 *   npx @marktiderman/genesis-cli figma:routes [--json] [--strict]
 *   npx @marktiderman/genesis-cli client init [--folder <dir>] [--type <name>] [--force]
 *   npx @marktiderman/genesis-cli preview list | up <n|branch> | refresh <n|branch> | stop <n|branch> | prune | router | init [--force]   (all but init: [--config <path>])
 *   npx @marktiderman/genesis-cli dev [--no-stack] [--config <path>]
 *   npx @marktiderman/genesis-cli build-stamp [--out <file>] [--channel <name>] [--app-version <v>]
 *   npx @marktiderman/genesis-cli repo protect [--dry-run] [--json] [--repo <owner/name>]
 *   npx @marktiderman/genesis-cli repo prune-staging [--dry-run] [--repo <owner/name>]
 */
import { Command } from "commander";
import { runScaffold, type FileSystem } from "./scaffolder.js";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import type { FindOptions } from "@marktiderman/genesis-config";
import { atTerminal, headlessNotice } from "./wizard/interactive.js";
import { addRegistryQueries } from "./registry/ask.js";

/** The installed CLI's version, from its own package.json (dist/ sits beside it). */
function cliVersion(): string {
  try {
    return (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
  } catch {
    return "unknown";
  }
}

const program = new Command();

program
  .name("genesis")
  .description("Genesis CLI — scaffolders + workspace tooling")
  .version(cliVersion())
  // The program's own options (--version, --help) only before a command, so `genesis upgrade
  // --version <v>` reaches upgrade's option instead of printing the CLI's version.
  .enablePositionalOptions();

// A command run that loads the app's doctor plugins runs in the app's runtime: in a Bun
// workspace with a TypeScript plugin, under Bun (src/doctor/runtime.ts).
program.hook("preAction", async (_program, command) => {
  if (command.parent !== program) return;
  const { handOffToBun } = await import("./doctor/runtime.js");
  const opts = command.opts<{ dir?: string; config?: string }>();
  const code = await handOffToBun(command.name(), opts, { root: path.resolve(opts.dir ?? process.cwd()), ...(opts.config ? { configPath: opts.config } : {}), cli: process.argv[1] as string, args: process.argv.slice(2) });
  if (code !== null) process.exit(code);
});

program
  .command("init")
  .description("Scaffold a new Genesis consumer (brand package + tailwind + tokens), or with --template native a new Expo app from the Genesis RN starter. With no name, at a terminal, it opens the setup wizard on localhost to make one")
  .argument("[consumer]", "Consumer slug (lowercase, e.g., 'acme'); leave it out to open the wizard")
  .option("-t, --target <dir>", "Target directory (default: cwd; with --template, ./<consumer>)")
  .option(
    "--genesis-version <v>",
    "Pin @marktiderman/genesis-* version (default: 'workspace:^' for monorepo)",
  )
  .option("--native", "An Expo app: add NativeWind's preset and scan genesis-ui-native", false)
  .option("--template <name>", "Make a whole app from a template: native (the Genesis RN starter)")
  .option("--display-name <name>", "--template: the app's name on the home screen (default: from the slug)")
  .option("--bundle-id <id>", "--template: iOS bundle id and Android package (default com.example.<slug>)")
  .option("--scheme <scheme>", "--template: the URL scheme (default: the slug)")
  .option("--without <switches>", "--template: starter.config.ts feature switches to turn off, comma-separated (e.g. chat,support); their blocks are left out")
  .option("--supabase-ports <base>", "--template: the local Supabase stack's ports from this base (API base+1, database base+2…), for a machine where another stack has the defaults (5432x)")
  .option("--beside <web-app>", "--template: a phone app that uses this web app's database: no supabase/ here when it has one, and genesis.config.json says where it is")
  .option(
    "--emit-conflicts",
    "Emit `.genesis-next` siblings for files that already exist (so you can diff)",
    false,
  )
  .option("--preset <preset>", "The settings preset: max (the default, written as nothing), standard or min")
  .option("-y, --yes", "No wizard: with no name, set up the app in --target (or here) headless, as genesis setup --yes (without it and without a terminal, the plans are printed and nothing is applied)", false)
  .option("--port <port>", "The wizard's first port to try (default 4400; it tries ten)")
  .option("--no-open", "Print the wizard's link; don't open a browser")
  .option("--offline", "Don't reach npm, the advisory endpoints or the secret stores", false)
  .action(async (consumer: string | undefined, opts: {
    preset?: string;
    yes?: boolean;
    port?: string;
    open?: boolean;
    offline?: boolean;
    target?: string;
    genesisVersion?: string;
    emitConflicts?: boolean;
    native?: boolean;
    template?: string;
    displayName?: string;
    bundleId?: string;
    scheme?: string;
    without?: string;
    beside?: string;
    supabasePorts?: string;
  }) => {
    if (consumer === undefined) {
      const root = path.resolve(opts.target ?? process.cwd());
      const interactive = isInteractive();
      const hasApp = existsSync(path.join(root, "package.json")) || existsSync(path.join(root, "genesis.config.json"));
      if (!opts.yes && interactive) {
        // A new app's wizard starts from --preset and --without; an existing app's changes them only with --yes.
        if (hasApp && (opts.preset !== undefined || opts.without !== undefined)) {
          console.error("✗ This folder has an app: --preset and --without change it only with --yes (genesis setup --yes --preset …). Leave them out to open the wizard.");
          process.exitCode = 1;
          return;
        }
        const { runWizard } = await import("./wizard/command.js");
        const initial = { ...(opts.preset ? { preset: opts.preset } : {}), ...(opts.without ? { without: splitList(opts.without) } : {}) };
        process.exitCode = await runWizard({ mode: hasApp ? "setup" : "init", root, port: wizardPort(opts.port), open: opts.open !== false, network: networkOn(opts.offline ?? false), ...(Object.keys(initial).length ? { initial } : {}), out: (l) => console.log(l) });
        return;
      }
      if (!existsSync(path.join(root, "package.json"))) {
        console.error("✗ Without a browser, genesis init needs the app's name: genesis init <slug> --template native [--preset max|standard|min] [--without …] (or run it at a terminal for the wizard).");
        process.exitCode = 1;
        return;
      }
      const { runSetupHeadless } = await import("./wizard/headless.js");
      process.exitCode = await runSetupHeadless({ root, apply: opts.yes === true, network: networkOn(opts.offline ?? false), ...(opts.preset ? { preset: opts.preset } : {}), ...(opts.without ? { without: splitList(opts.without) } : {}), out: (l) => console.log(l), err: (l) => console.error(l) });
      return;
    }
    if (opts.preset !== undefined) {
      // Checked before anything is written, and only where it can be written.
      if (opts.template === undefined) throw new Error("--preset applies to a new app from a template (--template native) or to the wizard (genesis init with no name); a consumer scaffold has no genesis.config.json.");
      const { SETTINGS_PRESETS } = await import("@marktiderman/genesis-config/settings");
      if (!(SETTINGS_PRESETS as readonly string[]).includes(opts.preset)) throw new Error(`--preset must be ${SETTINGS_PRESETS.join(", ")}, not "${opts.preset}".`);
    }
    if (opts.template !== undefined) {
      if (opts.template !== "native") throw new Error(`--template must be native, not "${opts.template}".`);
      const { runInitNative, releasePinFor } = await import("./blocks/init-native.js");
      const target = path.resolve(opts.target ?? consumer);
      const result = await runInitNative({
        pin: releasePinFor(target),
        name: consumer,
        target,
        ...(opts.displayName ? { displayName: opts.displayName } : {}),
        ...(opts.bundleId ? { bundleId: opts.bundleId } : {}),
        ...(opts.scheme ? { scheme: opts.scheme } : {}),
        ...(opts.without ? { without: opts.without.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
        ...(opts.beside ? { beside: opts.beside } : {}),
        ...(opts.supabasePorts !== undefined ? { supabasePorts: Number(opts.supabasePorts) } : {}),
      });
      if (opts.preset !== undefined) {
        const { withPreset } = await import("./wizard/init.js");
        const configFile = path.join(result.target, "genesis.config.json");
        if (existsSync(configFile)) await fs.writeFile(configFile, withPreset(readFileSync(configFile, "utf8"), opts.preset as "max" | "standard" | "min"));
      }
      console.log(`✔ Wrote ${result.files.length} files to ${result.target}`);
      if (result.blocks.length) console.log(`  blocks: ${result.blocks.join(", ")}`);
      if (result.leftOut.length) console.log(`  left out (switched off): ${result.leftOut.join(", ")}`);
      if (result.beside?.shared) console.log(`  database: ${result.beside.app}/supabase (no supabase/ here)`);
      console.log(`  Genesis packages: ${Object.entries(result.dependencies).map(([n, v]) => `${n}@${v}`).join(", ")}`);
      console.log("");
      console.log("Next steps:");
      [`cd ${path.relative(process.cwd(), result.target) || "."} && pnpm install (or your package manager)`, ...result.steps].forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
      return;
    }
    opts.target ??= process.cwd();
    const fsImpl = createNodeFs();
    const result = await runScaffold(
      {
        consumerName: consumer,
        targetDir: opts.target!,
        genesisVersion: opts.genesisVersion,
        emitConflicts: opts.emitConflicts ?? false,
        native: opts.native ?? false,
        logger: {
          info: (msg) => console.log(msg),
          warn: (msg) => console.warn(msg),
          error: (msg) => console.error(msg),
        },
      },
      fsImpl,
    );

    console.log("");
    console.log(`✔ Wrote ${result.written.length} files`);
    if (result.skipped.length > 0) {
      console.log(`= Skipped ${result.skipped.length} (already present)`);
    }
    if (result.conflicts.length > 0) {
      console.log(
        `! ${result.conflicts.length} files written as .genesis-next siblings (diff before adopting)`,
      );
    }
    console.log("");
    console.log("Next steps:");
    console.log(`  1. Edit packages/${consumer}-brand/src/brand.ts with your colors`);
    console.log(`  2. Install dependencies with your package manager`);
    console.log(`  3. Run genesis doctor, and read https://github.com/marktiderman/genesis/blob/main/docs/FRAMEWORK.md`);
  });

program
  .command("introspect")
  .description("Write a checked-in contract (resources.genesis.ts) from the Postgres catalog or a PostgREST/Supabase OpenAPI spec")
  .option("--database-env <name>", "Environment variable holding the Postgres URL (default: doctor.contracts.databaseEnv, else DATABASE_URL)")
  .option("--openapi <file-or-url>", "Read a PostgREST OpenAPI document (a Supabase project's /rest/v1/) instead of Postgres")
  .option("--header <header...>", "HTTP header for --openapi URLs, for values that aren't secret (repeatable)")
  .option("--apikey-env <name>", "Environment variable holding the API key for --openapi URLs (sent as apikey and Bearer)")
  .option("-s, --schema <schemas>", "Comma-separated schemas (default: doctor.contracts.schemas, else public)")
  .option("-o, --out <file>", "Where to write the contract (default: doctor.contracts.out in genesis.config.json, else resources.genesis.ts)")
  .option("--config <path>", "Config file to read doctor.contracts from (default: genesis.config.json or package.json)")
  .option("--check", "Write nothing; exit 1 if the contract on disk is out of date (for CI)", false)
  .action(async (opts: { databaseEnv?: string; openapi?: string; header?: string[]; apikeyEnv?: string; schema?: string; out?: string; config?: string; check: boolean }) => {
    const { introspectOpenApi, introspectPostgres, emitContracts } = await import("./introspect/index.js");
    const { introspectSettings } = await import("./introspect/settings.js");
    const { loadConfig } = await import("./doctor/config.js");
    const cwd = process.cwd();
    const loaded = loadConfig(cwd, opts.config);
    const settings = introspectSettings(opts, cwd, loaded.config.contracts, (file) => (existsSync(file) ? readFileSync(file, "utf-8") : null));
    const { schemas, target, label } = settings;
    let tables;
    let source: string;
    if (opts.openapi) {
      if (schemas.length !== 1) throw new Error("--openapi reads one schema at a time; pass a single --schema.");
      // A key comes from the environment, like the database URL, so it stays
      // out of shell history and process listings.
      const headers = [...(opts.header ?? [])];
      if (opts.apikeyEnv) {
        const key = process.env[opts.apikeyEnv];
        if (!key) throw new Error(`Set ${opts.apikeyEnv} to the API key.`);
        headers.push(`apikey: ${key}`, `Authorization: Bearer ${key}`);
      }
      const doc = await readOpenApi(opts.openapi, headers);
      tables = introspectOpenApi(doc, schemas[0], { warn: (m) => logger.warn(m) });
      source = `OpenAPI ${redactUrl(opts.openapi)}`;
    } else {
      // The URL comes from the environment, never the command line, so it
      // stays out of shell history and process listings.
      const url = process.env[settings.databaseEnv];
      if (!url) throw new Error(`Set ${settings.databaseEnv} to the database URL, or pass --openapi.`);
      const { default: postgres } = await import("postgres");
      const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
      try {
        tables = await introspectPostgres(sql, schemas, { warn: (m) => logger.warn(m) });
      } finally {
        await sql.end();
      }
      source = (await import("./doctor/contracts.js")).postgresSource(schemas);
    }
    const content = emitContracts(tables, { source });
    if (opts.check) {
      const current = await fs.readFile(target, "utf-8").catch(() => null);
      // A checkout with Windows line endings holds the same contract.
      if (current?.replace(/\r\n/g, "\n") !== content) {
        console.error(`✗ ${label} is out of date. Run \`genesis introspect\` and commit the result.`);
        process.exit(1);
      }
      console.log(`✔ ${label} is up to date (${tables.length} tables).`);
      return;
    }
    await fs.writeFile(target, content, "utf-8");
    console.log(`✔ Wrote ${label}: ${tables.length} tables.`);
  });

program
  .command("doctor")
  .description("Check this app against the installed Genesis: components, tokens, imports, colors, plus the app's own rules")
  .option("--strict", "Fail on warnings too", false)
  .option("--json", "Print the report as JSON", false)
  .option("--verbose", "List the Genesis components no file imports (otherwise only their count)", false)
  .option("--build", "Also run the app's typecheck and build (doctor.build, or its typecheck/build scripts)", false)
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--print-genesis", "Print the components, tokens and raw tags read from Genesis, and exit", false)
  .option("--base <ref>", "The git ref change checks compare against (the packages pack's change gate, and the ratchet: newOnly rules report unchanged files as info), e.g. origin/main")
  .option("--offline", "Don't reach npm, the advisory endpoints or the secret stores (genesis-behind reads only its cache)", false)
  .option("--database", "Also check the settings' database layer (genesis_settings) through the linked Supabase project (read anyway when the app is linked and not --offline)", false)
  .action(async (opts: { strict: boolean; json: boolean; verbose: boolean; build: boolean; config?: string; dir: string; printGenesis: boolean; base?: string; offline: boolean; database: boolean }) => {
    const doctor = await import("./doctor/index.js");
    const root = path.resolve(opts.dir);
    try {
      if (opts.printGenesis) {
        const { config } = doctor.loadConfig(root, opts.config);
        console.log(JSON.stringify(doctor.genesisSummary(doctor.loadGenesis(root, config)), null, 2));
        return;
      }
      const result = await doctor.runDoctor({ root, configPath: opts.config, strict: opts.strict, build: opts.build, quietBuild: opts.json, network: networkOn(opts.offline), ...(opts.database ? { database: true } : {}), ...(opts.base ? { base: opts.base } : {}) });
      console.log(opts.json ? JSON.stringify(doctor.toJson(result), null, 2) : doctor.formatReport(result, { verbose: opts.verbose }));
      process.exitCode = result.ok ? 0 : 1;
    } catch (err) {
      // Exit 2: the doctor could not run (bad config, Genesis not installed), as opposed to finding problems.
      // GenesisConfigError covers DoctorConfigError and the shared blocks (a bad `links`, a non-object file).
      if (!(err instanceof doctor.GenesisConfigError)) throw err;
      if (opts.json) console.log(JSON.stringify({ ok: false, error: err.message }, null, 2));
      else console.error(`✗ ${err.message}`);
      process.exitCode = 2;
    }
  });

/** The CLI reaches the network unless --offline, or npm is told to stay offline (npm_config_offline, as tests set). */
function networkOn(offline: boolean): boolean {
  return !offline && process.env.npm_config_offline !== "true";
}

/** A person at a terminal (src/wizard/interactive.ts): never in CI. */
function isInteractive(): boolean {
  return atTerminal({ stdin: process.stdin.isTTY, stdout: process.stdout.isTTY }, process.env);
}

function splitList(text: string): string[] {
  return text.split(",").map((s) => s.trim()).filter(Boolean);
}

function wizardPort(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1024 || port > 65_000) throw new Error(`--port must be a port from 1024 to 65000, not "${text}".`);
  return port;
}

program
  .command("setup")
  .description("Open the setup wizard on localhost for this app: the doctor's findings with their fixes, the settings, secrets (set through your signed-in CLIs, never shown) and upgrades. Every change is a plan you approve. With --yes it runs headless: applies the automatic fixes and prints the dormant checklist. With no terminal and no --yes it prints the plans, applies nothing and exits 1 when there is something to apply")
  .option("--step <id>", "Run one guided setup step here: what to do in the outside service, its values and secrets (hidden), the plan, then a live check (headless: print that step's checklist)")
  .option("--port <port>", "The first port to try (default 4400; it tries ten)")
  .option("--no-open", "Print the link; don't open a browser")
  .option("-y, --yes", "Headless: apply every automatic fix, print the guided ones, exit", false)
  .option("--preset <preset>", "With --yes: set the settings preset (max, standard or min)")
  .option("--without <switches>", "With --yes: starter.config.ts feature switches to turn off, comma-separated")
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--offline", "Don't reach npm, the advisory endpoints or the secret stores", false)
  .action(async (opts: { step?: string; port?: string; open: boolean; yes: boolean; preset?: string; without?: string; config?: string; dir: string; offline: boolean }) => {
    const root = path.resolve(opts.dir);
    const interactive = isInteractive();
    const network = networkOn(opts.offline);
    // --preset and --without never imply --yes: at a terminal they need it; without one, they are planned and printed.
    if (interactive && !opts.yes && (opts.preset !== undefined || opts.without !== undefined)) {
      console.error("✗ --preset and --without apply with --yes (genesis setup --yes --preset …). Leave them out to open the wizard.");
      process.exitCode = 1;
      return;
    }
    if (opts.yes || !interactive) {
      if (!opts.yes) {
        const notice = headlessNotice({ stdin: process.stdin.isTTY, stdout: process.stdout.isTTY }, process.env, opts.step);
        if (notice) console.error(notice);
      }
      const { runSetupHeadless } = await import("./wizard/headless.js");
      process.exitCode = await runSetupHeadless({ root, network, apply: opts.yes, ...(opts.config ? { configPath: opts.config } : {}), ...(opts.step ? { step: opts.step } : {}), ...(opts.preset ? { preset: opts.preset } : {}), ...(opts.without ? { without: splitList(opts.without) } : {}), out: (l) => console.log(l), err: (l) => console.error(l) });
      return;
    }
    if (opts.step) {
      // At a terminal, one step runs here: the same runner as the wizard's Guided steps tab.
      const { runStepCommand } = await import("./wizard/step-command.js");
      const { promptHidden, drainInput } = await import("./exec/prompt-secret.js");
      const ask = async (question: string) => {
        const { createInterface } = await import("node:readline/promises");
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        try {
          return await rl.question(question);
        } finally {
          rl.close();
        }
      };
      try {
        process.exitCode = await runStepCommand(
          { root, id: opts.step, network },
          { out: (l) => console.log(l), err: (l) => console.error(l), ask, confirm: async (q) => /^y(es)?$/i.test((await ask(`${q} [y/N] `)).trim()), askSecret: (q) => promptHidden(q) },
        );
      } finally {
        await drainInput();
      }
      return;
    }
    const { runWizard } = await import("./wizard/command.js");
    process.exitCode = await runWizard({ mode: "setup", root, network, port: wizardPort(opts.port), open: opts.open, ...(opts.config ? { configPath: opts.config } : {}), out: (l) => console.log(l) });
  });

program
  .command("fix [target]")
  .description("Fix what the doctor found: without a target, list the fixes; with a fix id (genesis doctor shows it) or a rule id, print the plan and its hash, and apply it with --yes")
  .option("--plan", "Print the plan and stop; write nothing", false)
  .option("--yes", "Apply without asking", false)
  .option("--expect <hash>", "Apply only if the plan's hash is this one (a plan read earlier; a stale one is refused)")
  .option("--json", "Print the result as JSON", false)
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--offline", "Don't reach npm or the advisory endpoints", false)
  .action(async (target: string | undefined, opts: { plan: boolean; yes: boolean; expect?: string; json: boolean; config?: string; dir: string; offline: boolean }) => {
    const { runFixCommand } = await import("./fix/command.js");
    const doctor = await import("./doctor/index.js");
    const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.json;
    try {
      process.exitCode = await runFixCommand(
        { root: path.resolve(opts.dir), ...(target ? { target } : {}), plan: opts.plan, yes: opts.yes, json: opts.json, network: networkOn(opts.offline), ...(opts.expect ? { expect: opts.expect } : {}), ...(opts.config ? { configPath: opts.config } : {}) },
        {
          out: (l) => console.log(l),
          err: (l) => console.error(l),
          ...(interactive
            ? {
                confirm: async (question: string) => {
                  const { createInterface } = await import("node:readline/promises");
                  const rl = createInterface({ input: process.stdin, output: process.stdout });
                  try {
                    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
                  } finally {
                    rl.close();
                  }
                },
              }
            : {}),
        },
      );
    } catch (err) {
      if (!(err instanceof doctor.GenesisConfigError)) throw err;
      if (opts.json) console.log(JSON.stringify({ ok: false, error: err.message }, null, 2));
      else console.error(`✗ ${err.message}`);
      process.exitCode = 2;
    }
  });

program
  .command("guards")
  .description("List every guard in this app and its repository: what Genesis requires, what the app opted into, where each is set and how to change it")
  .option("--json", "Print the listing as JSON", false)
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--offline", "Don't ask GitHub for the repository's rulesets", false)
  .action(async (opts: { json: boolean; config?: string; dir: string; offline: boolean }) => {
    const doctor = await import("./doctor/index.js");
    try {
      const report = doctor.guardsReport(path.resolve(opts.dir), { ...(opts.config ? { configPath: opts.config } : {}), network: networkOn(opts.offline) });
      console.log(opts.json ? JSON.stringify(report, null, 2) : doctor.formatGuards(report));
    } catch (err) {
      // A config the doctor can't read: the listing can't say what is on.
      if (!(err instanceof doctor.GenesisConfigError)) throw err;
      if (opts.json) console.log(JSON.stringify({ error: err.message }, null, 2));
      else console.error(`✗ ${err.message}`);
      process.exitCode = 2;
    }
  });

program
  .command("inventory")
  .description("Map the app's resources and actions from its code (no registry): which are declared, written around, or missing an access-rule test. A report, not a gate: it never fails for what it finds")
  .option("--json", "Print the inventory as JSON (a stable schema: the Inventory type in @marktiderman/genesis-cli/inventory)", false)
  .option("--md", "Print it as Markdown (the default)", false)
  .option("--check", "Ask the provider's describe() whether the server serves each resource (needs --provider)", false)
  .option("--provider <module>", "With --check: an app module exporting the data provider (as `provider` or default)")
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; md: boolean; check: boolean; provider?: string; config?: string; dir: string }) => {
    const inventory = await import("./inventory/index.js");
    const registry = await import("./registry/index.js");
    const root = path.resolve(opts.dir);
    // The inventory is read from the registry's one scan; its JSON is unchanged.
    let result = (await registry.buildRegistry(root, { ...(opts.config ? { configPath: opts.config } : {}), collectors: [registry.inventoryCollector] })).inventory;
    if (opts.check) {
      let provider: unknown = null;
      if (opts.provider) {
        try {
          const { createJiti } = await import("jiti");
          const file = path.resolve(root, opts.provider);
          const mod = (await createJiti(file, { moduleCache: false, jsx: true }).import(file)) as { provider?: unknown; default?: unknown };
          provider = mod.provider ?? mod.default ?? null;
        } catch (err) {
          result = { ...result, notes: [...result.notes, `--check: couldn't load ${opts.provider}: ${(err as Error).message}`] };
        }
      }
      result = await inventory.checkServed(result, provider as Parameters<typeof inventory.checkServed>[1]);
    }
    // A report, not a gate: exit 0 whatever it finds.
    console.log(opts.json ? JSON.stringify(result, null, 2) : inventory.formatInventory(result).trimEnd());
  });

const registryCommand = program
  .command("registry")
  .description("The registry: every piece the app has (features, flags, tables, resources, views, actions, functions, events, settings, and every installed Genesis component with its options), generated from the code. A build output and a report, never a gate")
  .option("--json", "Print the registry as JSON", false)
  .option("--out <file>", "The registry file, app-relative (default: genesis.config.json registry.out, else node_modules/.genesis/registry.json)")
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; out?: string; config?: string; dir: string }) => {
    // The summary of the last build; builds first when there is none. Exit 0 whatever it finds.
    const registry = await import("./registry/index.js");
    const root = path.resolve(opts.dir);
    let current = registry.readRegistry(root, opts.out, opts.config);
    let where = registry.registryPath(root, opts.out, opts.config);
    if (!current) {
      const built = await registry.runRegistryBuild(root, { ...(opts.config ? { configPath: opts.config } : {}), ...(opts.out ? { out: opts.out } : {}) });
      current = built.registry;
      where = built.path;
    }
    console.log(opts.json ? registry.serializeRegistry(current).trimEnd() : registry.formatRegistrySummary(current, where));
  });

registryCommand
  .command("build")
  .description("Build the registry from the code and write it (only when it changed). Never fails: a collector that throws becomes a note, and a failed build keeps the last good registry")
  .option("--json", "Print the registry as JSON instead of the summary", false)
  .option("--out <file>", "The registry file, app-relative (default: genesis.config.json registry.out, else node_modules/.genesis/registry.json)")
  .option("--budget <ms>", "The time budget in milliseconds; collectors past it are skipped with a note", String(20_000))
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; out?: string; budget: string; config?: string; dir: string }) => {
    const budget = Number(opts.budget);
    if (process.env.npm_lifecycle_event === "postinstall" && !opts.json && !opts.out) {
      // An install: the build runs in a child that is killed past its budget, as in Vite, since a
      // collector that spins synchronously can't be stopped in-process and would hang the install.
      const { spawnRegistryBuild } = await import("./registry-autorun.js");
      const run = await spawnRegistryBuild(path.resolve(opts.dir), { ...(opts.config ? { configPath: opts.config } : {}), ...(Number.isFinite(budget) && budget > 0 ? { budgetMs: budget } : {}) });
      console.log(run.ok ? run.output : `Genesis registry not rebuilt (the last one stays): ${run.output}`);
      return;
    }
    const registry = await import("./registry/index.js");
    const result = await registry.runRegistryBuild(path.resolve(opts.dir), {
      ...(opts.config ? { configPath: opts.config } : {}),
      ...(opts.out ? { out: opts.out } : {}),
      ...(Number.isFinite(budget) && budget > 0 ? { budgetMs: budget } : {}),
    });
    if (opts.json) console.log(registry.serializeRegistry(result.registry).trimEnd());
    else console.log(`${result.changed ? "✔ Wrote" : "= Unchanged:"} ${result.path}${result.kept ? " (the build failed; the last good registry is kept)" : ""}\n\n${registry.formatRegistrySummary(result.registry)}`);
    // A build output, never a gate: exit 0.
  });

// Asking the registry: never a gate, exit 0 whatever the answer.
addRegistryQueries(registryCommand);

registryCommand
  .command("opportunities")
  .description("The same shape under different names (tables, components, declarations, value lists, synonyms), each a merge proposal with a stable id for a person to decide. A report, never a gate: exits 0")
  .option("--json", "Print the opportunities as JSON", false)
  .option("--report", "Send them to the reporter genesis.config.json names (registry.reporter; stdout when none)", false)
  .option("--all", "Include pairs inside the installed packages, not only those with an app node", false)
  .option("--from <file>", "Read this registry file instead of the built one")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; report: boolean; all: boolean; from?: string; dir: string }) => {
    const { runOpportunitiesCommand } = await import("./registry/opportunities/command.js");
    // A report, never a gate: exit 0 whatever it finds or can't do.
    await runOpportunitiesCommand({ root: path.resolve(opts.dir), json: opts.json, report: opts.report, all: opts.all, from: opts.from });
  });

program
  .command("catalog")
  .description("Print the Genesis catalog: for each need, what to use, its import and docs, from every installed Genesis package's declarations")
  .option("--json", "Print the catalog as JSON", false)
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; dir: string }) => {
    const doctor = await import("./doctor/index.js");
    const packages = doctor.discoverPackages(path.resolve(opts.dir));
    const rows = doctor.primitivesCatalog(packages);
    // A package whose declaration doesn't validate is missing from the catalog: say so and exit 1, in both formats.
    const broken = packages.filter((p) => p.error);
    if (opts.json) {
      console.log(JSON.stringify({ catalog: rows, ...doctor.primitivesSummary(packages), errors: broken.map((p) => p.error) }, null, 2));
    } else {
      console.log(doctor.formatPrimitives(rows));
    }
    for (const p of broken) console.error(`! ${p.error}`);
    for (const note of packages.flatMap((p) => p.ignored ?? [])) console.error(`! ${note}`);
    if (broken.length) process.exitCode = 1;
  });

program
  .command("primitives")
  .description("Deprecated name of `genesis catalog` (same output; JSON keeps the `primitives` key until the next major)")
  .option("--json", "Print the catalog as JSON", false)
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; dir: string }) => {
    console.error("! `genesis primitives` is now `genesis catalog`; the old name works until the next major.");
    const doctor = await import("./doctor/index.js");
    const packages = doctor.discoverPackages(path.resolve(opts.dir));
    const rows = doctor.primitivesCatalog(packages);
    // A package whose declaration doesn't validate is missing from the catalog: say so and exit 1, in both formats.
    const broken = packages.filter((p) => p.error);
    if (opts.json) {
      console.log(JSON.stringify({ primitives: rows, ...doctor.primitivesSummary(packages), errors: broken.map((p) => p.error) }, null, 2));
    } else {
      console.log(doctor.formatPrimitives(rows));
    }
    for (const p of broken) console.error(`! ${p.error}`);
    for (const note of packages.flatMap((p) => p.ignored ?? [])) console.error(`! ${note}`);
    if (broken.length) process.exitCode = 1;
  });

/** Claude Code's hook input, from stdin; {} when there is none or it isn't JSON. */
function readHookInput(): import("./doctor/registry-hooks.js").HookInput {
  if (process.stdin.isTTY) return {};
  try {
    const json: unknown = JSON.parse(readFileSync(0, "utf8"));
    return json && typeof json === "object" && !Array.isArray(json) ? json : {};
  } catch {
    return {};
  }
}

program
  .command("agents")
  .description(`Write the agent guide from the installed Genesis packages: .claude/skills/genesis/SKILL.md and a marked block in AGENTS.md`)
  .option("--check", "Write nothing; exit 1 if either is missing or out of date (for CI)", false)
  .option("--rules", "Check the repo against the agent rules of engagement a script can check (docs/agents/RULES.md); exit 1 on a break", false)
  .option("--hooks", "Also write the agent hooks into .claude/settings.json: the Genesis rules for Explore and Plan subagents, the registry's brief at session start and its closest pieces before a new file is written (they inform, never block), and deny rules for secret files", false)
  .option("--hook <name>", "Run as a Claude Code hook and print its output (subagent-start, session-start, pre-tool-use); never fails")
  .option("--mcp", "Also write the genesis mcp server's entry into .mcp.json (other servers are kept); with --check, check it", false)
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { check: boolean; rules: boolean; dir: string; hooks: boolean; hook?: string; mcp: boolean }) => {
    const root = path.resolve(opts.dir);
    if (opts.hook) {
      // A hook must never break the session: any failure prints nothing and exits 0.
      try {
        if (opts.hook === "subagent-start") {
          const doctor = await import("./doctor/index.js");
          console.log(doctor.subagentHookOutput(root, doctor.discoverPackages(root)));
        } else if (opts.hook === "session-start" || opts.hook === "pre-tool-use") {
          const { readRegistry } = await import("./registry/build.js");
          const { sessionStartContext, preToolUseContext, hookOutput } = await import("./doctor/registry-hooks.js");
          // No registry, no output: the hooks stay silent until `genesis registry build` has run.
          const registry = readRegistry(root);
          if (!registry) return;
          const input = readHookInput();
          const out =
            opts.hook === "session-start"
              ? hookOutput("SessionStart", sessionStartContext(root, registry, input))
              : hookOutput("PreToolUse", preToolUseContext(root, registry, input));
          if (out) console.log(out);
        }
      } catch {
        /* fail open */
      }
      return;
    }
    if (opts.rules && opts.check) return program.error("--rules checks the repo, --check the agent guide: run them one at a time");
    if (opts.rules) {
      if (!existsSync(path.join(root, "packages")) && !existsSync(path.join(root, ".github", "workflows"))) {
        return program.error(`--rules checks a repository: ${root} has no packages/ or .github/workflows/. Run it from the repo root or pass --dir.`);
      }
      const { checkAgentRules } = await import("./agent-rules.js");
      const problems = checkAgentRules(root);
      for (const p of problems) console.error(`✗ ${p.rule}: ${p.message}`);
      if (problems.length) process.exitCode = 1;
      else console.log("✔ The repo keeps the checkable rules of engagement (first-version).");
      return;
    }
    const doctor = await import("./doctor/index.js");
    const packages = doctor.discoverPackages(root);
    // The guide would leave out a package whose declaration doesn't validate: fix it first, in both modes.
    const broken = packages.filter((p) => p.error);
    if (broken.length) {
      for (const p of broken) console.error(`✗ ${p.error}`);
      console.error("✗ The agent guide can't include these packages; fix their declarations (or upgrade @marktiderman/genesis-cli) first.");
      process.exitCode = 1;
      return;
    }
    if (opts.check) {
      const state = doctor.agentGuideState(root, packages);
      // A CLAUDE.md that doesn't import AGENTS.md is the app's own choice (the doctor reports it as info), so it doesn't fail the check.
      const bad: [string, string][] = Object.entries(state).filter(([k, v]) => v !== "ok" && !(k === "claude" && v === "no-import"));
      if (doctor.agentHooksState(root) === "stale") bad.push([doctor.SETTINGS_PATH, "has an older Genesis hook"]);
      const mcpState = opts.mcp ? (await import("./mcp/config.js")).mcpJsonState(root) : "ok";
      if (mcpState !== "ok") {
        console.error(`✗ .mcp.json ${mcpState === "missing" ? "is missing" : mcpState === "invalid" ? "can't be read as a JSON object" : "has no current genesis entry"}. Run \`genesis agents --mcp\` and commit the result.`);
        process.exitCode = 1;
        if (!bad.length) return;
      }
      if (bad.length) {
        const guideBad = bad.some(([k]) => k !== doctor.SETTINGS_PATH && k !== "claude");
        const fix = [
          ...(guideBad || state.claude === "missing" ? ["Run `genesis agents` and commit the result."] : []),
          ...(state.claude === "blocked" ? [`For CLAUDE.md, ${doctor.BLOCKED_FIX}.`] : []),
          ...(bad.some(([k]) => k === doctor.SETTINGS_PATH) ? ["Run `genesis agents --hooks` to update the hook."] : []),
        ].join(" ");
        console.error(`✗ The agent guide is ${bad.map(([k, v]) => k === doctor.SETTINGS_PATH ? `${k} ${v}` : `${k === "skill" ? doctor.SKILL_PATH : k === "claude" ? "CLAUDE.md" : "AGENTS.md"} ${v}`).join(", ")}. ${fix}`);
        process.exitCode = 1;
        return;
      }
      console.log("✔ The agent guide matches the installed Genesis packages.");
      return;
    }
    // Settings are only written with --hooks: they're the app's own, so an older hook is flagged (doctor, --check), not rewritten.
    // .mcp.json is the app's own too: written only with --mcp, merged (every other server kept).
    let mcpFiles: string[] = [];
    if (opts.mcp) {
      const { McpJsonError, writeMcpJson } = await import("./mcp/config.js");
      try {
        mcpFiles = writeMcpJson(root);
      } catch (err) {
        if (!(err instanceof McpJsonError)) throw err;
        console.error(`✗ ${err.message}`);
        process.exitCode = 1;
        return;
      }
    }
    const changed = [...doctor.writeAgentGuide(root, packages), ...(opts.hooks ? doctor.writeAgentHooks(root) : []), ...mcpFiles];
    console.log(changed.length ? `✔ Wrote ${changed.join(", ")}` : "= The agent guide is up to date.");
  });

program
  .command("mcp")
  .description("Serve the doctor, the settings and fix plans as MCP tools over stdio, for an agent session (genesis agents --mcp writes the .mcp.json entry). Every change is a plan the person approves; secrets are never shown")
  .option("-c, --config <path>", "Config file (default: genesis.config.json, then package.json \"genesis\")")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--offline", "Don't reach npm or the advisory endpoints (genesis-behind and upgrades_status read only the cache)", false)
  .action(async (opts: { config?: string; dir: string; offline: boolean }) => {
    const { runMcpStdio } = await import("./mcp/server.js");
    await runMcpStdio({ root: path.resolve(opts.dir), network: networkOn(opts.offline), ...(opts.config ? { configPath: opts.config } : {}) });
  });

const features = program
  .command("features")
  .description("The feature registry: one typed features.ts, everything else generated from it. Settings: genesis.config.json \"features\" (or package.json \"genesisFeatures\")");

function featureOptions(command: Command) {
  return command
    .option("-d, --dir <dir>", "The repo root", process.cwd())
    .option("-r, --registry <file>", "The registry (default: src/features.ts, then features.ts)")
    .option("--flags-file <file>", "A flags file exporting `flags` (default: the registry's own `flags` export)")
    .option("--agents <file>", "The AGENTS.md that holds the pointer block (default AGENTS.md)")
    .option("--json <file>", "The JSON copy, also the record of every id (default features.json)")
    .option("--command <text>", "How people run this CLI here, named in generated files (default `genesis features`)");
}

type FeatureCliOptions = { dir: string; registry?: string; flagsFile?: string; agents?: string; json?: string; command?: string };

featureOptions(features.command("build").description("Write the AGENTS.md block, features.json, flags.json, the skill and the marketing block")).action(
  async (opts: FeatureCliOptions) => {
    const { runFeaturesBuild } = await import("./features.js");
    const changed = await runFeaturesBuild(opts);
    console.log(changed.length ? changed.map((f) => `~ ${f}`).join("\n") : "✔ Generated feature files are up to date.");
  },
);

featureOptions(features.command("check").description("Errors fail (stale output, missing code paths, flag rules, removed ids, bad tags); warnings don't"))
  .option("--labels <list>", "The PR's labels, comma-separated, to check feature:<id> labels")
  .option("--prs", "Also read merged PRs labelled feature:<id> with gh, to warn about planned features that shipped", false)
  .option("--summary", "Print a short summary and always exit 0 (for a SessionStart hook)", false)
  .action(async (opts: FeatureCliOptions & { labels?: string; prs: boolean; summary: boolean }) => {
    const { runFeaturesCheck } = await import("./features.js");
    const { summary, labels, ...rest } = opts;
    const result = await runFeaturesCheck({ ...rest, labels: labels?.split(",").map((l) => l.trim()).filter(Boolean) });
    if (summary) {
      console.log(result.summary);
      return;
    }
    for (const warning of result.warnings) console.warn(`! ${warning}`);
    for (const error of result.errors) console.error(`✗ ${error}`);
    if (result.ok) console.log(`✔ The feature registry and the repo agree${result.warnings.length ? ` (${result.warnings.length} warning${result.warnings.length === 1 ? "" : "s"})` : ""}.`);
    process.exitCode = result.ok ? 0 : 1;
  });

featureOptions(
  features
    .command("find")
    .description("Search features before building: reuse one, extend one, or add an idea first")
    .argument("[term]", "What to look for (id, alias, name, keyword, summary, import, slot or code path)", "")
    .option("--platform <platform>", "Only features on web, native, server or cli")
    .option("--kind <kind>", "Only token, element, pattern, layout, hook, provider, block, service or tool")
    .option("--layer <layer>", "Only features whose package is foundation, module or tooling (a kind here is deprecated: use --kind)")
    .option("--status <status>", "Only idea, planned, building, beta, live, deprecated or retired"),
).action(async (term: string, opts: FeatureCliOptions & { platform?: string; kind?: string; layer?: string; status?: string }) => {
  const { findFilters, runFeaturesFind, formatFeature } = await import("./features.js");
  const { platform, kind, layer, status, ...rest } = opts;
  let filters: FindOptions;
  try {
    const parsed = findFilters({ platform, kind, layer, status });
    if (parsed.warning) console.warn(`! ${parsed.warning}`);
    filters = parsed.filters;
  } catch (error) {
    return program.error((error as Error).message);
  }
  if (!term && !filters.platform && !filters.kind && !filters.packageLayer && !filters.status) program.error("Give a term, or --platform, --kind, --layer or --status");
  const hits = await runFeaturesFind(rest, term, filters);
  const what = term ? `"${term}"` : "those filters";
  console.log(hits.length ? hits.map(formatFeature).join("\n\n") : `No feature matches ${what}. If this is new work, add it to the registry first (an idea is enough).`);
});

program
  .command("figma:routes")
  .description("Report drift between this app's routes and its Figma app file (read-only; genesis.config.json figma block, FIGMA_ACCESS_TOKEN)")
  .option("--json", "Print the report as JSON", false)
  .option("--strict", "Exit 1 when a route, hotspot or figma: id is missing", false)
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { json: boolean; strict: boolean; dir: string }) => {
    const figma = await import("./figma/routes.js");
    try {
      const report = await figma.checkFigmaRoutes({ root: path.resolve(opts.dir) });
      console.log(opts.json ? JSON.stringify(report, null, 2) : figma.formatCoverage(report));
      process.exitCode = opts.strict && report.summary.missing > 0 ? 1 : 0;
    } catch (err) {
      // Exit 2: the check couldn't run (no config, no token, the API refused), as opposed to finding gaps.
      if (opts.json) console.log(JSON.stringify({ ok: false, error: (err as Error).message }, null, 2));
      else console.error(`✗ ${(err as Error).message}`);
      process.exitCode = 2;
    }
  });

const upstream = program.command("upstream").description("The app's register of what it needed from Genesis (docs/genesis-upstream.md)");

upstream
  .command("check")
  .description("Check docs/genesis-upstream.md: kinds, statuses, local paths, and promoted entries whose local copy is still there")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (opts: { dir: string }) => {
    const { checkUpstream } = await import("./upstream.js");
    const result = checkUpstream(path.resolve(opts.dir));
    for (const w of result.warnings) console.warn(`! ${w}`);
    for (const p of result.problems) console.error(`✗ ${p}`);
    if (result.problems.length) process.exitCode = 1;
    else if (!result.missing) console.log(`✔ ${result.entries.length} register entr${result.entries.length === 1 ? "y" : "ies"} check out.`);
  });

upstream
  .command("export")
  .description("Print the link that files a register entry with Genesis through the gap form (sends nothing)")
  .argument("<id>", "The entry's id")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .action(async (id: string, opts: { dir: string }) => {
    const { checkUpstream, exportIssueUrl } = await import("./upstream.js");
    const register = checkUpstream(path.resolve(opts.dir));
    if (register.missing) return program.error("There is no docs/genesis-upstream.md or genesis-upstream.md here; add the register first (see genesis upstream check).");
    const entry = register.entries.find((e) => e.id === id);
    if (!entry) return program.error(`No register entry "${id}" in ${register.file}.`);
    const own = register.problems.filter((p) => p.startsWith(`${id}:`) || p.startsWith(`${id} `));
    if (own.length) return program.error(`Fix the entry first:\n${own.map((p) => `  ${p}`).join("\n")}`);
    console.log(`Open this to file it (check it names no app or customer; Genesis is public), then set its status to proposed:\n${exportIssueUrl(entry)}`);
  });

const repoCommand = program.command("repo").description("The app's GitHub repository on Genesis's branch-protection standard (docs/APP-CI.md, \"Branch protection\")");

repoCommand
  .command("protect")
  .description("Create or converge the rulesets (default branch, staging batches) and merge settings; the required checks come from the app's workflows or genesis.config.json repo.requiredChecks. Each ruleset is re-read just before its PUT and left alone if it changed (the API has no version condition, so a change in that instant can still be overwritten); a conflict it can't settle is refused, exit 1")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--repo <owner/name>", "The GitHub repository (default: the origin remote's)")
  .option("--dry-run", "Print the changes; write nothing", false)
  .option("--json", "Print the plan as JSON", false)
  .option("--use-local", "When GitHub's copy of the workflows can't be read, write the checks read from the local checkout", false)
  .action(async (opts: { dir: string; repo?: string; dryRun?: boolean; json?: boolean; useLocal?: boolean }) => {
    const { runRepoProtect } = await import("./repo/index.js");
    process.exitCode = await runRepoProtect({ root: path.resolve(opts.dir), dryRun: opts.dryRun === true, json: opts.json === true, useLocal: opts.useLocal === true, ...(opts.repo ? { repo: opts.repo } : {}) });
  });

repoCommand
  .command("prune-staging")
  .description("Delete staging batches that are merged into the default branch, have no open pull request and aren't the newest, through the staging ruleset's admin bypass (no rule is turned off)")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--repo <owner/name>", "The GitHub repository (default: the origin remote's)")
  .option("--dry-run", "List what would be deleted; delete nothing", false)
  .action(async (opts: { dir: string; repo?: string; dryRun?: boolean }) => {
    const { runPruneStaging } = await import("./repo/index.js");
    process.exitCode = await runPruneStaging({ root: path.resolve(opts.dir), dryRun: opts.dryRun === true, ...(opts.repo ? { repo: opts.repo } : {}) });
  });

const client = program.command("client").description("The app's client layer: its own layer over Genesis (ADR 0020)");

client
  .command("init")
  .description("Start the app's client layer: the provider and defaults, its ResourceView wrapper, and a folder per record type")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--folder <folder>", "The layer's folder (default: genesis.config.json's client.dir, else src/client)")
  .option("--type <name>", "A record type to start: <folder>/<type>/view.ts and appearance.tsx")
  .option("--force", "Overwrite files that already exist", false)
  .action(async (opts: { dir: string; folder?: string; type?: string; force: boolean }) => {
    const { planClientInit, clientConfigChange } = await import("./client/init.js");
    const { readGenesisConfig } = await import("./doctor/config.js");
    const root = path.resolve(opts.dir);
    const configured = readGenesisConfig(root);
    const folder = opts.folder ?? configured?.client?.dir;
    let plan;
    let change;
    try {
      plan = planClientInit({ ...(folder ? { dir: folder } : {}), ...(opts.type ? { type: opts.type } : {}) });
      change = clientConfigChange(plan.dir, configured?.client?.dir, opts.force);
    } catch (err) {
      return program.error((err as Error).message);
    }
    for (const file of plan.files) {
      const target = path.join(root, file.path);
      if (existsSync(target) && !opts.force) {
        console.log(`· ${file.path} (kept)`);
        continue;
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content);
      console.log(`✔ ${file.path}`);
    }
    // A folder other than the one genesis.config.json names (or the default) is written there, so the doctor finds it.
    if (change === "write") {
      const configPath = path.join(root, "genesis.config.json");
      const raw = configured?.raw ?? {};
      await fs.writeFile(configPath, `${JSON.stringify({ ...raw, client: { dir: plan.dir } }, null, 2)}\n`);
      console.log("✔ genesis.config.json (client.dir)");
    }
    for (const step of plan.steps) console.log(`→ ${step}`);
  });

type PreviewOptions = { dir: string; config?: string };

// `genesis preview` and `genesis dev` (docs/LOCAL-PREVIEWS.md): the same folder and config options on each.
const previewOptions = (cmd: Command) =>
  cmd
    .option("-d, --dir <dir>", "The app's folder", process.cwd())
    .option("-c, --config <path>", "A JSON file with the preview block (at its top or under preview) instead of genesis.config.json's");

/** Run a preview command: its exit code, or its error as one line and exit 1. */
async function previewRun(run: () => Promise<number>): Promise<void> {
  try {
    process.exitCode = await run();
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`);
    process.exitCode = 1;
  }
}

const preview = program
  .command("preview")
  .description("Local previews: any pull request's app at http://pr-<n>.localhost:3999, each in its own worktree, against this computer's stack (genesis.config.json preview; docs/LOCAL-PREVIEWS.md)");

for (const [action, description] of [
  ["list", "List the previews: status, head, address"],
  ["up", "Fetch the pull request (or branch preview), make its worktree, install, start it, and wait until it answers"],
  ["refresh", "Fetch new commits, reinstall when the lockfile changed, and restart"],
  ["stop", "Stop a preview's dev server (its worktree stays)"],
  ["prune", "Remove the worktrees of stopped previews (only genesis-preview-* worktrees genesis preview made)"],
] as const) {
  const cmd = preview.command(action).description(description);
  if (action === "up" || action === "refresh" || action === "stop") cmd.argument("<preview>", "A pull request number, or a branch preview's name (preview.branches)");
  previewOptions(cmd).action(async (...args: unknown[]) => {
    const key = action === "up" || action === "refresh" || action === "stop" ? (args[0] as string) : undefined;
    const opts = (key === undefined ? args[0] : args[1]) as PreviewOptions;
    const { runPreviewAction } = await import("./preview/command.js");
    await previewRun(() => runPreviewAction(action, key, opts));
  });
}

previewOptions(preview.command("router").description("Run the router in the foreground (the other commands start it in the background when it isn't running); Ctrl-C stops it and its previews")).action(
  async (opts: PreviewOptions) => {
    const { runPreviewRouter } = await import("./preview/command.js");
    await previewRun(() => runPreviewRouter(opts));
  },
);

preview
  .command("init")
  .description("Write genesis.config.json's preview block with the values found for this app, to edit (every key is optional)")
  // init always writes genesis.config.json, so it takes no --config.
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--force", "Write it again when the block exists", false)
  .action(async (opts: PreviewOptions & { force: boolean }) => {
    const { runPreviewInit } = await import("./preview/command.js");
    await previewRun(() => runPreviewInit(opts));
  });

previewOptions(
  program
    .command("dev")
    .description("Bring up the app's local stack (preview.stack.up), then run this checkout's dev server at http://<app>.localhost:3999 through the preview router, with preview.env as its whole environment"),
)
  .option("--no-stack", "Don't run preview.stack.up first")
  .action(async (opts: PreviewOptions & { stack: boolean }) => {
    const { runDev } = await import("./preview/command.js");
    await previewRun(() => runDev(opts));
  });

type DataInitOptions = { dir: string; host?: string; route: string; loginRole: string; force: boolean };

// `genesis data init` (and its old name, `genesis studio init`): the same options either way.
const dataInitCommand = (cmd: Command) =>
  cmd
    .option("-d, --dir <dir>", "The app's folder", process.cwd())
    .option("--host <host>", "next, tanstack-start or supabase-function (default: detected)")
    .option("--route <path>", "Where the page lives", "/admin/data")
    .option("--login-role <name>", "Genesis Data's database login", "genesis_studio_login")
    .option("--force", "Overwrite files that already exist", false);

async function runDataInit(opts: DataInitOptions) {
    const { planStudioInit } = await import("./studio/init.js");
    const root = path.resolve(opts.dir);
    const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf-8").catch(() => "{}"));
    const existsSync = (await import("node:fs")).existsSync;
    const readSync = (await import("node:fs")).readFileSync;
    const readdirSync = (await import("node:fs")).readdirSync;
    if (opts.host && !["next", "tanstack-start", "supabase-function"].includes(opts.host)) {
      throw new Error("--host must be next, tanstack-start or supabase-function.");
    }
    const plan = planStudioInit(
      {
        packageJson,
        exists: (p) => existsSync(path.join(root, p)),
        read: (p) => (existsSync(path.join(root, p)) ? readSync(path.join(root, p), "utf-8") : null),
        timestamp: new Date().toISOString().replace(/\D/g, "").slice(0, 14),
        listDeep: (p) => {
          const out: string[] = [];
          const walk = (rel: string) => {
            for (const entry of readdirSync(path.join(root, rel), { withFileTypes: true })) {
              const child = `${rel}/${entry.name}`;
              if (entry.isDirectory()) walk(child);
              else out.push(child);
            }
          };
          try {
            walk(p);
          } catch {
            // No such folder.
          }
          return out;
        },
        list: (p) => {
          try {
            return readdirSync(path.join(root, p));
          } catch {
            return [];
          }
        },
      },
      { host: opts.host as "next" | "tanstack-start" | "supabase-function" | undefined, route: opts.route, loginRole: opts.loginRole },
    );
    for (const file of plan.files) {
      const target = path.join(root, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      if (file.edit) {
        await fs.writeFile(target, file.content, "utf-8");
        console.log(`~ ${file.path} (${file.edit})`);
        continue;
      }
      if (file.append) {
        await fs.appendFile(target, file.content, "utf-8");
        console.log(`+ ${file.path} (appended)`);
        continue;
      }
      if (existsSync(target) && !opts.force) {
        console.log(`= ${file.path} exists; left as it is (--force to replace)`);
        continue;
      }
      await fs.writeFile(target, file.content, "utf-8");
      console.log(`+ ${file.path}`);
    }
    const pm = existsSync(path.join(root, "pnpm-lock.yaml")) ? "pnpm add" : existsSync(path.join(root, "yarn.lock")) ? "yarn add" : existsSync(path.join(root, "bun.lock")) || existsSync(path.join(root, "bun.lockb")) ? "bun add" : "npm install";
    console.log("");
    console.log(`✔ Genesis Data is set up for ${{ next: "Next.js", "tanstack-start": "TanStack Start", "supabase-function": "a Supabase Edge Function" }[plan.host]}. To finish:`);
    // Quote a range with spaces or `<`/`>` so the line pastes into a shell as is.
    console.log(`  1. ${pm} ${plan.install.map((p) => (/[\s<>|]/.test(p) ? `"${p}"` : p)).join(" ")}`);
    plan.steps.forEach((step, i) => console.log(`  ${i + 2}. ${step}`));
  }

const data = program.command("data").description("Genesis Data: an app's own tables, edited as the signed-in user");
dataInitCommand(
  data.command("init").description("Turn Genesis Data on in this app: a server for every table, a page, and one migration to review"),
).action(runDataInit);

// The old name, from when Genesis Data was the Data Studio. It still works, and says what it's called now.
const studio = program.command("studio").description("Renamed: use `genesis data`");
dataInitCommand(studio.command("init").description("Renamed: use `genesis data init`")).action(async (opts: DataInitOptions) => {
  console.warn("`genesis studio init` is now `genesis data init`. The old name still works for now.\n");
  await runDataInit(opts);
});

async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const { createInterface } = await import("node:readline/promises");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

const logger = { info: (m: string) => console.log(m), warn: (m: string) => console.warn(`! ${m}`) };

program
  .command("add")
  .description("Add a block (a feature an app adds whole) from the Genesis package that declares it: install, migrations, functions, skills, routes, registry entry")
  .argument("[block]", "The block's id, e.g. tenant-features; or `template` (then the template sets or paths), or `release` (the native release lane's templates)")
  .argument("[templates...]", "With `template`: the sets (release, eas, expo, maestro, ci, database, vercel) or templates/ paths to write")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--replace", "With template or release: write over files of the same name (move your edits into genesis.config.json first; the old text is in git)", false)
  .option("--replace-rival", "With template or release: write native-release.yml even while another workflow still releases on push (remove that workflow in the same change; it isn't deleted)", false)
  .option("--trigger <trigger>", "With template or release: what starts each release, written to genesis.config.json release.trigger: eas (EAS Workflows' push trigger) or github (GitHub Actions)")
  .option("--package <name>", "The package that declares it, when two do")
  .option("--list", "List the blocks this app can add, and exit", false)
  .option("--dry-run", "Print the plan; write and install nothing", false)
  .option("-y, --yes", "Don't ask before writing", false)
  .option("--no-install", "Don't install packages (print the command instead)")
  .option("--no-features-build", "Don't run features build after")
  .option("--database-only", "Only the block's migrations, pgTAP tests, Edge Functions and config.toml sections: in the app that holds another app's database", false)
  .option("--no-doctor", "Don't run genesis doctor after adding")
  .option("--typecheck", "After adding, run the doctor with the app's typecheck and build", false)
  .action(async (block: string | undefined, templates: string[], opts: { dir: string; package?: string; list: boolean; dryRun: boolean; yes: boolean; install: boolean; featuresBuild: boolean; databaseOnly: boolean; replace: boolean; replaceRival: boolean; trigger?: string; doctor: boolean; typecheck: boolean }) => {
    const root = path.resolve(opts.dir);
    if (block === "template" || block === "release") {
      const { addTemplates } = await import("./blocks/add-template.js");
      process.exitCode = await addTemplates(root, block === "release" ? ["release", ...templates] : templates, { list: opts.list, dryRun: opts.dryRun, replace: opts.replace, replaceRival: opts.replaceRival, ...(opts.trigger ? { trigger: opts.trigger } : {}), log: (m) => console.log(m) });
      return;
    }
    if (opts.list || !block) {
      const { allBlocks } = await import("./blocks/discover.js");
      const { readLock } = await import("./blocks/lock.js");
      const warnings: string[] = [];
      const added = readLock(root).blocks;
      const all = await allBlocks(root, warnings);
      for (const w of warnings) logger.warn(w);
      console.log(all.length ? all.map(({ manifest: m, from }) => `${added[m.id] ? "✔" : " "} ${m.id.padEnd(18)} ${m.package}${m.version ? `@${m.version}` : ""}${from === "catalog" ? " (not installed)" : ""}${m.feature ? `: ${m.feature.summary}` : ""}`).join("\n") : "No Genesis package declares a block.");
      if (!block && !opts.list) process.exitCode = 1;
      return;
    }
    const { runAdd } = await import("./blocks/add.js");
    const report = await runAdd({ root, block, ...(opts.package ? { package: opts.package } : {}), dryRun: opts.dryRun, yes: opts.yes, install: opts.install, featuresBuild: opts.featuresBuild, ...(opts.databaseOnly ? { databaseOnly: true } : {}), log: logger, confirm });
    for (const w of report.warnings) logger.warn(w);
    for (const k of report.kept) logger.warn(`${k.path}: ${k.why}`);
    console.log("");
    if (opts.dryRun) console.log(`Dry run: nothing written${report.install.length ? " or installed" : ""}.`);
    else if (!report.created.length && !report.edited.length) console.log(`✔ ${report.block.id} is already in this app: nothing to copy or change.`);
    else console.log(`✔ Added ${report.block.id}: ${report.created.length} files created${report.edited.length ? `, ${report.edited.length} edited (${report.edited.join(", ")})` : ""}.`);
    if (report.steps.length) {
      console.log("");
      console.log("To finish:");
      report.steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
    }
    // What the block wrote has to pass what the app checks: the doctor (and, asked, the typecheck and build).
    if (!opts.dryRun && opts.doctor && (report.created.length || report.edited.length)) {
      console.log("");
      console.log(`genesis doctor${opts.typecheck ? " (with the typecheck and build)" : ""}:`);
      const doctor = await import("./doctor/index.js");
      try {
        const result = await doctor.runDoctor({ root, build: opts.typecheck, network: false, contracts: false, figma: false });
        console.log(doctor.formatReport(result, { verbose: false }));
        if (!result.ok) {
          logger.warn(`${report.block.id} was added, and the doctor fails: fix what it says before you commit.`);
          process.exitCode = 1;
        }
      } catch (err) {
        logger.warn(`The doctor didn't run: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  });

program
  .command("install")
  .description("The app's install profile (genesis.config.json install): where blocks put screens, how admin screens are guarded, where menu entries go")
  .argument("<action>", "init: write it from what Genesis detects in the code")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--dry-run", "Print what it found; write nothing", false)
  .action(async (action: string, opts: { dir: string; dryRun: boolean }) => {
    if (action !== "init") {
      logger.warn(`genesis install ${action}: the only action is init.`);
      process.exitCode = 2;
      return;
    }
    const root = path.resolve(opts.dir);
    const { writeInstallProfile } = await import("./blocks/installer/profile.js");
    const { registryFile } = await import("./blocks/add.js");
    const result = writeInstallProfile(root, { registry: registryFile(root), write: !opts.dryRun });
    for (const line of result.lines) console.log(`  ${line}`);
    console.log("");
    console.log(opts.dryRun ? "Dry run: nothing written." : result.written ? "✔ Wrote genesis.config.json install." : "genesis.config.json install already has everything Genesis can detect.");
  });

program
  .command("migrate")
  .description("Copy new package migrations of the app's blocks in as new timestamped files; report edited or changed ones (never rewritten)")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--block <id...>", "Also check these blocks (beyond genesis.lock.json's)")
  .option("--dry-run", "Report only", false)
  .option("--forward", "Write a forward migration stub for each edited or changed migration", false)
  .option("--notifications <file>", "The app's defineNotifications registry (relative to --dir), loaded to write a types migration when the notifications block is installed; default: notifications.registry in genesis.config.json. Runs app code; skipped on --dry-run")
  .action(async (opts: { dir: string; block?: string[]; dryRun: boolean; forward: boolean; notifications?: string }) => {
    const { runMigrate } = await import("./blocks/migrate.js");
    const { formatMigrationRows } = await import("./blocks/migrations.js");
    const report = await runMigrate({
      root: path.resolve(opts.dir),
      ...(opts.block ? { blocks: opts.block } : {}),
      ...(opts.notifications ? { notifications: opts.notifications } : {}),
      dryRun: opts.dryRun,
      forward: opts.forward,
    });
    for (const w of report.warnings) logger.warn(w);
    if (report.elsewhere) {
      console.log(report.elsewhere.note);
      return;
    }
    for (const s of report.switchedOff) console.log(`- skipped ${s}`);
    console.log(formatMigrationRows(report.plan.rows));
    for (const c of report.plan.creates) if (c.kind !== "migration") console.log(`+ ${c.path} (${c.kind === "test" ? "pgTAP test" : "forward migration: fill it in"})`);
    if (report.notificationTypes) console.log(`+ ${report.notificationTypes} (the notification types, from the registry)`);
    console.log("");
    const count = report.plan.creates.length + (report.notificationTypes ? 1 : 0);
    console.log(opts.dryRun ? `Dry run: ${count} file${count === 1 ? "" : "s"} would be created.` : `✔ ${report.written.length} file${report.written.length === 1 ? "" : "s"} created. Nothing existing was changed.`);
    if (report.attention) {
      console.log(opts.forward ? "Fill in the forward migrations, review them, then apply them." : "Some migrations need you (above): an applied migration is never rewritten. Run genesis migrate --forward to add a forward migration for each.");
      process.exitCode = 1;
    }
  });

const settingsCommand = program.command("settings").description("Genesis settings in the app's database (genesis-supabase's settings block)");
settingsCommand
  .command("sync")
  .description(
    "Write the app manifest (genesis_app_manifest: packages, preset, file settings and the settings catalogue) through the linked Supabase project. Run it on every deploy, after the migrations: until it is written, set_genesis_setting refuses every value",
  )
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--app-id <id>", "The app's id (default: its package.json name, without a scope)")
  .option("--print", "Print the SQL instead of running it (for a pipeline that runs it with psql)", false)
  .option("--project-ref <ref>", "The Supabase project to write to (default: the linked one)")
  .option("-y, --yes", "Write without asking (required without a terminal)", false)
  .action(async (opts: { dir: string; appId?: string; print: boolean; projectRef?: string; yes: boolean }) => {
    const { runSettingsSync } = await import("./settings-manifest.js");
    process.exitCode = await runSettingsSync(
      { dir: opts.dir, print: opts.print, yes: opts.yes, ...(opts.appId !== undefined ? { appId: opts.appId } : {}), ...(opts.projectRef !== undefined ? { projectRef: opts.projectRef } : {}) },
      { out: (l) => (opts.print ? process.stdout.write(l) : console.log(l)), err: (l) => console.error(l), isTTY: Boolean(process.stdin.isTTY), confirm },
    );
  });

settingsCommand
  .command("init")
  .description("Add the in-app Settings screen's server route to a web app: createSettingsHandler from genesis-supabase, for Next.js, TanStack Start, React Router or Expo Router (detected)")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--host <host>", "next, tanstack-start, react-router or expo (default: detected)")
  .option("--route <path>", "The endpoint's path", "/api/genesis/settings")
  .option("--force", "Overwrite the route file if it exists", false)
  .action(async (opts: { dir: string; host?: string; route: string; force: boolean }) => {
    const { planSettingsInit, SETTINGS_HOSTS } = await import("./settings-init.js");
    if (opts.host && !(SETTINGS_HOSTS as readonly string[]).includes(opts.host)) throw new Error(`--host must be ${SETTINGS_HOSTS.join(", ")}.`);
    const root = path.resolve(opts.dir);
    const { existsSync } = await import("node:fs");
    const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf-8"));
    const plan = planSettingsInit(
      { packageJson, exists: (p) => existsSync(path.join(root, p)) },
      { route: opts.route, ...(opts.host ? { host: opts.host as (typeof SETTINGS_HOSTS)[number] } : {}) },
    );
    const target = path.join(root, plan.file.path);
    if (existsSync(target) && !opts.force) {
      console.error(`${plan.file.path} exists already: nothing was written (--force replaces it).`);
      process.exitCode = 1;
      return;
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, plan.file.content);
    console.log(`✔ ${plan.file.path} (${plan.host}, POST ${plan.route})`);
    if (plan.install.length) console.log(`→ Install: ${plan.install.join(" ")}`);
    for (const step of plan.steps) console.log(`→ ${step}`);
  });

program
  .command("upgrade")
  .description("Move every @marktiderman/genesis* dependency to one Genesis release, refresh the files Genesis owns and what's generated, run codemods and the doctor")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--version <v>", "The @marktiderman/genesis release: an exact version or a dist-tag", "latest")
  .option("--manifest <file>", "Read the release from this versions.json instead of npm")
  .option("--dry-run", "Report the bump, and owned files compared with the packages installed now; change nothing", false)
  .option("--no-install", "Don't reinstall after the bump")
  .option("--no-doctor", "Don't run genesis doctor after")
  .option("--no-agents", "Don't regenerate the agent guide (genesis agents) after")
  .option("--no-features-build", "Don't run features build after")
  .option("--keep-mine", "Never merge an owned file you changed; write the new text to .genesis-next", false)
  .option("--pr", "Commit to a genesis-upgrade/<version> branch, push it and open a pull request", false)
  .option("--genesis-repo <url>", "The Genesis git repository whose <package>@<version> tags overlays are rebased from (default: the public one)")
  .action(async (opts: { dir: string; version: string; manifest?: string; dryRun: boolean; install: boolean; doctor: boolean; agents: boolean; featuresBuild: boolean; keepMine: boolean; pr: boolean; genesisRepo?: string }) => {
    const { runUpgrade } = await import("./upgrade/index.js");
    const report = await runUpgrade({
      root: path.resolve(opts.dir),
      version: opts.version,
      ...(opts.manifest ? { manifest: opts.manifest } : {}),
      dryRun: opts.dryRun,
      install: opts.install,
      doctor: opts.doctor,
      agents: opts.agents,
      featuresBuild: opts.featuresBuild,
      keepMine: opts.keepMine,
      pr: opts.pr,
      ...(opts.genesisRepo ? { genesisRepo: opts.genesisRepo } : {}),
      log: (m) => console.log(m),
    });
    console.log("");
    console.log(report.summary);
    if (opts.dryRun) console.log("\nDry run: nothing written, installed or pushed.");
    if (report.pr) console.log(`\n✔ ${report.pr}`);
    if (report.doctor === "failed") process.exitCode = 1;
  });

program
  .command("codemod [id]")
  .description("Run one of Genesis's codemods by hand (genesis upgrade runs them for you); without an id, list them")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("--dry-run", "List the files it would change; change nothing", false)
  .action(async (id: string | undefined, opts: { dir: string; dryRun: boolean }) => {
    const { CODEMODS, codemodById, codemodInstallNote } = await import("./upgrade/codemods.js");
    if (!id) {
      for (const mod of CODEMODS) console.log(`${mod.id}  (${mod.package} ${mod.version})\n  ${mod.description}`);
      return;
    }
    const mod = codemodById(id);
    if (!mod) throw new Error(`No codemod "${id}". Run genesis codemod to list them.`);
    const changed = await mod.run({ root: path.resolve(opts.dir), dryRun: opts.dryRun, log: (m) => console.log(m) });
    console.log(changed.length ? `${opts.dryRun ? "Would change" : "✔ Changed"} ${changed.length} file${changed.length === 1 ? "" : "s"}:\n${changed.map((f) => `  ${f}`).join("\n")}` : "Nothing to change.");
    const note = codemodInstallNote(path.resolve(opts.dir), changed, opts.dryRun);
    if (note) console.log(`! ${note}`);
  });

program
  .command("build-stamp")
  .description("Write the build's metadata (version, git commit, branch, build time, channel) to build-metadata.json, for the devtools overlay and the context dump; run it before the bundle is made")
  .option("-d, --dir <dir>", "The app's folder", process.cwd())
  .option("-o, --out <file>", "Where to write it, relative to the app's folder", "build-metadata.json")
  .option("--channel <name>", "The channel it is built or published for (default GENESIS_CHANNEL)")
  .option("--app-version <v>", "The version (default the app's package.json version)")
  .action(async (opts: { dir: string; out: string; channel?: string; appVersion?: string }) => {
    const { writeBuildStamp } = await import("./build-stamp.js");
    const { file, stamp } = writeBuildStamp({
      cwd: path.resolve(opts.dir),
      out: opts.out,
      ...(opts.channel !== undefined ? { channel: opts.channel } : {}),
      ...(opts.appVersion !== undefined ? { version: opts.appVersion } : {}),
    });
    console.log(`✔ Wrote ${path.relative(process.cwd(), file) || file}: ${stamp.version ?? "no version"} · ${stamp.commit?.slice(0, 12) ?? "no commit"} · ${stamp.channel ?? "no channel"} · ${stamp.builtAt}`);
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`✗ ${message}`);
  process.exit(1);
});

function createNodeFs(): FileSystem {
  return {
    async exists(p: string): Promise<boolean> {
      try {
        await fs.access(p);
        return true;
      } catch (err) {
        // Only swallow ENOENT (file genuinely doesn't exist). Permission
        // / I/O errors should bubble so the user sees them — silently
        // treating them as "not exists" causes the scaffolder to overwrite
        // a file the user wasn't allowed to read.
        const e = err as NodeJS.ErrnoException;
        if (e.code === "ENOENT") return false;
        throw err;
      }
    },
    async readFile(p: string): Promise<string> {
      return fs.readFile(p, "utf-8");
    },
    async writeFile(p: string, content: string): Promise<void> {
      await fs.writeFile(p, content, "utf-8");
    },
    async mkdirp(dir: string): Promise<void> {
      await fs.mkdir(dir, { recursive: true });
    },
  };
}

async function readOpenApi(location: string, headers: string[]) {
  if (/^https?:\/\//.test(location)) {
    const init: Record<string, string> = {};
    for (const h of headers) {
      const at = h.indexOf(":");
      if (at < 1) throw new Error(`--header must be "Name: value".`);
      init[h.slice(0, at).trim()] = h.slice(at + 1).trim();
    }
    const response = await fetch(location, { headers: { accept: "application/openapi+json, application/json", ...init } });
    if (!response.ok) throw new Error(`Fetching the OpenAPI document failed: HTTP ${response.status}.`);
    return response.json();
  }
  return JSON.parse(await fs.readFile(location, "utf-8"));
}

/** A URL without credentials or query (where API keys tend to be). */
function redactUrl(location: string): string {
  try {
    const url = new URL(location);
    return `${url.origin}${url.pathname}`;
  } catch {
    return path.basename(location);
  }
}
