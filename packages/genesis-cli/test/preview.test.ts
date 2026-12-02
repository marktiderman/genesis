// genesis preview and genesis dev: the seams (config, host routing, worktree naming and prune's
// limits, the environment and localOnly, the router's checks), and the router proxying HTTP and a
// WebSocket upgrade for real.
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import * as net from "node:net";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkPreview, githubFromRemote, hostsIn, keyForHost, labelFromPackageName, portCandidates, previewEnv, resolvePreview, routerHostAllowed, worktreeName, type PreviewFacts } from "../src/preview/config.js";
import { controlRefusal, mayAutostart, startRouter, type RunningRouter } from "../src/preview/router.js";
import { PreviewSupervisor, isPrunable } from "../src/preview/supervisor.js";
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
