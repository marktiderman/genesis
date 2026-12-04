/**
 * `genesisDoctor()` for Vite: runs the same checks as `genesis doctor`.
 *
 * - `vite build`: fails the build only on a required guard's error (guards.ts: a server module in
 *   the browser bundle, a duplicate Genesis copy, an open table…) or a config the doctor can't read.
 *   Every other finding, an opted-in rule at `error` included, is printed as a warning: lint
 *   belongs in CI, not in the production build. `strict: true` fails on all of them, as before.
 * - `vite dev`: logs problems and shows Vite's error overlay, re-checking
 *   (debounced) whenever a scanned file, the config or the rules doc changes.
 *
 * Neither runs `contracts-stale`, which reads the database: the CLI and CI do.
 *
 *   import { genesisDoctor } from "@marktiderman/genesis-cli/vite";
 *   export default defineConfig({ plugins: [genesisDoctor()] });
 */
import * as path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { formatReport, loadConfig, loadGenesis, runDoctor, type DoctorResult, type GenesisFacts } from "./doctor/index.js";

export interface GenesisDoctorOptions {
  /** The app root. Default: Vite's `root`. */
  root?: string;
  /** Explicit config file. */
  configPath?: string;
  /** Fail builds on every error and warning, not only the required guards'. */
  strict?: boolean;
  /** Re-check delay after a change, in ms. Default 300. */
  debounceMs?: number;
}

const formatProblems = (result: DoctorResult, withWarnings = false) =>
  result.findings
    .filter((f) => f.level === "error" || (withWarnings && f.level === "warn"))
    .map((f) => `${f.file}${f.line ? `:${f.line}` : ""}  [${(f.rules ?? [f.rule]).join(", ")}] ${f.message}`)
    .join("\n");

export function genesisDoctor(options: GenesisDoctorOptions = {}): Plugin[] {
  let root = options.root ?? process.cwd();
  return [
    {
      name: "genesis-doctor:build",
      apply: "build",
      configResolved(config) {
        root = options.root ?? config.root;
      },
      async buildStart() {
        // The contract check reads a live database: `genesis doctor` in CI runs it, never a build.
        const result = await runDoctor({ root, configPath: options.configPath, strict: options.strict, contracts: false, figma: false, packageFixes: false });
        if (options.strict) {
          if (!result.ok) this.error(`Genesis doctor found problems:\n${formatProblems(result, true)}`);
        } else {
          const blocking = result.findings.filter((f) => f.level === "error" && f.required);
          if (blocking.length) this.error(`Genesis doctor found problems a build can't ship with:\n${formatProblems({ ...result, findings: blocking })}`);
        }
        if (result.errors > 0 || result.warnings > 0) this.warn(formatReport(result));
      },
    },
    {
      name: "genesis-doctor:serve",
      apply: "serve",
      configResolved(config) {
        root = options.root ?? config.root;
      },
      configureServer(server: ViteDevServer) {
        let genesis: GenesisFacts | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let failing = false;
        // The last overlay message, re-sent to browsers that connect after the check ran.
        let lastError: string | null = null;
        const showError = (message: string) => {
          lastError = message;
          failing = true;
          server.config.logger.error(message, { timestamp: true });
          server.ws.send({ type: "error", err: { message, stack: "", plugin: "genesis-doctor" } });
        };
        let running = false;
        let again = false;

        const check = async () => {
          if (running) {
            again = true;
            return;
          }
          running = true;
          try {
            // Genesis facts only change on reinstall; read them once per server.
            genesis ??= loadGenesis(root, loadConfig(root, options.configPath).config);
            // The contract check reads the database: CI and builds run it, not every keystroke.
            const result = await runDoctor({ root, configPath: options.configPath, genesis, contracts: false, figma: false, packageFixes: false });
            if (result.errors > 0) {
              showError(`Genesis doctor found problems:\n${formatProblems(result)}`);
            } else if (failing) {
              // Clear the overlay once the problems are fixed.
              failing = false;
              lastError = null;
              server.config.logger.info("Genesis doctor: all clear", { timestamp: true });
              server.ws.send({ type: "full-reload" });
            }
          } catch (err) {
            showError(`Genesis doctor could not run: ${(err as Error).message}`);
          } finally {
            running = false;
            if (again) {
              again = false;
              void check();
            }
          }
        };

        // The config and rules doc live outside src/ (and may live outside root),
        // so watch them explicitly and always re-check when they change.
        const explicit = new Set([path.join(root, "genesis.config.json"), ...(options.configPath ? [path.resolve(root, options.configPath)] : [])]);
        try {
          const { config } = loadConfig(root, options.configPath);
          if (config.rulesDoc) explicit.add(path.resolve(root, config.rulesDoc));
        } catch {
          // A broken config is reported by the first check.
        }
        const schedule = (file: string) => {
          if (!explicit.has(path.resolve(file))) {
            const rel = path.relative(root, file).split(path.sep).join("/");
            if (rel.startsWith("..") || rel.includes("node_modules/")) return;
          }
          clearTimeout(timer);
          timer = setTimeout(() => void check(), options.debounceMs ?? 300);
        };
        server.watcher.add([...explicit]);
        server.watcher.on("change", schedule);
        server.watcher.on("add", schedule);
        server.watcher.on("unlink", schedule);
        server.ws.on("connection", () => {
          if (lastError) server.ws.send({ type: "error", err: { message: lastError, stack: "", plugin: "genesis-doctor" } });
        });
        server.httpServer?.once("listening", () => void check());
        if (!server.httpServer) void check();
      },
    },
  ];
}
