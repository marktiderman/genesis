# Local previews and genesis dev

Run any pull request's app on your own computer, against your own local stack, by opening
`http://pr-<number>.localhost:3999`. Run the checkout you're in at `http://<app>.localhost:3999`
with `genesis dev`. One router serves both, and every Genesis app gets it from the CLI it already
has: no block in `genesis.config.json` is needed to start, and the block, when an app writes one,
holds only what differs.

This is the local half of previews. The hosted half (Vercel, Supabase branches, EAS channels) is
[APP-CI.md, Previews](./APP-CI.md#previews).

## Commands

```bash
genesis dev                      # the app's local stack (preview.stack.up), then this checkout at http://<app>.localhost:3999
genesis preview up 12            # fetch PR 12, make its worktree, install, start, wait: http://pr-12.localhost:3999
genesis preview refresh 12       # fetch new commits, reinstall when the lockfile changed, restart
genesis preview stop 12          # stop its dev server (the worktree stays)
genesis preview list             # what runs, its head, its address
genesis preview prune            # remove the worktrees of stopped previews
genesis preview router           # the router in the foreground (the commands above start it in the background)
genesis preview init             # write genesis.config.json's preview block with the values found, to edit
```

Every command takes `--dir <app folder>`, and every command but `init` takes `--config <file>` (a
JSON file holding the block, at its top level or under `preview`, in place of `genesis.config.json`'s).
`init` always writes `genesis.config.json`, and refuses `--config`.

Or open the address: the first request to `http://pr-12.localhost:3999` fetches, installs and starts
PR 12 and shows a page with the log tail until the dev server answers. `http://localhost:3999` lists
what runs, the local stack's health, and Start, Refresh and Stop buttons. `http://main.localhost:3999`
is `main`. The `branches` setting replaces that default rather than adding to it, so list `main`
in it to keep `main.localhost`: `{ "main": "main", "staging": "staging/next" }`.

## What every app gets without a block

| Setting | Default, from the app |
| --- | --- |
| `name` | package.json `name` without its scope: `@acme/web` serves at `web.localhost` |
| `dir` | where the app sits in its git repository |
| `install` | the nearest lockfile's package manager, frozen: `pnpm install --frozen-lockfile`, `bun install --frozen-lockfile`, `yarn install --frozen-lockfile`, `npm ci` |
| `dev` | `<package manager> run dev` (the app's `dev` script) |
| `portEnv` | `PORT`: each dev server gets its own port from `portBase` (4100) through `portBase + portSpan - 1` (200 ports) |
| `readyPath` | `/`: ready when it answers below 500 (`readyTimeoutSeconds`, 600) |
| `port` | 3999, the router's |
| `remote` / `github` | `origin` / the `owner/name` in its URL, for pull request titles through `gh` |
| `worktreeDir` | `.worktrees`: previews go in `.worktrees/genesis-preview-pr-<n>` |
| `branches` | `{ "main": "main" }`; a block's `branches` replaces it, so include `main` to keep it |
| `env` | none: see below |
| `localOnly` | `true` |
| `stack` | none |
| `idleMinutes` / `pollMinutes` | 45 / 5: an idle preview stops; a ready one checks its pull request for new commits, and the list says when it's behind |

`genesis preview init` writes these into the block so you can edit them.

## The block

```json
{
  "preview": {
    "readyPath": "/signin",
    "env": {
      "NEXT_PUBLIC_SUPABASE_URL": "http://127.0.0.1:54321",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY": "<the local stack's anon key>",
      "NEXTAUTH_URL": "${url}",
      "NEXTAUTH_SECRET": "${secret}",
      "SITE_NAME": "Acme (${label})"
    },
    "stack": {
      "up": ["supabase", "start"],
      "services": [{ "name": "supabase", "url": "http://127.0.0.1:54321/auth/v1/health" }]
    }
  }
}
```

Every key is optional, and an unknown key or a wrong value fails: in the commands, and in
`genesis doctor`, which reads the block with the rest of `genesis.config.json`.

- **`env` is the dev server's whole environment.** A preview inherits only the tools' variables
  (`PATH`, `HOME`, `USER`, `SHELL`, `TMPDIR`, `LANG`, `TERM`, `PNPM_HOME`, `BUN_INSTALL`,
  `COREPACK_HOME`) and its port. Nothing else comes from the shell that started it, and no `.env`
  file is read or copied into a worktree (they aren't committed, so a fresh worktree has none).
  `genesis dev` runs with the same environment, so a checkout and a preview behave alike; the dev
  server still loads the checkout's own env files as it always does.
- **Placeholders:** `${url}` (the preview's address), `${host}`, `${key}` (the PR number, branch or
  app name), `${label}` (`PR #12`, `main`, `web (local)`), `${port}` (the dev server's) and
  `${secret}` (a stable value per preview, the same across restarts, for a session cookie's key).
  An unknown placeholder fails.
- **`localOnly`** refuses any `env` value that names a host other than this computer
  (`localhost`, `127.x.x.x`, `::1`, `*.localhost`), in any URL scheme, naming the variable and
  never its value. Every host in a host list counts (`postgresql://localhost,evil.com/db`), and
  Postgres URLs are read as libpq reads them (`?host=`, `?hostaddr=`, percent-encoded hosts). It
  reads URLs only: a libpq keyword string (`host=evil.com dbname=app`) or a bare host in its own
  variable (`DB_HOST=evil.com`) isn't checked, so write those as URLs or keep them local yourself.
  A preview runs a pull request's code: it talks to your local stack, never to a shared or
  production one. Set it to `false` only for a stack that is truly yours.
- **`stack.up`** is what `genesis dev` runs first, at the repository root (`--no-stack` skips it);
  **`stack.services`** are health URLs `genesis dev` checks and the router's page shows.

## How it works

- **Names.** Browsers and resolvers send `*.localhost` to this computer
  ([RFC 6761 §6.3](https://www.rfc-editor.org/rfc/rfc6761.html#section-6.3)) and treat it as a
  secure context, so nothing goes in `/etc/hosts`. Each preview has its own host, and cookies are
  per host ([RFC 6265 §8.5](https://www.rfc-editor.org/rfc/rfc6265#section-8.5)), so signing in
  to one preview never signs you in to another.
- **Code.** GitHub publishes every pull request's head at `refs/pull/<n>/head`. A preview fetches
  it into `refs/genesis-preview/<n>` and checks it out detached in its own worktree. No branch is
  made. The install runs again only when the lockfile changes.
- **The router** is the CLI's own `node:http` server, on 127.0.0.1 and ::1 only. It proxies HTTP,
  and WebSockets (hot reload) as raw bytes after the upgrade, keeping the browser's Host,
  Origin and cookies. Next.js's and Vite's dev servers accept `*.localhost` hosts and origins by
  default, so an app changes nothing for them.
- **State and logs** are in the repository's git folder, `<git common dir>/genesis-preview/`
  (`state.json`, `logs/<key>.log`, `logs/router.log`, and `router.json`, mode 0600, with the
  router's port and token). Every worktree of the repository shares one router.
- **Requests the router refuses,** as the setup wizard does:
  - a Host that isn't `localhost`, `127.0.0.1`, `[::1]` or a `*.localhost` name on its port (a
    site rebinding its own name to this computer);
  - a control request (start, refresh, stop, prune) without the router's token (the CLI's) or
    its own page's Origin;
  - anything sent with `Sec-Fetch-Site: cross-site`.

  Opening a preview's address from another site's link shows its page but doesn't start it, so
  no page elsewhere can make your computer build and run a pull request. Such a request writes
  nothing to `state.json` either. A request without `Sec-Fetch-Site` (curl, or an older browser)
  starts a preview only when its Origin and Referer, if it has them, are pages on this computer.
- **Git and `gh` run in the background.** Fetches, `gh pr view` and the pull request poll's
  `git ls-remote` don't hold up the router, and each has a time limit, so a slow network never
  stops the other previews from answering.
- **Prune** removes only worktrees it made, named `genesis-preview-*`, directly in `worktreeDir`.
  A worktree already at that path that it didn't make is left alone, and the preview fails saying
  so.
- **Stopping.** Ctrl-C on `genesis preview router` stops it and every preview it started. A router
  that restarts adopts previews whose dev servers still run.

## Limits

- A preview runs the app's dev server, not a production build, so the first page compiles slowly.
- One app per repository per router: the app whose `genesis.config.json` (or `--config`) started
  it. A pull request that changes the database or a server outside the app previews against your
  local stack as it is.
- Nothing is posted to GitHub: it's local only.
