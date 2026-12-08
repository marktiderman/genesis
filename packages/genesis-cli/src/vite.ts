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
import { spawnRegistryBuild, type RegistryRun, type RegistryRunOptions } from "./registry-autorun.js";
import { existsSync, readFileSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { registryPath } from "./registry/path.js";
import { sitePath, toLiveSiteBundle, type SiteBundleJson, type SiteManifest } from "./registry/site.js";
import { isSiteHiddenChanges, readSiteDefinition, siteConfigFile, writeListsHidden } from "./registry/site-config.js";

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

/**
 * The app's site, as a module the browser loads, holding no data itself:
 *
 *   import { loadSite, setListsHidden } from "virtual:genesis/site";
 *   const { manifest, site } = await loadSite();
 *
 * The inventory (every table, `private.*` included, and the files that declare them) never rides in
 * a client bundle, which anyone can download (ADR 0032, "Site contents is for admins"):
 *
 * - `vite dev`: `loadSite` asks this dev server (`SITE_ENDPOINT`), which answers its own pages on
 *   this computer with everything; `setListsHidden` saves Site contents' switches to the config.
 * - A build: `loadSite` asks the app's own server route (`siteRoute`, default `/api/genesis/site`),
 *   which the app mounts with genesis-core's `createSiteHandler` over `virtual:genesis/site/server`
 *   and its admin check; `setListsHidden` is `null` (read-only). An app whose inventory is public
 *   anyway (a static demo) says so with `publicSite: true`, and the live copy (`toLiveSite`: no
 *   source paths, nothing outside `public`) is built into the bundle instead.
 *
 * `virtual:genesis/site/server` exports `serverSite`, the live copy, and only to server code: a
 * client import of it fails the build.
 */
export const SITE_MODULE = "virtual:genesis/site";
const RESOLVED_SITE_MODULE = "\0virtual:genesis/site";
/** The server-only module: `serverSite`, for the app's `createSiteHandler` route. */
export const SITE_SERVER_MODULE = "virtual:genesis/site/server";
const RESOLVED_SITE_SERVER_MODULE = "\0virtual:genesis/site/server";
/** The dev server's endpoint: `GET` loads the site, `POST` saves switches. */
export const SITE_ENDPOINT = "/__genesis/site";
/** Where a build's `loadSite` asks by default: the route `genesis add site-contents` writes. */
export const SITE_ROUTE = "/api/genesis/site";
/** The header the dev server's pages send its token in. */
export const SITE_TOKEN_HEADER = "x-genesis-site-token";
const MAX_BODY = 64 * 1024;
/** Whether a host (`host[:port]`) is this computer: `localhost`, `*.localhost` or a loopback address. */
export function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  let name: string;
  try {
    name = new URL(`http://${host}`).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  return name === "localhost" || name.endsWith(".localhost") || /^127(\.\d{1,3}){3}$/.test(name) || name === "::1";
}

/**
 * Why a save request is refused, or null to take it. Only a page this dev server served can save:
 * the request is to a loopback host (no other computer, and no DNS rebinding), names an Origin on
 * that same host (no other site open in the browser), and carries the token the served
 * `virtual:genesis/site` holds (a request that didn't load the module first). The token isn't a
 * barrier to a program on this computer, which can load the module too: the dev server trusts
 * this computer, as it does for everything else it serves.
 */
export function siteSaveRefusal(headers: Record<string, string | string[] | undefined>, token: string): string | null {
  const host = typeof headers.host === "string" ? headers.host : undefined;
  if (!isLoopbackHost(host)) return "Site contents saves only on this computer (localhost).";
  const origin = typeof headers.origin === "string" ? headers.origin : undefined;
  let from: string | undefined;
  try {
    from = origin ? new URL(origin).host : undefined;
  } catch {
    from = undefined;
  }
  if (!from || from !== host) return "Not from this app.";
  return tokenRefusal(headers, token);
}

/**
 * Why a load is refused, or null to answer. A same-origin `GET` carries no Origin, so a load asks for
 * a loopback host and the served token: another site's page can't read the answer (no CORS) or
 * learn the token, and no other computer reaches the endpoint.
 */
export function siteLoadRefusal(headers: Record<string, string | string[] | undefined>, token: string): string | null {
  const host = typeof headers.host === "string" ? headers.host : undefined;
  if (!isLoopbackHost(host)) return "Site contents loads only on this computer (localhost).";
  return tokenRefusal(headers, token);
}

function tokenRefusal(headers: Record<string, string | string[] | undefined>, token: string): string | null {
  const sent = headers[SITE_TOKEN_HEADER];
  const given = Buffer.from(typeof sent === "string" ? sent : "");
  const want = Buffer.from(token);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return "Not from this app's pages.";
  return null;
}

export interface GenesisRegistryOptions {
  /** The app root. Default: Vite's `root`. */
  root?: string;
  /** Explicit config file. */
  configPath?: string;
  /** Rebuild delay after a change, in ms. Default 500. */
  debounceMs?: number;
  /** The engine's time budget, in ms. Default 20 000. */
  budgetMs?: number;
  /** The build. Default `genesis registry build` (registry-autorun.ts). */
  build?: (root: string, options: RegistryRunOptions) => Promise<RegistryRun>;
  /** Where a build's `loadSite` asks for the site: the app's admin-only route. Default `/api/genesis/site`. */
  siteRoute?: string;
  /**
   * Build the live copy of the inventory (no source paths, nothing outside `public`) into the client
   * bundle, for an app whose inventory is public anyway (a static demo with no server). Off by
   * default: anyone can download a bundle, so a deployed app serves the site from `siteRoute`.
   */
  publicSite?: boolean;
}

/**
 * `genesisRegistry()` for Vite: keeps the app's registry (`genesis registry build`) current with no
 * one remembering to. It builds at `buildStart`, once per process (Vite 6+ starts a build per
 * environment, client and SSR, and they share it), so each deploy and preview builds its own commit's
 * registry, which a planned database mirror is to publish for readers outside the repo. In `vite dev`
 * it builds at start and again after a change (debounced). It never fails
 * anything: a build that throws or runs out of time is a warning, and the last registry stays. Its
 * own output isn't watched, and the engine writes only when the content changes, so it can't loop.
 *
 *   import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";
 *   export default defineConfig({ plugins: [genesisDoctor(), genesisRegistry()] });
 */
export function genesisRegistry(options: GenesisRegistryOptions = {}): Plugin[] {
  let root = options.root ?? process.cwd();
  const siteFile = () => sitePath(path.resolve(root, registryPath(root, undefined, options.configPath)));
  /**
   * `virtual:genesis/site`: the site manifest (registry/site.ts), the app's lists for Site contents.
   * Before the first build it is an empty manifest, never an error.
   */
  const configFile = () => siteConfigFile(root, options.configPath);
  let serving = false;
  /** What the dev server last wrote, so its own write doesn't reload the page. */
  let wrote: string | undefined;
  /** The dev server's save token: in the module its own pages load, nowhere else. */
  const token = randomBytes(24).toString("hex");
  const siteRoute = options.siteRoute ?? SITE_ROUTE;
  if (!siteRoute.startsWith("/") || siteRoute.startsWith("//")) throw new Error(`genesisRegistry({ siteRoute }): ${JSON.stringify(siteRoute)} isn't a path on the app's own server`);
  /** The generated manifest and the crafted layer, everything in them: the dev server's answer. Before the first build, an empty manifest. */
  const readBundle = (): SiteBundleJson => {
    let manifest: SiteManifest = { schema: 1, app: null, lists: [] };
    try {
      const file = siteFile();
      if (existsSync(file)) manifest = JSON.parse(readFileSync(file, "utf8")) as SiteManifest;
    } catch {
      // A half-written or broken file: the empty manifest until the next build.
    }
    return { manifest, site: readSiteDefinition(configFile()) };
  };
  const site: Plugin = {
    name: "genesis-registry:site",
    // Before a framework's own dev middleware (React Router's answers every path), so the save is ours alone.
    enforce: "pre",
    configResolved(config) {
      root = options.root ?? config.root;
      serving = config.command === "serve";
    },
    resolveId(id) {
      if (id === SITE_MODULE) return RESOLVED_SITE_MODULE;
      if (id === SITE_SERVER_MODULE) return RESOLVED_SITE_SERVER_MODULE;
      return null;
    },
    load(id, loadOptions) {
      if (id === RESOLVED_SITE_SERVER_MODULE) {
        // Server code only: in a client bundle it would be the leak it exists to prevent.
        if (!loadOptions?.ssr) this.error(`${SITE_SERVER_MODULE} is for server code only (the app's createSiteHandler route); the browser loads the site with loadSite() from ${SITE_MODULE}.`);
        return `export const serverSite = ${JSON.stringify(toLiveSiteBundle(readBundle()))};\nexport default serverSite;\n`;
      }
      if (id !== RESOLVED_SITE_MODULE) return null;
      const fail = (what: string) => `throw new Error((await res.text()) || ${JSON.stringify(what)});`;
      if (serving) {
        return `const endpoint = ${JSON.stringify(SITE_ENDPOINT)};
const headers = { ${JSON.stringify(SITE_TOKEN_HEADER)}: ${JSON.stringify(token)} };
export const siteMode = "dev";
export async function loadSite(init = {}) {
  const res = await (init.fetch ?? fetch)(endpoint, { headers });
  if (!res.ok) ${fail("Site contents could not load the site.")}
  return res.json();
}
export async function setListsHidden(changes) {
  const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(changes) });
  if (!res.ok) ${fail("Site contents could not save that.")}
  return res.json();
}
`;
      }
      if (options.publicSite) {
        return `const bundle = ${JSON.stringify(toLiveSiteBundle(readBundle()))};
export const siteMode = "public";
export async function loadSite() {
  return bundle;
}
export const setListsHidden = null;
`;
      }
      return `const route = ${JSON.stringify(siteRoute)};
export const siteMode = "route";
export async function loadSite(init = {}) {
  const base = String(import.meta.env?.BASE_URL ?? "/").replace(/\/+$/, "");
  const res = await (init.fetch ?? fetch)(base + route, { credentials: "same-origin", headers: { accept: "application/json" } });
  if (res.status === 401 || res.status === 403) throw new Error("Only the app's admins can see Site contents.");
  if (!res.ok) throw new Error("Site contents could not load the site (" + res.status + ").");
  return res.json();
}
export const setListsHidden = null;
`;
    },
    configureServer(server: ViteDevServer) {
      // Site contents' switches: `{ [listId]: true | false | null }`, saved to the config file.
      server.middlewares.use(SITE_ENDPOINT, (req, res) => {
        const reply = (status: number, body: string, type = "text/plain") => {
          res.statusCode = status;
          res.setHeader("content-type", type);
          res.end(body);
        };
        if (req.method === "GET") {
          const refusedLoad = siteLoadRefusal(req.headers, token);
          if (refusedLoad) return reply(403, refusedLoad);
          res.setHeader("cache-control", "no-store");
          return reply(200, JSON.stringify(readBundle()), "application/json");
        }
        if (req.method !== "POST") return reply(405, "GET the site, or POST a set of changes.");
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return reply(415, "Send JSON.");
        const refused = siteSaveRefusal(req.headers, token);
        if (refused) return reply(403, refused);
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_BODY) chunks.push(chunk);
        });
        req.on("end", () => {
          if (size > MAX_BODY) return reply(413, "Too many changes at once.");
          let changes: unknown;
          try {
            changes = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {
            return reply(400, "Not JSON.");
          }
          if (!isSiteHiddenChanges(changes)) return reply(400, "Send list ids, each true (off), false (on) or null (its default).");
          try {
            const file = configFile();
            const next = writeListsHidden(file, changes);
            wrote = readFileSync(file, "utf8");
            const mod = server.moduleGraph.getModuleById(RESOLVED_SITE_MODULE);
            if (mod) server.moduleGraph.invalidateModule(mod);
            reply(200, JSON.stringify(next), "application/json");
          } catch (err) {
            reply(500, `Site contents could not save that: ${(err as Error).message}`);
          }
        });
      });
      // Someone edits the crafted layer by hand: serve it again.
      server.watcher.on("change", (file) => {
        if (path.resolve(file) !== configFile()) return;
        let text: string | undefined;
        try {
          text = readFileSync(configFile(), "utf8");
        } catch {
          return;
        }
        if (text === wrote) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_SITE_MODULE);
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: "full-reload" });
        }
      });
    },
  };
  const build = options.build ?? spawnRegistryBuild;
  const runOptions = (): RegistryRunOptions => ({ ...(options.configPath ? { configPath: options.configPath } : {}), ...(options.budgetMs !== undefined ? { budgetMs: options.budgetMs } : {}) });
  /** The build; any failure is a warning. */
  const attempt = async (warn: (message: string) => void) => {
    try {
      const run = await build(root, runOptions());
      if (!run.ok) warn(`Genesis registry not rebuilt (the last one stays): ${run.output}`);
    } catch (err) {
      warn(`Genesis registry not rebuilt (the last one stays): ${(err as Error).message}`);
    }
  };
  /** The production build's one registry build, shared by every build environment. */
  let built: Promise<void> | undefined;
  return [
    {
      name: "genesis-registry:build",
      apply: "build",
      configResolved(config) {
        root = options.root ?? config.root;
      },
      async buildStart() {
        built ??= attempt((message) => this.warn(message));
        await built;
      },
    },
    site,
    {
      name: "genesis-registry:serve",
      apply: "serve",
      configResolved(config) {
        root = options.root ?? config.root;
      },
      configureServer(server: ViteDevServer) {
        // Vitest runs a dev server for every test run; the registry isn't a test's business.
        if (server.config.mode === "test") return;
        const warn = (message: string) => server.config.logger.warn(message, { timestamp: true });
        const readSite = () => {
          try {
            return readFileSync(siteFile(), "utf8");
          } catch {
            return "";
          }
        };
        let timer: ReturnType<typeof setTimeout> | undefined;
        let running = false;
        let again = false;
        const rebuild = async () => {
          if (running) {
            again = true;
            return;
          }
          running = true;
          const before = readSite();
          await attempt(warn);
          running = false;
          // A new manifest: reload the module that serves it.
          if (readSite() !== before) {
            const mod = server.moduleGraph.getModuleById(RESOLVED_SITE_MODULE);
            if (mod) {
              server.moduleGraph.invalidateModule(mod);
              server.ws.send({ type: "full-reload" });
            }
          }
          if (again) {
            again = false;
            void rebuild();
          }
        };
        // Its own output never triggers a rebuild, wherever registry.out puts it.
        const out = path.resolve(root, registryPath(root, undefined, options.configPath));
        const config = path.resolve(root, options.configPath ?? "genesis.config.json");
        const schedule = (file: string) => {
          const abs = path.resolve(file);
          // `out` and the engine's temporary file beside it (`<out>.<pid>.tmp`).
          if (abs === out || abs.startsWith(`${out}.`) || abs === siteFile() || abs.startsWith(`${siteFile()}.`)) return;
          if (abs !== config) {
            const rel = path.relative(root, abs).split(path.sep).join("/");
            if (rel.startsWith("..") || /(^|\/)(node_modules|\.git|dist)\//.test(rel)) return;
          }
          clearTimeout(timer);
          timer = setTimeout(() => void rebuild(), options.debounceMs ?? 500);
        };
        server.watcher.unwatch(out);
        server.watcher.unwatch(siteFile());
        server.watcher.on("change", schedule);
        server.watcher.on("add", schedule);
        server.watcher.on("unlink", schedule);
        void rebuild();
      },
    },
  ];
}
