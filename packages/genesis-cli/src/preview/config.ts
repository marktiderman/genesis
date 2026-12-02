/**
 * genesis.config.json's `preview` block: how `genesis preview` and `genesis dev` run the app on this
 * computer, behind one router at `<name>.localhost` (docs/LOCAL-PREVIEWS.md).
 *
 * Every key is optional. {@link resolvePreview} fills each one from the app (its git repository,
 * its package.json `dev` script, its lockfile's package manager), so an app with no block gets
 * local previews too. This module reads no files and runs nothing: the commands gather the facts
 * and pass them in, so it is tested on its own.
 */
import { createHash } from "node:crypto";

/** The `preview` block as an app writes it. */
export interface GenesisPreview {
  /** The host label `genesis dev` serves the checkout at (`<name>.localhost`). Default: package.json `name`, without its scope. */
  name?: string;
  /** The app's folder from the repository root. Default: where the app sits in its repository. */
  dir?: string;
  /** The install command (an argv), run at the lockfile's folder in a preview's worktree. Default: the lockfile's package manager, frozen. */
  install?: string[];
  /** The dev server command (an argv), run in the app's folder. Default: `<package manager> run dev`. */
  dev?: string[];
  /** The variable the dev server reads its port from. Default `PORT`. */
  portEnv?: string;
  /** Dev servers get a port from `portBase` to `portBase + portSpan - 1`, the same one per preview while it's free. Default 4100 and 200. */
  portBase?: number;
  portSpan?: number;
  /** A preview is ready when GET of this path answers below 500. Default `/`. */
  readyPath?: string;
  /** How long a dev server has to get ready. Default 600. */
  readyTimeoutSeconds?: number;
  /** The router's port. Default 3999. */
  port?: number;
  /** The git remote pull requests are fetched from. Default `origin`. */
  remote?: string;
  /** `owner/name` on GitHub, for pull request titles (through `gh`). Default: read from the remote's URL. */
  github?: string;
  /** Where preview worktrees go, from the repository root. Default `.worktrees`. */
  worktreeDir?: string;
  /** Named branch previews: `{ "main": "main" }` serves `main.localhost`. Default `{ "main": "main" }`; a block's map replaces it (list `main` to keep it). */
  branches?: Record<string, string>;
  /**
   * The dev server's whole environment besides PATH, HOME and the port: nothing else is inherited.
   * Values may hold `${url}`, `${host}`, `${key}`, `${label}`, `${port}` and `${secret}` (a stable
   * secret per preview). Default none.
   */
  env?: Record<string, string>;
  /**
   * Refuse an `env` value whose URLs name any host but this computer (localhost, 127.0.0.1, ::1,
   * *.localhost). It reads URLs only: a libpq keyword string (`host=evil.com dbname=x`) or a bare
   * host (`DB_HOST=evil.com`) isn't read. Default true.
   */
  localOnly?: boolean;
  /** The local stack the previews talk to. */
  stack?: GenesisPreviewStack;
  /** A preview with no request for this many minutes is stopped. Default 45; 0 never. */
  idleMinutes?: number;
  /** How often a ready preview checks its pull request for new commits. Default 5; 0 never. */
  pollMinutes?: number;
}

export interface GenesisPreviewStack {
  /** What `genesis dev` runs first to bring the stack up (an argv, run at the repository root). Default none. */
  up?: string[];
  /** Health URLs shown on the router's page and checked by `genesis dev`. Default none. */
  services?: Array<{ name: string; url: string }>;
}

/** The block with every default filled in, and the facts it was resolved against. */
export interface ResolvedPreview {
  name: string;
  /** The repository's top level (absolute). */
  repoRoot: string;
  /** The app's folder from the repository root (`""` at the root). */
  dir: string;
  /** The lockfile's folder from the repository root, where install runs. */
  installDir: string;
  install: string[];
  dev: string[];
  portEnv: string;
  portBase: number;
  portSpan: number;
  readyPath: string;
  readyTimeoutSeconds: number;
  port: number;
  remote: string;
  github?: string;
  worktreeDir: string;
  branches: Record<string, string>;
  env: Record<string, string>;
  localOnly: boolean;
  stack: { up?: string[]; services: Array<{ name: string; url: string }> };
  idleMinutes: number;
  pollMinutes: number;
}

export type PreviewPackageManager = "pnpm" | "bun" | "yarn" | "npm";

/** What {@link resolvePreview} needs to know about the app, gathered by the command. */
export interface PreviewFacts {
  /** The repository's top level (absolute). */
  repoRoot: string;
  /** The app's folder from the repository root (`""` at the root). */
  appDir: string;
  /** package.json `name`. */
  packageName?: string;
  /** Whether package.json has a `dev` script. */
  hasDevScript: boolean;
  /** The nearest lockfile's package manager and its folder from the repository root, or null. */
  lockfile: { pm: PreviewPackageManager; dir: string } | null;
  /** The remote's fetch URL, if it has one. */
  remoteUrl?: string;
}

export const PREVIEW_KEYS = ["name", "dir", "install", "dev", "portEnv", "portBase", "portSpan", "readyPath", "readyTimeoutSeconds", "port", "remote", "github", "worktreeDir", "branches", "env", "localOnly", "stack", "idleMinutes", "pollMinutes"] as const;

/** A host label: lower-case letters, digits and single dashes. `pr-<n>` is the router's own. */
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FOLDER = /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,59}(?:\/[A-Za-z0-9_.][A-Za-z0-9_.-]{0,59}){0,7}$/;
const REMOTE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const GITHUB = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;

/** A host label the router can serve: not `pr-<n>`, which names a pull request. */
export function isPreviewLabel(label: string): boolean {
  return LABEL.test(label) && !/^pr-\d+$/.test(label);
}

/**
 * Check the block's shape. `fail` throws (config.ts passes one that throws a GenesisConfigError
 * naming the file): unknown keys and values fail, so a typo can't quietly do nothing.
 */
export function checkPreview(raw: unknown, fail: (msg: string) => never): GenesisPreview {
  if (!isObject(raw)) return fail(`must be an object (docs/LOCAL-PREVIEWS.md)`);
  for (const key of Object.keys(raw)) if (key !== "$comment" && !(PREVIEW_KEYS as readonly string[]).includes(key)) fail(`${key} isn't a setting (known: ${PREVIEW_KEYS.join(", ")})`);
  const out: GenesisPreview = {};
  if (raw.name !== undefined) {
    if (typeof raw.name !== "string" || !isPreviewLabel(raw.name)) fail(`name must be a host label: lower-case letters, digits and dashes, not pr-<n> (got ${JSON.stringify(raw.name)})`);
    out.name = raw.name as string;
  }
  for (const key of ["dir", "worktreeDir"] as const) {
    if (raw[key] === undefined) continue;
    const v = typeof raw[key] === "string" ? (raw[key] as string).replace(/^\.\//, "").replace(/\/+$/, "") : null;
    if (v === null || (v !== "" && (!FOLDER.test(v) || v.split("/").some((part) => part === "." || part === "..")))) fail(`${key} must be a folder from the repository root, such as "apps/web" (got ${JSON.stringify(raw[key])})`);
    if (key === "worktreeDir" && v === "") fail(`worktreeDir must name a folder, such as ".worktrees"`);
    out[key] = v as string;
  }
  for (const key of ["install", "dev"] as const) {
    if (raw[key] === undefined) continue;
    const v = raw[key];
    if (!Array.isArray(v) || !v.length || v.some((a) => typeof a !== "string" || !a)) fail(`${key} must be a command as a list of arguments, such as ["pnpm", "run", "dev"] (got ${JSON.stringify(v)})`);
    out[key] = [...(v as string[])];
  }
  if (raw.portEnv !== undefined) {
    if (typeof raw.portEnv !== "string" || !ENV_NAME.test(raw.portEnv)) fail(`portEnv must be an environment variable name (got ${JSON.stringify(raw.portEnv)})`);
    out.portEnv = raw.portEnv as string;
  }
  const ints: Array<[keyof GenesisPreview & string, number, number]> = [["portBase", 1024, 65_000], ["portSpan", 1, 1000], ["port", 1024, 65_000], ["readyTimeoutSeconds", 1, 3600], ["idleMinutes", 0, 10_080], ["pollMinutes", 0, 1440]];
  for (const [key, min, max] of ints) {
    const v = raw[key];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) fail(`${key} must be a whole number from ${min} to ${max} (got ${JSON.stringify(v)})`);
    (out as Record<string, unknown>)[key] = v;
  }
  if (out.portBase !== undefined && out.portSpan !== undefined && out.portBase + out.portSpan - 1 > 65_535) fail(`portBase + portSpan runs past port 65535`);
  if (raw.readyPath !== undefined) {
    if (typeof raw.readyPath !== "string" || !/^\/[^\s#]*$/.test(raw.readyPath)) fail(`readyPath must be a path starting with "/" (got ${JSON.stringify(raw.readyPath)})`);
    out.readyPath = raw.readyPath as string;
  }
  if (raw.remote !== undefined) {
    if (typeof raw.remote !== "string" || !REMOTE.test(raw.remote)) fail(`remote must be a git remote's name, such as "origin" (got ${JSON.stringify(raw.remote)})`);
    out.remote = raw.remote as string;
  }
  if (raw.github !== undefined) {
    if (typeof raw.github !== "string" || !GITHUB.test(raw.github)) fail(`github must be "owner/name" (got ${JSON.stringify(raw.github)})`);
    out.github = raw.github as string;
  }
  if (raw.branches !== undefined) {
    if (!isObject(raw.branches)) fail(`branches must map a host label to a branch, such as { "main": "main" }`);
    for (const [label, branch] of Object.entries(raw.branches as object)) {
      if (!isPreviewLabel(label)) fail(`branches: "${label}" must be a host label (lower-case letters, digits and dashes, not pr-<n>)`);
      if (typeof branch !== "string" || !BRANCH.test(branch) || branch.includes("..")) fail(`branches.${label} must be a branch name (got ${JSON.stringify(branch)})`);
    }
    out.branches = { ...(raw.branches as Record<string, string>) };
  }
  if (raw.env !== undefined) {
    if (!isObject(raw.env)) fail(`env must map a variable to its value, such as { "NEXT_PUBLIC_SITE_URL": "\${url}" }`);
    for (const [k, v] of Object.entries(raw.env as object)) {
      if (!ENV_NAME.test(k)) fail(`env: "${k}" isn't an environment variable name`);
      if (typeof v !== "string") fail(`env.${k} must be a string`);
    }
    out.env = { ...(raw.env as Record<string, string>) };
  }
  if (raw.localOnly !== undefined) {
    if (typeof raw.localOnly !== "boolean") fail(`localOnly must be true or false`);
    out.localOnly = raw.localOnly as boolean;
  }
  if (raw.stack !== undefined) {
    const s = raw.stack;
    if (!isObject(s)) return fail(`stack must be { "up"?: [command], "services"?: [{ "name", "url" }] }`);
    for (const key of Object.keys(s)) if (!["up", "services", "$comment"].includes(key)) fail(`stack.${key} isn't a setting (known: up, services)`);
    const stack: GenesisPreviewStack = {};
    if (s.up !== undefined) {
      if (!Array.isArray(s.up) || !s.up.length || s.up.some((a) => typeof a !== "string" || !a)) fail(`stack.up must be a command as a list of arguments, such as ["supabase", "start"]`);
      stack.up = [...(s.up as string[])];
    }
    if (s.services !== undefined) {
      if (!Array.isArray(s.services)) fail(`stack.services must be a list of { "name", "url" }`);
      stack.services = (s.services as unknown[]).map((svc, i) => {
        if (!isObject(svc) || typeof svc.name !== "string" || !svc.name.trim() || typeof svc.url !== "string" || !/^https?:\/\/\S+$/.test(svc.url)) return fail(`stack.services[${i}] must be { "name": "<name>", "url": "http://…" }`);
        for (const key of Object.keys(svc)) if (key !== "name" && key !== "url") fail(`stack.services[${i}].${key} isn't a setting (known: name, url)`);
        return { name: svc.name, url: svc.url };
      });
    }
    out.stack = stack;
  }
  if (out.name !== undefined && out.branches && Object.hasOwn(out.branches, out.name)) fail(`name "${out.name}" is also a branch preview's label; pick another`);
  return out;
}

/** The install each package manager runs in a worktree: from the lockfile, never rewriting it. */
export function frozenInstall(pm: PreviewPackageManager): string[] {
  if (pm === "npm") return ["npm", "ci"];
  return [pm, "install", "--frozen-lockfile"];
}

/** `owner/name` from a GitHub remote URL (https or ssh), else undefined. */
export function githubFromRemote(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const m = /github\.com[:/]([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : undefined;
}

/** A package.json name as a host label: `@acme/web` → `web`, anything else made safe; `app` when nothing usable is left. */
export function labelFromPackageName(name: string | undefined): string {
  const bare = (name ?? "").replace(/^@[^/]+\//, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 63).replace(/-$/, "");
  return bare && isPreviewLabel(bare) ? bare : "app";
}

/** Fill in every default from the app's facts. Throws when the app gives nothing to run. */
export function resolvePreview(block: GenesisPreview | undefined, facts: PreviewFacts): ResolvedPreview {
  const b = block ?? {};
  const pm = facts.lockfile?.pm ?? "npm";
  if (!b.dev && !facts.hasDevScript) throw new Error(`preview: the app's package.json has no "dev" script; add one, or set genesis.config.json preview.dev to the command that starts its dev server`);
  const branches = b.branches ?? { main: "main" };
  const name = b.name ?? labelFromPackageName(facts.packageName);
  if (Object.hasOwn(branches, name)) throw new Error(`preview: the app's name "${name}" is also a branch preview's label; set preview.name`);
  const github = b.github ?? githubFromRemote(facts.remoteUrl);
  return {
    name,
    repoRoot: facts.repoRoot,
    dir: b.dir ?? facts.appDir,
    installDir: facts.lockfile?.dir ?? b.dir ?? facts.appDir,
    install: b.install ?? frozenInstall(pm),
    dev: b.dev ?? [pm, "run", "dev"],
    portEnv: b.portEnv ?? "PORT",
    portBase: b.portBase ?? 4100,
    portSpan: b.portSpan ?? 200,
    readyPath: b.readyPath ?? "/",
    readyTimeoutSeconds: b.readyTimeoutSeconds ?? 600,
    port: b.port ?? 3999,
    remote: b.remote ?? "origin",
    ...(github ? { github } : {}),
    worktreeDir: b.worktreeDir ?? ".worktrees",
    branches,
    env: b.env ?? {},
    localOnly: b.localOnly ?? true,
    stack: { ...(b.stack?.up ? { up: b.stack.up } : {}), services: b.stack?.services ?? [] },
    idleMinutes: b.idleMinutes ?? 45,
    pollMinutes: b.pollMinutes ?? 5,
  };
}

/** What a preview is: a pull request, a named branch, or a checkout `genesis dev` serves. */
export type PreviewKind = "pr" | "branch" | "local";

/** The router's host suffix (RFC 6761 §6.3: browsers and resolvers send `*.localhost` to this computer). */
export const HOST_SUFFIX = "localhost";

/** A preview's host: `pr-12.localhost`, `main.localhost`, `web.localhost`. */
export function hostFor(kind: PreviewKind, key: string): string {
  return kind === "pr" ? `pr-${key}.${HOST_SUFFIX}` : `${key}.${HOST_SUFFIX}`;
}

/**
 * The preview a Host header names, or undefined for the router's own pages (`localhost`,
 * `127.0.0.1`) and anything it doesn't serve. `locals` are the labels `genesis dev` registered.
 */
export function keyForHost(hostHeader: string | undefined, branches: Record<string, string>, locals: Iterable<string> = []): { kind: PreviewKind; key: string } | undefined {
  if (!hostHeader) return undefined;
  const host = hostHeader.toLowerCase().replace(/:\d+$/, "");
  const suffix = `.${HOST_SUFFIX}`;
  if (!host.endsWith(suffix)) return undefined;
  const label = host.slice(0, -suffix.length);
  const pr = /^pr-(\d{1,9})$/.exec(label);
  if (pr) return { kind: "pr", key: String(Number(pr[1])) };
  if (Object.hasOwn(branches, label)) return { kind: "branch", key: label };
  for (const local of locals) if (local === label) return { kind: "local", key: label };
  return undefined;
}

/**
 * Whether a Host header is one this router answers at all: `localhost`, `127.0.0.1`, `[::1]` or a
 * `*.localhost` name, on its own port. Anything else is a name rebound to this computer (DNS
 * rebinding) and is refused.
 */
export function routerHostAllowed(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false;
  const m = /^(.+):(\d+)$/.exec(hostHeader.toLowerCase());
  if (!m || Number(m[2]) !== port) return false;
  const name = m[1]!;
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]" || (name.endsWith(`.${HOST_SUFFIX}`) && /^[a-z0-9.-]+$/.test(name));
}

/** The prefix of a preview's worktree folder. Prune removes only folders with it. */
export const WORKTREE_PREFIX = "genesis-preview-";

/** `genesis-preview-pr-12`, `genesis-preview-main`. */
export function worktreeName(kind: Exclude<PreviewKind, "local">, key: string): string {
  return `${WORKTREE_PREFIX}${kind === "pr" ? `pr-${key}` : key}`;
}

/** The remote ref a preview fetches: a pull request's head, or a branch. */
export function refFor(kind: Exclude<PreviewKind, "local">, key: string, branches: Record<string, string>): string {
  return kind === "pr" ? `refs/pull/${key}/head` : `refs/heads/${branches[key]}`;
}

/** A stable per-preview secret (a session cookie's key, say), the same across restarts. */
export function secretFor(repoRoot: string, key: string): string {
  return createHash("sha256").update(`genesis-preview:${repoRoot}:${key}`).digest("hex");
}

/** A preview's ports in the order tried: the same first one each time, so its address stays put while it's free. */
export function portCandidates(key: string, base: number, span: number): number[] {
  const seed = /^\d+$/.test(key) ? Number(key) : [...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return Array.from({ length: span }, (_, i) => base + ((seed + i) % span));
}

/** What a preview keeps from the shell that started it: enough to find the tools. */
export const INHERITED_ENV = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "LANG", "TERM", "PNPM_HOME", "BUN_INSTALL", "COREPACK_HOME"] as const;

/** The shell's variables a preview keeps ({@link INHERITED_ENV}); an install runs with these alone. */
export function inheritedEnv(inherited: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of INHERITED_ENV) if (inherited[k]) env[k] = inherited[k]!;
  return env;
}

/** The hosts `localOnly` lets an env value name: this computer only. */
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h.endsWith(".localhost") || h === "::1" || /^127(?:\.\d{1,3}){3}$/.test(h);
}

/**
 * Ahead of the next URL in a list: `postgresql://localhost/db,postgresql://evil.com/db` is two URLs,
 * each read on its own, so the first one's path can't swallow the second.
 */
const NOT_NEXT_URL = String.raw`(?![a-z][a-z0-9+.-]*:\/\/)`;
/** The schemes read as libpq and MongoDB read them, a driver suffix included (`postgresql+psycopg`). */
const DB_SCHEME = String.raw`(?:postgres(?:ql)?(?:\+[a-z0-9_]+)?|mongodb(?:\+srv)?)`;

/**
 * The hosts in a URL's host list (`localhost:5432,evil.com:5432`), ports left out: decoded first,
 * then split on commas, as libpq does, so `%2Ftmp%2Cevil.com` is `/tmp` and `evil.com`. With
 * `sockets`, a host that is a path (a Unix socket, `/tmp`) is this computer and isn't listed.
 */
function hostList(raw: string, sockets: boolean): string[] {
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    // Left as written.
  }
  const out: string[] = [];
  for (const part of text.split(",")) {
    const h = part.trim();
    if (!h || (sockets && h.startsWith("/"))) continue;
    out.push(h.startsWith("[") ? h.replace(/\].*$/, "]") : h.replace(/:.*$/, ""));
  }
  return out;
}

/**
 * The hosts a Postgres (libpq) or MongoDB URL names, as those clients read it: the hosts are a
 * comma-separated list (`localhost:5432,evil.com:5432`), and libpq's `host=` and `hostaddr=` query
 * parameters override them. A host that is a path (a Unix socket, `host=/tmp`) is this computer and
 * isn't listed.
 *
 * - User info: libpq ends it at the first `@` and a URL parser at the last, so the hosts after both
 *   count (`u@evil.com,x@localhost` names `evil.com`). A second raw `@` reads as part of a host,
 *   which isn't local, so such a URL is refused: failing closed.
 * - A parameter's key counts once decoded (`hos%74=evil.com`, `%68ostaddr=…`), in any case.
 * - The authority ends where the next URL in a list starts (`…/db,postgresql://evil.com/db`), but the
 *   `host=` and `hostaddr=` scan reads the whole run to the next whitespace, so a parameter value
 *   holding a URL (`?application_name=ftp://x/&host=evil.com`) can't hide a later `host=`.
 */
function multiHosts(text: string): string[] {
  const out: string[] = [];
  const url = new RegExp(String.raw`(?<![a-z0-9])${DB_SCHEME}:\/\/((?:${NOT_NEXT_URL}[^\s/])*)`, "gi");
  for (const m of text.matchAll(url)) {
    const authority = m[1]!;
    const hostsAfter = (at: number) => hostList(authority.slice(at + 1).split(/[?#]/)[0]!, true);
    out.push(...hostsAfter(authority.indexOf("@")), ...hostsAfter(authority.lastIndexOf("@")));
    const run = text.slice(m.index! + m[0].length - authority.length).match(/^\S*/)![0];
    // Each parameter's key is decoded on its own, as libpq does, so `hos%74=` is `host=`.
    for (const param of run.split(/[?&]/).slice(1)) {
      const eq = param.indexOf("=");
      if (eq < 0) continue;
      let key = param.slice(0, eq);
      try {
        key = decodeURIComponent(key);
      } catch {
        // Left as written.
      }
      if (/^host(?:addr)?$/i.test(key)) out.push(...hostList(param.slice(eq + 1).split("#")[0]!, true));
    }
  }
  return out;
}

/**
 * Every other scheme's `scheme://` authority, its user info (to the last `@`) and ports left out,
 * each host in a comma-separated list (`mysql://localhost:3306,evil.com:3306/db`,
 * `redis+sentinel://localhost:26379,evil.com:26379`) read on its own.
 */
const AUTHORITY = new RegExp(String.raw`(?<![a-z0-9+.-])(?!${DB_SCHEME}:\/\/)[a-z][a-z0-9+.-]*:\/\/((?:${NOT_NEXT_URL}[^/\\\s?#])*)`, "gi");

/** A hostname a client could connect to: a name or an IPv6 literal, not `*` or `,https`. */
const HOSTNAME = /^(?:\[[0-9a-f:.]+\]|(?=.*[a-z0-9])[a-z0-9_.-]+)$/i;

/**
 * Every host an env value's URLs name (user info and port left out), read two ways so `localOnly`
 * sees each host either reading finds: as a URL parser reads it (`new URL`, which is what the dev
 * server's own client does with the value), and from the authority text itself, where user info
 * can't hold `/`, `\`, `?` or `#`. A value such as `https://abc.supabase.co?x=a@localhost` therefore
 * names `abc.supabase.co`, never `localhost` alone. Tabs and newlines are dropped first, as a URL
 * parser drops them, so `http://localhost<tab>.evil.com` names `localhost.evil.com`.
 *
 * The parser also reads a special scheme (http, https, ws, wss, ftp, file) with any run of `/` and
 * `\` after its colon, or none: `http:evil.com`, `http:\\evil.com`, `https:/evil.com` and
 * `file:\\evil.com\share` all name `evil.com`.
 *
 * Every host in a comma-separated host list counts (`mysql://localhost:3306,evil.com:3306/db`), and
 * each URL in a list ends where the next one starts. Only URLs are read: a libpq keyword string
 * (`host=evil.com dbname=x`) or a bare host name isn't.
 */
export function hostsIn(value: string): string[] {
  const text = value.replace(/[\t\n\r]/g, "");
  const out = new Set<string>();
  // Postgres and MongoDB URLs are read as their own clients read them (multiHosts).
  for (const m of text.matchAll(AUTHORITY)) for (const host of hostList(m[1]!.slice(m[1]!.lastIndexOf("@") + 1), false)) out.add(host);
  for (const host of multiHosts(text)) out.add(host);
  // The no-slash forms' authority text too, its host ended at punctuation that would end the URL
  // in a list, JSON or quotes (`http:evil.com,…`, `"http:evil.com"`), so the parser's reading of the
  // whole run can't hide it. `file:` counts with two separators and a host (`file:///path` names none).
  for (const m of text.matchAll(/\b(?:(?:https?|wss?|ftp):[/\\]*|file:[/\\]{2})(?:[^@/\\\s?#,;'"()<>|]*@)?(\[[^\]\s]+\]|[a-z0-9][^/\\:\s?#@,;'"()<>|]*)/gi)) out.add(m[1]!);
  for (const m of text.matchAll(/\b(?:[a-z][a-z0-9+.-]*:\/\/|(?:https?|wss?|ftp|file):)\S+/gi)) {
    let url: URL;
    try {
      url = new URL(m[0]);
    } catch {
      continue;
    }
    if (HOSTNAME.test(url.hostname)) out.add(url.hostname);
  }
  return [...out];
}

/**
 * The dev server's whole environment: the tools' variables from `inherited`, the port, and the
 * block's `env` with its placeholders filled. With `localOnly`, a value that names another
 * computer throws, naming the variable (never its value).
 */
export function previewEnv(
  config: Pick<ResolvedPreview, "env" | "localOnly" | "portEnv" | "port">,
  preview: { kind: PreviewKind; key: string; host: string; port: number; secret: string },
  inherited: Record<string, string | undefined>,
): Record<string, string> {
  const vars: Record<string, string> = {
    url: `http://${preview.host}:${config.port}`,
    host: preview.host,
    key: preview.key,
    port: String(preview.port),
    label: preview.kind === "pr" ? `PR #${preview.key}` : preview.kind === "local" ? `${preview.key} (local)` : preview.key,
    secret: preview.secret,
  };
  const env = inheritedEnv(inherited);
  for (const [k, v] of Object.entries(config.env)) {
    env[k] = v.replace(/\$\{(\w+)\}/g, (whole, n: string) => {
      if (!Object.hasOwn(vars, n)) throw new Error(`preview.env.${k}: unknown placeholder ${whole} (known: ${Object.keys(vars).map((x) => `\${${x}}`).join(", ")})`);
      return vars[n]!;
    });
  }
  env[config.portEnv] = String(preview.port);
  if (config.localOnly) {
    for (const k of Object.keys(config.env)) {
      const away = hostsIn(env[k]!).find((h) => !isLocalHost(h));
      if (away) throw new Error(`preview.localOnly: env ${k} points at ${away}; a preview talks only to this computer's stack (set "localOnly": false to allow it)`);
    }
  }
  return env;
}

/** The env as a log line, with anything that looks secret shown as <redacted>. */
export function redactEnv(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([k, v]) => `${k}=${/SECRET|KEY|TOKEN|PASSWORD|PASS\b/i.test(k) ? "<redacted>" : v}`)
    .join(" ");
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
