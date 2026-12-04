/**
 * The preview router: one `node:http` server on this computer's loopback addresses that sends
 * `pr-<n>.localhost:<port>` to that pull request's dev server, `<branch>.localhost` to a branch
 * preview, and `<app>.localhost` to `genesis dev`'s checkout. `localhost:<port>` is its own page:
 * what runs, the local stack's health, and buttons to start, refresh and stop.
 *
 * It proxies HTTP and WebSockets (a dev server's hot reload); a WebSocket is replayed to the dev
 * server and then piped as raw bytes, so no WebSocket library is needed.
 *
 * Security, as the setup wizard's server (wizard/security.ts):
 * - It listens on 127.0.0.1 and ::1 only.
 * - Every request's Host must be `localhost`, `127.0.0.1`, `[::1]` or a `*.localhost` name on its
 *   port, so a site that rebinds its own name to this computer is refused.
 * - A control request (anything but GET to its API) needs this run's token (the CLI reads it from
 *   the state folder, mode 0600) or the router page's own Origin; `Sec-Fetch-Site: cross-site` is
 *   refused, and so is one a frame sends. No CORS headers are sent.
 * - No page may frame the router's own pages (`frame-ancestors 'none'`, `X-Frame-Options: DENY`),
 *   so a page elsewhere can't frame the previews page and have its Start or Stop clicked. An
 *   editor's iframe-based browser (VS Code's Simple Browser) can't show them either; use a browser.
 * - Opening a preview's address starts it only from a request another site didn't send, so a page
 *   elsewhere can't make this computer build and run a pull request's code by linking to it.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import * as net from "node:net";
import * as path from "node:path";
import type { Duplex } from "node:stream";
import { keyForHost, routerHostAllowed } from "./config.js";
import { pidAlive, type PreviewRecord, type PreviewSupervisor } from "./supervisor.js";

/** What the router leaves in the state folder while it runs: how the CLI finds and talks to it. */
export interface RouterHandle {
  port: number;
  pid: number;
  token: string;
}

export function routerFile(stateDir: string): string {
  return path.join(stateDir, "router.json");
}

/** The running router's handle, or null when none is running. */
export function readRouterHandle(stateDir: string): RouterHandle | null {
  const file = routerFile(stateDir);
  if (!existsSync(file)) return null;
  try {
    const handle = JSON.parse(readFileSync(file, "utf8")) as RouterHandle;
    return pidAlive(handle.pid) ? handle : null;
  } catch {
    return null;
  }
}

/** The origins whose pages may send control requests: the router's own page. */
export function routerOrigins(port: number): string[] {
  return [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`];
}

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Why a control request is refused, or null when it may go ahead. */
export function controlRefusal(method: string, headers: IncomingHttpHeaders, port: number, token: string): string | null {
  if (method === "GET" || method === "HEAD") return null;
  if (one(headers["sec-fetch-site"]) === "cross-site") return "Cross-site requests are refused.";
  // The router's page posts its forms as a document and the CLI sends no Sec-Fetch-Dest; its pages
  // are never framed or embedded, so a form posted from a frame, object or embed comes from a page
  // that framed one anyway, in a browser that ignored frame-ancestors.
  const dest = one(headers["sec-fetch-dest"]);
  if (dest !== undefined && dest !== "document" && dest !== "empty") return "Requests from a frame are refused.";
  const auth = one(headers.authorization);
  const m = auth ? /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(auth) : null;
  if (m) {
    const given = Buffer.from(m[1]!);
    const expected = Buffer.from(token);
    return given.length === expected.length && timingSafeEqual(given, expected) ? null : "The token isn't this router's.";
  }
  const origin = one(headers.origin)?.toLowerCase();
  if (origin && routerOrigins(port).includes(origin)) return null;
  return "Send control requests from the router's page or the genesis CLI.";
}

/** Whether an Origin or Referer names a page on this computer (`localhost`, a loopback address or `*.localhost`). */
function localPage(value: string | undefined): boolean {
  if (value === undefined) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

/**
 * Whether opening a preview's address may start it: never when another site sent the request.
 * A browser says so with `Sec-Fetch-Site`; a request without it (curl, or a browser too old to send
 * it) starts a preview only when neither its Origin nor its Referer names a page elsewhere.
 */
export function mayAutostart(headers: IncomingHttpHeaders): boolean {
  const site = one(headers["sec-fetch-site"]);
  if (site !== undefined) return site === "none" || site === "same-origin" || site === "same-site";
  return localPage(one(headers.origin)) && localPage(one(headers.referer));
}

const esc = (s: unknown = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// The CLI's own page, outside any app's design system: CSS system colours, so it follows the
// browser's light or dark theme with no colour of its own. A status reads from its word and weight.
const STYLE = `:root{color-scheme:light dark}body{font:14px/1.45 system-ui,sans-serif;margin:24px;background:Canvas;color:CanvasText}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid GrayText;padding:6px 8px;text-align:left;vertical-align:top}
code,pre{font:12px ui-monospace,monospace}pre{border:1px solid GrayText;padding:12px;overflow:auto;max-height:60vh}
.ready,.failed{font-weight:600}.failed{text-decoration:underline wavy}.stopped{color:GrayText}button{cursor:pointer}form{display:inline}`;

function send(res: ServerResponse, status: number, type: string, body: string, extra: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", ...extra });
  res.end(body);
}

function page(res: ServerResponse, title: string, body: string, refresh?: number, status = 200): void {
  const head = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ""}<style>${STYLE}</style></head><body>`;
  send(res, status, "text/html; charset=utf-8", `${head}${body}</body></html>`, { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  send(res, status, "application/json; charset=utf-8", JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit = 64 * 1024): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error("the request body is too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export interface RouterOptions {
  supervisor: PreviewSupervisor;
  /** How this CLI is run, for the commands the page shows (`genesis`, `npx @marktiderman/genesis-cli`). */
  command?: string;
  log?: (line: string) => void;
}

export interface RunningRouter {
  port: number;
  token: string;
  closed: Promise<void>;
  close(): Promise<void>;
}

/** Start the router on the config's port. Throws when the port is taken. */
export async function startRouter(options: RouterOptions): Promise<RunningRouter> {
  const sup = options.supervisor;
  const cfg = sup.config;
  const log = options.log ?? (() => {});
  const cli = options.command ?? "genesis";
  const token = randomBytes(32).toString("base64url");
  sup.reconcile();

  async function stackHtml(): Promise<string> {
    const rows = await Promise.all(
      cfg.stack.services.map(async (s) => {
        let state = "DOWN";
        try {
          const r = await fetch(s.url, { signal: AbortSignal.timeout(1500) });
          await r.body?.cancel();
          state = String(r.status);
        } catch {
          // Down.
        }
        return `<span class="${state === "DOWN" ? "failed" : "ready"}">${esc(s.name)} ${esc(state)}</span>`;
      }),
    );
    return `<p>Local stack: ${rows.join(" · ") || "none declared (preview.stack.services)"}${cfg.stack.up ? ` · <code>${esc(cfg.stack.up.join(" "))}</code> starts it (genesis dev runs it)` : ""}</p>`;
  }

  async function indexPage(res: ServerResponse): Promise<void> {
    const rows = sup
      .all()
      .map((p) => {
        const url = sup.urlFor(p);
        const behind = p.remoteSha && p.sha && p.remoteSha !== p.sha ? ` <b>(the remote has ${esc(p.remoteSha.slice(0, 8))}: Refresh)</b>` : "";
        const actions = p.kind === "local" ? `<small>genesis dev runs it; stop it there</small>` : `<form method="post" action="/api/refresh/${esc(p.key)}"><button>Refresh</button></form> <form method="post" action="/api/stop/${esc(p.key)}"><button>Stop</button></form>`;
        return `<tr><td>${p.kind === "pr" ? `#${esc(p.key)}` : esc(p.key)}</td><td>${esc(p.title)}</td><td><code>${esc(p.branch)}</code></td>
<td><code>${esc(p.sha?.slice(0, 10))}</code>${behind}</td><td class="${esc(p.status)}">${esc(p.status)}<br><small>${esc(p.error ?? p.stage)}</small></td>
<td><a href="${esc(url)}">${esc(url)}</a><br><small>:${esc(p.port ?? "-")} pid ${esc(p.pid ?? "-")}</small></td><td>${actions} <a href="/logs/${esc(p.key)}">log</a></td></tr>`;
      })
      .join("");
    const branches = Object.keys(cfg.branches);
    page(
      res,
      "Local previews",
      `<h1>Local previews</h1>${await stackHtml()}
<form method="post" action="/api/up"><input name="key" placeholder="PR number${branches.length ? ` or ${esc(branches.join("/"))}` : ""}" size="24" aria-label="Pull request number or branch preview"> <button>Start</button></form>
<form method="post" action="/api/prune"><button>Remove stopped previews' worktrees</button></form>
<table><tr><th>Preview</th><th>Title</th><th>Branch</th><th>Head</th><th>Status</th><th>Address</th><th></th></tr>${rows || `<tr><td colspan="7">None yet. Open http://pr-&lt;number&gt;.localhost:${cfg.port}, or run <code>${esc(cli)} dev</code> in a checkout.</td></tr>`}</table>
<p><small>Idle previews stop after ${cfg.idleMinutes || "no"} minutes. The app is <code>${esc(cfg.dir || ".")}</code> in <code>${esc(cfg.repoRoot)}</code>. <code>${esc(cli)} preview list | up &lt;n&gt; | refresh &lt;n&gt; | stop &lt;n&gt; | prune</code></small></p>`,
      10,
    );
  }

  function buildingPage(res: ServerResponse, p: PreviewRecord, started: boolean): void {
    const failed = p.status === "failed";
    const waiting = started && !failed;
    page(
      res,
      `${failed ? "Failed" : "Building"} ${p.host}`,
      `<h1>${failed ? "The preview failed" : waiting ? "Building the preview…" : "This preview isn't running"} <code>${esc(p.host)}</code></h1>
<p>${esc(p.title)} · <code>${esc(p.branch)}</code> · <code>${esc(p.sha?.slice(0, 10))}</code></p>
<p class="${esc(p.status)}"><b>${esc(p.status)}</b>: ${esc(p.error ?? p.stage ?? "")}</p>
${waiting ? "<p>This page reloads every 2 seconds and opens the app when it's ready.</p>" : `<p>Start or retry it from <a href="http://localhost:${cfg.port}/">the previews page</a>, or run <code>${esc(cli)} preview ${failed ? "refresh" : "up"} ${esc(p.key)}</code>.</p>`}
<pre>${esc(sup.tail(p.key, 30))}</pre>`,
      waiting ? 2 : undefined,
      waiting || failed ? 200 : 409,
    );
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const refusal = controlRefusal(req.method ?? "GET", req.headers, cfg.port, token);
    if (refusal) return json(res, 403, { ok: false, error: refusal });
    const [, , action, rawKey] = url.pathname.split("/");
    let key = rawKey ? decodeURIComponent(rawKey) : "";
    const html = (req.headers.accept ?? "").includes("text/html");
    const back = (): void => {
      if (!html) return json(res, 200, { ok: true });
      res.writeHead(303, { location: `http://localhost:${cfg.port}/` });
      res.end();
    };
    try {
      if (action === "list" && req.method === "GET") return json(res, 200, sup.all().map((p) => ({ ...p, url: sup.urlFor(p) })));
      if (req.method !== "POST") return json(res, 405, { ok: false, error: "POST it" });
      const body = await readBody(req);
      if (!key && body && action !== "register") {
        const type = req.headers["content-type"] ?? "";
        key = type.includes("json") ? String((JSON.parse(body) as { key?: unknown }).key ?? "") : String(new URLSearchParams(body).get("key") ?? "");
        key = key.trim().replace(/^#/, "");
      }
      switch (action) {
        case "up":
        case "refresh":
          sup.ensure(key);
          sup.up(key, { refresh: action === "refresh" }).catch(() => {});
          return back();
        case "stop":
          sup.stop(key);
          return back();
        case "prune": {
          const done = await sup.prune();
          return html ? back() : json(res, 200, { ok: true, pruned: done });
        }
        case "register": {
          const record = sup.register(JSON.parse(body) as Parameters<PreviewSupervisor["register"]>[0]);
          return json(res, 200, { ok: true, url: sup.urlFor(record) });
        }
      }
      return json(res, 404, { ok: false, error: `unknown action ${action}` });
    } catch (err) {
      return json(res, 400, { ok: false, error: (err as Error).message });
    }
  }

  function target(req: IncomingMessage): { preview: PreviewRecord; started: boolean } | "own" | null {
    const found = keyForHost(req.headers.host, cfg.branches, sup.locals());
    if (!found) {
      const name = (req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
      return name === "localhost" || name === "127.0.0.1" || name === "[::1]" ? "own" : null;
    }
    const allowed = mayAutostart(req.headers);
    const existing = sup.get(found.key);
    // A request that may not start a preview writes nothing: its page is drawn from a record that
    // isn't saved, so another site can't fill state.json by linking to pr-<n> after pr-<n>.
    if (!existing && !allowed) return { preview: sup.draft(found.key), started: false };
    const preview = found.kind === "local" ? existing! : sup.ensure(found.key);
    preview.lastRequest = Date.now();
    let started = preview.status !== "stopped";
    if (preview.kind !== "local" && preview.status !== "failed" && (preview.status !== "ready" || !pidAlive(preview.pid)) && allowed) {
      sup.up(preview.key).catch(() => {});
      started = true;
    }
    return { preview, started };
  }

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!routerHostAllowed(req.headers.host, cfg.port)) return send(res, 403, "text/plain; charset=utf-8", "This router answers only at localhost and *.localhost on its own port.\n");
    const url = new URL(req.url ?? "/", `http://localhost:${cfg.port}`);
    const t = target(req);
    if (!t) return send(res, 404, "text/plain; charset=utf-8", `No preview at ${req.headers.host}. Open http://localhost:${cfg.port}/ for the list.\n`);
    if (t === "own") {
      if (url.pathname.startsWith("/api/")) return api(req, res, url);
      if (url.pathname.startsWith("/logs/")) return send(res, 200, "text/plain; charset=utf-8", sup.tail(decodeURIComponent(url.pathname.slice(6)), 2000));
      if (url.pathname === "/") return indexPage(res);
      return send(res, 404, "text/plain; charset=utf-8", "Not found.\n");
    }
    const p = t.preview;
    if (p.status !== "ready" || !pidAlive(p.pid) || !p.port) return buildingPage(res, sup.get(p.key) ?? p, t.started);
    const upstream = httpRequest(
      {
        host: "127.0.0.1",
        port: p.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, "x-forwarded-host": req.headers.host, "x-forwarded-proto": "http", "x-forwarded-for": req.socket.remoteAddress ?? "127.0.0.1" },
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.statusMessage, up.rawHeaders);
        up.pipe(res);
      },
    );
    upstream.on("error", (err) => {
      if (res.headersSent) return void res.destroy();
      page(res, "Upstream error", `<h1>The dev server didn't answer</h1><p>${esc(p.host)} → :${esc(p.port)}: ${esc(err.message)}</p><pre>${esc(sup.tail(p.key, 30))}</pre>`, undefined, 502);
    });
    req.pipe(upstream);
  };

  /** Open WebSocket tunnels, ended when the router closes (closeAllConnections doesn't reach an upgraded socket). */
  const tunnels = new Set<Duplex>();

  /** A WebSocket (hot reload): replay the upgrade request to the dev server, then pipe bytes both ways. */
  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const refuse = (status: string) => void socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
    if (!routerHostAllowed(req.headers.host, cfg.port)) return refuse("403 Forbidden");
    const found = keyForHost(req.headers.host, cfg.branches, sup.locals());
    const p = found ? sup.get(found.key) : undefined;
    if (!p || p.status !== "ready" || !p.port || !pidAlive(p.pid)) return refuse("503 Service Unavailable");
    const up = net.connect(p.port, "127.0.0.1", () => {
      let request = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) request += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      up.write(`${request}\r\n`);
      if (head.length) up.write(head);
      socket.pipe(up).pipe(socket);
    });
    tunnels.add(socket);
    tunnels.add(up);
    const close = () => {
      up.destroy();
      socket.destroy();
      tunnels.delete(socket);
      tunnels.delete(up);
    };
    up.on("error", close);
    socket.on("error", close);
    up.on("close", close);
    socket.on("close", close);
  };

  const servers: Server[] = [];
  const listen = (host: string) =>
    new Promise<Server | null>((resolve, reject) => {
      const server = createServer((req, res) => {
        handler(req, res).catch((err: Error) => {
          log(`router: ${err.message}`);
          if (!res.headersSent) send(res, 500, "text/plain; charset=utf-8", `${err.message}\n`);
          else res.destroy();
        });
      });
      server.on("upgrade", onUpgrade);
      server.once("error", (err: NodeJS.ErrnoException) => {
        // No IPv6 loopback on this computer: 127.0.0.1 alone serves.
        if (host === "::1" && (err.code === "EADDRNOTAVAIL" || err.code === "EAFNOSUPPORT")) return resolve(null);
        reject(err.code === "EADDRINUSE" ? new Error(`port ${cfg.port} is in use on ${host}; stop what holds it, or set preview.port`) : err);
      });
      server.listen(cfg.port, host, () => resolve(server));
    });
  servers.push((await listen("127.0.0.1"))!);
  try {
    const v6 = await listen("::1");
    if (v6) servers.push(v6);
  } catch (err) {
    await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
    throw err;
  }

  const handleFile = routerFile(sup.stateDir);
  writeFileSync(handleFile, `${JSON.stringify({ port: cfg.port, pid: process.pid, token } satisfies RouterHandle)}\n`, { mode: 0o600 });
  chmodSync(handleFile, 0o600);

  const timers = [
    setInterval(() => {
      const now = Date.now();
      for (const p of sup.all()) {
        if (p.kind === "local" && !pidAlive(p.pid)) sup.stop(p.key, "genesis dev ended");
        else if (cfg.idleMinutes > 0 && p.kind !== "local" && p.status === "ready" && p.lastRequest && now - p.lastRequest > cfg.idleMinutes * 60_000) sup.stop(p.key, `idle ${cfg.idleMinutes} min`);
      }
    }, 60_000),
  ];
  if (cfg.pollMinutes > 0) {
    // Each check runs `git ls-remote` asynchronously, so the router keeps serving while it waits;
    // a poll still running when the next is due is let finish rather than doubled.
    let polling = false;
    const poll = async (): Promise<void> => {
      if (polling) return;
      polling = true;
      try {
        for (const p of sup.all()) {
          if (p.status !== "ready" || p.kind === "local") continue;
          const sha = await sup.remoteSha(p);
          if (sha) {
            p.remoteSha = sha;
            sup.save();
          }
        }
      } finally {
        polling = false;
      }
    };
    timers.push(setInterval(() => void poll().catch((err: Error) => log(`router: ${err.message}`)), cfg.pollMinutes * 60_000));
  }

  let resolveClosed!: () => void;
  const closed = new Promise<void>((r) => (resolveClosed = r));
  let closing = false;
  const close = async (): Promise<void> => {
    if (closing) return closed;
    closing = true;
    for (const t of timers) clearInterval(t);
    sup.stopAll("the router stopped");
    rmSync(handleFile, { force: true });
    for (const t of tunnels) t.destroy();
    await Promise.all(servers.map((s) => new Promise((r) => (s.closeAllConnections(), s.close(r)))));
    resolveClosed();
    return closed;
  };
  return { port: cfg.port, token, closed, close };
}
