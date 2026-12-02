// genesis preview and genesis dev: the seams (config, host routing, worktree naming and prune's
// limits, the environment and localOnly, the router's checks), and the router proxying HTTP and a
// WebSocket upgrade for real.
import { createServer, request as httpRequest, type Server } from "node:http";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as net from "node:net";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkPreview, githubFromRemote, hostsIn, keyForHost, labelFromPackageName, portCandidates, previewEnv, resolvePreview, routerHostAllowed, worktreeName, type PreviewFacts } from "../src/preview/config.js";
import { controlRefusal, mayAutostart, startRouter, type RunningRouter } from "../src/preview/router.js";
import { runPreviewInit } from "../src/preview/command.js";
import { PreviewSupervisor, isPrunable, killRunningCommands, runAsync, runningCommandCount } from "../src/preview/supervisor.js";
import { removeTempDir } from "./temp.js";

const fail = (msg: string): never => {
  throw new Error(msg);
};

const facts = (over: Partial<PreviewFacts> = {}): PreviewFacts => ({
  repoRoot: "/repo",
  appDir: "apps/web",
  packageName: "@acme/web",
  hasDevScript: true,
  lockfile: { pm: "pnpm", dir: "" },
  remoteUrl: "git@github.com:acme/sample-app.git",
  ...over,
});

describe("the preview block", () => {
  it("accepts every setting", () => {
    const out = checkPreview(
      {
        $comment: "x",
        name: "web",
        dir: "./apps/web/",
        install: ["bun", "install"],
        dev: ["bun", "run", "dev"],
        portEnv: "PORT",
        portBase: 4100,
        portSpan: 200,
        readyPath: "/signin",
        readyTimeoutSeconds: 600,
        port: 3998,
        remote: "origin",
        github: "acme/sample-app",
        worktreeDir: ".worktrees",
        branches: { main: "main", staging: "staging/next" },
        env: { NEXTAUTH_URL: "${url}" },
        localOnly: true,
        stack: { up: ["supabase", "start"], services: [{ name: "db", url: "http://127.0.0.1:54321/health" }] },
        idleMinutes: 45,
        pollMinutes: 0,
      },
      fail,
    );
    expect(out.dir).toBe("apps/web");
    expect(out.worktreeDir).toBe(".worktrees");
    expect(out.stack?.services).toEqual([{ name: "db", url: "http://127.0.0.1:54321/health" }]);
  });

  it("fails a typo or a wrong value instead of ignoring it", () => {
    expect(() => checkPreview({ prot: 1 }, fail)).toThrow(/prot isn't a setting/);
    expect(() => checkPreview({ name: "pr-12" }, fail)).toThrow(/name must be a host label/);
    expect(() => checkPreview({ name: "Web" }, fail)).toThrow(/name must be a host label/);
    expect(() => checkPreview({ dev: "pnpm dev" }, fail)).toThrow(/dev must be a command as a list/);
    expect(() => checkPreview({ port: 80 }, fail)).toThrow(/port must be a whole number from 1024/);
    expect(() => checkPreview({ dir: "../other" }, fail)).toThrow(/dir must be a folder/);
    expect(() => checkPreview({ worktreeDir: "a/./b" }, fail)).toThrow(/worktreeDir must be a folder/);
    expect(() => checkPreview({ env: { A: 1 } }, fail)).toThrow(/env.A must be a string/);
    expect(() => checkPreview({ env: { "A-B": "x" } }, fail)).toThrow(/isn't an environment variable name/);
    expect(() => checkPreview({ branches: { "pr-1": "main" } }, fail)).toThrow(/host label/);
    expect(() => checkPreview({ stack: { services: [{ name: "db" }] } }, fail)).toThrow(/stack.services\[0\]/);
    expect(() => checkPreview({ name: "main", branches: { main: "main" } }, fail)).toThrow(/also a branch preview/);
    expect(() => checkPreview([], fail)).toThrow(/must be an object/);
  });
});

describe("defaults from the app", () => {
  it("needs no block", () => {
    expect(resolvePreview(undefined, facts())).toMatchObject({
      name: "web",
      dir: "apps/web",
      installDir: "",
      install: ["pnpm", "install", "--frozen-lockfile"],
      dev: ["pnpm", "run", "dev"],
      portEnv: "PORT",
      port: 3999,
      remote: "origin",
      github: "acme/sample-app",
      worktreeDir: ".worktrees",
      branches: { main: "main" },
      env: {},
      localOnly: true,
    });
  });

  it("installs from each package manager's lockfile without rewriting it", () => {
    expect(resolvePreview(undefined, facts({ lockfile: { pm: "bun", dir: "" } })).install).toEqual(["bun", "install", "--frozen-lockfile"]);
    expect(resolvePreview(undefined, facts({ lockfile: { pm: "npm", dir: "" } })).install).toEqual(["npm", "ci"]);
    expect(resolvePreview(undefined, facts({ lockfile: null })).dev).toEqual(["npm", "run", "dev"]);
  });

  it("says what to do when the app has no dev script", () => {
    expect(() => resolvePreview(undefined, facts({ hasDevScript: false }))).toThrow(/no "dev" script/);
    expect(resolvePreview({ dev: ["vite"] }, facts({ hasDevScript: false })).dev).toEqual(["vite"]);
  });

  it("reads names and repositories", () => {
    expect(labelFromPackageName("@acme/Sample_App")).toBe("sample-app");
    expect(labelFromPackageName(undefined)).toBe("app");
    expect(labelFromPackageName("pr-12")).toBe("app");
    expect(githubFromRemote("https://github.com/acme/sample-app.git")).toBe("acme/sample-app");
    expect(githubFromRemote("git@github.com:acme/sample.app")).toBe("acme/sample.app");
    expect(githubFromRemote("https://gitlab.com/acme/app.git")).toBeUndefined();
  });
});

describe("host routing", () => {
  const branches = { main: "main" };
  it("sends each host to its preview", () => {
    expect(keyForHost("pr-12.localhost:3999", branches)).toEqual({ kind: "pr", key: "12" });
    expect(keyForHost("PR-0012.LOCALHOST:3999", branches)).toEqual({ kind: "pr", key: "12" });
    expect(keyForHost("main.localhost:3999", branches)).toEqual({ kind: "branch", key: "main" });
    expect(keyForHost("web.localhost:3999", branches, ["web"])).toEqual({ kind: "local", key: "web" });
  });
  it("leaves the router's own host and unknown names alone", () => {
    expect(keyForHost("localhost:3999", branches)).toBeUndefined();
    expect(keyForHost("other.localhost:3999", branches)).toBeUndefined();
    expect(keyForHost("pr-12.example.com", branches)).toBeUndefined();
    expect(keyForHost("constructor.localhost:3999", branches)).toBeUndefined();
    expect(keyForHost(undefined, branches)).toBeUndefined();
  });
  it("answers only on loopback names and its own port", () => {
    expect(routerHostAllowed("localhost:3999", 3999)).toBe(true);
    expect(routerHostAllowed("127.0.0.1:3999", 3999)).toBe(true);
    expect(routerHostAllowed("[::1]:3999", 3999)).toBe(true);
    expect(routerHostAllowed("pr-1.localhost:3999", 3999)).toBe(true);
    expect(routerHostAllowed("pr-1.localhost:4000", 3999)).toBe(false);
    expect(routerHostAllowed("attacker.example:3999", 3999)).toBe(false);
    expect(routerHostAllowed("localhost", 3999)).toBe(false);
  });
  it("gives a preview the same port each time", () => {
    expect(portCandidates("12", 4100, 200)[0]).toBe(4112);
    expect(portCandidates("web", 4100, 200)).toEqual(portCandidates("web", 4100, 200));
    expect(new Set(portCandidates("web", 4100, 200)).size).toBe(200);
  });
});

describe("worktrees", () => {
  it("names them so prune can tell its own", () => {
    expect(worktreeName("pr", "12")).toBe("genesis-preview-pr-12");
    expect(worktreeName("branch", "main")).toBe("genesis-preview-main");
  });
  it("prunes only worktrees it made, in its own folder", () => {
    const home = "/repo/.worktrees";
    expect(isPrunable({ kind: "pr", createdByTool: true, worktree: "/repo/.worktrees/genesis-preview-pr-12" }, home)).toBe(true);
    expect(isPrunable({ kind: "pr", createdByTool: false, worktree: "/repo/.worktrees/genesis-preview-pr-12" }, home)).toBe(false);
    expect(isPrunable({ kind: "pr", createdByTool: true, worktree: "/repo/.worktrees/pr-12" }, home)).toBe(false);
    expect(isPrunable({ kind: "pr", createdByTool: true, worktree: "/repo/other/genesis-preview-pr-12" }, home)).toBe(false);
    expect(isPrunable({ kind: "pr", createdByTool: true, worktree: "/repo/.worktrees/x/genesis-preview-pr-12" }, home)).toBe(false);
    expect(isPrunable({ kind: "local", createdByTool: true, worktree: "/repo/.worktrees/genesis-preview-web" }, home)).toBe(false);
  });
});

describe("the dev server's environment", () => {
  const config = { env: { NEXTAUTH_URL: "${url}", NEXTAUTH_SECRET: "${secret}", SITE: "Sample (${label})", DB: "postgres://u:p@127.0.0.1:54322/db" }, localOnly: true, portEnv: "PORT", port: 3999 };
  const preview = { kind: "pr" as const, key: "12", host: "pr-12.localhost", port: 4112, secret: "s3" };

  it("is the block's env, the port and the tools' variables, and nothing else", () => {
    expect(previewEnv(config, preview, { PATH: "/bin", HOME: "/h", AWS_SECRET_ACCESS_KEY: "leak", NODE_OPTIONS: "--inspect" })).toEqual({
      PATH: "/bin",
      HOME: "/h",
      NEXTAUTH_URL: "http://pr-12.localhost:3999",
      NEXTAUTH_SECRET: "s3",
      SITE: "Sample (PR #12)",
      DB: "postgres://u:p@127.0.0.1:54322/db",
      PORT: "4112",
    });
  });

  it("fails an unknown placeholder", () => {
    expect(() => previewEnv({ ...config, env: { A: "${nope}" } }, preview, {})).toThrow(/unknown placeholder \$\{nope\}/);
    expect(() => previewEnv({ ...config, env: { A: "${constructor}" } }, preview, {})).toThrow(/unknown placeholder/);
  });

  it("with localOnly, refuses any host but this computer, naming the variable and not the value", () => {
    for (const value of ["https://abc.supabase.co", "postgres://user:pw@db.example.com:5432/x", "wss://api.example.com/socket"]) {
      const run = () => previewEnv({ ...config, env: { REMOTE: value } }, preview, {});
      expect(run).toThrow(/localOnly: env REMOTE points at/);
      expect(run).not.toThrow(/user:pw/);
    }
    for (const value of ["http://localhost:3041", "http://127.0.0.1:54321", "http://[::1]:5432", "http://api.localhost:3999"]) {
      expect(() => previewEnv({ ...config, env: { LOCAL: value } }, preview, {})).not.toThrow();
    }
    expect(() => previewEnv({ ...config, localOnly: false, env: { REMOTE: "https://abc.supabase.co" } }, preview, {})).not.toThrow();
    expect(hostsIn("a http://x.localhost:1/p and postgres://u:p@[::1]:5/d")).toEqual(["x.localhost", "[::1]"]);
  });
});

describe("the router's checks", () => {
  const token = "t".repeat(43);
  it("lets reads through and asks control requests for the token or its own page", () => {
    expect(controlRefusal("GET", {}, 3999, token)).toBeNull();
    expect(controlRefusal("POST", {}, 3999, token)).toMatch(/router's page or the genesis CLI/);
    expect(controlRefusal("POST", { authorization: `Bearer ${token}` }, 3999, token)).toBeNull();
    expect(controlRefusal("POST", { authorization: `Bearer ${"x".repeat(43)}` }, 3999, token)).toMatch(/token isn't/);
    expect(controlRefusal("POST", { origin: "http://localhost:3999" }, 3999, token)).toBeNull();
    expect(controlRefusal("POST", { origin: "http://pr-1.localhost:3999" }, 3999, token)).not.toBeNull();
    expect(controlRefusal("POST", { origin: "https://attacker.example" }, 3999, token)).not.toBeNull();
    expect(controlRefusal("POST", { authorization: `Bearer ${token}`, "sec-fetch-site": "cross-site" }, 3999, token)).toMatch(/Cross-site/);
  });
  it("starts a preview from its address only when another site didn't send the request", () => {
    expect(mayAutostart({})).toBe(true);
    expect(mayAutostart({ "sec-fetch-site": "none" })).toBe(true);
    expect(mayAutostart({ "sec-fetch-site": "same-site" })).toBe(true);
    expect(mayAutostart({ "sec-fetch-site": "cross-site" })).toBe(false);
  });
});

describe("the router", () => {
  let router: RunningRouter | undefined;
  let upstream: Server | undefined;
  let dir: string | undefined;
  const upgraded: Array<{ destroy(): void }> = [];
  afterEach(async () => {
    await router?.close();
    for (const s of upgraded.splice(0)) s.destroy();
    if (upstream) await new Promise((r) => upstream!.close(r));
    if (dir) removeTempDir(dir);
    router = upstream = dir = undefined;
  });

  /** A raw HTTP request, so the Host header is exactly what a browser would send. */
  function raw(port: number, request: string, until?: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, "127.0.0.1", () => socket.write(request));
      let data = "";
      const timer = setTimeout(() => {
        socket.destroy();
        resolve(data);
      }, 3000);
      socket.on("data", (d) => {
        data += d.toString();
        if (until && data.includes(until)) socket.end();
      });
      socket.on("close", () => {
        clearTimeout(timer);
        resolve(data);
      });
      socket.on("error", reject);
    });
  }

  async function freePortNumber(): Promise<number> {
    const s = net.createServer();
    await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
    const port = (s.address() as net.AddressInfo).port;
    await new Promise((r) => s.close(r));
    return port;
  }

  it("proxies a checkout's HTTP and WebSocket traffic by host, and refuses other hosts and unsigned control requests", async () => {
    upstream = createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/plain", "x-seen-host": req.headers.host ?? "" });
      res.end(`app ${req.url} ${req.headers["x-forwarded-host"]}`);
    });
    upstream.on("upgrade", (_req, socket, head: Buffer) => {
      upgraded.push(socket);
      socket.write("HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\n");
      // Bytes that came with the upgrade request arrive as head; later ones as data.
      if (head.length) socket.write(`echo:${head.toString()}`);
      socket.on("data", (d) => socket.write(`echo:${d.toString()}`));
    });
    await new Promise<void>((r) => upstream!.listen(0, "127.0.0.1", () => r()));
    const appPort = (upstream.address() as net.AddressInfo).port;
    const port = await freePortNumber();
    dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-"));
    const sup = new PreviewSupervisor(resolvePreview({ port, pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
    router = await startRouter({ supervisor: sup });
    sup.register({ key: "web", port: appPort, pid: process.pid, worktree: dir });

    const page = await raw(port, `GET /hello?x=1 HTTP/1.1\r\nHost: web.localhost:${port}\r\nConnection: close\r\n\r\n`);
    expect(page).toMatch(/^HTTP\/1.1 200/);
    expect(page).toContain(`app /hello?x=1 web.localhost:${port}`);
    expect(page.toLowerCase()).toContain(`x-seen-host: web.localhost:${port}`);

    const ws = await raw(port, `GET /_next/hmr HTTP/1.1\r\nHost: web.localhost:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\nhello`, "echo:hello");
    expect(ws).toMatch(/^HTTP\/1.1 101/);
    expect(ws).toContain("echo:hello");

    expect(await raw(port, `GET / HTTP/1.1\r\nHost: attacker.example:${port}\r\nConnection: close\r\n\r\n`)).toMatch(/^HTTP\/1.1 403/);
    expect(await raw(port, `GET / HTTP/1.1\r\nHost: nothing.localhost:${port}\r\nConnection: close\r\n\r\n`)).toMatch(/^HTTP\/1.1 404/);
    expect(await raw(port, `POST /api/prune HTTP/1.1\r\nHost: localhost:${port}\r\nOrigin: https://attacker.example\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)).toMatch(/^HTTP\/1.1 403/);

    const signed = await fetch(`http://127.0.0.1:${port}/api/list`, { headers: { authorization: `Bearer ${router.token}` } });
    expect(((await signed.json()) as Array<{ key: string; url: string }>).map((p) => [p.key, p.url])).toEqual([["web", `http://web.localhost:${port}`]]);
  });
});

describe("security fixes to 1.37.0's router", () => {
  const config = { env: {}, localOnly: true, portEnv: "PORT", port: 3999 };
  const preview = { kind: "pr" as const, key: "12", host: "pr-12.localhost", port: 4112, secret: "s" };

  it("localOnly reads the host a URL parser reads, so a query, fragment or backslash can't hide a remote host", () => {
    for (const value of ["https://abc.supabase.co?x=a@localhost", "https://abc.supabase.co#a@localhost", "https://abc.supabase.co\\@localhost", "http://a@b@localhost"]) {
      expect(() => previewEnv({ ...config, env: { REMOTE: value } }, preview, {}), value).toThrow(/localOnly: env REMOTE points at/);
    }
    expect(hostsIn("https://abc.supabase.co?x=a@localhost")).toContain("abc.supabase.co");
    expect(hostsIn("https://abc.supabase.co?x=a@localhost")).not.toContain("localhost");
    // Ordinary local values, user info included, still pass.
    for (const value of ["postgres://postgres:p%40ss@127.0.0.1:54322/postgres", "http://localhost:54321/rest/v1?apikey=x", "http://api.localhost:3999/#/a"]) {
      expect(() => previewEnv({ ...config, env: { LOCAL: value } }, preview, {}), value).not.toThrow();
    }
  });

  it("a request without Sec-Fetch-Site starts a preview only when its Origin and Referer are pages on this computer", () => {
    expect(mayAutostart({ referer: "https://attacker.example/page" })).toBe(false);
    expect(mayAutostart({ origin: "https://attacker.example" })).toBe(false);
    expect(mayAutostart({ origin: "null" })).toBe(false);
    expect(mayAutostart({ referer: "http://localhost:3999/" })).toBe(true);
    expect(mayAutostart({ referer: "http://pr-3.localhost:3999/x" })).toBe(true);
    expect(mayAutostart({ "sec-fetch-site": "cross-site", referer: "http://localhost:3999/" })).toBe(false);
  });

  it("a block's branches replace the default, as the docs say", () => {
    const c = resolvePreview({ branches: { staging: "staging/next" } }, facts());
    expect(c.branches).toEqual({ staging: "staging/next" });
    expect(keyForHost("main.localhost:3999", c.branches)).toBeUndefined();
    expect(keyForHost("main.localhost:3999", resolvePreview({ branches: { main: "main", staging: "staging/next" } }, facts()).branches)).toEqual({ kind: "branch", key: "main" });
  });

  it("preview init refuses --config instead of rewriting genesis.config.json", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-init-"));
    try {
      await expect(runPreviewInit({ dir, config: "ci.json", out: () => {}, err: () => {} })).rejects.toThrow(/doesn't take --config/);
      expect(existsSync(path.join(dir, "genesis.config.json"))).toBe(false);
    } finally {
      removeTempDir(dir);
    }
  });

  it("runs git and gh without blocking the event loop, and stops them at their time limit", async () => {
    let ticks = 0;
    const timer = setInterval(() => ticks++, 20);
    const started = Date.now();
    const r = await runAsync(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { timeoutMs: 300 });
    clearInterval(timer);
    expect(r.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(ticks).toBeGreaterThan(3);
    const ok = await runAsync(process.execPath, ["-e", "process.stdout.write('hi')"], { timeoutMs: 10_000 });
    expect(ok).toMatchObject({ status: 0, stdout: "hi", timedOut: false });
    const missing = await runAsync("genesis-no-such-command", [], { timeoutMs: 10_000 });
    expect(missing.status).toBeNull();
    expect(missing.error).toBeDefined();
  });

  it("a preview started while prune removes its worktree stays tracked", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-prune-"));
    try {
      const worktree = path.join(dir, ".worktrees", "genesis-preview-pr-5");
      writeFileSync(path.join(dir, "state.json"), JSON.stringify({ "5": { key: "5", kind: "pr", host: "pr-5.localhost", worktree, createdByTool: true, status: "stopped" } }));
      const sup = new PreviewSupervisor(resolvePreview({ pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      const pruned = sup.prune();
      // Started in the gap while prune awaits git: it must not lose its record to the prune.
      const started = sup.up("5").catch(() => {});
      expect(await pruned).toEqual([`5: removed ${worktree}`]);
      await started;
      const p = sup.get("5");
      expect(p).toBeDefined();
      // The build ran after the prune (and failed here, with no remote), on the record the state keeps.
      expect(p?.status).toBe("failed");
      expect((JSON.parse(readFileSync(path.join(dir, "state.json"), "utf8")) as Record<string, unknown>)["5"]).toBeDefined();
    } finally {
      removeTempDir(dir);
    }
  });

  it("two prunes at once take a key once, and a preview started between them stays tracked", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-prune2-"));
    try {
      const worktree = path.join(dir, ".worktrees", "genesis-preview-pr-6");
      writeFileSync(path.join(dir, "state.json"), JSON.stringify({ "6": { key: "6", kind: "pr", host: "pr-6.localhost", worktree, createdByTool: true, status: "stopped" } }));
      const sup = new PreviewSupervisor(resolvePreview({ pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      // The page and the CLI prune together: only the first removes 6.
      const first = sup.prune();
      const second = sup.prune();
      const during = sup.up("6").catch(() => {});
      expect(await first).toEqual([`6: removed ${worktree}`]);
      // Started after the first prune ended, while the second may still be running.
      const after = sup.up("6").catch(() => {});
      expect(await second).toEqual([]);
      await Promise.all([during, after]);
      expect(sup.get("6")).toBeDefined();
      expect((JSON.parse(readFileSync(path.join(dir, "state.json"), "utf8")) as Record<string, unknown>)["6"]).toBeDefined();
    } finally {
      removeTempDir(dir);
    }
  });

  describe("cross-site requests", () => {
    let router: RunningRouter | undefined;
    let dir: string | undefined;
    afterEach(async () => {
      await router?.close();
      if (dir) removeTempDir(dir);
      router = dir = undefined;
    });

    it("a pull request's address opened from another site writes nothing to state.json", async () => {
      const s = net.createServer();
      await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
      const port = (s.address() as net.AddressInfo).port;
      await new Promise((r) => s.close(r));
      dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-"));
      const sup = new PreviewSupervisor(resolvePreview({ port, pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      router = await startRouter({ supervisor: sup });
      const stateFile = path.join(dir, "state.json");
      const before = readFileSync(stateFile, "utf8");
      for (const headers of [{ "sec-fetch-site": "cross-site" }, { referer: "https://attacker.example/" }]) {
        const status = await new Promise<number>((resolve, reject) => {
          const req = httpRequest({ host: "127.0.0.1", port, path: "/", headers: { host: `pr-4242.localhost:${port}`, ...headers } }, (r) => {
            r.resume();
            resolve(r.statusCode ?? 0);
          });
          req.on("error", reject);
          req.end();
        });
        expect(status).toBe(409);
      }
      expect(sup.get("4242")).toBeUndefined();
      expect(readFileSync(stateFile, "utf8")).toBe(before);
    });
  });
});

describe("review fixes to 1.38.0's router", () => {
  const token = "t".repeat(43);

  it("refuses a control request a frame sends, even from the router's own origin", () => {
    for (const dest of ["iframe", "frame", "object", "embed"]) {
      expect(controlRefusal("POST", { origin: "http://localhost:3999", "sec-fetch-site": "same-origin", "sec-fetch-dest": dest }, 3999, token)).toMatch(/from a frame/);
    }
    expect(controlRefusal("POST", { origin: "http://localhost:3999", "sec-fetch-site": "same-origin", "sec-fetch-dest": "document" }, 3999, token)).toBeNull();
    expect(controlRefusal("POST", { origin: "http://localhost:3999", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty" }, 3999, token)).toBeNull();
    expect(controlRefusal("GET", { "sec-fetch-dest": "iframe" }, 3999, token)).toBeNull();
  });

  describe("framing", () => {
    let router: RunningRouter | undefined;
    let dir: string | undefined;
    afterEach(async () => {
      await router?.close();
      if (dir) removeTempDir(dir);
      router = dir = undefined;
    });

    function call(port: number, method: string, urlPath: string, headers: Record<string, string>, body = ""): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
      return new Promise((resolve, reject) => {
        const req = httpRequest({ host: "127.0.0.1", port, method, path: urlPath, headers: { host: `localhost:${port}`, "content-length": String(Buffer.byteLength(body)), ...headers } }, (r) => {
          let text = "";
          r.setEncoding("utf8").on("data", (d: string) => (text += d));
          r.on("end", () => resolve({ status: r.statusCode ?? 0, headers: r.headers, body: text }));
        });
        req.on("error", reject);
        req.end(body);
      });
    }

    it("no page may frame the router's pages, and a framed form's Start is refused", async () => {
      const s = net.createServer();
      await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
      const port = (s.address() as net.AddressInfo).port;
      await new Promise((r) => s.close(r));
      dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-"));
      const sup = new PreviewSupervisor(resolvePreview({ port, pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      router = await startRouter({ supervisor: sup });

      const index = await call(port, "GET", "/", {});
      expect(index.status).toBe(200);
      expect(index.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(index.headers["x-frame-options"]).toBe("DENY");

      // The previews page's own Start form, posted from inside a frame.
      const framed = await call(port, "POST", "/api/up", { origin: `http://localhost:${port}`, "sec-fetch-site": "same-origin", "sec-fetch-dest": "iframe", "content-type": "application/x-www-form-urlencoded" }, "key=77");
      expect(framed.status).toBe(403);
      expect(framed.headers["x-frame-options"]).toBe("DENY");
      expect((JSON.parse(framed.body) as { error: string }).error).toMatch(/from a frame/);
      expect(sup.get("77")).toBeUndefined();
    });
  });

  it("a git that outlives its time limit settles once the command exits, though a process it started holds its output open", async () => {
    // A command that starts a child sharing its stdout and stderr (as git starts git-remote-https),
    // where the child ignores SIGTERM: the command exits at the time limit, its child doesn't.
    // The limit leaves time for both to start (a node process takes most of a second on a busy machine).
    const child = "process.on('SIGTERM', () => {}); setTimeout(() => {}, 15000)";
    const script = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'inherit' }); setTimeout(() => {}, 60000)`;
    const started = Date.now();
    const r = await runAsync(process.execPath, ["-e", script], { timeoutMs: 3000 });
    expect(r).toMatchObject({ timedOut: true, signal: "SIGTERM" });
    // Before: it waited for the child to let go of the output, 15 seconds.
    expect(Date.now() - started).toBeLessThan(7000);
  }, 20_000);

  it("a command that exited but left a process holding its output settles at the time limit", async () => {
    const child = "setTimeout(() => {}, 15000)";
    const script = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'inherit' }).unref(); process.stdout.write('started')`;
    const started = Date.now();
    const r = await runAsync(process.execPath, ["-e", script], { timeoutMs: 3000 });
    expect(r).toMatchObject({ status: 0, timedOut: true, stdout: "started" });
    expect(Date.now() - started).toBeLessThan(7000);
  }, 20_000);

  it("closing the router stops a git or gh in progress (out of reach of Ctrl+C in its own group) and the build's next step", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-stop-"));
    try {
      const sup = new PreviewSupervisor(resolvePreview({ pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      const started = Date.now();
      const fetching = runAsync(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { timeoutMs: 60_000 });
      await new Promise((r) => setTimeout(r, 200));
      sup.stopAll("the router stopped");
      const r = await fetching;
      expect(r).toMatchObject({ timedOut: false, signal: "SIGTERM" });
      expect(Date.now() - started).toBeLessThan(10_000);
      await expect(sup.up("5")).rejects.toThrow(/stopped before fetching .*: the router stopped/);
    } finally {
      removeTempDir(dir);
    }
  }, 20_000);

  it("localOnly reads a special scheme's URL however many slashes, of either kind, follow it", () => {
    const config = { env: {}, localOnly: true, portEnv: "PORT", port: 3999 };
    const preview = { kind: "pr" as const, key: "12", host: "pr-12.localhost", port: 4112, secret: "s" };
    for (const value of ["http:\\\\evil.com", "http:evil.com", "https:/evil.com", "WS:evil.com", "http:/\\evil.com", "http://localhost\t.evil.com", "file:\\\\evil.com\\share", "file:/\\evil.com/x", "(file:\\\\evil.com)",
      // Inside a list, JSON or quotes the URL ends at the punctuation, as a client splitting the value reads it.
      "http:evil.com,http:localhost:3000", '{"api":"http:evil.com"}', "'http:evil.com'", "(http:evil.com)", "http:evil.com;", "<http:evil.com>", "http:evil.com|x"]) {
      expect(() => previewEnv({ ...config, env: { REMOTE: value } }, preview, {}), value).toThrow(/localOnly: env REMOTE points at (?:localhost\.)?evil\.com/);
    }
    expect(hostsIn("http:\\\\evil.com")).toContain("evil.com");
    expect(hostsIn("http:evil.com")).toContain("evil.com");
    expect(hostsIn("https:/evil.com")).toContain("evil.com");
    // Values that name no host a client could reach stay allowed.
    for (const value of ["http:localhost:3000", "https:/127.0.0.1:54321/x", "postgres://u:p@127.0.0.1:54322/db", "Sample (PR #12): http://pr-12.localhost:3999", "vite:*,http:*", "http:,https:", "img-src 'self' https:;", "file:///Users/me/app"]) {
      expect(() => previewEnv({ ...config, env: { LOCAL: value } }, preview, {}), value).not.toThrow();
    }
  });

  it("localOnly reads a Postgres or MongoDB URL as its client does: every host in the list, libpq's host= and hostaddr=, user info to the first and last @", () => {
    const config = { env: {}, localOnly: true, portEnv: "PORT", port: 3999 };
    const preview = { kind: "pr" as const, key: "12", host: "pr-12.localhost", port: 4112, secret: "s" };
    for (const value of [
      "postgresql://localhost:5432,evil.com:5432/db",
      "mongodb://localhost:27017,evil.com:27017/db",
      "postgresql://localhost/db?host=evil.com",
      "postgresql://localhost/db?sslmode=disable&hostaddr=evil.com",
      "postgresql://localhost?@evil.com/db",
    ]) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).toThrow(/localOnly: env DB points at evil\.com/);
    }
    // A local host list, and a Unix socket, stay allowed.
    for (const value of ["postgresql://localhost,127.0.0.1/db", "postgresql://[::1]:5432,localhost:5433/db", "postgresql:///db?host=/tmp", "postgres://u:p%40x@localhost/db"]) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).not.toThrow();
    }
  });

  it("a helper that ignores SIGTERM gets SIGKILL after its command's time limit", async () => {
    const child = "process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000)";
    const script = `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: ['ignore', 'ignore', 'inherit'] }); process.stdout.write(String(c.pid)); setTimeout(() => {}, 60000)`;
    const r = await runAsync(process.execPath, ["-e", script], { timeoutMs: 3000 });
    expect(r.timedOut).toBe(true);
    const helper = Number(r.stdout);
    expect(helper).toBeGreaterThan(0);
    const alive = (): boolean => {
      try {
        process.kill(helper, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(alive()).toBe(true);
    const deadline = Date.now() + 9000;
    while (alive() && Date.now() < deadline) await new Promise((res) => setTimeout(res, 200));
    expect(alive()).toBe(false);
  }, 20_000);
});

describe("review fixes to 1.38.1's router", () => {
  const config = { env: {}, localOnly: true, portEnv: "PORT", port: 3999 };
  const preview = { kind: "pr" as const, key: "12", host: "pr-12.localhost", port: 4112, secret: "s" };
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const gone = async (pid: number, ms: number): Promise<boolean> => {
    const deadline = Date.now() + ms;
    while (alive(pid) && Date.now() < deadline) await new Promise((res) => setTimeout(res, 200));
    return !alive(pid);
  };
  const killQuietly = (pid: number): void => {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  };

  it("localOnly reads each URL in a list on its own, and every host of a host list, whatever the scheme", () => {
    for (const value of [
      // 1.38.0 refused these; the first database URL's path swallowed the next URL.
      "postgresql://localhost/db,postgresql://evil.com/db",
      "mongodb://localhost/db;mongodb://evil.com/db",
      "postgresql://localhost/db?x=1,mongodb://evil.com/db",
      // libpq decodes a host, then splits it on commas.
      "postgresql://%2Ftmp%2Cevil.com/db",
      "postgresql:///db?host=%2Ftmp%2Cevil.com",
      // A driver suffix, and other schemes' host lists.
      "postgresql+psycopg://localhost:5432,evil.com:5432/db",
      "postgresql+psycopg://localhost/db?host=evil.com",
      "mysql://localhost:3306,evil.com:3306/db",
      "redis+sentinel://localhost:26379,evil.com:26379",
      "http://localhost:3000,http://evil.com",
    ]) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).toThrow(/localOnly: env DB points at evil\.com/);
    }
    for (const value of [
      "postgresql://%2Ftmp/db",
      "postgresql:///db?host=%2Ftmp",
      "postgresql://localhost/db,postgresql://127.0.0.1/db",
      "postgresql+psycopg://localhost:5432,127.0.0.1:5433/db",
      "mysql://localhost:3306,127.0.0.1:3307/db",
      "redis+sentinel://localhost:26379,[::1]:26380",
      "http://localhost:3000,http://127.0.0.1:3000",
    ]) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).not.toThrow();
    }
  });

  it("localOnly reads every host= after a parameter value holding a URL, and user info to the first @ as libpq does", () => {
    for (const [value, host] of [
      // A URL in a parameter value doesn't end the query: the later host= still counts.
      ["postgresql://localhost/db?application_name=ftp://localhost/&host=evil.com", "evil\\.com"],
      ["postgresql://localhost/db?options=a://localhost/&hostaddr=1.2.3.4", "1\\.2\\.3\\.4"],
      ["postgresql://localhost/db?options=a://localhost/&HOST=evil.com", "evil\\.com"],
      // libpq ends user info at the first @; a URL parser at the last.
      ["postgresql://u@evil.com,x@localhost/db", "evil\\.com"],
      ["mongodb+srv://u@evil.com,x@localhost/db", "evil\\.com"],
      ["postgresql://u@evil.com@localhost/db", "evil\\.com"],
      // A percent-encoded key is decoded, as libpq and node-postgres do.
      ["postgresql://localhost/db?hos%74=evil.com", "evil\\.com"],
      ["postgresql://localhost/db?%68ost=evil.com", "evil\\.com"],
      ["postgresql://localhost/db?ho%73t=evil.com", "evil\\.com"],
      ["postgresql://localhost/db?HoS%74=evil.com", "evil\\.com"],
      ["postgresql://localhost/db?sslmode=disable&%68ostaddr=1.2.3.4", "1\\.2\\.3\\.4"],
      ["postgresql://localhost/db?hostaddr%3D=x&%68%6F%73%74=%2Ftmp%2Cevil.com", "evil\\.com"],
    ] as const) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).toThrow(new RegExp(`localOnly: env DB points at ${host}`));
    }
    for (const value of ["postgresql://u:p@localhost/db?application_name=ftp://localhost/&host=127.0.0.1", "postgresql://u:p%40x@localhost/db", "postgresql://localhost/db?%68ost=%2Ftmp", "postgresql://localhost/db?hos%74=127.0.0.1&bad=%E0%A4%A"]) {
      expect(() => previewEnv({ ...config, env: { DB: value } }, preview, {}), value).not.toThrow();
    }
  });

  it("localOnly reads URLs only: a libpq keyword string or a bare host isn't read (documented)", () => {
    expect(hostsIn("host=evil.com dbname=app")).toEqual([]);
    expect(hostsIn("evil.com")).toEqual([]);
  });

  it("a timed-out command stays registered until its group is gone, so the router closing in its 5 s grace still kills it", async () => {
    const before = runningCommandCount();
    // The command exits on SIGTERM; its helper ignores it and holds no output.
    const child = "process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000)";
    const script = `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore' }); process.stdout.write(String(c.pid)); setTimeout(() => {}, 60000)`;
    const r = await runAsync(process.execPath, ["-e", script], { timeoutMs: 3000 });
    const helper = Number(r.stdout);
    try {
      expect(r.timedOut).toBe(true);
      expect(helper).toBeGreaterThan(0);
      expect(alive(helper)).toBe(true);
      // Settled, but still reachable by the router's shutdown.
      expect(runningCommandCount()).toBe(before + 1);
      killRunningCommands();
      expect(await gone(helper, 9000)).toBe(true);
      expect(runningCommandCount()).toBe(before);
    } finally {
      if (helper > 0) killQuietly(helper);
    }
  }, 25_000);

  it("a process that closes during a timed-out command's grace stays up until its helper has had SIGKILL", async () => {
    // A separate node process runs the command, lets it time out, then closes as the router does
    // (killRunningCommands) and returns: its event loop must stay up for the SIGKILL.
    const pkg = fileURLToPath(new URL("..", import.meta.url));
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-grace-"));
    let helper = 0;
    try {
      const supervisor = pathToFileURL(path.join(pkg, "src/preview/supervisor.ts")).href;
      const child = "process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000)";
      const inner = `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore' }); process.stdout.write(String(c.pid)); setTimeout(() => {}, 60000)`;
      const file = path.join(dir, "close.mts");
      writeFileSync(
        file,
        `import { runAsync, killRunningCommands } from ${JSON.stringify(supervisor)};\n` +
          `const r = await runAsync(process.execPath, ["-e", ${JSON.stringify(inner)}], { timeoutMs: 3000 });\n` +
          `process.stdout.write(r.stdout);\n` +
          `killRunningCommands();\n`,
      );
      const proc = spawn(process.execPath, ["--import", "tsx", file], { cwd: pkg, stdio: ["ignore", "pipe", "inherit"] });
      let out = "";
      proc.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
      await new Promise((res) => proc.once("exit", res));
      helper = Number(out);
      expect(helper).toBeGreaterThan(0);
      // Before: the process exited at once with the SIGKILL check unreferenced, and the helper lived on.
      expect(await gone(helper, 2000)).toBe(true);
    } finally {
      if (helper > 0) killQuietly(helper);
      removeTempDir(dir);
    }
  }, 30_000);

  it("the router closing mid-fetch saves the build as stopped, and git never prompts for credentials", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "genesis-preview-stopped-"));
    const bin = path.join(dir, "bin");
    const seen = path.join(dir, "prompt.txt");
    const savedPath = process.env.PATH;
    try {
      // A git that records GIT_TERMINAL_PROMPT, then hangs like a fetch waiting on the network.
      mkdirSync(bin);
      writeFileSync(path.join(bin, "git"), `#!/bin/sh\nprintf '%s' "$GIT_TERMINAL_PROMPT" > ${JSON.stringify(seen)}\nexec sleep 30\n`);
      chmodSync(path.join(bin, "git"), 0o755);
      process.env.PATH = `${bin}${path.delimiter}${savedPath ?? ""}`;
      const sup = new PreviewSupervisor(resolvePreview({ pollMinutes: 0, idleMinutes: 0 }, facts({ repoRoot: dir })), dir, {});
      const building = sup.up("5");
      const deadline = Date.now() + 5000;
      while (!existsSync(seen) && Date.now() < deadline) await new Promise((res) => setTimeout(res, 50));
      sup.stopAll("the router stopped");
      await expect(building).rejects.toThrow();
      expect(sup.get("5")).toMatchObject({ status: "stopped", stage: "the router stopped" });
      expect(sup.get("5")?.error).toBeUndefined();
      expect(readFileSync(seen, "utf8")).toBe("0");
    } finally {
      process.env.PATH = savedPath;
      removeTempDir(dir);
    }
  }, 20_000);
});
