# @marktiderman/genesis-cli

```bash
npx @marktiderman/genesis-cli init <consumer>
```

Scaffolds a Genesis consumer: a brand package, Tailwind and tokens.

```bash
npx @marktiderman/genesis-cli init <app> --template native [--bundle-id com.acme.app] [--scheme acme] [--display-name "Acme"]
```

Makes a new Expo app from the Genesis RN starter, in `./<app>` (or `--target`), which must be new
or empty. See [A new native app](#a-new-native-app).

```bash
npx @marktiderman/genesis-cli setup [--step <id>] [--port 4400] [--no-open]
npx @marktiderman/genesis-cli init            # no name: the wizard makes a new app
```

Opens the setup wizard on localhost: the doctor's findings with their fixes, the settings, the
secrets and the guided setup steps, where every change is a plan you approve. With `--yes` it runs
headless; with no terminal and no `--yes` it only prints the plans. See [genesis setup](#genesis-setup).

```bash
npx @marktiderman/genesis-cli add <block> [--dry-run] [--yes] [--no-install] [--no-doctor] [--typecheck]
npx @marktiderman/genesis-cli install init [--dry-run]
npx @marktiderman/genesis-cli migrate [--dry-run] [--forward]
npx @marktiderman/genesis-cli upgrade [--version <v>] [--dry-run] [--keep-mine] [--pr]
```

Add a block to an app, write the app's install profile (where blocks put screens and how they're
guarded), copy new package migrations in, and move every Genesis package to one release. See
[Blocks: add, migrate, upgrade](#blocks-add-migrate-upgrade).

```bash
npx @marktiderman/genesis-cli dev [--no-stack]
npx @marktiderman/genesis-cli preview list | up <n> | refresh <n> | stop <n> | prune | router | init
```

Run the checkout at `http://<app>.localhost:3999`, and any pull request in its own worktree at
`http://pr-<n>.localhost:3999`, against your local stack, through one router. No config is needed;
`genesis.config.json` `preview` holds what differs. See [genesis preview and genesis dev](#genesis-preview-and-genesis-dev).

```bash
npx @marktiderman/genesis-cli doctor [--strict] [--json] [--build] [--config <path>] [--dir <dir>]
```

Checks an app against the Genesis it has installed. See [genesis doctor](#genesis-doctor).

```bash
npx @marktiderman/genesis-cli data init
```

Turns Genesis Data on in an existing Supabase app (it was `genesis studio init`, which still works
and says it's been renamed). It writes three things:

- **One migration to review:** Genesis Data's `NOINHERIT` login and the audit trail. It holds no
  password.
- **The server:** a Next.js route when the app has an `app/` router; otherwise a Supabase Edge
  Function, `supabase/functions/genesis-studio`, with `verify_jwt = false` added to
  `supabase/config.toml` because the function checks tokens itself.
- **A page:** for Lovable apps, it imports `@/integrations/supabase/client`.

It then prints the steps left: install, route the page, set the login's password, set the
function's secrets, apply the migration. Options: `--host next|supabase-function`, `--route`
(default `/admin/data`), `--login-role`, `--force`.

```bash
DATABASE_URL=postgres://… npx @marktiderman/genesis-cli introspect
```

With no flags it follows the app's `doctor.contracts` settings (`out`, `schemas`,
`databaseEnv`), so it rewrites the file the doctor's `contracts-stale` check reads, from the same
schemas: without `contracts.schemas`, the ones the existing contract's `// Source:` line names.
`-o`, `-s` and `--database-env` override them; paths are relative to the app's root, where you run
the command. With `--openapi`, only a single configured schema carries over (else `public`).

Writes `resources.genesis.ts` (or `contracts.out`), a checked-in contract for Genesis Data: every table in the
schemas, with its key, fields (type, database type, nullability, defaults, enum values, links)
and a row type per table. Enum values come from enum types and from single-column `CHECK`s that
list values (`status in ('open', 'done')`). A view Postgres can update on its own takes its
table's key and column facts, and its table's `noun` (see `docs/RESOURCE-VIEW.md`). A read-only view
that joins tables has no key the catalog can see: name it in the view's comment,
`@genesis {"key": "id"}` (or a list of columns, no repeats; one that differs from a primary key
is used, with a warning). A foreign key is a link when it's one column, or a composite key whose
other columns reference their namesakes and whose own column references a column unique on its own
(the primary key or a unique index): the tenant-safe `(gallery_id, org_id) references galleries
(id, org_id)` makes `gallery_id` a link to galleries, while `(doc_id, version) references
doc_versions (id, version)` is not a link.
PostgREST's OpenAPI notes single-column keys only, so `--openapi` links those alone. Review it like code, and pass `contracts` to `createStudioHandler`. It
wins over discovery for labels, widgets and descriptions; types, keys and permissions still come
from the live database.

| Option | Default | |
| --- | --- | --- |
| `--database-env <name>` | `DATABASE_URL` | The variable holding the Postgres URL. It's never read from the command line, so it stays out of shell history. Any role that can read `pg_catalog` works; no table data is read. |
| `--openapi <file-or-url>` | | Read a PostgREST OpenAPI document instead, e.g. a Supabase project's `https://<ref>.supabase.co/rest/v1/`. |
| `--apikey-env <name>` | | The variable holding the API key for an `--openapi` URL, sent as `apikey` and as a Bearer token. Like the database URL, it stays off the command line. |
| `--header "<Name>: <value>"` | | Other headers for an `--openapi` URL, for values that aren't secret. Repeatable. |
| `-s, --schema <list>` | `public` | Comma-separated schemas. `--openapi` reads one. |
| `-o, --out <file>` | `resources.genesis.ts` | Where to write. |
| `--check` | | Write nothing; exit 1 when the file is out of date. Run it in CI to catch drift. |

The output is deterministic: a re-run with no schema change writes the same bytes.

```bash
npx @marktiderman/genesis-cli features build   # or: features check (for CI)
```

Writes the marked feature block in `AGENTS.md` (and a JSON copy with `--json <file>`) from the
repo's `src/features.ts`; `check` exits 1 when that output is stale or a feature's `links.code`
path doesn't exist. See [genesis-config](../features/README.md) for the registry and the options.

## A new native app

`genesis init <app> --template native` copies the starter (`apps/genesis-rn-starter`) that ships
inside the CLI, at the version the CLI was released with:

- only the files an app owns: no `node_modules`, build output, or the starter's monorepo-only test
  (`__tests__/release.test.ts`, which reads the monorepo's `templates/`);
- renamed: package name, display name, slug, URL scheme and bundle id, everywhere the starter's
  values appear (Apple client ids in `supabase/config.toml`, the Maestro flows' `appId`);
- every `workspace:` dependency set to `^<version>` from the same release (the installed
  umbrella's `versions.json` when there is one), the plain Metro config, and a
  `pnpm-workspace.yaml` with the pnpm settings Metro and pnpm 11 need (hoisted layout, allowed
  build scripts, one React);
- the templates: `templates/eas` to `eas.json` and `.eas/`, `templates/maestro` to `.maestro/`,
  `templates/ci` to `.github/workflows/` (replace `GENESIS_SHA` in them);
- `genesis.lock.json`, recording the blocks the starter carries that are on (`account`,
  `app-updates`, `push`, `notifications`, `support-feedback`, `chat`), every file Genesis owns in
  the app with its checksum, and the renames, so `upgrade` can refresh them and `migrate` knows the
  blocks. Every file the lock names is written.

`--without <switches>` (comma-separated, e.g. `--without chat,support,updates`) turns those
`starter.config.ts` switches off. A block an off switch carries (the starter's genesis.config.json
`starter.blocks`: `updates` → `app-updates`, `push`, `notifications`, `support` →
`support-feedback`, `chat`) is left out whole, unless a block that's on requires it: its
migrations, pgTAP tests and Edge Functions, the starter's own `supabase/` files tagged only with it
(`chat_people` goes with chat), their `supabase/config.toml` sections and the API schemas its
migrations create. Turning a switch off later works the same way for the commands: `upgrade`,
`migrate` and the doctor's `lock-files` leave a locked block out while its switch is off, so delete
its files or keep them, as you like. To have a left-out block back, turn its switch on and run
`genesis add <block>` (the starter's own files that went with it, such as `chat_people`, are in
the starter).

The summary ends with what is left by hand: `GENESIS_SHA`, the EAS project id, the links domain,
and each store id still a `REPLACE_WITH_…` placeholder in `eas.json` with what replaces it (the
doctor's `eas-placeholder` warnings say the same). Init can't fill those: only you have them.

The starter's migrations are copied byte for byte (its own tests check that); `migrate` knows them
by name and text. They are the app's applied baseline: its genesis.config.json gets
`doctor.supabase.since` just after the newest, so the supabase pack checks only later migrations as
new, even before the app has a git history to compare with. `init --native` (the brand-package scaffold for an Expo app) is unchanged.

### A phone app beside a web app

A phone app often has no Supabase project of its own: it signs in to, and reads from, the web app's
database, and the web app's `supabase/` is the only migrations folder. Make it with
`--beside <web-app>`:

```sh
genesis init sample-app --template native --target mobile --beside app
```

When the web app has a `supabase/` folder, init writes none of the starter's `supabase/` files (or
the database CI workflow), sets `"supabase": { "app": "../app" }` in the new app's
`genesis.config.json` (the web app's folder, relative to the phone app) and drops the doctor's
supabase pack there. The lock still records the blocks that are on, with no Supabase files, and the
summary's first line says what to run in the web app for the ones whose database files it lacks
(a migration it has no copy of, newer ones of a block it has included, or an Edge Function with no
folder there), in the order to run them (a block's requirements first, `notifications` before
`push`). Each is `genesis add <block> --database-only`: only the block's migrations, pgTAP tests,
Edge Functions and `config.toml` sections, and the packages they're read from. A phone block's
install, routes, skills, steps and feature entry stay the phone app's, and the web app's lock
doesn't list the block (its copies are tracked by their headers and lock entries):

```text
In ../app (it holds this app's database), run: genesis add account --database-only && genesis add chat --database-only
```

A web app with no `supabase/` folder gets a note instead, and the phone app keeps its own, as
without `--beside`.

The setting, on any app: `"supabase": { "app": "<folder>" }` says this app's database files live in
that app's `supabase/`; `"supabase": false` says this app has none. With either, `genesis add`,
`migrate` and `upgrade` never write or plan Supabase files here (migrations, pgTAP tests, Edge
Functions, `config.toml` sections); they say where to run them instead (`genesis add <block> --database-only`), and which of this
app's blocks' database files the other app lacks; `upgrade` still lists new package migrations,
to apply there. They don't write into the other app: its lock, its
installed package versions and its doctor are its own, so the commands run there. `upgrade` leaves
lock entries under `supabase/` alone, so an app that moves to the setting can delete its
`supabase/` folder and those entries. The doctor's supabase pack doesn't run, and
`database-elsewhere` warns when the named app has no `supabase/`, or when a `supabase/` folder is
still here (a second, unused copy).

## Blocks: add, migrate, upgrade

A block is a feature an app adds whole (see `defineBlock` in `@marktiderman/genesis-config`).
The commands read blocks from the Genesis packages, never from a list in the CLI, so a package
that declares a block is found:

- `package.json` → `"genesis": { "blocks": { "<id>": { … } } }`, plain JSON the CLI reads without
  running package code. The CLI carries a catalog of every Genesis package's manifests, so a block
  is found before its package is installed.
- A `./blocks` export of `defineBlock` declarations that loads in Node (no React Native), such as
  `@marktiderman/genesis-supabase/blocks`. What a declaration says (requires, platforms,
  migrations, routes, skills, privacy) wins over package.json; package.json adds what a
  declaration can't.

A manifest entry:

```json
{
  "feature": { "name": "Push", "summary": "…", "keywords": ["notifications"], "audience": ["person"] },
  "platforms": ["native"],
  "requires": ["account"],
  "packages": ["@marktiderman/genesis-native", "@marktiderman/genesis-supabase"],
  "install": ["@supabase/supabase-js@^2.118.0"],
  "migrations": [{ "package": "@marktiderman/genesis-supabase", "file": "migrations/0005_genesis_push.sql", "test": "migrations/tests/0005_genesis_push.test.sql" }],
  "functions": [{ "package": "@marktiderman/genesis-supabase", "dir": "functions/genesis-push-send", "verifyJwt": false, "secrets": ["GENESIS_PUSH_SECRET"] }],
  "routes": [{ "path": "/settings/notifications", "signedIn": true }],
  "skills": ["skills/push/SKILL.md"],
  "agents": "agents/push.md",
  "steps": ["npx expo install expo-notifications, and add it to the plugins in app.config."],
  "detect": { "imports": ["createPush"], "off": [{ "pattern": "push\\s*:\\s*false", "message": "push is off" }] }
}
```

`devPackages` are Genesis packages a block needs only to build (a Vite plugin's): `genesis add`
installs them as dev dependencies.

`detect` says how the doctor tells whether an app uses the block (rule `missed-value`): `imports`
are names a file imports from the block's `packages` (a block in `genesis.lock.json` counts as
used too), and each `off` pattern, matched in the app's code, means it is adopted but switched off
there, with what that costs.

Every path is package-relative and checked before anything reads it: no absolute paths, no `..`,
no backslashes, and a file that resolves (through a symlink) outside its package is refused.
`package` must be a Genesis package. Migrations are named `NNNN_name.sql`. A package whose
runtime block is made by a function (`createPush`) keeps a test that its manifest says what the
block declares.

### A block's installer

A block can install itself, the way a WordPress plugin sets itself up when it's activated. Its
manifest names an installer, `"installer": "blocks/site-contents/install.mjs"`: an ES module in
the package whose default export is a `BlockInstaller` (types from
`@marktiderman/genesis-cli/installer`). It says which setups it installs into and what to do:

```js
export default {
  supports: { routers: ["react-router", "tanstack-router"], bundlers: ["vite"] },
  install(app) {
    app.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    app.addTypes("@marktiderman/genesis-cli/site");
    app.addFile(app.source("lib/genesis-site.ts"), HOOK);
    app.addServerRoute({ path: "/api/genesis/site", title: "Site contents' data", admin: true, imports: [/* … */], handler: "createSiteHandler({ site: serverSite, authorize: {authorize} })" });
    app.addRoute({ path: "/site-contents", title: "Site contents", admin: true, imports: [/* … */], body: "return <SiteContents />;" });
    app.addRoute({ path: "/site-contents/:id", title: "List settings", admin: true, imports: [/* … */], body: "…" });
    app.addMenuItem({ id: "site-contents", title: "Site contents", path: "/site-contents", admin: true });
  },
};
```

Genesis detects the app's setup (`app.setup`: its router, bundler, source and routes folders) and
backs every call with an adapter for that setup, so the block writes what it means and Genesis
writes it the way the app is built:

| Call | React Router | TanStack Router | Vite | Otherwise |
| --- | --- | --- | --- | --- |
| `addRoute` | a screen in `app/routes`, and `route(…)` in `app/routes.ts` | a file route in the routes folder (`createFileRoute`; a `:id` page beside its list's is un-nested, `a_.$id.tsx`) | | a step |
| `addServerRoute` | a resource route (`loader`), and `route(…)` at the top of `app/routes.ts`; a step when `react-router.config` says `ssr: false` | a TanStack Start server route (`server.handlers`) under `routes/api/…`; a step without Start | | a step |
| `addMenuItem` | the entry in the profile's menu list (`install.menu`) | the same | | a step |
| `addVitePlugin` | | | the import (merged into one from the same module) and the call in `plugins` (the config's own, or `vite.plugins` in a framework config that nests Vite's) | a step |
| `addTypes` | `/// <reference types>` in `<source>/genesis-env.d.ts` | the same | | |
| `addFile`, `step` | any setup | | | |

A server route's imports load on its first request, so none of them reaches the browser bundle.
`app.fetch` is how the app's screens call its server as the signed-in person (the profile's
`guard.admin.server.fetch`), or null for plain `fetch`.

Edits to the app's own files (vite.config, `app/routes.ts`, the menu) are parsed with magicast:
the change goes in at the place the parse finds, and the rest of the file stays as the app wrote
it. An edit that can't find its place (a plugins list built by a call, a route list that isn't
literal) becomes a step that says why.

Nothing is written while the installer runs: each call is a planned change that `--dry-run`
prints and `genesis add` writes after the plan is accepted. What it writes is the app's own from
then on (each file's header says so): upgrade doesn't refresh it, and a file or route the app
already has is left alone with a step. An installer whose `supports` doesn't include
the app's setup, or that fails to load, doesn't run: the block's `steps` are printed instead, so
`steps` stays the manual install. When the packages it installs plan something other than the
plan that was accepted (a newer installer, say), `genesis add` asks again before it writes. After
it writes, it runs `genesis doctor` (`--no-doctor` to skip it; `--typecheck` adds the app's
typecheck and build) and exits 1 when the doctor fails.

#### The install profile

Where a block's screens go and how they're guarded is the app's choice, in genesis.config.json
`install`:

```json
{
  "install": {
    "signedIn": "_authenticated/_shell",
    "owner": "web",
    "guard": {
      "admin": {
        "imports": [{ "from": "~/lib/access", "names": ["requireAdmin"] }],
        "route": "beforeLoad: requireAdmin(\"{feature}\")",
        "server": {
          "imports": [{ "from": "~/lib/access.server", "names": ["isAdminRequest"] }],
          "authorize": "isAdminRequest",
          "fetch": { "imports": [{ "from": "~/lib/authed-fetch", "names": ["authedFetch"] }], "call": "authedFetch" }
        }
      }
    },
    "menu": { "file": "src/lib/navigation.ts", "list": "items", "adminList": "adminItems", "entry": "{ id: \"{id}\", title: \"{title}\", path: \"{path}\" }" }
  }
}
```

- `signedIn`: TanStack Router, a folder under the routes folder; React Router, the layout module
  (as `app/routes.ts` names it) whose children they join. `admin` puts admin screens elsewhere;
  default `signedIn`.
- `guard.admin.route`: TanStack Router, route options written into `createFileRoute(id)({ …,
  component })`; React Router, module statements written after the imports (`export const
  clientLoader = …`). `{feature}`, `{path}` and `{title}` are filled in.
- `guard.admin.server.authorize`: an expression of a `(request) => boolean | Response` that guards
  the server routes a block adds for admins.
- `owner`: the owner of a block's feature entry; without it, the owner most of the registry's
  entries name, else the package's name.

A screen for signed-in people needs `signedIn`, and one for admins `guard.admin` too: without
them it's never written where anyone could open it, and a step says what's missing; the same for
an admin server route without `guard.admin.server`, and a menu entry without `menu`.
`genesis install init` writes what it can tell from the code (the signed-in layout: a single
pathless TanStack folder chain or `layout()` that looks signed in; the registry's owner) and
prints an example of the rest for the app's router; `genesis add` offers to run it when an app
has no profile.

### Local packages

An app's own workspace packages can be Genesis-style packages too. List them in
`genesis.config.json`, as app-relative folders or folders ending in `/*`:

```json
{ "localPackages": ["packages/*"] }
```

A local package declares blocks the way a Genesis package does:
- a `genesis.blocks` manifest in its package.json and a `./blocks` export;
- its own `migrations/NNNN_name.sql`, each with a pgTAP test.

Then:
- `genesis add <block>` and `genesis migrate` copy its migrations and tests like any package's,
  with a `genesis-migration` header naming the local package. Nothing is installed: it lives in
  the app's repo.
- `genesis doctor` scans its source with every rule, and the [`packages` pack](#rule-packs)
  holds it to a package's standard: no app imports, declared dependencies, tested and never-edited
  migrations, registered in `features.ts`, and a changeset or version bump with every change.
- A local package keeps package shape, so publishing it later (GitHub Packages or npm) needs no
  restructuring.

### Overlays

An **overlay** is a local package that shadows a published `@marktiderman/genesis-*` package by
name: the package's source, copied into the app at a release, so the app can change it and ship
the change the same day. Put it in a package folder of its own (`packages/genesis-support`), list it
in `localPackages` like any local package, and mark it in its package.json, keeping the package's
own `genesis` key:

```json
{
  "name": "@marktiderman/genesis-support",
  "version": "0.2.6+local.1",
  "private": true,
  "genesis": {
    "doctor": { "…": "the package's own declaration" },
    "overlay": {
      "upstream": "@marktiderman/genesis-support@0.2.6",
      "since": "2026-10-30",
      "owner": "web team",
      "reason": "inbox filters; to promote upstream"
    }
  }
}
```

- `upstream`: the package and the exact release it was copied from (`@marktiderman/genesis-*@<semver>`,
  a prerelease allowed; no build metadata and no `-local.N`, which are an overlay's own versions).
- `since`: the day the overlay was made, `YYYY-MM-DD`, not later than tomorrow.
- `private: true`: an overlay never publishes.
- `owner`, `reason`: who answers for it and why it exists.
- `version`: `<upstream version>+local.N` by convention (`N` without leading zeros). Build metadata (`+`) keeps it inside other Genesis packages' peer ranges (`^0.2.6`), which a prerelease (`-local.N`) would fall outside; the upstream version itself, or `-local.N`, are also accepted.

**Wiring it in.** Point the app's dependency at the overlay, and add a root override with the same
specifier so other Genesis packages that depend on it get the copy too, not a second published copy:

- **pnpm, Bun, Yarn**: `"@marktiderman/genesis-support": "workspace:*"`, with the same value in
  `pnpm.overrides` (pnpm), `overrides` (Bun) or `resolutions` (Yarn).
- **npm** has no `workspace:` protocol: use `"@marktiderman/genesis-support": "file:./packages/genesis-support"`
  in `dependencies`, and the same `file:` specifier in `overrides` (npm requires an override for a
  direct dependency to match it).

**Fix the copied manifest.** A source copy keeps Genesis's own `workspace:` ranges for its
dependencies (`"@marktiderman/genesis-config": "workspace:^"`), which the app can't resolve. Replace
each with the published range the upstream release declares (read it from the package.json on npm
for that version), so the overlay installs against the same Genesis it was copied from.

An overlay can keep its build step, or point its exports straight at TypeScript source
(`"exports": { ".": "./src/index.ts" }`). For TypeScript source, the server bundle must inline
every Genesis package: otherwise a published Genesis package that the server leaves external
imports the overlay through Node, which can't load `.tsx` (a 500 in dev). In Vite, set
`ssr: { noExternal: [/^@marktiderman\/genesis-/] }` (Vite matches `noExternal` against package
names). Vitest's `server.deps.inline` matches resolved file paths instead, so use a path pattern
there: `test: { server: { deps: { inline: [/[\\/]@marktiderman[\\/]genesis-/] } } }`. The doctor reads a source overlay's
component exports from the source its exports point at when there's no `types` condition.

**What the doctor does with it.** A local package wins over an installed one of the same name, so
the overlay's own `genesis.doctor` rules run, and the [`packages` pack](#rule-packs) checks it like
any local package. Then:

| Rule | Level | What it flags |
| --- | --- | --- |
| `overlay-unmarked` | error | A local package with a `@marktiderman/genesis-*` name and no `genesis.overlay`. Mark it, or rename it. |
| `overlay-invalid` | error | A marker that doesn't validate (each problem with `upstream`, `since`, `owner`, `reason`, or an unknown key), a `since` later than tomorrow, an overlay that isn't `private: true`, or an overlay folder that holds the app's scanned source (`src`, or the app root). Such an overlay doesn't count as the package below. |
| `overlay-behind` | warn | The marker's `upstream` is older than the version the app now pins: the installed release's (`@marktiderman/genesis`'s `versions.json`), else the app's own dependency on the package. Fails `--strict`. `genesis upgrade` rebases the overlay and clears it. (`version-skew` then says nothing about that overlay; it still flags one copied from a release newer than the installed one.) |

A marked overlay (valid marker, private, in a package folder of its own) **is** the package it
shadows, so for files inside it `shadowed-export`, `raw-tag`, `local-genesis-copy` and
`native-raw-primitive` don't flag that package's own names (an overlay of another package still may
not shadow genesis-ui). `version-skew` compares the release with the marker's `upstream` version
instead of the overlay's own (only for an overlay the app lists; a marked package that is merely
installed is compared as usual). A block migration that names another package
(`{ "package": "@marktiderman/genesis-supabase", "file": "…", "test": "…" }`) has its test looked up
in that package, not in the overlay; a name that isn't valid, or a package that isn't installed or
local, is reported by `package-migration-test`.

**On every upgrade.** `genesis upgrade` cleans out each overlay whose `upstream` is older than
the release it moves to, before it writes anything:

1. It reads the package's source at the upstream tag and at the new version from the Genesis
   repository's `<package>@<version>` git tags, diffs the overlay against the upstream tag, and
   sorts each hunk: **shipped** (the new version already has it: dropped), **promoted** (a
   `promoted` entry in `docs/genesis-upstream.md` for the package lists the file: link its Genesis
   PR there) or **kept** (the app's own change: say why in the pull request).
2. It rebases what's left onto the new version: a three-way merge per file (the upstream tag the
   base, the overlay and the new version the two sides; package.json merged as JSON). A file new
   upstream comes in, one gone upstream goes (unless the app changed it), and one the overlay never
   carried stays out. The marker's `upstream` becomes `<package>@<new version>` and the version
   `<new version>+local.N`.
3. An overlay with nothing of the app's own left, in its source or its package.json (past its
   version, `private` and marker), is deleted, and each `workspace:`/`file:`/`link:` dependency on
   it (resolved from that package.json's own folder) pins the release, its override dropped. If
   pnpm-workspace.yaml, a tsconfig or a vite, vitest, metro or babel config still names its folder
   (or pnpm-workspace.yaml overrides the package to a local copy), it stays, on the checklist.
4. When a merge conflicts, it writes nothing at all: it stops and lists the files to rebase by hand
   (`--dry-run` lists them without stopping). A file that isn't text is never merged: it takes the
   new version's copy when the app's is the old one's, and is a conflict otherwise. An overlay whose
   tags can't be read (the fetch never prompts and gives up after two minutes) is left as it is, and
   the checklist says why. `--genesis-repo <url>` reads the tags from another clone or mirror.

The checklist goes into the summary and the pull request: **an upgrade PR isn't done until that
checklist is.**

**Promotion: manual for now.**

1. Diff the overlay against the source of its upstream tag (`upstream` in the marker), so only the
   app's own changes travel.
2. Apply that diff onto a Genesis branch cut from the current staging batch.
3. Add a changeset for the package.
4. Open the Genesis PR into the batch.
5. Before adopting, reconcile migrations: if promotion renamed a migration the overlay's app already
   applied, or changed its SQL, `genesis migrate` can't match it and would copy it again. Map the
   app's applied migration to the package's by hand (until the lock mapping below ships), then run
   `genesis migrate --dry-run` with the release installed and check it copies nothing already applied.
6. After the release, delete the overlay, drop the override, and pin the released version.

Planned: `genesis upstream promote <package>` (steps 1 to 4) and `genesis upstream adopt
<package>@<version>` (steps 5 and 6, checking the release matches the overlay), and a `genesis.lock.json`
mapping so a migration an overlay's app already applied is never copied a second time.

### genesis add

`genesis add <block>` plans, prints the plan, asks (or `--yes`), then:

1. installs the block's `packages` (at the installed umbrella's pinned version, else this CLI's
   release) and `install` entries the app doesn't have, with the app's package manager
   (`--no-install` prints the command instead);
2. copies each migration into `supabase/migrations/` as a **new** file,
   `<timestamp>_<name>.sql`, timestamped after every migration already there, with a header naming
   the package, the file and the checksum of the package's text; and its pgTAP test into
   `supabase/tests/database/`;
3. copies its Edge Functions into `supabase/functions/<name>/` (and adds `verify_jwt = false` to
   `supabase/config.toml` when the manifest says so), its skills into `.claude/skills/<name>/`,
   and its AGENTS.md fragment between `<!-- genesis-block:<id>:start/end -->` markers;
4. writes a stub screen for each route an Expo Router app doesn't have yet (inside the app's one
   group for a signed-in route); other routers get a step;
5. adds the block's entry to the feature registry (`features.ts`) when the edit is unambiguous and
   still loads, or prints the snippet; then runs `features build`;
6. records the block and the files it owns in `genesis.lock.json`, and prints what is left by hand
   (secrets, plugin config, the privacy label).

It never overwrites a file the app has: one with other text is reported and left alone. A second
run creates and changes nothing. `--dry-run` prints the plan and writes nothing. `genesis add
--list` lists the blocks the app can add. `genesis data init` works as before.

In an app whose database files live elsewhere ([A phone app beside a web app](#a-phone-app-beside-a-web-app)),
`add` copies none of the block's migrations, pgTAP tests, Edge Functions or `config.toml`
sections; a step says to run `genesis add <block>` in that app, unless its lock already lists it.

### genesis add template

`genesis add template <set|template…>` writes Genesis's templates into an app that doesn't have
them yet, or writes them again with the app's current `genesis.config.json`, and records them in
`genesis.lock.json`, so `genesis upgrade` refreshes them from then on. `genesis add release` is
`genesis add template release`.

| Set | Templates |
| --- | --- |
| `release` | the native release lane: `.github/workflows/native-release.yml`, `.eas/workflows/deploy-production.yml` and `pr-preview.yml`, `.eas/scripts/native-release.mjs`, `fingerprint.config.js`, `.fingerprintignore` (docs/NATIVE-RELEASE.md) |
| `eas`, `expo`, `maestro` | every template in that folder |
| `ci` | app CI, Claude review and the weekly Genesis upgrade |
| `database` | the database CI |
| `vercel` | `vercel.json` and `scripts/vercel-ignore-build.sh` (a web app's) |

Or name one template by its path under `templates/` (`eas/workflows/rollout.yml`); `--list` shows
the sets and which the app has.

- A missing file is written; a file with the same text is adopted into the lock.
- A file of the same name the app already has is never written over: the new text goes to
  `<file>.genesis-next`, and the lock records it as pending, so the next upgrade merges against it.
  `--replace` writes over it instead (once the app's choices are in `genesis.config.json`; the old
  text is in git).
- A file already in the lock that the app hasn't edited is written again, so after changing
  `release`, `genesis add template release` applies it.
- The release lane's templates are rendered with `release` (docs/NATIVE-RELEASE.md, "The release
  block"); the CI callers are pinned to the Genesis release the app is on
  (`@<commit> # @marktiderman/genesis@<version>`, found with `git ls-remote`).
- With `appFolder`, `.github/workflows` files go to the repository's root.
- `release.trigger` decides which workflow starts each release (ADR 0026). It defaults to `"eas"`,
  except for an app that already has `native-release.yml`, which reads as `"github"`; `genesis
  upgrade` writes that down and never moves the app.
- With `"eas"`, `deploy-production.yml` gets EAS Workflows' own push trigger and no
  `native-release.yml` is written.
- `--trigger eas` writes the choice and moves an app on GitHub's lane. It first asks Expo's API
  whether the EAS project has a GitHub repository linked (with `EXPO_TOKEN` or the `eas login`
  session). Then, in one run, `deploy-production.yml` takes the push and the unedited
  `native-release.yml` is removed. Both are held instead (exit 1), with the steps still needed,
  when:
  - the link can't be confirmed;
  - a release hook doesn't list `RELEASE_GITHUB_TOKEN`;
  - `native-release.yml` has the app's edits and still runs on push (`--replace` removes it; an
    edited copy with no push trigger is kept);
  - another workflow releases on push (`--replace-rival` writes `deploy-production.yml` anyway).
- The rest of this list is `"trigger": "github"`.
- `native-release.yml` is held back while another workflow still releases on a push to `main`: an
  EAS workflow in the app (the app's old `deploy-production.yml`, kept with `.genesis-next`, or
  another push-triggered one with an update or build job) or a GitHub workflow running `eas update`,
  `eas build` or `eas workflow:run`; a push trigger whose `branches` / `branches_ignore` leave
  `main` out doesn't count. The command then exits 1, naming them. `--replace-rival` writes it
  anyway, for a change that removes the rival too (the rival isn't deleted; the summary names it,
  and `genesis doctor` fails with `release-lane-twice` until it's gone). The app's own
  `deploy-production.yml` is never such a rival: `native-release.yml` dispatches to it, so it stays
  held until its `.genesis-next` is merged, whatever the flag. The summary lists the
  secrets to add.

### genesis migrate

Compares the migrations of the app's blocks (`genesis.lock.json`, less any whose
`starter.config.ts` switch is off, plus `--block <id>`) in the
installed packages with the app's copies, and every copy that carries a header:

| State | Meaning | What happens |
| --- | --- | --- |
| `current` | the copy matches its package text | nothing |
| `new` | the package ships a migration the app hasn't copied | copied as a new file, after every existing one |
| `edited` | the copy no longer matches the text it was copied with | reported; never rewritten |
| `changed-upstream` | the package now ships different text than the copy was made from | reported; never rewritten |
| `differs` | a file with the migration's name, other text and no header; or several files hold the migration and not exactly one carries its header | treated as the app's own; never rewritten |
| `deleted` | the app deleted a copy `genesis.lock.json` records (its `migrations` map: where each package migration was copied) | reported; never copied again |
| `provided` | not in the app, but a migration that is (or comes in the same run) provides its objects | never copied |

Every file already in `supabase/migrations` counts as applied: none is ever written again, and a
new file is created only if its name is free (otherwise it fails). A package migration is copied
only when nothing in the folder holds it yet, by header, by name or by text, so one a package
renumbered or moved is never copied twice. When several files hold it and exactly one carries its
header (the app wrote a draft before the package shipped, then copied the published one), that one
is the copy and is checked as usual; the others are the app's own, named in the row's detail. Line endings (CRLF or LF) don't count as a change. A
symlink in the folder stops the command. A pgTAP test is copied only with its migration, so one you
deleted stays deleted. `--forward` writes one forward migration stub
(`<timestamp>_<name>_forward.sql`, with a `genesis-forward` header) for each edited or changed
copy, holding the package's current text commented out, for you to turn into the change; later
runs count that copy as handled. It exits 1 when something still needs you (a deleted copy was your
choice, so it doesn't). `genesis add`, `genesis migrate` and `init --template native` record each
copy in the lock; a run on an older lock records the copies it finds.

A migration that creates or adopts another package migration's objects says so in its block
manifest, `provides` on the migration entry (package.json `genesis.blocks`):

```json
{
  "file": "migrations/0001_genesis_notifications.sql",
  "provides": [{ "package": "@marktiderman/genesis-supabase", "file": "migrations/0005_genesis_push.sql", "functions": ["functions/genesis-push-send"] }]
}
```

Once the providing migration is in the app (a copy, by its header or, made before headers, by
name; or the file the lock says it was copied to, while it's there), or is copied in the same run,
the provided one is `provided`, never `new`: notifications 0001 adopts the push tables of supabase
0005, and copying 0005 after it would fail on tables that already exist.

`provides` doesn't mean the provider creates everything: 0001 creates 0005's tables and its
register and forget functions, not the sender's (`genesis_push_targets`, `_status`,
`_tickets_record`, `_receipts_claim`/`_settle`, `_devices_forget`). `functions` names the Edge
Functions of the provided migration's package that call what only it creates: where it's provided
they're superseded, so `genesis add push` neither copies nor deploys `genesis-push-send`, and its
steps point at the notifications runner (`genesis-notifications`), which sends instead. Applying
0001 after 0005 works too (it adopts the tables); then stop calling `genesis-push-send`, as
notifications' steps say.

A migration that calls a hook the app defines (a function Genesis never ships) names it in
`needs`, with what to add:

```json
{
  "file": "migrations/0004_genesis_chat_tenants.sql",
  "needs": [{ "function": "private.genesis_viewer_people", "how": "add the tenancy hook before it (genesis-supabase 0016's header)" }]
}
```

When `genesis add`, `migrate` or `upgrade` would copy it into an app where no migration defines that
function (by `create [or replace] function`, in the app's migrations or one copied before it in
the same run, outside SQL comments), its row says `needs <function> first: <how>` and the
command warns, before `supabase db push` fails on it.

A migration another block's migration reads names that one in `runsBefore`:

```json
{
  "file": "migrations/0006_genesis_support_chat_tenants.sql",
  "runsBefore": [{ "package": "@marktiderman/genesis-chat", "file": "migrations/0004_genesis_chat_tenants.sql" }]
}
```

When both are new in the same `genesis add`, `migrate` or `upgrade` run, it is copied first (with
its own package's earlier migrations, which keep their order), so it gets the earlier timestamp.
When the other is already in the app, nothing moves: the migration has to handle that case itself.

In an app whose database files live elsewhere ([A phone app beside a web app](#a-phone-app-beside-a-web-app)),
migrate plans nothing and says where to run it.

With the notifications block and a named registry (`--notifications <file>`, or
`"notifications": { "registry": "src/notifications.ts" }` in `genesis.config.json`; a relative
path is resolved against the app's root, `--dir`), it also mirrors the app's `defineNotifications`
types: when they differ from the newest `*_genesis_notification_types.sql` (the JSON only, not its
header), it writes a new one after this run's other migrations. That migration adds and updates
types and never retires one: each is one branch's snapshot, and two branches merged would
otherwise retire each other's types. Retiring stays with `syncNotificationTypes` on deploy. The
types are in place once every migration has run, so a trigger that fires after the migrations
meets no unknown type before the deploy; a migration that queues a notification while it runs
needs its type added earlier in that migration.

Loading the registry runs the app's code, so it happens only when the registry is named, never on
`--dry-run` (reported as not checked), and the registry module must have no side effects on
import (no network, database or writes). A registry it can't find or load, or a timestamp that
doesn't fit, is a warning.

### genesis upgrade

1. Reads the release: `@marktiderman/genesis@<version>` (default `latest`) and its
   `versions.json`, as the [genesis-upgrade workflow](../../docs/APP-CI.md#genesis-upgrade) does,
   or `--manifest <file>`. The bump is the workflow's own code (`src/upgrade/bump-core.mjs`, which
   the workflow embeds): every Genesis dependency in every tracked package.json moves together,
   keeping its range prefix; `workspace:`, `file:` and other ranges are left alone, nothing is
   downgraded.
2. Runs a codemod only when a release declares a breaking change it fixes: the registry in
   `src/upgrade/codemods.ts` names the package and the first version that breaks, and a codemod
   runs when a package moves across it. A major move (or a 0.x minor) without one is listed with
   a link to its changelog (read from the Genesis repository) and the major changes in it, or a
   note that it lists none of its own and moved with its dependencies (a peer's break can still
   reach you). When the changelog can't be read, or doesn't reach that version, the link alone. A
   codemod covers a major only when it was declared for that major. `genesis codemod` lists them and `genesis codemod <id> [--dry-run]` runs
   one by hand, for an app that moved its versions some other way:

   | Codemod | Runs when | Changes |
   | --- | --- | --- |
   | `genesis-core-2-scope-names` | genesis-core crosses 2.0.0 | Genesis API usage only, never an app's own names that match (a view field means one inside `defineView(…)` or an object typed `ViewDefinition`/`ViewField`; the prop means an attribute of `<NativeResourceView>` or a key of an object typed `NativeResourceViewProps`; each with the name imported from Genesis): a view field's `timeZone: "practice"` → `"scope"`, NativeResourceView's `practiceTimeZone` (attribute or object key) → `scopeTimeZone`, `resolveZone("practice", …)` → `"scope"`, and DisplayTimeZones' `practice` (a `{ viewer, practice }` object's key, `.practice` on a value from `useDisplayTimeZones()` or typed `DisplayTimeZones`) → `scope`. `scope={{ practiceId }}` needs nothing (it is the app's own key in ResourceScope's open slot); when a file reads `scope.practiceId` and nothing declares it, the codemod prints the one-line `ResourceScope` augmentation that types it. The doctor's `removed-scope-name` rule finds what it would rewrite. |
   | `genesis-cli-eslint-config` | genesis-cli crosses 1.20.0 | An ESLint flat config (`eslint.config.{js,mjs,cjs,ts,mts,cts}`) that doesn't load [`@marktiderman/genesis-cli/eslint`](#lint-rules) yet: adds the import (`require` or `import`, as the file is written) and spreads `genesis("native")` (an app with `expo` or `react-native`) or `genesis("web")` last into the array it exports, or into the array or arguments of the `defineConfig(…)` / `tseslint.config(…)` call it exports. A native app gets `eslint-plugin-testing-library` in its devDependencies when it's missing. A config that already loads the export is left alone; one it can't edit safely (built in a variable or a function, or exported twice) is left as it is, and it prints the two lines to add. A config that still inlines the starter's RNTL rules gets the spread and a note to delete the old block. Started from an older CLI, the upgrade doesn't have this codemod (see "Upgrading the CLI itself" below); the doctor's `genesis-eslint-config` then reports the app, and `genesis codemod genesis-cli-eslint-config` runs it. |
   | `genesis-ui-native-3-8-composer-has-content` | genesis-ui-native crosses 3.8.0 | Inside each `<NativeComposerBar …>` tag: `empty={false}` → `hasContent`, `empty` and `empty={true}` → `hasContent={false}`, and `empty={expr}` → `hasContent={!(expr)}`. A spread can't be read, so its `empty` is left to the type error. |
   | `genesis-features-renamed-genesis-config` | genesis-features crosses 0.10.0, or any package.json still lists genesis-features | `@marktiderman/genesis-features` → `@marktiderman/genesis-config`: every mention as a module name in scripts (quoted specifiers and subpaths, regex-escaped names, mapper keys), the dependency in each package.json (with the release's genesis-config range; dropped when genesis-config is already listed), `overrides` / `pnpm.overrides` / `resolutions` keys, `tsconfig*.json` paths and `pnpm-workspace.yaml` (exact pins of the old package stay). Whatever still mentions the old name is printed as a checklist. |
   | `genesis-ui-overlays-fit-the-phone` | genesis-ui crosses 2.31.0 | The doctor's `ui/overlays-fit-the-phone`: in files that import genesis-ui, drops a `max-h-[…vh]` of 80 or more from `DialogContent`, `AlertDialogContent` and `SheetContent` when the tag has no other cap, no height of its own and isn't a bottom sheet, and moves anything else in `vh` to `dvh`. See [the migration guide](https://github.com/marktiderman/genesis/blob/main/docs/MIGRATION.md). |
   | `genesis-ui-native-haptics` | genesis-ui-native crosses 3.7.0 | The doctor's `haptics-use-genesis`: turns calls on `import * as Haptics from "expo-haptics"` into `playHaptic(Haptics, "light")`, and prints the files with calls it can't name. See [the migration guide](https://github.com/marktiderman/genesis/blob/main/docs/MIGRATION.md). |
3. Reinstalls. With pnpm, a release younger than the app's `minimumReleaseAge` is installed in
   loose mode and pnpm pins it in `minimumReleaseAgeExclude`, in the pnpm-workspace.yaml pnpm reads
   (the nearest one at or above the app, but never above the repository's top level, else beside
   the lockfile), one entry per version (`'@marktiderman/genesis-ui@2.26.0'`). pnpm 11.1.3's frozen
   install honours only the first entry for a package, so a second one (this upgrade's next to an
   earlier one's) fails `pnpm install --frozen-lockfile` in CI with
   `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. The upgrade merges them into one entry per Genesis
   package that lists its exact versions (`'@marktiderman/genesis-features@0.8.0 || 0.8.1'`), which
   both a resolving and a frozen install honour on pnpm 11, and drops versions the lockfile beside
   it no longer holds, so the list doesn't grow (with `sharedWorkspaceLockfile: false`, or
   `shared-workspace-lockfile=false` in the `.npmrc`, it drops nothing). It never writes a pattern
   such as `'@marktiderman/genesis-*'`: that would let every future Genesis release, a compromised
   one included, skip the wait. The two that genesis-cli 1.17.3 wrote, `'@marktiderman/genesis-*'`
   and the bare `'@marktiderman/genesis'`, are replaced with the lockfile's exact versions. Any
   other pattern or bare name, and every other entry, comment and line, is left as it is, since the
   list is the app's supply-chain guard. A range the app wrote for a Genesis package
   (`'…genesis-ui@~2.25.0'`) takes the new pins into its entry with `||`, with a warning: pnpm 11
   rejects ranges there (`ERR_PNPM_INVALID_MINIMUM_RELEASE_AGE_EXCLUDE`). Exact versions and `||`
   need **pnpm 10.19 or later**; an older pnpm reads them as matching nothing, and the upgrade
   warns. Then it runs `pnpm dedupe` (`npm dedupe` with npm; bun
   and yarn are skipped), so a Genesis package isn't left installed at two versions
   (`duplicate-genesis-package`), and commits pnpm-workspace.yaml with `--pr`.

   With Bun, which has no dedupe, it edits `bun.lock` before the install instead: a nested copy
   of a Genesis package (`<parent>/@marktiderman/genesis-…` in `packages`) at another version
   than the root's goes when the root's version satisfies the parent's range, since Bun keeps it
   across installs otherwise; and an overlay the upgrade deleted leaves `workspaces` (in
   `bun.lock` and the root `package.json`), or `bun install` stops with "Workspace dependency not
   found". If the install leaves a nested copy behind, it's dropped and the install runs once
   more. The summary lists what went, and says to run `bun install` when the upgrade didn't. The
   binary `bun.lockb` isn't edited.

   With `minimumReleaseAge` set in the app, pnpm runs in strict mode instead: the install fails
   with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` before any tidy, and the upgrade stops and names the
   versions pnpm refused. It never loosens that setting for you: add those versions to
   `minimumReleaseAgeExclude` (exact versions, one entry per package), or wait until they are old
   enough, and run `genesis upgrade` again.

   Then it refreshes every file in `genesis.lock.json` from the newly installed package:
   unchanged in the app, it takes the new version; changed by both, it is merged with `git
   merge-file` against the old version (the base); a conflict goes to `<file>.genesis-next` and
   your file is kept. `--keep-mine` never merges: the new text goes to `.genesis-next`. A file you
   deleted stays deleted (mark its entry `"deleted": true` so the doctor's `lock-files` knows it's
   meant). A block whose `starter.config.ts` switch is off is left out: no migrations listed, no
   files refreshed or added. AGENTS.md fragments are replaced, skills a block gained are copied, and
   new package migrations are listed (run `genesis migrate`). In an app whose database files live
   elsewhere, nothing under `supabase/` is refreshed or added and no migrations are listed: the
   summary says to run `genesis upgrade` in that app.
4. Regenerates what comes from the installed packages, and the pull request carries it: the agent
   guide (`genesis agents`), when the app has it, and `features build`, when it has a registry.
   An app whose package.json has a `features:build` script of its own (one that isn't
   `genesis features build`) gets that script, run with its package manager, so its outputs come
   out exactly as its own build and check write them (`genesis add` does the same). The agent
   guide leaves out a deprecated package (a renamed one's alias) that the app's package.json no
   longer lists, though its folder is still in node_modules.
   `--no-agents` and `--no-features-build` turn them off; a failure is a warning in the summary.
   And names each export the release added that the app builds by hand, with the swap to make,
   before the doctor's `shadowed-export` reports it. That swap isn't mechanical, so it's named and
   not made.
5. Runs `genesis doctor` and prints a summary (a changed file the repository ignores stays out of
   the `--pr` commit, and the summary names it); `--pr` commits to `genesis-upgrade/<version>`,
   pushes and opens a pull request with `gh`. It checks first, before writing anything, that the
   tree is clean, a branch is checked out and the branch name is free; it commits the lockfile
   (found up to the repository's root), never `.genesis-next` files. `--dry-run` changes nothing,
   and shows the refresh against the packages installed now.

It starts only with the app's dependencies installed, when it needs them: an app with owned files
merges your edits against the installed versions, so without them it stops, changes nothing and
gives the install command. (With no owned files, the upgrade's own install is enough, unless you
pass `--no-install` or `--dry-run` and the doctor is on.)

**The release lane, pins and missing templates.** Owned templates are rendered with the app's
`genesis.config.json` `release` block (docs/NATIVE-RELEASE.md). An app whose lock still has the
push-triggered `deploy-production.yml` (and no `native-release.yml`) isn't switched: that file is
held as it is, and the summary says how to adopt the new lane (`genesis add release`). Every Genesis caller in the repository's workflows
(`uses: marktiderman/genesis/.github/workflows/…@<commit> # @marktiderman/genesis@<version>`) in
an owned workflow takes the commit the release is tagged at with the file's new text, and the lock
records it (`pin`); a shared workflow it only names moves its pin only when the template didn't
change between the releases (docs/NATIVE-RELEASE.md, "Upgrading and customising"). Template
sets the app has none of are listed at the end, with the `genesis add template` line.

**An app in a sub-folder of its repository.** Set `"appFolder"` at the top of
`genesis.config.json` to the app's folder from the repository root:

```json
{ "appFolder": "mobile" }
```

- `.eas/workflows/*.yml` are written with their `paths` from the repository root (`mobile/src/**`,
  `mobile/app.json`), which is how EAS reads them. Otherwise that's an edit on every line of the
  list, which conflicts with each template change and leaves a `.genesis-next` each release. A
  lock with no `REPLACE_WITH_APP_FOLDER` substitution gets `src` as the code folder. Turning the
  setting on keeps the edits you have, but can't move them: a file with other edits and paths
  still from the app's folder merges with those paths as they were, and the summary warns and
  names them, to prefix by hand. A lockfile above the app stays an edit of yours, and an
  unprefixed line for it is right, so it's never named.
- `.github/workflows/native-release.yml`, a workflow that is Genesis's alone, is refreshed and
  merged in the repository's own `.github/workflows` like any owned file, rendered with the app's
  folder (`working-directory: mobile`, `paths` from the repository root).
- The other `.github/workflows` files are left to the repository: GitHub reads only the root's, a
  file that holds the rest of its CI too, so nothing is written, merged or left beside it. A
  template's change is named once in the summary (your copy passes `working-directory: mobile`;
  see docs/APP-CI.md), and the doctor's `lock-files` doesn't ask for the file here. Their Genesis
  pins move in place when the template didn't change between the releases; otherwise the summary
  says to move the pin with the template's changes.

A conflict in a workflow in an app below its repository's root says to set it.

`--version <v>` is upgrade's own option: `genesis upgrade --version 2.30.0` upgrades to 2.30.0
(the CLI's own version is `genesis --version`, before any command). Since genesis-cli 1.18.0;
1.17.3 printed its own version instead.

**Upgrading the CLI itself.** The upgrade runs in the CLI that started it. It moves the app's
`@marktiderman/genesis-cli` dependency with the rest, but it doesn't restart in the new CLI: the
codemods, the owned-file refresh, the agent guide and the doctor of this run are the installed
CLI's, so a codemod the new release added doesn't run, and the new CLI's doctor can report
`agent-guide-stale` until you run `genesis agents`. To upgrade with the release's own CLI, start it
through npx:

```bash
npx @marktiderman/genesis-cli@latest upgrade --version <v>
```

The next `genesis upgrade` (and `genesis doctor`) in the app then runs the new CLI from its
dependencies.

**`npx` stops with `EOVERRIDE`.** npm checks the app's own package.json before `npx` runs
anything, whatever the package: an npm `overrides` entry with another spec than the app's direct
dependency on the same package (`"zod": "4.6.7"` in `overrides`, `"zod": "^4.6.7"` in
`dependencies`) stops it with `Override for zod@^4.6.7 conflicts with direct dependency`. It isn't
genesis-cli's dependencies (it has no zod range of its own), and no range in Genesis changes it.
Either run the app's installed CLI (`npx genesis upgrade --version <v>`, `pnpm exec genesis …`,
`bunx genesis …`), then the new CLI's `genesis agents` and `genesis doctor` once it is installed;
or make the override point at the dependency's own spec, which is npm's way to say "the same"
(`"overrides": { "zod": "$zod" }`), and `npx @marktiderman/genesis-cli@<v>` works.

`genesis.lock.json` is checked like a manifest, since anyone with commit access can edit it: each
entry may only write where its kind of source goes (a template to `eas.json`, `.eas/`, `.maestro/`,
`.github/workflows/`, `fingerprint.config.js`, `.fingerprintignore`, `vercel.json` or
`scripts/vercel-ignore-build.sh`, a function file to `supabase/functions/<name>/`, a pgTAP test to
`supabase/tests/database/`, a skill to `.claude/skills/`), never a migration and never `.git`;
substitutions may only replace the starter's own names, each with a plain name, and
`REPLACE_WITH_APP_FOLDER`, with a plain relative folder (`src`, `apps/web`). A pgTAP test waits while its block has
new migrations to copy.

## Lint rules

Genesis's lint rules for apps ship with the CLI, as ESLint flat-config pieces from
`@marktiderman/genesis-cli/eslint` (for `require` and `import`). An app spreads them into its
`eslint.config.js` once, and every CLI release it installs brings new and changed rules, with no
edit to the config. They ship from the CLI rather than a package of their own because every
Genesis app, web or native, already has `@marktiderman/genesis-cli` in its devDependencies (the
[genesis-upgrade workflow](../../docs/APP-CI.md) needs it), so nothing new is installed.

```js
// eslint.config.js (CommonJS, as Expo writes it)
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const { genesis } = require("@marktiderman/genesis-cli/eslint");

module.exports = defineConfig([expoConfig, ...genesis("native")]);
```

In an ES module config: `import { genesis } from "@marktiderman/genesis-cli/eslint"`.

| Export | What it is |
| --- | --- |
| `genesis(platform, options?)` | Every Genesis piece for `"native"` or `"web"`. Spread this one, so pieces a release adds arrive too. `"native"` is `testing`; `"web"` is empty for now (Testing Library for React keeps `render` and `fireEvent` synchronous, so the RNTL await rules don't apply), and is there so web rules arrive when Genesis has some. |
| `testing(options?)` | React Native Testing Library 14's await rules, for test files (`TEST_FILES`: `**/__tests__/**` and `*.test.*`). RNTL 14 made `render`, `renderHook`, `fireEvent`, `act`, `rerender` and `unmount` async; left unawaited, a test reads the screen before React updated it. It turns on testing-library's `await-async-events` with `eventModule: ["fireEvent", "userEvent"]`, and a `no-restricted-syntax` rule for what the plugin has no rule for: `render`, `renderHook`, expo-router's `renderRouter`, the starter's `renderApp` and `act`; `rerender` and `unmount` as methods and destructured; and a chained `userEvent.setup().press(…)`. Each is flagged as a statement, a declaration or an assignment whose promise is dropped. |
| `rntlAwaitSelectors(options?)` | Those `no-restricted-syntax` entries, for an app that sets its own `no-restricted-syntax` on test files: a later setting of a rule replaces an earlier one, so spread these into yours. |

Options: `renders` (the app's own helpers that wrap `render`, checked like it:
`genesis("native", { renders: ["renderWithStore"] })`), `testFiles` (other test globs) and
`testingLibrary` (the plugin, when the config loads it itself).

`testing` needs `eslint-plugin-testing-library` (7 or later) in the app's devDependencies, an
optional peer dependency of the CLI. A flat config's plugins are objects, not names ESLint looks
up, so the piece loads the plugin itself when it's built (never on import): from the app (the
working directory, so it's the copy the app's own config would load), then from the CLI. When
it's missing, the config fails to load with a message saying to install it.

`genesis upgrade` adds the pieces to an app made before they shipped: the
`genesis-cli-eslint-config` codemod (see [genesis upgrade](#genesis-upgrade)) runs when the app's
CLI moves to 1.20.0.

## Expo config plugin

`withGenesis()` keeps an Expo app's `app.config.ts` to a name, ids and plugins:

```ts
// app.config.ts
import type { ExpoConfig } from "expo/config";

export default (): ExpoConfig => ({
  name: "My App",
  slug: "my-app",
  scheme: "myapp",
  ios: { bundleIdentifier: "com.example.myapp" },
  android: { package: "com.example.myapp" },
  plugins: ["expo-router", "@marktiderman/genesis-cli"],
});
```

Install the CLI in the app (`pnpm add -D @marktiderman/genesis-cli`); Expo finds the plugin
through the package's `app.plugin.js`. To pass options, use `["@marktiderman/genesis-cli", { … }]`,
or call it yourself: `import { withGenesis } from "@marktiderman/genesis-cli/expo"`.

| Step | What it sets | Option to turn it off |
| --- | --- | --- |
| App variants | `APP_VARIANT` = `development` / `preview` / `production` (default) suffixes `ios.bundleIdentifier` and `android.package` with `.dev` / `.preview`, `name` with ` (Dev)` / ` (Preview)` and each `scheme` with `-dev` / `-preview`, so the three install side by side and a `scheme://` link opens the build it names (production keeps the base scheme). Any other value fails. A value that already ends in the suffix is left alone. Change the suffixes with `variants: { development: { id: ".debug", name: " (Debug)", scheme: "-debug" } }`. | pass `variant: "production"` |
| Links | `ios.associatedDomains` (`applinks:` and, unless `links.webcredentials` is `false`, `webcredentials:` per host) and one Android `intentFilters` entry with `autoVerify`, from the `links` block of `genesis.config.json`. | `links: false` |
| Privacy manifest | `ios.privacyManifests.NSPrivacyAccessedAPITypes` for the packages in `dependencies`: `@react-native-async-storage/async-storage` needs FileTimestamp, reason `C617.1` (what its own `PrivacyInfo.xcprivacy` declares). | `privacyManifest: false` |
| Export compliance | `ios.config.usesNonExemptEncryption = false`. | `exportCompliance: false` |
| Runtime version | `runtimeVersion: { policy: "fingerprint" }`. | `fingerprint: false` |

The app's own values always win: the plugin fills gaps and appends to lists, merges privacy
reasons into an entry the app already declares, never overwrites or removes anything, and
running it twice changes nothing.

### Setting APP_VARIANT

`APP_VARIANT` has to be the same wherever the config is evaluated for a build, not only in
`eas build`. `eas update` and EAS fingerprint checks evaluate the config too, and they don't read
the `env` of a build profile in `eas.json`. If an update is published without the variant, it is
built for the production ids and runtime, and preview and development builds never receive it.

Set it per EAS environment instead, so builds, updates and fingerprints all see it:

```bash
eas env:create --environment preview --name APP_VARIANT --value preview --visibility plaintext
eas env:create --environment development --name APP_VARIANT --value development --visibility plaintext
```

Point each build profile at its environment (`"preview": { "environment": "preview" }`), and
publish with `eas update --environment preview` (SDK 55 requires `--environment`). On SDK 54 or
earlier without EAS environments, set it on the command line every time:
`APP_VARIANT=preview eas update --branch preview`.

### Links

The `links` block in `genesis.config.json` is validated by the same loader the doctor uses, so a
bad block fails `genesis doctor` too:

```json
{
  "links": { "hosts": ["example.com", "app.example.com"], "paths": ["/invite", "/c"], "webcredentials": true }
}
```

`hosts` are bare lower-case host names (`*.example.com` allowed; no scheme, path or port);
`paths` are optional prefixes, each starting with `/`; `webcredentials` (default `true`) adds the
`webcredentials:` domains for password autofill. Set it to `false` if the site doesn't share
credentials with the app.

The web side has to list every variant you want links to open, because each variant is a
different app to Apple and Google:

- `/.well-known/apple-app-site-association`: one app id per variant, `TEAMID.com.example.myapp`,
  `TEAMID.com.example.myapp.dev` and `TEAMID.com.example.myapp.preview`, under `applinks` (in
  `details[].appIDs`) and, when `webcredentials` is on, under `webcredentials.apps`.
- `/.well-known/assetlinks.json`: one entry per package (`com.example.myapp`,
  `com.example.myapp.dev`, `com.example.myapp.preview`), each with that build's own signing
  certificate SHA-256 fingerprint (`eas credentials` shows it).

A variant the web files leave out installs fine, but its links open in the browser.

### Determinism

The plugin reads exactly two committed files in the project root, `genesis.config.json` and
`package.json`, and one environment variable, `APP_VARIANT`. It makes no network calls and reads
no clock or other environment, so for a given commit and `APP_VARIANT` it always gives the same
config. That makes the EAS fingerprint (`runtimeVersion` policy `fingerprint`) stable only when
`APP_VARIANT` is set the same way in every place the config is evaluated: builds, `eas update` and
fingerprint checks (see [Setting APP_VARIANT](#setting-app_variant)). Keep the rest of the config
in committed files too.

`@expo/config-plugins` and `@expo/config-types` are optional peer dependencies used for types
only; the plugin bundles neither and has no runtime dependency on them. Node 20.19 or 22.12+ is
needed (Expo `require()`s `app.plugin.js`, which is an ES module).

## Settings in comments

Put labels and widgets next to the schema, in table and column comments:

```sql
comment on table public.customers is
  'Customers of the business. @genesis {"label": "Customers", "labelField": "name"}';
comment on column public.customers.notes is
  'Private to staff. @genesis {"label": "Internal notes", "widget": "textarea"}';
```

The text before `@genesis` stays the description. Tables take `label`, `labelField`, `noun`,
`nounPlural` and `description` (strings). Columns take `label`, `description` and `widget`
(strings), plus `readonly` (true for a column only the server writes: a UI shows it read-only) and
`sensitive` (true to keep it out of lists, exports and previews unless a screen asks). Anything
else is an error that names the table or column. These settings are generator input only: the
checked-in file is what ships.

Each resource is emitted as its own `as const satisfies ResourceContract<Row>` constant (so a bad
setting, like an unknown `widget`, fails to compile), with a row type and a field-name union
(`PublicBrandsField`), and `contracts` collects them by `schema.table`.

## genesis build-stamp

`genesis build-stamp [--out build-metadata.json] [--channel <name>] [--app-version <v>]` writes the
build's metadata as JSON: `version` (the app's package.json), `commit` and `branch` (GitHub
Actions' or EAS Build's environment, else git), `builtAt` and `channel` (`--channel`, else
`GENESIS_CHANNEL`); anything unknown is null. On a pull request the commit is the PR's head (from
GitHub's event), not the temporary merge commit. The OTA number and release aren't stamped yet. The app passes it to genesis-native's
`createUpdates({ buildMetadata })` and genesis-support's `nativeSections({ buildMetadata })`, so the
devtools overlay and the context dump show it. Run it before the bundle is made: an app's
`eas-build-post-install` script (EAS Build runs it in every build), and before `eas update`. It is
not part of `withGenesis()`, which stays deterministic so the runtime fingerprint holds.

## genesis settings sync

Writes the app manifest (genesis-supabase's settings block, `genesis_app_manifest`) through the
linked Supabase project: the Genesis packages installed and their versions, the preset, the
`settings` of genesis.config.json and the settings catalogue the installed packages declare.
`set_genesis_setting` checks every value a platform admin sets against that catalogue, and refuses
every value until the manifest is written, so run it on every deploy, after the migrations:

```bash
supabase db push
genesis settings sync            # --app-id <id> when package.json's name isn't one
genesis settings sync --yes --project-ref abcdefghijklmnopqrst   # in CI: no question, an explicit project
genesis settings sync --print    # the SQL, for a pipeline that runs it with psql
```

An app without the settings block (no `genesis_settings` table) is skipped with one line and
exit 0, so a deploy step can run it in every app.

It names the project it writes to (the linked one, or `--project-ref`) and asks before writing;
`--yes` skips the question, and without a terminal it is required. It refuses a `preset` that
isn't one of the presets rather than store `max`. It runs `supabase db query --linked` (as
`genesis doctor --database` does; on Windows through a temp file, not `/dev/stdin`), so the CLI
handles no key. A server can write the same row at start with genesis-supabase's `writeAppManifest`.

The manifest's catalogue carries each key's declaration (default, scope, bounds, summary, the name
and store of a secret it needs; never a value): the app's Settings screen rebuilds its catalogue
from it, so sync again after upgrading.

## genesis settings init

Adds the in-app Settings screen's server to a web app: one route that serves genesis-supabase's
`createSettingsHandler` (`@marktiderman/genesis-supabase/settings/server`), the app host of
`<GenesisSettings>`. The framework comes from package.json: Next.js (`app/api/genesis/settings/route.ts`),
TanStack Start (`src/routes/api/genesis/settings.ts`), React Router (a resource route,
`app/routes/api.genesis.settings.ts`) or Expo Router (`app/api/genesis/settings+api.ts`, which
needs `web.output: "server"`).

```bash
genesis settings init                       # --host next|tanstack-start|react-router|expo, --route /api/admin/settings
```

The route uses the project's URL and publishable key, never the service-role key: every call runs
as the signed-in person, so the database decides what each person may read and change. It never
overwrites a file (`--force` does), and prints what is left: the packages to install, the
migrations (genesis-supabase's `settings-host` block) and where to mount the screen.

## genesis doctor

`genesis doctor` checks that an app uses Genesis instead of working around it. Every built-in
rule is derived from what is installed, never from a list in the CLI: the components and
exports come from `@marktiderman/genesis-ui`'s type declarations (every subpath), the tokens
from the design system's theme stylesheets (`dist/themes/*.css`: `genesis.css` and the
Tailwind v4 bridge `genesis-tailwind4.css`), and the palette from the app's `tailwindcss/colors`.
Upgrading Genesis upgrades the checks.

| Option | |
| --- | --- |
| `--strict` | Fail on warnings too. `info` findings never fail. |
| `--verbose` | List the Genesis components no file imports, not only their count. |
| `--json` | Print `{ ok, genesis, errors, warnings, infos, findings, unused }`; each finding has its `level` (`error`, `warn` or `info`). Build output is captured, not streamed. |
| `--build` | After the checks, run `doctor.build` commands, or the app's `typecheck` then `build` scripts. A build that itself runs the doctor doesn't recurse. |
| `-c, --config <path>` | Config file. Default: `genesis.config.json`, then the `genesis` key of package.json. |
| `-d, --dir <dir>` | The app's folder (default: cwd). |
| `--print-genesis` | Print the components, tokens, raw tags, palette and companion packages' components read from Genesis, and exit. |
| `--base <ref>` | The git ref change checks compare against: the packages pack's edited-migration check and the [ratchet](#the-ratchet) (`newOnly` rules keep their level only in new files and in files whose count of their findings grew since the merge base; the rest are `info`). |
| `--offline` | Don't reach npm, the advisory endpoints or the secret stores: [`genesis-behind`](#genesis-behind) reads only its cache, and `secret-missing` isn't checked. Also when `npm_config_offline=true`, or for good with `doctor.network: false` in the config. The Vite plugin never reaches them. |
| `--database` | Also check the settings' database layer (`genesis_settings`) through the linked Supabase project (`supabase db query --linked`). Read anyway when the app is linked (`supabase link`) and the network is on. |

Every finding names its fix (`fix` in `--json`; ` → genesis fix <id>` in the report when one runs): see [genesis fix](#genesis-fix).

Exit codes: `0` pass, `1` findings, `2` the doctor couldn't run (bad config, Genesis not installed or not built). With the app's dependencies not installed, the message gives the install command.

### Guards: what Genesis requires, and what the app chooses

A Genesis install is a recipe. The app can install and configure everything, and nothing refuses
its work unless Genesis requires it of every app or the app chose it.

- **Required.** A short list in `src/doctor/guards.ts` (`REQUIRED_GUARDS`), each with the concrete
  harm it prevents: a security hole, production data loss or a broken production release. The
  doctor's required rules run in every app their surface applies to (`always`; `database` when
  `supabase/migrations` exists or the supabase pack is listed; `native` when `eas.json` exists with
  genesis-ui-native installed, or the native pack is listed), whatever `packs` says. Config can't
  lower or switch one off: a `rules` or `packageRules` entry for it is refused. One finding can
  still be excepted with an `allow` entry and its reason; the entry names that finding (a
  `match`, or one `file`, not a glob or a folder; a file entry that covers several of its findings
  covers none and is reported as `invalid-setting`), and the ratchet never lowers a required finding.
  `genesis guards` lists every exception. Some rules are required only for their errors (`genesis-behind`'s high or critical
  advisories, not how far behind the app is); their other findings follow the rule's pack. The
  list also names the guards outside the doctor (the AI package's consent and caller reads, the
  fetch and path guards, the CI templates' typecheck, tests and pgTAP, `genesis repo protect`).
  It changes only in a major release, with the harm stated.
- **Config validation** (`invalid-setting`, `extension-invalid`, `plugin-error`,
  `package-rules-invalid`, `build`): always on. A config Genesis can't read would silently switch
  something off.
- **Everything else is opt-in**, by pack. With `doctor.packs` left out, no opt-in rule runs.

| Pack | What it holds |
| --- | --- |
| `recommended` | Correctness with few false positives: `undefined-token`, `iso-date-slice`, `version-skew`, `peer-range-mismatch`, `deprecated-import`, `migration-drift`, the settings checks, `genesis-config-unknown-key`, `database-elsewhere`, how far `genesis-behind` the app is, dev-only `duplicate-genesis-package` copies. |
| `design` | How screens are built: `local-primitives`, `forbidden-import`, `raw-tag`, the colour rules, `shadowed-export`, the route rules, `app-part-*`, `custom-view-states`, `client/*`, `figma-routes`, and every Genesis package's `prefer` rules except the required and security ones. |
| `process` | The repository's housekeeping: `missed-value`, `agent-guide-stale`, the overlay rules, `lock-files`, `stale-exception`, `stale-extension`, `extension-added`, and the ratchet over the config (`allow-grew`, `rules-weakened`, `ratchet-skipped`). |
| `security` | `data-api-schemas`, `data/declared-access`, `data/access-rule-tests`, and the security-adjacent package rules (`forms/server-check-on-server`, `connect/secrets-use-connect`, `supabase/client-from-genesis`). |
| `supabase`, `native`, `packages` | The surface packs' other rules (see [Rule packs](#rule-packs)). |

`doctor.rules["<id>"]` turns one rule on (at the level you give) without its pack, or sets an
on rule's level, or switches it off. The app's own rules (its `patterns`, `plugins` and local
packages' rules) always run: the app wrote them.

```json
{ "doctor": { "packs": ["recommended", "design", "supabase"], "rules": { "iso-date-slice": "error", "page-layout": "off" } } }
```

An upgrade never turns an opt-in guard on by itself: a rule added to a pack ships at `warn` or
`info`, and its first error-level release is a major. A change to the required set is a major,
with its harm in the changelog.

**See them all:** `genesis guards` (below).

### genesis guards

Lists every guard in the app and its repository, and never fails on what it finds:

- the surfaces Genesis detected, and why;
- the required set, by surface, each with its harm, whether it applies here and its exceptions;
- config validation;
- every opt-in rule by pack: whether it runs, at what level, where that is set (`doctor.packs`,
  `doctor.rules` or `doctor.packageRules` in genesis.config.json) and how to turn it on;
- the app's own rules, `allow` exceptions and the ratchet;
- outside the doctor: the repository's rulesets (required checks, no force push, pull request
  rules; read through `gh` unless `--offline`), every workflow job (listed, not classified: any
  job can fail a check), Claude Code hooks and deny rules, git hooks (`core.hooksPath`), the Vite
  plugin, and `vercel.json`'s build and ignore commands.

| Option | |
| --- | --- |
| `--json` | Print the listing as JSON, for agents. |
| `--offline` | Don't ask GitHub for the rulesets. |
| `-c, --config <path>`, `-d, --dir <dir>` | As for `genesis doctor`. |

Exit codes: `0`, or `2` when the config can't be read.

### Rules

Each rule's level below is the level it reports at once it runs (see [Guards](#guards-what-genesis-requires-and-what-the-app-chooses) for which run by default).

| Rule | Level | What it flags |
| --- | --- | --- |
| `local-primitives` | error | A local primitive folder (`src/components/ui` by default; `localPrimitiveDirs`): where a shadcn starter copies the primitives Genesis already has. The app's own components live in any other folder. |
| `forbidden-import` | error | `@radix-ui/*`, local `components/ui/*` (alias or relative), `@/lib/utils`, plus your `forbiddenImports`. |
| `raw-tag` | error | A raw JSX tag Genesis has a component for: any of `button input textarea select label table dialog progress details summary` with a same-named Genesis export, plus `hr` → `Separator`. JSX files only; `rawTags` adds or removes mappings. |
| `palette-color` | error | Tailwind palette utilities (`bg-red-500`, `hover:text-slate-700/50`, `text-white`). Use semantic tokens. |
| `arbitrary-color` | error | Arbitrary color values (`bg-[#f00]`, `text-[rgb(1,2,3)]`). |
| `raw-color` | error | Hex and `rgb()/hsl()` literals in code and CSS, via the same lexer as the repo's `check:token-usage` (comments, issue refs and `hsl(var(--x))` are fine). A brand file that defines token values needs an `allow` entry. |
| `undefined-token` | error | `var(--x)` where the theme doesn't define `--x`. Tokens declared in the app's CSS (or only `tokenFiles`), inline style custom properties and the variables the app's brands write at run time (`appBrands`) count as defined; `--tw-*` and `--radix-*` are ignored. |
| `shadowed-export` | error | An exported value named like a Genesis export (`export function Button`). Reuse or extend it. A wrapper of that very component is fine: a file that imports it from the component package under another name and uses that name as code (`<G`, `G(`, `G.x`, or passed as a value; a comment, a string or JSX text doesn't count), as the client layer's `ResourceView` and `RecordView` do. |
| `duplicate-genesis-package` | error / info | Required (its errors). More than one copy of a `@marktiderman/genesis-*` package that the app can load, with each copy's path, version and the ranges that asked for it. Found by resolving the app's dependency graph the way Node does, from each package's real folder (starting from the app's own `package.json`), so npm/yarn/bun hoisted and nested trees, pnpm's `.pnpm` store (in the app, or at the workspace root above a sub-app) and bun's isolated `.bun` store all count; a store entry nothing resolves to is ignored. Two copies are two module instances: a `DataProvider` from one is invisible to hooks from the other. A copy reached only through dev tooling (the app's `devDependencies`, or anything under `@marktiderman/genesis-cli`, wherever it's listed) is `[dev only]`: every path to it from the app runs through declared tooling (test runners, `@types/*`, linters and formatters, compilers and bundlers, Storybook, release tools, or the CLI). Other devDependencies count as runtime: a bundler ships what the app imports from them. When exactly one copy is reached from a declared runtime dependency and every other copy is dev-only, the finding is `info` (it can't split the app's contexts). Anything else is an error, a copy reached through an undeclared hoisted package included. An app with no runtime dependencies at all (a bundled SPA listing everything in `devDependencies`) has its devDependencies taken as runtime. A copy that only walking up the folders finds is left out: in an app with its own install inside another app's folder (a lockfile of its own, like `apps/mobile`), a peer dependency the app doesn't declare or install is unmet rather than met by the parent's copy, and the parent's CLI isn't followed unless the app declares it. A regular dependency that resolves up to the parent still counts. |
| `peer-range-mismatch` | warn | An installed Genesis package's `peerDependencies` range on another Genesis package that the copy it resolves (looked up from its own folder, as Node does) doesn't satisfy: the package, the range and the installed version. Missing peers and non-semver ranges (`workspace:*`) are skipped. Ranges are read with npm's grammar (`^ ~ x - ||`, prereleases only when the range names one). A mismatch inside a dev-only copy (the CLI's own tree) is `info`. |
| `hand-rolled-sub-nav` | warn | A route under the layout that renders `AppShell` that switches its sections with its own page-level `<TabsList>` or `<SubNavTabs>`, when the installed Genesis has `useAppShellSubNav`. Tabs inside a card, dialog, sheet, popover, accordion, panel, table or another tab's content are fine, as are pages that call the hook. Use `useAppShellSubNav(items, { mode: "tabs" })`, `AppShellPageHeader` and `AppShellSubNavEnd` from `@marktiderman/genesis-ui/layout` ([sub-navigation](../ui/SKILL.md)). |
| `local-genesis-copy` | warn | An app component definition named like a component of `uiPackage` or of `componentPackages` (forms-studio's `ResourceHeader`, `SettingsSection`, `ResourceSettingsPage`, `HeadlineNumbers`, `SummaryCard`, `ShareDialog`, …): "Genesis already has X". A definition renders JSX, isn't in a file that imports the Genesis one, and is exported or lives outside the routes folder; a route's own non-exported functions and anything passed as `component` / `errorComponent` / `pendingComponent` / `notFoundComponent` (TanStack's `FormError`) are not copies. An exported genesis-ui value is `shadowed-export` instead; `const X = lazy(() => import("@marktiderman/genesis-…"))` is fine. |
| `page-layout` | warn | A route inside the AppShell (under the layout route that renders it) that renders no Genesis page layout (the `…Page` / `…PageShell` components `uiPackage` and `componentPackages` export, not `BreadcrumbPage`) itself, through one local import, or from a layout route around it (`my/route.tsx` supplying `DetailPage` covers `my/index.tsx`). A `…Page`, `…Screen` or `…Workspace` imported from any Genesis package counts. Routes outside the shell (sign-in, landing, public forms) aren't checked until Genesis ships layouts for them. Layout-only (`route.tsx`, `__root`, `<Outlet>`) and redirect-only routes are skipped; off with the `native` pack (see `native-screen-layout`). |
| `core/views-stay-platform-neutral` | warn | Declared by genesis-core (see [Package rules](#package-rules)). A `*.view.ts` file (a view description web and native share) that imports a platform module: a router (`react-router*`, `@tanstack/react-router`, `@tanstack/react-start`, `next`, `expo-router`), `react-dom`, `react-native` or `react-native-*`, `expo*`, icon sets (`lucide-react`, `lucide-react-native`), or Genesis UI (`genesis-ui`, `genesis-ui-native`, `genesis-native`). Direct imports only: keep what the view imports platform-neutral too. |
| `cli/sentry-source-maps` | warn | Declared by genesis-cli itself (`genesis.doctor.plugin`, see [Package rules](#package-rules)), so every app with the CLI runs it, web and native. In an app with an `@sentry/*` package, each piece readable stack traces need (its `subject`): `metro`, a Metro config that doesn't build on `getSentryExpoConfig` (`@sentry/react-native/metro`), so bundles carry no Debug IDs; `expo-plugin`, no `@sentry/react-native/expo` plugin in the Expo config, so builds upload no source maps; `update-uploads`, a workflow (the app's or its repository's `.github/workflows`, `.eas/workflows`) that publishes updates (`eas update`, an EAS `update` job) without uploading their source maps (`sentry-expo-upload-sourcemaps`, `upload_sentry_sourcemaps: true`); `vite`, a web app's Vite config without `@sentry/vite-plugin` or a framework wrapper (`sentryTanstackStart`, `sentrySvelteKit`…). The first three only with `@sentry/react-native`. Comments don't count. An app whose genesis.config.json `observability.sentry` has an empty organization or project gets one `info` instead. Fix: `cli/sentry-source-maps`. |
| `iso-date-slice` | warn | A day cut from an ISO timestamp: `.toISOString().slice(0, 10)`, `.substring(0, 10)`, `.substr(0, 10)`, `.split("T")[0]` or `.split("T").at(0)`. That's the day in UTC, which for an evening in the Americas is already tomorrow. Use `personDay(person)` or `dayIn(zone)` from `@marktiderman/genesis-core/dates`. Test files are skipped; where UTC is what you mean (a log name, a UTC report), allow it with a reason. |
| `resource-view-tree` | error | A `<ResourceView>` or `<ResourcePage>` with `tree` and `pagination="server"` or `"cursor"` (bare or in braces). A tree is built from every row on the client, so the screen throws when it renders. Leave `pagination` unset. Only the tag's own attributes count, not a `tree` inside an expression. ([Tree mode](../../docs/RESOURCE-VIEW.md#tree-mode)) |
| `studio-server-auth-import` | warn | An import of a studio-server file the package doesn't export (`@marktiderman/genesis-data-server/dist/…`, `/src/…`, `/lib/…`), or a CommonJS `require("@marktiderman/genesis-data-server")` of the ESM-only root. Besides the doctor's scan it reads the app's `.cjs` and `.mjs` files (tests skipped), where a `require` usually is. Both fail at run time with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Use `@marktiderman/genesis-data-server/auth`: the token checks and `switchToUser`, for `import` and `require`. An ESM import of the root is fine. |
| `removed-scope-name` | error | A "practice" name genesis-core 2 removed, in a file that imports a Genesis package: a view field's `timeZone: "practice"` (a string value in a view definition), NativeResourceView's `practiceTimeZone`, `resolveZone("practice", …)`, or DisplayTimeZones' `practice`. `defineView` refuses the first when the view loads and the rest are type errors; this lists them in CI. `genesis codemod genesis-core-2-scope-names` rewrites every one. It reads only Genesis API usage, the same shapes the codemod rewrites (see its row above); comments and an app's own `practice` settings, props and `resolveZone` are skipped. |
| `app-part-name` | warn | An app element's own `data-slot` that doesn't start `app-`. An app style reaches an app's own part by name, so it is `app-<name>` and never matches a Genesis part; a name the installed design system's `THEME_PARTS` already uses is called out, since every app style's rules for that part would hit the app's element. Files inside an overlay of the component package are skipped (ADR 0018). |
| `app-part-colors` | warn | In a custom view (a file that renders `<CustomView>` or calls `useCustomView`) or a file with an app part (`data-slot="app-…"`): a colour property (`color`, `backgroundColor`, `borderColor`, `fill`, …) or a Tailwind colour utility with an arbitrary value (`bg-[var(--x)]`) that reads a custom property the theme stylesheets don't declare as a colour role. Take colours from roles (`hsl(var(--primary))`, `bg-primary`), so the app brand and dark mode reach the view. Literal colours stay `raw-color`'s (ADR 0019). |
| `custom-view-states` | warn | A custom view that draws its own loading, empty or error state: a `status === "loading"`, `"empty"` or `"error"` check in a file that renders `<CustomView>` or calls `useCustomView`. `<CustomView>` draws the three states in the app's style; its `loading`, `empty` and `error` props replace one (ADR 0019). |
| `client/layer` | warn | Once the app has a client layer (a `resource-view.tsx` in `src/client/`, or genesis.config.json's `client.dir`): a screen outside it that renders Genesis's `<ResourceView>` or `<RecordView>` directly (`<RecordView>` once the layer has `record-view.tsx`). Screens render the layer's, so the app's defaults reach them (ADR 0020). |
| `client/one-view-per-resource` | warn | Once the app has a client layer: a second `defineView` over the same contract, told apart by where it is imported from (module and name, plus a `["…"]` key), not its spelling. Stories and tests are skipped, and so is a contract bound only locally (a name any function, method, arrow or `catch` binds as a parameter anywhere in the file, defaults and types aside: the skip is file-wide, a missed warning rather than a false one) or by destructuring (`const { tasks } = contracts`): the text can't tell those apart, so they're never counted (a missed warning, not a false one). Keep one view per resource and narrow it on the screen (`preset`, `filter`, `columns`), so its rules can't drift (ADR 0020). |
| `data/declared-access` | warn | A `createSupabaseProvider(…)` call without `access: "declared"` (its resources may read and write their tables with nothing saying so), and a table write in app code (`.from("t").insert/update/upsert/delete(…)`) outside tests and `supabase/`. Declared, each resource names its read (`source`: a view or a function) and its writes (`writes`: named database functions), and opts a table in only with `table: { …, why }`; a direct write that must stay is an `allow` entry with its reason ([DATA-ACCESS.md](../../docs/DATA-ACCESS.md)). |
| `data/access-rule-tests` | warn | An app that configures the Supabase provider (`createSupabaseProvider`) with no test calling `expectAccessRulesCover` (`@marktiderman/genesis-core/testing`). That test reads the provider's options and fails for each declared function (`writes`, `actions`, `source: { rpc }`) whose name no spec it is given carries. It compares names only, so give it the same specs the `accessRules` cases are registered from; the function holds who may call it, and its cases prove who is allowed and who is refused ([DATA-ACCESS.md](../../docs/DATA-ACCESS.md)). |
| `deprecated-import` | warn | A named import of a Genesis export tagged `@deprecated` (or `@stability Deprecated`) in its published declarations. It goes at the next major; the message carries the tag's advice. A whole package can be deprecated too: any import (named, namespace, side-effect, dynamic or `require`) of a package Genesis renamed (`@marktiderman/genesis-features`, now `@marktiderman/genesis-config`) or of one whose installed package.json carries npm's `deprecated` notice is reported once per import, with the notice as the advice. Ratcheted by default: under `--base`, files that didn't change report it as `info`, so an upgrade never fails strict CI on untouched files. |
| `figma-routes` | info | Runs only when genesis.config.json has a `figma` block: [genesis figma:routes](#genesis-figmaroutes) as findings. A configured page the file doesn't have, a route with no frame, navigation with no hotspot and a `// figma:` id that isn't the route's frame are `info`, `warn` under `--strict`; frames with no route, hotspots to them and navigation that isn't a string literal are always `info`, by design. Never `error`. Invalid JSON or a bad `figma` block in genesis.config.json is one `warn` naming the file. Without `FIGMA_ACCESS_TOKEN`, or when the API can't be read or doesn't answer within 30 seconds, one `info` notice. The Vite plugin and `genesis upgrade` skip it (it reads the network). |
| `stale-exception` | warn | An `allow` entry that no longer matches anything, or a `packageRules` entry that names no rule an installed package declares (a typo there would change nothing). An id in the namespace of a package with a `plugin` isn't checked, since a plugin's ids aren't known until it reports. |
| `stale-extension` | warn | A [declared extension](#declared-extensions) whose file no longer has a finding of its rule; remove it. Not reported while the rule is `off`. |
| `extension-invalid` | error | A [declared extension](#declared-extensions) the doctor can't accept: its rule declares no extension points or `buildsOn` isn't one, its file doesn't import `buildsOn` from a Genesis package, `buildsOn` is what a package rule replaces, or something in the file flags it. The findings it would cover stay. `rules` and `allow` can't name it. |
| `extension-added` | info | Under `--base`: a declared extension the doctor settings at the merge base didn't have (every one, when the base had no doctor settings), with its reason. The report's summary lists them all, and the pull request's review is where each is accepted. Never fails. |
| `package-rules-invalid` | warn | An installed or local package's `genesis.doctor` declaration (or its plugin) that doesn't validate: its rules don't run; the rest of the doctor does. Read forward-compatibly, since a package can be newer than the CLI: an unknown key is ignored, and a `prefer` rule or primitive that doesn't validate is skipped on its own, each with this warning. An unknown key on a `prefer` rule itself or in its `unless` could narrow where it applies, so that rule is skipped whole rather than run wider; an unknown key in `forbid` is only dropped. It is never an error, so a package upgrade can't break an app's build. See [Package rules](#package-rules). |
| `agent-guide-stale` | warn | The agent guide `genesis agents` wrote (`.claude/skills/genesis/SKILL.md` and the `genesis-primitives` block in AGENTS.md) doesn't match the installed packages, one of the two is missing, or the block's markers are broken (one missing, repeated or out of order; `genesis agents` then writes nothing). An app with neither isn't checked. Line endings don't count. |
| `database-elsewhere` | warn | An app whose `genesis.config.json` `supabase` setting puts its database files in another app (`{ "app": "../app" }`) or nowhere (`false`): **warn** when the named app has no `supabase/` folder, and when this app still has one (`add`, `migrate` and `upgrade` never plan it, so it's a second, unused copy). The supabase pack doesn't run in such an app. |
| `genesis-config-unknown-key` | warn | A top-level key in `genesis.config.json` that no Genesis tool reads (a typo such as `presets` or `setting`), which would otherwise do nothing, silently. The message names the closest known key. The known keys are a hand-kept list, `GENESIS_CONFIG_KEYS` in `src/doctor/settings.ts`: a block or tool that adds a top-level key adds it there in the same change, or every app using it gets this warning. |
| `invalid-setting` | error / info | The settings layers against the settings catalogue the installed Genesis packages declare (package.json `genesis.settings`, the shape `defineSettings` takes): `genesis.config.json`'s `preset` and `settings`, and the database layer (`genesis_settings`) with `--database` or a linked project. **error**: a setting no installed package declares, a value that doesn't fit its key's type or bounds, a database row a lock or a scope refuses, a package declaration that can't be used, or two packages declaring the same key. **info**: the database layer couldn't be read. The file's shape (`namespace.key` names, a boolean `locked`, a known preset) is checked when the config is read, so a malformed one stops every command. |
| `setting-requires` | warn | A key that is on while a key it `requires` is off, reported where that key's value comes from: `genesis.config.json`, or `genesis_settings` for a database row (a platform admin's, changed on the Settings screen). |
| `setup-incomplete` | info | A key with a `setup` step or a secret it `needs` that isn't set yet (its default is `null`): the feature stays dormant, and the finding names `genesis setup --step <id>` (or, for a key with no step, the setting and secret to set). A `planned` key (declared, nothing reads it yet) is never reported. Nothing fails. |
| `secret-missing` | warn / info | A secret the app needs isn't in its store, checked by name only (never a value) through your own signed-in CLIs, only when the network is on. Needed: the secret of every settings key that is on (`needs`, in its `store`), and every secret a deployed Edge Function reads (`functions[].secrets` of a block whose function is in `supabase/functions/`), except one only dormant keys declare; a `planned` key (declared, nothing reads it yet) is always dormant. Stores: `edge` (`supabase secrets list`), `vault` (`vault.secrets` names through `supabase db query --linked`, which goes through the Management API), `ci` (`gh secret list`, in `release.environment` when the app has a release lane; and `eas env:list` when it has `eas.json`), `server-env` (can't be read). **info**: a store that couldn't be checked (a tool missing or signed out, the app not linked). |
| `platform-admin-missing` | warn / info | The app has genesis-supabase's default platform-admin list (migration 0022's copy), no `private.genesis_platform_admin` hook of its own, and the list is empty, so nobody can change a setting or answer support tickets. Read with the database layer (`--database`, or a linked project when the network is on). **info**: the list couldn't be read. |
| `migration-pending` | error | Required. A package migration of one of the app's blocks (`genesis.lock.json`) that isn't in the app yet, as `genesis migrate --dry-run` reports it: the database the app deploys lacks what the installed package needs. Fix: `migrate.copy` (`genesis migrate`). An app whose lock lists no blocks, or whose database files live in another app, isn't checked. |
| `migration-drift` | warn | A copy of a package migration the app edited, one whose package text changed since it was copied, or a same-named file with other text (unless another file carries the migration's header: that one is the copy, and a same-named draft beside it is the app's own), with no forward migration carrying it. A copy that differs from the package only in SQL comments (`--`, `/* */`, outside strings and dollar-quoted bodies) and whitespace is current, not drift. An applied migration is never rewritten. Fix: `migrate.forward` (guided: `genesis migrate --forward` writes the stub, you fill it in); when several files hold the migration and their headers can't tell which is the copy, giving exactly one of them the migration's `genesis-migration` header clears it instead. |
| `actions/decouple` | info | Always on, never fails (`doctor.rules` can only turn it off). A screen writes a table (`.from(t).insert/update/upsert/delete`) or calls `.rpc(fn)` itself: declare the write as an action and run it with `useAction` ([docs/INVENTORY.md](../../docs/INVENTORY.md)). |
| `actions/combine` | info | Always on, never fails. Two or more resources each write two or more of create, update and delete by hand, with no `resourceActions(view)`: the defaults give each of them all three in one line. |
| `actions/package-verbs` | info | Always on, never fails. The app calls a Genesis package client's write method that the package ships as an action (its package.json `genesis.actions`): run the package's action. |
| `genesis-behind` | info / warn / error | The installed `@marktiderman/genesis` release against npm's latest, and the advisories published for the installed Genesis packages. See [genesis-behind](#genesis-behind). |
| `lock-files` | warn / info | `genesis.lock.json` against the files on disk. **warn**: a file the lock owns is missing; `genesis upgrade` never brings a deleted owned file back, so a lock naming files that aren't there passes every upgrade silently. A file you deleted on purpose gets `"deleted": true` in its lock entry: the warning stops and upgrade still leaves it deleted. **info**: a locked file whose checksum differs from the lock's (an app edit, which upgrade three-way merges the next version into, or one waiting on its `.genesis-next`); a file marked deleted that is back; a locked block whose `starter.config.ts` switch is off (upgrade and migrate leave it out, and its files aren't checked); files under `supabase/` the lock still lists in an app whose database lives elsewhere (upgrade leaves them alone, so delete the entries). Also `bun.lock` (at or above the app, with or without `genesis.lock.json`), **warn**: a nested copy of a Genesis package at another version than the root's, when the root's version satisfies the range of the package it's nested under. Bun keeps it across installs, so the app runs two copies; the finding names the entry to delete, then reinstall (`genesis upgrade` does both). |
| `ratchet-skipped` | warn / error | `--base` was given, but git couldn't compare (not a repository, or the ref isn't fetched). A warning when only the ratchet was skipped (every rule ran at its full level); an error when the config file holds `allow`, `rules` or `packageRules`, which then went uncompared. In CI, check out with `fetch-depth: 0`. |
| `allow-grew` | error | Under `--base`: an `allow` entry (its rule, file and match) that the doctor settings at the merge base didn't have. The list only shrinks. Rewording a `reason` is fine. The base's settings are found as the doctor finds them (genesis.config.json's `doctor`, else package.json's `genesis.doctor`), so moving them between the two compares as usual; when the base had none (adopting the doctor), nothing is compared. |
| `rules-weakened` | error | Under `--base`, comparing the app's settings with the base's only (never with a rule's own level, which a package upgrade may change): a rule the base's `rules` or `packageRules` set that this branch sets lower, a rule newly set to `off`, or an `exclude` glob a `packageRules` entry gained. A new entry at any other level isn't compared, so pinning a rule its package raised is fine; an entry renamed with its rule counts as new. `files` isn't compared. Not compared when the base had no doctor settings. |

It also prints **Available but unused**: how many Genesis components no file imports (`--verbose`
lists them, `--json` always does), and a **Primitives** line: how many rules the installed packages declare (`genesis catalog` lists
them). Check both before building something.

The route rules (`hand-rolled-sub-nav`, `page-layout`) read the routes
folder (`routesDir`, default the first of `src/routes`, `src/app`, `app`, `src/pages`, `pages`).
**TanStack Router**: flat `a.$id.tsx` or folders, `route.tsx` layouts, `__root.tsx`, `-private`
files skipped, a trailing `_` un-nesting a segment, and `posts.lazy.tsx` paired with `posts.tsx`
as one route (findings point at the lazy file, which holds the component). **Next.js `app/`**
(chosen when the folder has `page` / `layout` files and no `__root`): `layout.tsx` around
`page.tsx`, `[id]` params, `(group)` and `@slot` folders dropped from the path; private
`_folders` and the special files (`error`, `global-error`, `loading`, `not-found`, `template`,
`default`, `route` handlers, metadata files) aren't routes. **Next.js `pages/`**: `_app` is the
layout; `_document`, `_error`, `404`, `500` and `api/` aren't pages.

A route whose component is imported (`component: CoursesPage`, `export { default } from …`)
renders; only a route that renders nothing but `<Navigate>` / `<Redirect>` / `<Outlet>` (or no
component) is redirect-only. A route is a layout when it is a layout file, a pathless `_layout`
route, or renders an `<Outlet>` itself or in the component it imports. `__root` and Next's
`layout` files are pure layouts, as is a pathless route or one whose only markup around the
`<Outlet>` is a wrapper (`<div className="space-y-4"><Outlet /></div>`); a route with content of
its own beside the outlet (text, a heading, a list or table), `posts/route.tsx` included, is a page
too, and `page-layout` and `hand-rolled-sub-nav` check it. Next's `(group)` and `@slot` folders
aren't URL segments, but a group's layout wraps only the routes in that group.

What a route renders is followed through the app's modules up to six deep: the imports of the
components it renders (or names as `component:`), `lazy(() => import(…))` /
`lazyRouteComponent(…)`, re-exports and barrels, through relative paths, tsconfig/jsconfig
`paths` and `baseUrl` (following `extends`, to a file or a package's config), package.json
`imports` and the `@/`, `~/`, `#/` defaults. Imports it only calls (data helpers, hooks) aren't
followed, and an `import(…)` inside a string, comment, template or regex literal isn't one (the
tokenizer reads regex literals and JSX text such as `Rock 'n roll`; a file it can't read for sure
is treated as unknown). An import that is neither an
app file nor an installed or declared package makes that route unsure, and the route rules don't
report it; it never makes a route a layout. Past six modules the trail stops as a one-hop check
would: the route is reported.

`hand-rolled-sub-nav` and `page-layout` are warnings (failures under `--strict`). Opt out with `rules`
(`{ "page-layout": "off" }`) or a justified `allow` entry for one file:

```json
{ "rule": "hand-rolled-sub-nav", "file": "src/routes/_shell/onboarding.tsx", "reason": "A wizard's steps, not sections." }
```

Scanned by default: `src/**/*.{ts,tsx,js,jsx,mts,cts,css}`, skipping tests, `__fixtures__`,
`__mocks__`, `*.d.ts` and `*.gen.*`. Comments are ignored by every rule.

### genesis fix

Every doctor rule declares how its findings are fixed: **auto** (`genesis fix` writes it),
**guided** (it runs what it can, and says what is left for you: a value, a secret, a migration
to fill in) or **manual** (the message says what to do; a rule with no fix gets `manual:<rule>`).

```sh
genesis fix                                   # the fixes the findings declare
genesis fix codemod.scope-names --plan        # the plan and its hash; writes nothing
genesis fix removed-scope-name --yes          # by rule id: plan, apply, verify
genesis fix upgrade.release --yes --expect <hash>   # apply exactly the plan you read
```

| Option | |
| --- | --- |
| `[target]` | A fix id (the report shows it) or a rule id. Without one, the list. |
| `--plan` | Print the plan and stop. |
| `--yes` | Apply without asking. At a terminal it asks; elsewhere, without `--yes`, it prints the plan and the command that applies it. |
| `--expect <hash>` | Apply only the plan with this hash. |
| `--json` | Print the plans (files with their content, commands, secret names) and results as JSON. |
| `--offline`, `-c`, `-d` | As for `genesis doctor`. |

A **plan** lists the files it writes (each with the sha256 of the text it expects to find there),
the commands it runs, the secrets those need (by name only; a value reaches a tool on stdin, never
in its arguments), and what is left to you. Its hash is the sha256 of all of that. Applying plans
again first and refuses when the hash changed (the app changed since you read it), checks every
file still has the text the plan expects before writing any, writes, runs the commands, then runs
the doctor again for the fix's rules. Plans are never written to disk.

- **Writes stay in the app.** A path must be app-relative; a file that is a symbolic link (a
  dangling one included), or a folder that resolves outside the app, is refused, when the plan is
  made and again just before each write.
- **All or nothing for files.** A new file is created only if it still doesn't exist; an existing
  one is written to a temporary file, compared once more, then renamed into place. When anything
  after the first write fails (a write, a command, the fix's own step, the check after), every
  file is put back and every new one removed, and the error says what was written, what ran
  (commands aren't undone) and what was rolled back.
- **Commands** run only through an allowlist (supabase, gh, eas, npx, git and the package
  managers), resolved from `PATH` outside the app and its `node_modules/.bin`, as an argument list,
  never through a shell, with a scrubbed environment (proxies and certificate settings pass
  through). Running them on Windows isn't supported yet: the fix says so, and you run the plan's
  commands yourself.

Exit codes: `0` done or nothing to do, `1` the fix was refused, failed or didn't verify, `2` the
doctor couldn't run.

| Fix | Kind | Rules | What it runs |
| --- | --- | --- | --- |
| `codemod.scope-names` | auto | `removed-scope-name` | The `genesis-core-2-scope-names` codemod. |
| `codemod.features-renamed` | auto | `deprecated-import` (genesis-features only) | The `genesis-features-renamed-genesis-config` codemod; then install. |
| `agents.guide` | auto | `agent-guide-stale` | `genesis agents`. |
| `agents.hooks` | auto | `agent-guide-stale` (`.claude/settings.json`) | `genesis agents --hooks`. |
| `contracts.introspect` | auto | `contracts-stale` | `genesis introspect` from the database (`doctor.contracts`). |
| `migrate.copy` | auto | `migration-pending` | `genesis migrate`. |
| `migrate.forward` | guided | `migration-drift` | `genesis migrate --forward`; you fill in each forward migration. |
| `upgrade.release` | auto | `genesis-behind`, `overlay-behind`, `version-skew` | Plans with `genesis upgrade --dry-run`; applies `genesis upgrade --pr`. The pull request is never merged for you. `genesis-behind` moves to the latest release; the others re-align on the installed one. With uncommitted changes (or outside git) the plan says so and runs nothing. |
| `settings.remove-unknown` | auto | `invalid-setting` (an undeclared key) | Removes the key from `genesis.config.json`, keeping its format: only when the settings catalogue read completely (every Genesis package in package.json installed, every declaration readable), and never a locked key. Otherwise the finding says it's "not certain" and the fix is `settings.review`. |
| `settings.reset` | guided | `invalid-setting` (a value in `genesis.config.json` that doesn't fit) | Takes the value out, so the key takes its default; or you set one that fits (the plan says what does). |
| `settings.review` | manual | `invalid-setting` (the rest in `genesis.config.json`: an unknown key that isn't certain or is locked, a legacy `preset`/`settings` key) | Lists the settings only you can correct. |
| `settings.requires` | guided | `setting-requires` (in `genesis.config.json`) | Turns on the boolean keys the setting requires; a locked or non-boolean one, or turning the setting off instead, is yours. |
| `settings.setup` | guided | `setup-incomplete` | Prints the dormant checklist: `genesis setup --step <id>` for each feature, or the setting and secret to set yourself. Runs nothing. |
| `secrets.set` | guided | `secret-missing` | Sets each missing secret by name through your signed-in CLIs: `supabase secrets set --env-file /dev/stdin` (edge, one single-quoted dotenv line; a value with a quote or a line break is left to the dashboard) and `gh secret set NAME` (CI). The rest the plan tells you to do: `eas env:create` has no stdin path, so it prints the command; a Vault secret is added in the dashboard (Database → Vault), because SQL carrying the value would be kept in `pg_stat_statements` (Query Performance) and in the logs on an error; a server's environment is yours. |
| `repo.protect` | guided | none (the setup step and `genesis fix repo.protect` run it) | `genesis repo protect`: plans with its dry run (it reads GitHub, so not `--offline`) and applies its writes through gh, as the repository's admin. |
| `settings.first-admin` | guided | `platform-admin-missing` | Gives the SQL that adds the first platform admin by a confirmed email (`email_confirmed_at is not null`), refusing when no confirmed person, or more than one, has it; for the SQL editor or `supabase db query --linked`. Only you know who it is. Or give the app its own `private.genesis_platform_admin` hook. |
| `cli/sentry-source-maps` | guided | `cli/sentry-source-maps` | Declared by genesis-cli (`genesis.doctor.fixes`). Writes what it can: genesis.config.json `observability.sentry` from the app's own `@sentry/react-native/expo` options (when the config names no project), `getSentryExpoConfig` in place of `getDefaultConfig` in the Metro config (the rest kept, NativeWind outermost; not a call with Expo's options), the Expo plugin in app.json or the one `plugins: [` list of app.config.*, and `"@sentry/cli": true` under allowBuilds in the app's pnpm-workspace.yaml. Lists the rest: `SENTRY_AUTH_TOKEN` for each EAS environment (`eas env:create`, which takes no stdin), the GitHub release environment and the web host; `genesis add template release` for the release workflows; the upload step for an app's own workflows; the Vite plugin. |

**Secrets.** A plan names secrets, never values. At a terminal, `genesis fix` asks for each value it
needs without echoing it; elsewhere it refuses (a value is never taken from a flag, an environment
variable or a file). Values live in memory only (`src/exec/secret-vault.ts`) and reach a tool only
on its stdin, never in its arguments; everything printed (the tool's output as it streams, errors,
notes, `--json`) is redacted against every value held, and the values are forgotten once
everything about the fix is printed. Values are one line only: a multi-line paste, a control
character or an escape sequence refuses the value, and so does stdin closing; the terminal's mode
is put back however the prompt ends.

Limits: a value must be at least 8 characters. Redaction catches the value as typed and its
JSON- and `\u`-escaped forms, not other encodings a tool might print (URL-encoded, base64), and a
short value that is also a common word is redacted wherever it appears. JavaScript strings can't
be zeroed, so a forgotten value stays in the process's memory until it is reused: a core dump or a
heap snapshot taken while `genesis fix` runs could hold it.

A package adds fixes for its own rules with `genesis.doctor.fixes`, a module beside its `plugin`
(see [Package rules](#package-rules)). The Vite plugin attaches the built-in fixes only.

### genesis-behind

How far the app's Genesis is behind, read from the installed `@marktiderman/genesis` umbrella's
`dist/versions.json`, npm (`npm view`, so the app's `.npmrc` applies) and npm's bulk advisory
endpoint for every installed `@marktiderman/genesis*` package (GitHub's advisory database through
`gh api` when that can't be reached). The answer is cached in
`node_modules/.cache/genesis/behind.json` for 24 hours, a failed check for an hour, and the whole
check has a deadline of about 20 seconds (each step still gets at least a second, and `gh auth status` up to 5).

**What it sends:** only the names and installed versions of the `@marktiderman/genesis*`
packages. When `.npmrc` or `bunfig.toml` (`[install] registry`, or the `marktiderman` scope under
`[install.scopes]`; the app's or yours) or `npm_config_registry` points `@marktiderman` or the
default registry anywhere but registry.npmjs.org, npm's public advisory endpoint isn't asked;
only `gh` is (when it's signed in). Withdrawn advisories are left out.

| Distance | Level |
| --- | --- |
| A patch behind | info |
| One or two minors behind | warn; info under `--strict`, so it never fails a strict run |
| More than two minors, a major, or behind for 90 days or more (since the first newer release) | warn, failing `--strict` (not in CI) |
| A published advisory of high or critical severity affects an installed version | error, with the advisory's id as the subject |
| A lower-severity advisory | warn |

**In CI** (`CI` set), how far behind is at most a warning that never fails the run, `--strict`
included (info under `--strict`), so a release published overnight doesn't turn pipelines red;
advisories keep their levels.

**Turning the network off:** `--offline`, `npm_config_offline=true`, or `"network": false` in the
doctor settings make no call (the rule reads only its cache). Its high or critical advisories are
[required](#guards-what-genesis-requires-and-what-the-app-chooses), so the rule always runs; how
far behind the app is belongs to the `recommended` pack, and `"rules": { "genesis-behind": "off" }`
hides only that. Offline (and in the Vite plugin and tests) or with the network
failing, it reports what the cache last knew as one `info` finding, never an error; with no cache
it says nothing. An app without the umbrella isn't checked. The fix, `upgrade.release`, opens the upgrade
pull request.

### Rule packs

The surface packs are opt-in. Their required rules (see [Guards](#guards-what-genesis-requires-and-what-the-app-chooses)) run wherever the surface is
detected, so a `supabase/migrations` folder gets the database guards (RLS, grants, view RLS,
definer `search_path`, the testing kit, edited migrations) without listing the pack. The pack's
other rules, and its settings, need it listed:

```json
{
  "doctor": {
    "packs": ["native", "supabase"],
    "native": { "routerRoot": "app" },
    "supabase": { "migrations": "supabase/migrations", "base": "origin/main", "exposedSchemas": ["public"], "since": "20260101000000", "automaticBranching": false }
  }
}
```

Pack rule ids are built-in ids, so `rules` and `allow` work on them as on any other rule.
Folder settings (`routerRoot`, `migrations`) are app-relative: `./app/` is read as `app`, and
an absolute path or one leaving the app is a config error. `exposedSchemas` compares lowercased.
`automaticBranching` (true or false; unset counts as true) says whether Supabase makes a branch
per pull request; `exposed-schema-created-later` reads it.

**`native`**, for Expo apps on `@marktiderman/genesis-ui-native`. With the pack on, the core
rules read the native package (unless `uiPackage` says otherwise) and the default scan is
`app`, `src` and `components`. The screen layouts are every component the installed native
package exports whose name ends in `Page`, `Screen` or `ScreenContainer` (`ScreenContainer`,
`SettingsPage`, `SettingsSubPage`, `NotificationsPage`, `AuthScreen`, `NativeResourcePage`, …),
so a new layout is recognized when Genesis ships it.

With the native pack on, every hex or `rgb()` literal in a script file is reported as
`native-literal-color` instead of `raw-color`, web files in a mixed repo included. Existing
`rules` and `allow` entries for `raw-color` that cover script files need the new id (CSS files
keep `raw-color`).

| Rule | Level | What it flags |
| --- | --- | --- |
| `native-raw-primitive` | error | A React Native primitive Genesis wraps, used from `react-native` (`Modal`, `ActivityIndicator`, which points to `NativeLoadingState`; the list in the repo's `scripts/lib/native-primitives.mjs`, shared with `check:forbidden-imports`): named and aliased imports (multi-line too), `import * as RN` then `RN.Modal`, `require("react-native").Modal`, destructured `require`, and `export { Modal } from "react-native"`. Type-only imports are fine. The message names the replacements the installed package exports. |
| `native-literal-color` | error | Hex and `rgb()/hsl()` literals in native code (the same lexer as `raw-color`, which it replaces for script files). Use a theme role (`useThemeRoles()`), a token className or `PlatformColor(...)`. |
| `native-custom-header` | warn | A file that sets `headerShown: false` and draws its own header (a `<…Header>` of the app's own, or `style={styles.header}`); a screen that draws one when the `_layout` beside it hides the navigator's; a hand-built tab bar (`tabBar={…}` in a file with `<Tabs>`, or a `<…TabBar>` of the app's own). Section headers (`SectionHeader`, `ListHeader`, `CardHeader`, …) and Genesis components don't count. Only the `_layout` in the screen's own folder is followed, not ancestors. |
| `native-screen-layout` | warn | A route screen under the router root (`native.routerRoot`, default `src/app`, else `app`) that renders no Genesis screen layout, directly or through one local import (`./`, `../`, `@/`, `~/`). `_layout`, `+html`, `+native-intent`, `+middleware`, `+api` files, re-export-only routes and `<Redirect>` routes are skipped. Also a warning when the router root is missing, or when `src` leaves it unscanned. |
| `store-readiness` | warn | Static checks of `app.json`, `app.config.json` and (as text, best-effort) `app.config.{ts,js,mjs,cjs}`. **Usage strings**: Expo applies an installed module's config plugin even when it isn't listed, with a generic default string (`Allow $(PRODUCT_NAME) to access your camera`), and App Review rejects generic purpose strings; so a module without its own sentence (`ios.infoPlist.<Key>` or the plugin option) is flagged, and `false` (Expo's opt-out) counts as set. Covered: `expo-camera`, `expo-image-picker` (photos; camera only "if the app takes photos"), `expo-media-library`, `expo-location`, `expo-av` / `expo-audio` (microphone "if the app records audio"), `expo-contacts`, `expo-local-authentication` (Face ID). **Sign in with Apple**: third-party sign-in (`@react-native-google-signin/google-signin`, `react-native-fbsdk-next`, or a Supabase `signInWithOAuth` / `signInWithIdToken` with a non-Apple provider) without Apple sign-in (`expo-apple-authentication`, or Supabase's `apple` provider). Guideline 4.8 accepts any equivalent privacy-focused login, so this is a warning to `allow` with the reason when another option qualifies; `expo-auth-session` alone doesn't trigger it (it serves non-login OAuth too). Also the export-compliance flag (`ios.config.usesNonExemptEncryption` or `ITSAppUsesNonExemptEncryption`), `ios.privacyManifests`, and a missing Expo config. Those two count as set when the [Expo config plugin](#expo-config-plugin) (`@marktiderman/genesis-cli` in `plugins`) will set them: export compliance unless `exportCompliance: false`, the privacy manifest unless `privacyManifest: false` and only when a dependency needs one. |
| `eas-placeholder` | warn | A `REPLACE_WITH_…` placeholder from the EAS templates still in `eas.json` or `.eas/workflows/*.yml` (YAML comment lines aren't read), each with what replaces it: the store ids in `eas.json` `submit.production` (the App Store Connect Apple ID, the Apple Team ID, the Google Play service account key's path), or `REPLACE_WITH_APP_FOLDER` in `pr-preview.yml`'s `paths`, which otherwise matches nothing, so code changes never start a preview. `genesis init --template native` fills the app folder in (`src`). |
| `fingerprint-plugin-files` | warn | The app's Expo config uses the fingerprint runtime version (the Genesis plugin sets it) and loads `@marktiderman/genesis-native/rich-push-plugin`, but no `fingerprint.config.js` sets `configPluginSourceType: "files"`. Hashed by `package.json`, each new Genesis version would make a store build instead of an update. `genesis add template expo` writes the config (docs/NATIVE-RELEASE.md, "Fingerprints"). |
| `preview-environment` | warn | A job in `.eas/workflows/pr-preview.yml` reads the release's EAS environment. A preview runs the pull request's own code before review, so it could read the release's secrets; previews read `release.previews.easEnvironment` (default `preview-release`). |
| `expo-native-deps` | error / warn | An installed package the Expo SDK manages (one the installed `expo`'s `bundledNativeModules.json` names: the app's declared dependencies and devDependencies, plus `expo-modules-core`, resolved from expo's real folder so pnpm's isolated store is followed) at a version outside the range that SDK expects: the comparison `npx expo install --check` makes, offline, from what is installed (prereleases in range pass; a `react-native-tvos` install is compared by major.minor). `react-native` and `expo-modules-core` are errors, since native code built for another version can crash the app at launch before any JavaScript runs (`Symbol not found` in dyld); the rest are warnings. The message names a `pnpm-workspace.yaml` override, `pnpm.overrides`, `overrides` (nested too) or `resolutions` entry, in the app or at its install root, that pins the installed version, which `expo install --fix` can't move. Skipped before an install, and for `package.json` `expo.install.exclude` entries as Expo reads them: a name always, `name@version` while the SDK suggests that version, `name@range` while the SDK's range is inside it. `genesis fix` points to `npx expo install --fix`, the reinstall and a new native build. |
| `release-lane-live` | error / warn | `.eas/workflows/deploy-production.yml` has release jobs but nothing live starts it: no push trigger of its own and no `native-release.yml` with a push trigger that dispatches to it, so a merge to `main` ships nothing (an error). A warning when the live trigger isn't the one `release.trigger` names (`"eas"` by default): the next `genesis add template release` or `genesis upgrade` moves the files. |
| `release-lane-twice` | error | The app's lane (`native-release.yml`, or with EAS's trigger a push-triggered `deploy-production.yml`) beside another workflow that also releases. With native-release.yml: the app has `.github/workflows/native-release.yml` (at the repository's root under `appFolder`) and another workflow that also releases: a GitHub workflow running `eas update`, `eas build` or `eas workflow:run`, or an EAS workflow with a `push` trigger that can fire on `main` (no branch filter, a matching `branches` glob, not in `branches_ignore`) and an update or build job (the old push-triggered `deploy-production.yml`). Each release would go out twice, so it fails the run. `genesis add release` holds `native-release.yml` back while one is there, unless run with `--replace-rival`, which doesn't apply to the app's own push-triggered `deploy-production.yml` (merge its `.genesis-next`: `native-release.yml` dispatches to it). |
| `missed-value` | info | What Genesis offers the app that it isn't getting: a block of an installed package (or one in the CLI's catalog, for packages the app doesn't have) for the app's platforms that nothing uses, or one adopted but switched off (a `detect.off` pattern, reported at its line), and a native app's missing PR preview lane (`.eas/workflows/pr-preview.yml`). Each says what it does and how to adopt it, and the report always ends with the count ("Missed value: N …"), so it's never only in `--verbose`. An app that doesn't want one says why: `"doctor": { "declined": { "push": "the web sends our pushes" } }` (`pr-previews` for the lane); a declined id nothing offers is reported so the list stays true. `genesis fix` walks through adopting each. |

**`supabase`**, for `supabase/migrations/*.sql` (`supabase.migrations`). The SQL is read
statement by statement with comments removed and string (`'…'`, `E'…'`) and dollar-quoted
bodies blanked, so text inside a function body never matches; the one exception is below.

| Rule | Level | What it flags |
| --- | --- | --- |
| `migration-grants` | error / warn | In new migrations: `grant … on all functions in schema …` and `alter default privileges … grant … on functions` to `anon` or `public` (error) or `authenticated` (warn: it re-grants functions revoked from signed-in users); other roles (`service_role`, `postgres`) are fine. A function outside `exposedSchemas` granted to `anon` or `public` by name, and `grant usage on schema <unexposed> to anon/public` (error). A grant built as a string for `execute` in a body (`execute format('grant … to anon', f)` in a loop) to `anon`, `public` or a computed role (warn: what it grants can't be read). Revokes, `revoke grant option for`, argument types and `granted by` are read correctly. Grant by name so an earlier revoke survives. |
| `migration-rls` | error | A table in an exposed schema whose row level security is off once every migration has run: never enabled, or disabled later. Renames (`alter table … rename to`, `set schema`) and drops are followed. RLS enabled by dynamic SQL (a `do $$ … execute format('alter table %I enable row level security', t) … $$` loop) can't be traced, so such a block counts as enabling it for every table created before it. |
| `migration-definer-search-path` | error | A `security definer` function or procedure without `set search_path`. Functions are keyed by name and argument types, so overloads are separate; `alter function … security definer` makes one definer, `alter function … set search_path` fixes it, and renames, replaces and drops are followed. |
| `migration-edited` | error | A `.sql` migration that already exists at the merge base with `supabase.base` (default `origin/main`) was modified, deleted or renamed. Applied migrations are never edited; add a new one. Skipped outside a git repo; a **warn** when the base ref isn't available. |
| `migration-testing-kit` | error | A migration that uses `genesis_testing`, genesis-supabase's pgTAP kit for test databases only (it signs in as anyone and resets roles). Keep it in `supabase/tests/database/000_genesis_testing.test.sql`. |
| `contracts-stale` | error | With `doctor.contracts` (`{ out, schemas, databaseEnv }`, defaults `resources.genesis.ts`, the schemas the contract's own `// Source: Postgres (…)` line names (else `["public"]`), `DATABASE_URL`): the contract on disk isn't what `genesis introspect` would write from the database now (the same comparison as `introspect --check`). Without the environment variable it reports one `info` ("not checked") and never fails; a database it can't read is a warning, and a contract it can't generate (an invalid `labelField`, two tables with one name) is an error. The advice names the schemas and, when it isn't `DATABASE_URL`, `--database-env`. A contract whose `// Source:` line isn't Postgres (one written with `--openapi`) is reported as `info` ("not checked"); check it with `genesis introspect --openapi … --check`. Line endings don't count. The Vite plugin skips it in builds and the dev server, so a build never reads a live database: run it with `genesis doctor` in CI. |
| `migration-view-rls` | error | A view in an exposed schema that runs as its owner once every migration has run: created without `with (security_invoker = true)`, replaced without it, or reset by `alter view … reset (security_invoker)`. A plain view reads past row level security on every table it selects from. `alter view … set (security_invoker = true)`, renames and drops are followed. A view that runs as its owner on purpose (it filters rows itself) takes an `allow` entry: `{ "rule": "migration-view-rls", "match": "public.profile_cards", "reason": "…" }`. |
| `exposed-schema-created-later` | warn | A schema the Data API serves (`supabase/config.toml` `[api] schemas`, beside the migrations folder, or `exposedSchemas`) that a new Supabase database doesn't have before migrations run: anything but `public`, `graphql_public` and the platform's own schemas (`auth`, `storage`, `extensions`, `graphql`, `realtime`, `vault`). A Supabase branch applies `[api]` before it runs migrations, so a fresh preview branch's Data API points at a schema that doesn't exist yet and fails its health check; the message names the migration that creates it, or says none does. The fix is the Genesis preview standard: turn automatic branching off ([APP-CI.md, "Previews"](../../docs/APP-CI.md#previews)), then record that with `"supabase": { "automaticBranching": false }`, which quiets the migration-created case (a schema no migration creates still warns). Use that, not an `allow` entry: with the process pack on, a new `allow` entry under `--base` fails `allow-grew`. The doctor can't see the Supabase dashboard, so `automaticBranching: false` is the app's word, not a check: review a change to it as you would an `allow` entry. It doesn't cover on-demand branches, which run the same steps; check one serves the schema after it migrates. Quiet when `[api] enabled = false`. |

**Which migrations are new.** In a git repo with the base ref, a migration is new when it was
added, modified or is untracked since the merge base. `since` (a file name or timestamp prefix)
also trusts every file that sorts before it. Without git or the base ref (a shallow CI clone, a
Vercel build), `migration-grants` is skipped with a warning unless `since` is set, so applied
migrations never fail a build. In CI, check out with full history and fetch the base:

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }
- run: git fetch origin main
```

**`security`**, opt-in security rules an app chooses to enforce. Each one is set with
`rules.<rule>` (`error`, `warn`, `info` or `off`) and silenced per finding with `allow`, like any
other rule. It reads the supabase pack's settings (`migrations`, `base`, `since`,
`exposedSchemas`); listing either pack allows the `supabase` block.

```json
{
  "doctor": {
    "packs": ["supabase", "security"],
    "security": { "allMigrations": false }
  }
}
```

| Rule | Level | What it flags |
| --- | --- | --- |
| `data-api-schemas` | error | When `supabase.exposedSchemas` isn't set: the schemas `supabase/config.toml` `[api] schemas` serves (beside the migrations folder, when the Data API is on and lists any) get the supabase pack's row level security and view checks (`migration-rls`, `migration-view-rls`), reported under this id. With the supabase pack on, that's the served schemas it doesn't already check (anything but `public`); without it, every served schema, and the grant check (`migration-grants`) against the served list too. With both packs on, `migration-grants` still reads only `exposedSchemas` (default `public`), so it flags a function in a served schema granted to `anon`; list the schemas in `exposedSchemas` to fix that (which also quiets this rule, since the supabase pack then checks them). Reported by default: a table or view that a new or changed migration created, moved, renamed, disabled RLS on or set `security_invoker` on, and everything in a schema the branch's config.toml starts serving (against the merge base with `base`); `since` also counts, as for the supabase pack. Each finding is placed at the statement that left the object open (its create, its latest `create or replace`, or the `disable row level security`), not at a later move or `alter view`, so `allow` entries keep matching; the ratchet never lowers it, since it is already scoped to the branch. `"security": { "allMigrations": true }` reports every migration. Quiet when `exposedSchemas` is set (the app's word on what is served), when the Data API is off, and when there's no config.toml or migrations folder. |
| `security-skipped` | warn | `data-api-schemas` couldn't tell new migrations from applied ones (no git, or the base ref isn't fetched) and no `since` is set, so it didn't run. Its own id, so pinning `data-api-schemas` at `error` doesn't fail a shallow build (a Vercel build, the Vite plugin). Fetch the base, or set `supabase.base`, `supabase.since` or `security.allMigrations`. |

**`packages`**, for the app's [local packages](#local-packages). Each one is held to a
Genesis package's standard. `package-migration-edited` compares against a base ref, given as
`genesis doctor --base origin/main` (or `doctor.packages.base`). Without one, or when git
can't compare, it reports a single info finding ("edited-migration check skipped") and never fails:

```json
{ "localPackages": ["packages/*"], "doctor": { "packs": ["packages"] } }
```

```bash
genesis doctor --strict --base origin/main
```

A file whose literals can't be parsed for sure is skipped, and type-only imports never count
as dependencies.

| Rule | Level | What it flags |
| --- | --- | --- |
| `package-app-import` | error | A package importing the app's own code: `@/…`, `~/…`, a relative path that leaves the package, or an alias (the package's own tsconfig `paths`) that points outside it. package.json `#imports` and aliases that stay inside the package are its own files. |
| `package-undeclared-dependency` | error | A bare import whose package isn't in the package's `dependencies`, `peerDependencies`, `devDependencies` or `optionalDependencies` (`workspace:` ranges count). Node built-ins and type-only imports (multi-line too) are fine. |
| `package-export-missing` | error | An `exports` target that doesn't exist. Build output (`./dist/…`, `./build/…`) and patterns are left alone. |
| `package-block-invalid` | error | A `genesis.blocks` declaration that isn't a valid block manifest. |
| `package-migration-test` | error | A migration without a pgTAP test: a block migration with no `test` (or a missing one), or any `migrations/NNNN_name.sql` without `migrations/tests/NNNN_name.test.sql`. |
| `package-migration-number` | error | Two migrations in one package with the same `NNNN_` number. |
| `package-doctor-declaration` | error | A published (not `private`) `@marktiderman/genesis-*` package with no `genesis.doctor` declaration, or one that doesn't validate. Declare the rules it enforces, or `{ "enforce": false, "reason": "…" }`. |
| `package-migration-edited` | warn | With a base ref: a package migration that existed at the merge base and was changed, deleted or renamed. |

Symlinks inside a package aren't followed, and a `packages/*` folder without a usable package.json (or a name) is skipped. `localPackages` entries may climb out of the app (`../../packages/*`) as long as they stay in its repository.

Every other rule also scans local packages' source, as it does the app's.

### Package rules

Every Genesis package declares what it enforces in its own package.json, under
`genesis.doctor`, and the doctor finds every installed `@marktiderman/genesis-*` package (and
every [local package](#local-packages)) and runs their rules. An app needs no config for them:
installing or upgrading a package brings its rules. Rule ids are namespaced by package
(`ui/lists-use-resource-view` for genesis-ui, `@acme/kit/<id>` for a local package), and `rules`,
`allow`, `ratchet` and `stale-exception` treat them like built-ins.

A declaration has **`prefer` rules** ("use X instead of Y") and optional **`primitives`**
(catalog rows with no rule), and may name a **`plugin`** module for checks that need code:

```json
{
  "name": "@marktiderman/genesis-widgets",
  "genesis": {
    "doctor": {
      "prefer": [
        {
          "id": "lists-use-widget-view",
          "need": "a list screen",
          "level": "warn",
          "platform": "web",
          "files": ["**/*.tsx"],
          "exclude": ["**/*.server.*"],
          "forbid": { "jsx": ["DataTable"], "imports": ["legacy-grid", "@legacy/*"], "pattern": "\\bfetchRows\\(" },
          "unless": { "renders": ["WidgetView"] },
          "use": "<WidgetView>",
          "import": "@marktiderman/genesis-widgets",
          "docs": "https://…/WIDGETS.md",
          "why": "One description per list.",
          "newOnly": false
        }
      ],
      "catalog": [{ "need": "dates", "use": "dayIn(zone)", "import": "@marktiderman/genesis-widgets/dates" }],
      "plugin": "./dist/doctor-rules.js",
      "fixes": "./dist/doctor-fixes.js"
    }
  }
}
```

`catalog` was called `primitives`; the old key is still read until the next major (not both at
once). A package that must stay readable by a genesis-cli before this release keeps `primitives`.

| Key | |
| --- | --- |
| `id` | Lower-case words and dashes; namespaced by the doctor. |
| `need` | The need it answers, for `genesis catalog` and the agent guide. |
| `level` | `error`, `warn` (default) or `info`. |
| `platform` | `web` (off with the `native` pack) or `native` (only with it). Default both. |
| `files`, `exclude` | App-relative globs. `{routes}` is the routes folder (`routesDir`). Default: every scanned script file. |
| `forbid` | `jsx` element names (type arguments too: `<ResourcePage<T>`), `imports` (exact, or `prefix*`), and/or a `pattern` regular expression (every match is reported; `(?i)` for case-insensitive). Comments never count. |
| `unless` | A file is left alone when it `renders` one of these elements (it builds on the primitive) or matches `pattern`. `inside` exempts elements, not files: a forbidden element nested inside one of these (a builder's own panels inside `BuilderLayout`), or inside an app component the file imports that renders its `{children}` inside one. Tags in strings and template literals don't count. |
| `extensible` | The rule's extension points: the Genesis exports (or parts of one, `ResourceView.slots`) an app may build on in a way the rule doesn't recognize, and record as a [declared extension](#declared-extensions). A rule without them can't be extended. Needs genesis-cli 1.25 or later (an older one skips a rule with this key, with a `package-rules-invalid` warning). |
| `use`, `import`, `docs`, `why` | The message: what to use, where from, why, and the link. `use` and `why` are required. |
| `newOnly` | Ratchet: under `--base`, findings drop to `info` unless they are in a new file or a file now has more of them than at the merge base. |

A forbidden element counts one level up too: an app component that renders it (`RecordTable`
around `DataTable`) is flagged in its own file, and so is every screen that renders the
wrapper. `unless.inside` follows the same level, for the elements nested in it only. A package's
rules never run on the package's own files.

When two rules flag the same element on the same line (an app's own rule and a package rule,
say), the doctor reports it once, at the higher level, with every rule id in `rules` (and in the
report's brackets).

A package with nothing to enforce says so, with a reason, and may still list primitives:
`"doctor": { "enforce": false, "reason": "Development tooling, not app screens." }`. In the
`packages` pack, `package-doctor-declaration` fails a published Genesis package that declares
neither, so a new package can't skip this step. `"doctor": "./doctor.json"` points at a file in
the package (list it in `files`) holding the same object. A `plugin` module is loaded like an
app plugin; its findings are namespaced like the package's other rules. A `fixes` module
default-exports a fix (`defineFix` from `@marktiderman/genesis-cli/doctor`), a list of them, or a
function returning either: `{ id, kind, rules, title, plan(context), apply?, verify? }`, where
`plan` returns the files to write (`{ path, beforeHash, content, why }`) and commands to run, and
writes nothing. Its ids and rules are namespaced like the package's rules, so a package fixes only
its own; one that doesn't load is a `package-rules-invalid` warning (genesis-cli 1.30 or later reads
the key). A `fixes` module is trusted exactly as a `plugin` is: installing the package runs its
code in the doctor and in `genesis fix`. A package with `"enforce": false` can't declare one.

**Adding rules to a new package:** add `genesis.doctor` to its package.json, run its tests (the
genesis-cli suite validates every package's declaration), and add a changeset. Apps get the
rules when they install the release.

**In the app**, switch a package rule off, change its level or its files with a reason, never
silently. `rules` works too, but keeps no reason; `packageRules` records one:

```json
{
  "doctor": {
    "packageRules": {
      "core/direct-data-access": { "files": ["src/**/*.tsx", "src/lib/**/*.ts"], "exclude": ["src/lib/server/**"], "reason": "Our data functions live in src/lib; check them too." },
      "ui/records-use-record-view": { "level": "off", "reason": "Every record screen is a builder." }
    },
    "allow": [{ "rule": "ui/lists-use-resource-view", "file": "src/components/data/RecordTable.tsx", "reason": "The legacy wrapper; it goes when the last screen moves." }]
  }
}
```

**The catalog.** `genesis catalog` (`--json` for data; `genesis primitives` is its deprecated name) prints, for each need, what to use,
its import, the rule that enforces it and the docs: a short static core plus every installed
package's declarations. `genesis agents` writes the same catalog as
`.claude/skills/genesis/SKILL.md` and a `<!-- genesis-primitives:start -->` block in the app's
AGENTS.md (the rest of the file is the app's), telling agents to use the primitives first, never
copy an older screen, extend a close Genesis piece rather than build beside it, and invent in the app when nothing fits. `genesis agents --check`
writes nothing and fails when either is out of date, and the doctor's `agent-guide-stale` warns.
Both commands, and `genesis catalog`, exit 1 when a package's declaration doesn't validate,
since the catalog would leave it out. Run `genesis agents` after each Genesis upgrade.

### The ratchet

`newOnly` rules (package rules and app patterns can declare it), and any rule the app lists in
`doctor.ratchet` (`true` for all), apply in full only to new code: with `--base <ref>`, the
doctor counts each file's findings of each ratcheted rule at the merge base and now. A finding
keeps its level only in a file the merge base didn't have, or in a file that now has more of
that rule's findings than it had; everything else is reported as `info`, with "ratcheted" in its
message. So a one-line fix in a file with old debt passes, and adding to the debt doesn't.
Counts are per rule and file, not per finding: fixing one finding and adding another of the same
rule in the same file nets out, and the new one is reported as `info` like the rest. A renamed or
moved file keeps its count (git's rename detection). A copy doesn't: its findings are new debt,
even when the debt moved out of the file it was copied from.
Changed means committed on the branch, staged, edited or untracked; the merge base's counts come
from the changed files as git has them there: only the package rules run again on them when
every rule being counted is one (the usual case), else every check that reads the app's files;
never the build, the database contract or Figma. When git can't read them, a changed file keeps
every level. Without `--base` every rule runs at its level, as before; when git can't compare,
`ratchet-skipped` says so and nothing is lowered. `allow` entries still remove findings,
ratcheted or not: they are the recorded ratchet, file by file, and under `--base` the list only
shrinks: `allow-grew` fails an entry the doctor settings at the merge base didn't have, and
`rules-weakened` fails a rule the base's settings set that this branch lowers, turns off or
excludes files from (compared with the base's settings only). Neither runs when the base had no
doctor settings. These two and
`ratchet-skipped` are the `process` pack's: an app turns them on with the pack, or one at a time
in `rules`, and can switch them off. A required rule can't be lowered either way, so they police
only the app's own choices. `extension-invalid` is config validation: `rules` and `allow` can't
name it. The ratchet never lowers these, a required rule, nor the other rules about the config, packages or
generated files (`stale-exception`, `stale-extension`, `extension-added`, `package-rules-invalid`,
`package-doctor-declaration`, `plugin-error`, `build`, `agent-guide-stale`, `contracts-stale`). A
shallow CI clone has no merge base, so `ratchet-skipped` fails a config with `allow`, `rules` or
`packageRules`: check out with `fetch-depth: 0` and fetch the base ref (see
[Which migrations are new](#rule-packs)).

```json
{ "doctor": { "ratchet": ["ui/lists-use-resource-view", "core/direct-data-access"] } }
```

### Declared extensions

Genesis is a trellis, not a ceiling: a rule knows the usual ways of building on a primitive, and
an app may build on Genesis in a way the rule doesn't recognize. A package rule that allows this
declares its extension points (`extensible`), and an app that uses one, defensibly, declares it in
`doctor.extend` instead of hiding the finding in `allow`:

```json
{
  "doctor": {
    "extend": [
      {
        "rule": "ui/lists-use-resource-view",
        "file": "src/routes/board.tsx",
        "buildsOn": "useBoardColumns",
        "reason": "The board groups rows by a computed lane, which the view's board block can't express yet.",
        "upstream": "https://github.com/marktiderman/genesis/issues/123"
      }
    ]
  }
}
```

`allow` is debt and only shrinks. An extension is a reviewed decision, and it is bounded:

- **By the rule.** Only package rules can be extended, and only at the points they declare
  (`ui/lists-use-resource-view`: `ResourceView.slots`, `ResourceView.renderDetail`,
  `ResourceView.toolbar`, `useResourceView`, `useResourceTable`, `useBoardColumns`;
  `ui/records-use-record-view`: `BuilderLayout`). A built-in rule (`deprecated-import`,
  `removed-scope-name`, `raw-tag`, …) or a package rule without points can't be, so debt can't be
  renamed an extension.
- **By the file, now.** It names one file (no globs) and covers the findings of its rule that the
  file has when the extension is declared. Under `--base`, once the merge base has the extension,
  a file with more of them than at the merge base reports them all at their level, as the ratchet
  would.
- **By review.** `allow-grew` and `rules-weakened` don't count it. Under `--base` a new one is an
  `extension-added` info, and the report's summary lists every extension the branch adds with its
  reason ("Extensions added on this branch"; `extensionsAdded` in `--json`). The pull request's
  review is where it is accepted; nothing else gates it.

The doctor checks each one:

- `reason` is required, at least six words and 40 characters: why the rule's primitive doesn't
  fit this file. `upstream` links the gap's write-up for Genesis, when it is one.
- `extension-invalid` (error, can't be lowered or allowed): the rule declares no extension points
  or `buildsOn` isn't one of them, the file doesn't import `buildsOn` from a Genesis package or
  doesn't use it (render or call it; for `X.slots` and the like, pass that prop on `<X>`),
  `buildsOn` is what a package rule replaces (`DataTable`, `DetailPage`), or the doctor flags it in
  that file (a deprecated import). The findings it would cover stay.
- `stale-extension` (warn): the file no longer has a finding of `rule`; remove the entry.

### Config

`genesis.config.json` (or `"genesis": { "doctor": { … } }` in package.json):

```json
{
  "doctor": {
    "src": ["src"],
    "ignore": ["src/routeTree.gen.ts", "src/integrations/"],
    "tokenFiles": ["src/styles.css"],
    "rules": { "palette-color": "warn" },
    "allow": [
      { "rule": "raw-color", "file": "src/lib/error-page.ts", "reason": "Static fallback page rendered before Genesis mounts." }
    ],
    "rulesDoc": "DESIGN_RULES.md",
    "patterns": [
      { "id": "no-page-chrome", "files": ["src/routes/**"], "forbid": "<AppShell\\b", "message": "The shell owns the chrome." }
    ],
    "plugins": ["./scripts/genesis-rules.mjs"],
    "build": ["tsc --noEmit", "vite build"]
  }
}
```

| Key | Default | |
| --- | --- | --- |
| `packs` | | Opt-in rule packs: `"native"`, `"supabase"`. See [Rule packs](#rule-packs). |
| `native` | | `{ routerRoot }` for the native pack. |
| `supabase` | | `{ migrations, base, exposedSchemas, since, automaticBranching }` for the supabase pack. |
| `src` | `["src"]` (`["app", "src", "components"]` with the native pack) | Folders (or files) to scan. |
| `extensions` | `.ts .tsx .js .jsx .mts .cts .css` | File extensions to scan (declared extensions are `extend`). |
| `ignore` | | Globs to skip, added to the defaults. `*` stays in a folder, `**` crosses folders, a trailing `/` means the whole folder. |
| `uiPackage` | `@marktiderman/genesis-ui` (`@marktiderman/genesis-ui-native` with the native pack) | |
| `themeCss` | the design system's `dist/themes/*.css` + genesis-ui's styles | One stylesheet or a list: package paths (`@marktiderman/genesis-design-system/dist/themes/genesis.css`) or app paths. |
| `tokenFiles` | every scanned `.css` | Globs of app files whose `--x:` declarations count as defined tokens. Files outside `src` work too. |
| `ignoreTokenPrefixes` | `["--tw-", "--radix-"]` | |
| `appBrands` | | App modules that export the app's brands (`defineAppBrand`). A brand written at run time (`appBrandCss` in a style tag) has no token file; the doctor loads each module and counts every variable the installed design system's `appBrandVariables` writes for it (`--brand-accent-<name>`, `--brand-gradient-primary`, roles, fonts) as defined. A module that doesn't load or exports no brand is reported. |
| `rawTags` | | `{ "img": "Avatar" }` adds a mapping; `{ "select": false }` stops checking a tag. |
| `forbiddenImports` | | `{ "<regexp>": "message" }`, added to the defaults. |
| `localPrimitiveDirs` | `["src/components/ui"]` | |
| `routesDir` | first of `src/routes`, `src/app`, `app`, `src/pages`, `pages` | The web routes folder the route rules read. |
| `componentPackages` | `["@marktiderman/genesis-forms-studio"]` | Genesis packages besides `uiPackage` whose components `local-genesis-copy` and `page-layout` read (skipped when not installed). `--print-genesis` lists them under `companions`. |
| `rules` | | `{ "<rule>": "error" \| "warn" \| "info" \| "off" }` for any rule, built-in or yours. `info` is reported and never fails, `--strict` included. A rule Genesis requires can't be set here (see [Guards](#guards-what-genesis-requires-and-what-the-app-chooses)). |
| `packageRules` | | `{ "<package>/<rule>": { level?, files?, exclude?, reason } }` for the rules packages declare. `reason` is required. `files` and `exclude` apply to `prefer` rules; a package plugin decides its own files, so only `level` applies to its rules. See [Package rules](#package-rules). |
| `ratchet` | | `true`, or a list of rule ids, ratcheted under `--base`. See [The ratchet](#the-ratchet). |
| `contracts` | | `{ out?, schemas?, databaseEnv? }`: the supabase pack's `contracts-stale` check. Needs the supabase pack. |
| `allow` | | Exceptions: `{ rule, file?, match?, reason }`. `match` is the exact tag, token, export name or import specifier. `reason` is required. Debt: under `--base` it only shrinks. |
| `extend` | | Declared extensions: `{ rule, file, buildsOn, reason, upstream? }`, at a package rule's declared extension points, bounded by the findings the file had when declared. See [Declared extensions](#declared-extensions). |
| `patterns` | | Declarative rules, below. |
| `rulesDoc` | | A markdown file of declarative rules, below. |
| `plugins` | | Rule modules, below. |
| `build` | `typecheck`, `build` scripts | Commands for `--build`. |
| `network` | `true` in the CLI | `false`: never reach npm or the advisory endpoints, as `--offline` ([genesis-behind](#genesis-behind) reads only its cache). |

Unknown keys are an error, so a typo can't quietly turn a check off.

### App rules

Keep app-specific conventions in the app. Three ways, from least to most code:

**Patterns** (`patterns` in config): `{ id, level?, files, exclude?, forbid?, require?, path?, message?, newOnly? }`.
`forbid` must not match a file (the finding points at the line), `require` must match it, `path`
must match its path. All are regular expressions; prefix `(?i)` for case-insensitive. `level` is
`error` (default), `warn`, or `guide` (documentation only, never checked).

**A rules document** (`rulesDoc`): the same rules in markdown, next to the prose that explains
them. A `### rule-id` heading starts a rule, the `- key: value` lines under it set it (`files`
and `exclude` are comma-separated), and a `#`/`##` heading ends it:

```md
## Layout

### pages-use-layouts
- level: error
- files: src/routes/_shell/*.tsx
- require: (DashboardPage|DetailPage|SettingsPage|FormPage)
- message: Signed-in pages render a Genesis page layout.
```

**Plugins** (`plugins`): a module that default-exports a plugin, an array of them, or a factory
that receives the options from `["./path.mjs", options]`. Paths resolve from the config file.

```js
// scripts/genesis-rules.mjs
/** @type {(options?: { max?: number }) => import("@marktiderman/genesis-cli/doctor").DoctorPlugin} */
export default function maxFileLength({ max = 400 } = {}) {
  return {
    name: "max-file-length",
    check({ files, report }) {
      for (const file of files) {
        const lines = file.text.split("\n").length;
        if (lines > max) report({ rule: "max-file-length", level: "warn", file: file.path, message: `has ${lines} lines; split it` });
      }
    },
  };
}
```

`check` gets `{ root, files, genesis, config, report }`. Each file has `path` (relative,
POSIX), `absolutePath`, `ext`, `text` and `code` (comments blanked, line numbers kept).
`genesis` has `components`, `exports`, `values`, `tokens`, `rawTags`, `palette` and the
version. `report({ rule, file, line?, level?, message, subject? })` records a finding; config
`rules` levels and `allow` entries apply to plugin rules exactly as to built-in ones. A plugin
that throws becomes a `plugin-error` finding rather than a crash. In TypeScript,
`defineDoctorPlugin` from `@marktiderman/genesis-cli/doctor` types the object.

A plugin can be TypeScript (`.ts`, `.mts`, `.cts`, `.tsx`). Under Node it loads through jiti, so
parameter properties, namespaces, enums, extensionless relative imports and JSX in a `.tsx`
plugin work; under Bun it loads natively. A plugin is the app's code and runs in the app's
runtime: in a Bun workspace (a `bun.lock` or `bun.lockb` at or above the config, no higher than
the git root and never in the home folder) whose config declares a TypeScript plugin, a run of
`genesis doctor`, `setup`, `fix`, `upgrade` or `mcp` that loads the plugins, started under Node,
runs itself again under Bun (`bun --bun genesis …`) when `bun` 1.2.0 or later is on the PATH,
and says so on stderr, so a plugin may use Bun's API (`Bun.*`, `import.meta.dir`). A JavaScript
plugin stays on Node, as do `doctor --print-genesis` and `upgrade --no-doctor`.
`GENESIS_RUNTIME=node` keeps a command on Node. The child runs with `GENESIS_BUN_HANDOFF=1` and
never hands off again; if it still isn't under Bun (a `bun` on the PATH that runs Node), it says
so. A hand-off that can't start exits 2 for `doctor` and `fix`. Without a usable `bun`, or where
the doctor runs as a library (the Vite plugin), a plugin that needs Bun fails to load with that
cause and the command to run instead.

### Vite

```ts
import { genesisDoctor } from "@marktiderman/genesis-cli/vite";

export default defineConfig({ plugins: [genesisDoctor()] });
```

`vite build` fails only on a required guard's error (a server module in the browser bundle, two
shipping copies of a Genesis package, an open table…) or config validation. Every other finding,
an opted-in rule at `error` included, is printed as a warning: lint belongs in CI, not in the
production build. `genesisDoctor({ strict: true })` fails on every error and warning, as before. `vite dev` logs problems and shows Vite's error overlay, re-checks on every
change under the app (plus `genesis.config.json` and the rules doc), shows the overlay to
browsers that connect later, and reloads once everything passes. Neither runs `contracts-stale`,
which reads the database; run `genesis doctor` in CI for it. Options: `root`, `configPath`,
`strict`, `debounceMs`. `vite` is an optional peer dependency.

`genesisRegistry()` keeps the app's registry (`genesis registry build`) current by itself: it
builds once at the start of every `vite build` (one build for its client and SSR environments),
so each deploy builds its own commit's registry, which a planned database mirror is to publish; and
in `vite dev` at start and once after each burst of
changes. It never fails anything: a build that throws or runs past its time budget is a warning,
and the last registry stays. It doesn't watch its own output, and the build writes only when the
content changes, so it can't loop. `genesis init` and `genesis upgrade` add it beside
`genesisDoctor()` in a Vite config that has the doctor, plus a `postinstall` of
`genesis registry build || true`, and a `.gitignore` line when `registry.out` puts the output
outside `node_modules`. Options: `root`, `configPath`, `debounceMs`, `budgetMs`.

```ts
import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";

export default defineConfig({ plugins: [genesisDoctor(), genesisRegistry()] });
```

### Programmatic use

```ts
import { runDoctor, formatReport } from "@marktiderman/genesis-cli/doctor";

const result = await runDoctor({ root: process.cwd(), strict: true });
if (!result.ok) throw new Error(formatReport(result));
```

### Moving from a local verify script

1. `npm i -D @marktiderman/genesis-cli` (or your package manager's equivalent).
2. Move the exceptions to `genesis.config.json` under `doctor`: scan roots to `src`, ignores to
   `ignore`, brand-bridge files to `tokenFiles`, theme stylesheet(s) to `themeCss` (usually not
   needed; both shipped theme files are read by default), every exception to `allow` with its
   reason, the rules document to `rulesDoc`.
3. Replace the script in package.json with `genesis doctor` (and `genesis doctor --build`), and
   the local Vite plugin import with `@marktiderman/genesis-cli/vite`.
4. Run `genesis doctor`, fix or `allow` what it reports (it checks `raw-color` in code as well
   as CSS, and `raw-tag` only in JSX files), then delete the old script.

## Runtime conformance checks (`/verify`)

`genesis doctor` reads code; it can't see layout. `@marktiderman/genesis-cli/verify` checks a page
in a real browser, the rules of `docs/RESPONSIVE.md` that a browser can measure. Genesis runs it
over its sample app and every story in Chromium, WebKit and Firefox (the Conformance workflow),
and an app can call it from its own Playwright tests.

```ts
import { test, expect } from "@playwright/test";
import { checkPage, widthViewport, contextOptions, formatFinding } from "@marktiderman/genesis-cli/verify";

const viewport = widthViewport(375);
test.use(contextOptions(viewport, "webkit"));

test("items reflows on a phone", async ({ page }) => {
  await page.goto("/items");
  const findings = await checkPage(page, { viewport });
  expect(findings.map(formatFinding)).toEqual([]);
});
```

| Check | Fails when | Source |
| --- | --- | --- |
| `reflow` | the page or the app shell's scroller scrolls sideways, or an element runs past the viewport, unless it is wide content (a table, grid, code, a map, a tab strip, or a frame marked `data-scroll-frame`) in a frame that scrolls; content cut off by an ancestor that hides overflow counts, except a table cell clipping at its column's edge inside a table that scrolls | WCAG 1.4.10, rule 2 |
| `text-clipped` | at 200% text (the `text-200` viewport), text is cut off by a box that hides its overflow (an ellipsis or line clamp is fine) | WCAG 1.4.4 |
| `axe` | any axe WCAG 2.2 A/AA rule, `target-size` included (a `touchTarget` control passes on touch) | WCAG 2.5.8 and the rest |
| `hit-area` | on a coarse pointer, a control (with its `<label>` and its `::before`/`::after`) is under 44×44px, or a hit test of its 44px box lands on something else (clipped or overlapped); a link in running text is exempt | rule 3 |
| `focus-obscured` | a focused element is entirely hidden under a fixed or sticky element | WCAG 2.4.11 |
| `floating-controls` | more than one floating control on a phone | rule 9 |
| `viewport-meta` | the meta lacks `width=device-width`, `viewport-fit=cover` or `interactive-widget=resizes-content` | rules 6, 7 |
| `touch-media` | touch is on but `(pointer: coarse)` and `(hover: none)` don't both match in that engine: an `info` note, and the coarse checks are skipped | the run itself |

`allViewports()` is the matrix: 320, 375, 768, 1024, 1280 and 1440px with touch at 768px and below;
200% and 400% zoom of a 1280×1024 window (640×512 and 320×256 CSS px, with a mouse); and `text-200`,
the browser's text size doubled (Chromium only, `zoomText(page)` before `goto`). Playwright's WebKit
is a desktop build: safe areas, the browser toolbar and the on-screen keyboard still need a check
on a device or the iOS Simulator.

Known findings go in an allow list shaped like the doctor's (`AllowEntry`: check, page, viewports,
engines, target, reason; pages as paths or route patterns, targets with their quoted accessible
name); `applyAllow` splits them, and `info` notes, from the rest. Axe runs first; the focus check
runs last and restores focus and every frame's scroll. The page gets no input but `focus()` and an
Escape after each (to close a tooltip it opened): the checks click and type nothing. Focus and blur
handlers do run, so a page that saves on blur or marks things read on focus is changed by them.

## genesis agents

Writes the agent guide from the installed Genesis packages, so every coding agent and reviewer in
the app reads the same rules, matched to the versions the app has:

- **The AGENTS.md block** between `<!-- genesis-primitives:start -->` and
  `<!-- genesis-primitives:end -->`: the rules, the catalog of what to use for each need, and the
  path to each installed package's own `SKILL.md` at `node_modules/<package>/SKILL.md`, so it
  matches the installed version (a package reached only through the umbrella, inside pnpm's store,
  is left out: that path changes with unrelated dependency bumps). Text outside the markers is the
  app's own and is never touched.
- **`.claude/skills/genesis/SKILL.md`**: the same rules and catalog as a skill.
- **`CLAUDE.md`** holding `@AGENTS.md`, only when the app has no `CLAUDE.md`. Reviewers and cloud
  project threads read CLAUDE.md, not AGENTS.md.

`genesis agents --hooks` also writes two things into `.claude/settings.json`, keeping everything
else there: a `SubagentStart` hook that hands Claude Code's Explore and Plan subagents the same
rules and package guides (they start without CLAUDE.md or AGENTS.md), and `permissions.deny`
rules for `.env` files, which apply in cloud sessions too. The hook runs
`genesis agents --hook subagent-start`, which prints the rules and guides and never fails a
session: with no local `genesis` binary (before an install), the subagent simply starts without
them. Settings are written only with `--hooks`, so a plain run never touches them; an older hook
command is flagged instead (below), and `genesis agents --hooks` updates it.

It also writes the registry's two hooks, which inform and never block (each exits 0, prints only
context, has a 10-second limit, and prints nothing until `genesis registry build` has written a
registry):

- **`SessionStart`** (`genesis agents --hook session-start`): a short brief of what the app
  already has (node counts by type, app against Genesis and its packages, the pieces in the folder
  the session started in) and the commands to ask: `genesis registry find <need>` and
  `genesis registry show <id>`.
- **`PreToolUse`** on `Write` (`genesis agents --hook pre-tool-use`): when the call creates a
  new view, route, component, migration or `define*` file, the four closest existing pieces from
  `genesis registry find` (each its id, its purpose's first sentence and three options), as
  `additionalContext`. It searches by the file's name and what its own doc comment says it is,
  ranks up pieces from the Genesis packages it imports (a migration: the schemas it calls into) and
  from its folder's area, and lists only the types that could stand in for it (for a migration,
  tables and functions). It never sets a permission decision.

Package guides are listed only at paths that stay put: a local package's folder, or
`node_modules/<package>/SKILL.md` at the app or a workspace folder above it, up to the repo root,
and only when that copy is the one the app resolved.
A package reached only through the umbrella lives in pnpm's store, so its guide is left out, and
the doctor names it (an info): add the package as a direct dependency to list its guide.

`genesis agents --check` writes nothing and exits 1 when any of them is missing or stale (for CI);
the doctor's `agent-guide-stale` rule warns the same way, and also for an older hook command
(fix it with `--hooks`). A
CLAUDE.md the app keeps without the import, or a link to AGENTS.md, passes (the doctor notes a
missing import as info). A CLAUDE.md that's blocked, by another case of the name such as
`claude.md`, a dangling link or a folder, fails until it's fixed by hand, since `genesis agents`
never writes over it. `genesis agents --rules` checks the repo against the agent rules of
engagement a script can check. Run `genesis agents` after every Genesis upgrade.

`genesis agents --mcp` also writes the [`genesis mcp`](#genesis-mcp) server's entry into
`.mcp.json` (`"genesis": { "type": "stdio", "command": "npx", "args": ["--no", "genesis", "mcp"] }`),
keeping every other server and any key of the entry it doesn't set (`env`). `npx --no` runs the
app's own installed CLI and never downloads a package of that name. A `.mcp.json` that isn't a
JSON object is left alone and the command exits 1. With `--check`, it exits 1 when the entry is
missing or out of date.

## genesis setup

```bash
genesis setup [--step <id>] [--port 4400] [--no-open] [-d <dir>] [--offline]
genesis setup --yes [--preset max|standard|min] [--without chat,support] [--step <id>]
genesis init [--target <dir>] [--preset …] [--yes]      # no app name
```

The setup wizard: a page served by the CLI on this computer, on the same engine as
[genesis doctor](#genesis-doctor) and [genesis fix](#genesis-fix). The doctor finds the gaps; the
wizard shows them with their fixes and walks you through them.

- **`genesis setup`** opens it on the app in the folder: the shared Settings screen
  (`<GenesisSettings>` from `@marktiderman/genesis-config/settings/react`, the one an app's platform
  admin mounts too) on its Health tab, with the Values, Secrets and Upgrades tabs beside it, and the
  **Guided steps**: every `setup` step the installed packages' settings name (`github.issues`, …),
  the keys each configures, the secrets they need and whether they are set, plus `supabase.link`
  and `eas.push` when the app has a `supabase/` folder or an `eas.json`. A step with a runner
  (below) has **Start**, **Run** and **Check**.
- **`genesis init`** with no name, at a terminal, opens it on an empty folder: **App** (slug, name,
  bundle id, folder), **Preset** (max, the default, needs no configuration), **Packages** (the
  starter's feature switches) and **Review** (every file it writes). It makes the same app as
  `genesis init <slug> --template native`, then carries on in setup, starting with the install.
  `genesis init <name>` is unchanged; with `--template native`, `--preset` sets the new app's
  preset too (checked before anything is written). A consumer scaffold (no `--template`) has no
  `genesis.config.json`, so `--preset` is refused there.
- **Every write is a plan you approve.** A fix, a setting (its value and its lock), the install
  and a new app are each planned first (every file it writes, with its changed lines and its whole
  text a page at a time through `plan.file`; the commands; the secrets by name) and
  written by the [fix engine](#genesis-fix) only when you apply that plan: the wizard sends back
  the plan's hash, and a plan it didn't make in this run, or one that went stale (a file changed
  after you read it), is refused and planned again. The wizard writes `genesis.config.json`; the
  database layer is the app's own Settings screen.
- **Secrets.** A plan that needs one asks for it in a password field. The value goes to the CLI in
  that one request, into the [secret vault](#genesis-fix) for that apply, and to your signed-in
  `supabase` or `gh` on stdin only; the page forgets it once sent. No page, answer, event or log
  line holds it: each is redacted against the vault, even when the tool echoes it or fails. Vault
  and `eas env` secrets are set by hand, as `genesis fix secrets.set` says.

**The server.** Plain `node:http`, listening on 127.0.0.1 only, on the first free port from 4400
(`--port`; it tries ten). It prints the link and opens your browser (`--no-open` doesn't).

- **A per-run key.** 32 random bytes, sent as `Authorization: Bearer` (compared in constant time),
  that never appears in a URL or on a command line. The link carries a one-time launch code in its
  fragment (`#c=…`, which a browser never sends to a server); the page swaps it for the key at
  `POST /session`, clears the address bar and keeps the key in sessionStorage. A code works once,
  for 10 minutes, so the copy in the browser launcher's arguments (which other users of the
  machine can read) is spent as soon as the page opens. The terminal prints its own one-time
  link; run `genesis setup` again for a new one.
- **Host** must be `127.0.0.1:<port>` on every request, so a site that points its own name at
  127.0.0.1 (DNS rebinding) is refused (`localhost` too: it may resolve to `::1`, where the server
  doesn't listen). A request that isn't a GET must carry the server's own `Origin`, and
  `Sec-Fetch-Site: cross-site` is refused outright.
- **JSON only**, up to 1 MB (past that it answers 413 and drops the connection), at
  `POST /api {v, op, …}` (the settings protocol's ops, plus the wizard's `wizard.info`,
  `settings.plan`, `init.plan`, `install.plan`, `plan.file`, `step.list`, `step.start`,
  `step.submit` and `step.verify`). No CORS headers; a CSP of
  `default-src 'self'` with inline styles allowed (the dialogs position themselves with them) and no
  inline script; nothing cached. `GET /events` streams a fix's output, redacted.
- It stops on Ctrl-C, or after 30 minutes without a request.

**Headless.** `genesis setup --yes` (and `genesis init --yes` in an existing app) sets `--preset`
and turns `--without` switches off, each as a plan; applies every automatic fix the doctor's
findings name (except `upgrade.release`, which opens a pull request: it is listed); and prints the
rest: `genesis fix <id>` for each guided fix, and the dormant checklist, `genesis setup --step <id>`
for each setup step not done. A dormant feature fails nothing. It exits 0, or 1 when a fix it
applied failed or didn't verify. With `--step <id>` it prints that step's checklist only (or, for
a step no package names, its instructions).

Without `--yes` and without a terminal (a script, or CI: with `CI` set, even a pseudo-terminal
doesn't open the wizard), it applies nothing, as `genesis fix` doesn't
without `--yes`: it prints each plan (what it would write or run, and its hash) and the checklist,
and exits 1 when there is anything to apply. `--preset` and `--without` never imply `--yes`: at a
terminal they need it (`genesis init` with no name in an empty folder takes them as the wizard's
starting choices instead).

**Guided steps.** Each walks one outside service and ends with a live check, or stays open.
`genesis setup --step <id>` at a terminal runs one there; the wizard's Guided steps tab runs the
same runner. A step is declared inside the CLI with `defineSetupStep` (`src/wizard/steps/define.ts`):
what to do in the service, the values it asks for, the secrets it needs by name, and links.

1. The instructions and links, and what is there now (`step.start`: the Supabase project list, a
   dry run of the migrations).
2. The step's values (never a secret), checked against their patterns. A value that a package's
   setting names this step for is saved to `genesis.config.json` in the same plan.
3. The plan (`step.submit`), approved by its hash. Each secret it needs is typed in then (hidden at
   a terminal, a password field in the wizard), held in memory for that run and sent to your
   signed-in CLI on stdin only, as `genesis fix secrets.set` does; a request to the service carries
   it in a header. Never argv, a URL, a log line or an answer.
4. Apply through the [fix engine](#genesis-fix), then the test call. **Check** (`step.verify`)
   runs it again later; a check that needs a secret asks for it again, since none is kept, and
   says it tested the value typed in, not the stored one. Remote text printed at a terminal
   (project names, DNS records) has its control characters stripped.

| Step | Runs | Checks |
|---|---|---|
| `supabase.link` | `supabase link --project-ref`, `db push`, `functions deploy` for each function in `supabase/functions`; the plan names each migration with its content hash, so an edited one makes it stale (a first link has no dry run, and says so) | linked to the project ref typed in, no migration pending, every function deployed |
| `github.issues` | `GITHUB_TOKEN` to the Edge Function secrets | the token reads the repository and its issues, with issues on (write access isn't checked: that would open an issue) |
| `github.branch-protection` | the [`genesis repo protect`](#genesis-repo) writes through gh (offered in a git repository) | the repository matches the standard |
| `resend.domain` | `RESEND_API_KEY` to the Edge Function secrets; the domain added to Resend (or found) and its DNS records shown | Resend says the domain is `verified` |
| `sentry` | `SENTRY_AUTH_TOKEN` through `gh secret set`; the `eas env:create` line for you to run | the token reads the project; a test event reaches the DSN (a `*.sentry.io` host only), when given |
| `ai.key-budget` | `ANTHROPIC_API_KEY` to the Edge Function secrets; the budget as a setting | `GET /v1/models` (spends no tokens) |
| `eas.push` | nothing: a manual step (`eas credentials` asks its own questions) | never verified from here: it checks the EAS CLI is signed in and answers "not verified: send a test push from a device build" |

`eas env:create` takes a secret only as a flag or a prompt, never stdin, so an EAS secret is always
a line you run yourself. If `supabase db push` asks for the database password, set
`SUPABASE_DB_PASSWORD` in the shell you start `genesis` from.

**Planned** (`setup-wizard`): the Brand and Data screens, and Fix with Claude.

## genesis mcp

`genesis mcp` serves the doctor, the settings and fix plans as [MCP](https://modelcontextprotocol.io)
tools over stdio, for any agent session in the app (`genesis agents --mcp` registers it in
`.mcp.json`). The agent reads; every change is a plan the person approves; it never sees a
secret's value.

| Tool | Read-only | What it returns |
| --- | --- | --- |
| `doctor_run {rules?, base?, offline?}` | yes | The doctor's findings (rule, level, file, line, message) with each one's fix, at most 150. |
| `doctor_explain {rule}` | yes | What a rule checks, where it comes from (built in, a package, the app's patterns), what to use instead, and the fixes that cover it. |
| `settings_catalogue {package?}` | yes | Every setting the installed packages declare: type, defaults by preset, scope, bounds, `requires`, and the secret it needs, by name. |
| `settings_get {keys?}` | yes | Each setting's resolved value and its source (default, preset, file, and a lock), the problems, and the secrets the settings need: name, store and `set`, `missing` or `unknown`, never a value. |
| `upgrades_status {offline?}` | yes | The installed release, npm's latest, how far behind, and advisories (as [genesis-behind](#genesis-behind) reads them). |
| `catalog_search {need}` | yes | What Genesis has for a need, from `genesis catalog`. |
| `inventory {status?}` | yes | The app's inventory, as `genesis inventory --json` (only the items with one of `status`, when given). |
| `registry_find {need, type?}` | yes | Does something like this exist? The registry's nodes that answer a need, best first, each with its purpose and options, as `genesis registry find`. |
| `registry_show {id}` | yes | How to use one node: purpose, options, an example and where it is used, as `genesis registry show`. |
| `registry_uses {id}` | yes | What depends on a node, directly and through those, as `genesis registry uses`. |
| `registry_similar {id}` | yes | Nodes with the same shape under another name, as `genesis registry similar`. |
| `registry_map {feature}` | yes | A feature's chain: nav items, routes, views, components, tables and functions, as `genesis registry map`. |
| `fix_plan {fixId \| rule, file?, subject?}` | yes | The fix's plan (as `genesis fix --plan`: files with the hash of the text each expects and their new content, commands, secrets by name, what is left to a person) and its hash. Writes nothing. |
| `setup_steps` | yes | The guided setup steps the settings name: the keys each configures and whether they are set, the secrets they need by name, and `genesis setup --step <id>`. |
| `settings_propose {key, value}` | yes | A plan that sets one key in `genesis.config.json` (checked against the catalogue; a locked value stays locked), and its hash. Writes nothing. |
| `fix_apply {fixId, hash}` | no | Applies a plan from either, only after the person approves it. |

**`fix_apply`** plans again and refuses a hash that no longer matches (the app changed), then asks
the person through an MCP elicitation that shows the plan: what it writes, what it runs, what is
left, and the hash. Only an accepted answer with "Apply this plan" ticked applies it, through the
fix engine, which checks the hash and every file once more (a file edited while the person read
the plan is refused). Nothing is written otherwise. One apply runs at a time.

- A client without elicitation gets `genesis fix <id> --expect <hash>` instead, for the person to
  run at a terminal (for a settings proposal, the key and value to set by hand).
- A fix that needs a secret (a command fed one on stdin), or a guided fix with a wizard step, never
  runs over MCP: it returns the command for the person to run at a terminal, `genesis setup --step
  <id>` when the fix has a step (and the step's id), else `genesis fix <id>`.
- The approval shows the person exactly what applies: a proposed setting's value in full and each
  file's changed lines, with invisible and direction-changing characters (U+2028, U+202E,
  zero-width) shown as their codes. Nothing in it is hidden or cut: a plan whose changed lines
  pass 12,000 characters, or whose message would hold a secret's value or a secret-shaped literal
  (a private key, a provider token), isn't offered for approval; `fix_apply` says why and gives
  the command (or the file) for the person.
- `upgrade.release` runs the package manager attached to the terminal, so it returns its
  `genesis fix` command too.

**Secrets and size.** A setting names its secret and never holds it. `settings_get` reports a
`server-env` secret as set or missing from the server's own environment (only whether it is
there), and the other stores as `unknown`; it reads no `.env` file. Every result and error is
scrubbed of the values of secret-looking environment variables (`*_TOKEN`, `*_KEY`, `*SECRET*`,
`DATABASE_URL`, `*PASSPHRASE*`, `*_PWD`, `*SALT*`, …) and of the settings' declared secrets (also as JSON escapes them), of URL
passwords, and of secret-shaped literals (a private key block, GitHub, Slack, Stripe, `sk-`, AWS
and JWT tokens) wherever they appear, a planned file's content included, before anything is
clipped. A planned file's content is shown up to 8,000 characters (the plan's hash covers all of
it; a file's own hashes aren't shown); a result is at most 60,000 characters. Errors are MCP errors with a message, never a stack.

| Option | |
| --- | --- |
| `-d, --dir <dir>` | The app's folder (default: cwd). |
| `-c, --config <path>` | The doctor's config file, as for `genesis doctor`. |
| `--offline` | `genesis-behind` and `upgrades_status` read only their cache. |

Logs go to stderr; stdout is the protocol's. While it serves, every child process gets a safe
stdio (`fork` included, with its ipc channel): stdin ignored and stdout sent to stderr, so nothing
a fix runs can write into the protocol; what the server and in-process commands write to stderr is
scrubbed like the results.

## genesis inventory

`genesis inventory` maps the app's resources and actions from its code, with no registry file
(ADR 0030, point 7): every resource (a migration's table, a contract, a view, a provider
resource) and every action (`defineAction`, the defaults `resourceActions` gives a view, a view's
named actions), each with a status: `declared`, `written-around` (a screen writes the table or
calls `.rpc(fn)` itself), `no-access-rule-test` (a declared function no `accessRules` spec names),
`undeclared`, and with `--check`, `not-served`. A report, not a gate: it exits 0 whatever it
finds. [docs/INVENTORY.md](../../docs/INVENTORY.md) has what it reads and the JSON.

| Option | |
| --- | --- |
| `--json` | The stable JSON (`schema: 1`; the `Inventory` type from `@marktiderman/genesis-cli/inventory`). |
| `--md` | Markdown, the default. |
| `--check --provider <module>` | Ask the provider's `describe()` for each resource; a refusal is `not-served`. |
| `-d, --dir <dir>` / `-c, --config <path>` | The app's folder and doctor config, as for `genesis doctor`. |

The MCP server serves it as the read-only tool `inventory {status?}`, and
`@marktiderman/genesis-cli/inventory` exports `buildInventory(root)`, `checkServed`,
`formatInventory` and the types, for a tool (the setup wizard's tab) to render.

The doctor reads the same scan for three recommendations, `actions/decouple`, `actions/combine`
and `actions/package-verbs`: always `info`, so they never fail a run, `--strict` included
(`doctor.rules` can only switch one off). The text report counts them per rule under "Opportunities" and lists each one only with
`--verbose`; `genesis inventory` maps them.

## genesis registry find, show, uses and similar

Ask the app's registry (every piece the app has, installed Genesis primitives included, and how
they connect) before building something. Each reads the built registry (`registry.out` in
`genesis.config.json`, else `node_modules/.genesis/registry.json`) and builds it when there is
none; none fails: a missing registry is a note on stderr, and every command exits 0.

| Command | |
| --- | --- |
| `genesis registry find <need...> [-t <type>] [-n <limit>]` | The nodes that answer a need ("a time of day picker"), best first: name and title weigh most, then purpose and keywords, then type and option names. Each comes with its options. |
| `genesis registry show <id>` | One node: purpose, every option (type, default, values), an example (a component's import and required props, a setting's config key) and the places it is used today. A name only one node has works as the id. |
| `genesis registry uses <id> [--depth <n>]` | What depends on it (5 steps by default, stopping at tables and resources), with file, line and confidence: every edge into it, then what depends on those through `uses`, `opens` and `actsOn` (a table's views and actions, then the routes rendering the views and the nav items opening the routes). |
| `genesis registry similar <id> [-n <limit>]` | Nodes of the same type (a table and a resource count as one) that share its options, name words and purpose words, most alike first, each with why. |
| `genesis registry map <feature>` | The feature's chain: its nav items and the routes they open, each route's views and components, each view's tables and actions and the routes rendering it, and the database functions it calls. Each link exact or heuristic, with file and line. |

`--json` prints the answer as JSON; `-d, --dir` and `-c, --config` are as for `genesis doctor`. The
readers are pure (`resolveFind`, `resolveShow`, `resolveUses`, `resolveSimilar`, `resolveMap`), and the MCP server
serves them as `registry_find`, `registry_show`, `registry_uses`, `registry_similar` and `registry_map`.

## genesis figma:routes

A read-only check that an app's Figma app file covers its routes, so CI reports the drift and an
agent closes it (through the Figma MCP; this command never writes to Figma). The file layout it
expects is in [docs/FIGMA-GUIDELINES.md](../../docs/FIGMA-GUIDELINES.md): frames named by route,
`<route> · <state>` for a state, and proposals in `Proposal · <status> · <slug>` sections on
their route page (an older `Proposals` page is still read).

```json
{ "figma": { "file": "<file key>", "pages": { "web": "<page name>", "native": "<page name>" }, "proposalsPage": "Proposals" } }
```

`figma` goes at the top of genesis.config.json. `file` is the key from the file's URL; `pages`
names the page holding each platform's route frames (one or both); `proposalsPage` defaults to
`Proposals`. The token comes from `FIGMA_ACCESS_TOKEN` (a personal access token with read access
to the file). It is sent only as the `X-Figma-Token` header, never printed or written; nothing is
cached.

| Option | |
| --- | --- |
| `--json` | Print the report as JSON. |
| `--strict` | Exit 1 when anything is missing: a page the config names that the file doesn't have, a route with no frame, navigation with no hotspot, a mismatched `// figma:` id. Frames with no route, hotspots to them and navigation the check can't read are reported but never fail it, by design: they are drift for a designer to sort, not gaps in what the app ships. |
| `-d, --dir <dir>` | The app's folder (default: cwd). |

Exit codes: `0` reported, `1` gaps under `--strict`, `2` the check couldn't run (no `figma` block,
genesis.config.json isn't valid JSON, no token, the API refused or didn't answer within 30 seconds).
The same check runs in `genesis doctor` as the `figma-routes` rule.

**Routes.** Expo Router under `src/app`, else `app` (platform `native`): a file is its route,
`(group)` folders kept as written, `index` naming its folder (`(tabs)/index.tsx` is `(tabs)`), and
`_layout` and `+`-files (`+not-found`, `+native-intent`, `+html`, `+api`) left out. TanStack
Router file routes under `src/routes` (platform `web`): dots and folders are segments, `$id`
params and `{-$section}` optional segments kept as written, `.lazy` files folded into their
route, `__root`, `route.tsx` and `-private` files left out. The root page is `index`.

**Navigation.** String literals only: `router.push("…")`, `router.replace("…")`,
`router.navigate("…")`, `<Link href="…">`, `<Link to="…">` and `navigate({ to: "…" })`, in
`src/` and `app/`. A target is matched to a route by URL: groups and pathless `_x` segments
dropped, params match any segment, an Expo catch-all `[...rest]` (and a TanStack `$` splat)
matches the rest of the path, optional segments may be absent. Only navigation in a route file
is checked against that route's frame. A template literal with `${…}` or a `{ pathname, params }`
object can't be resolved to a route, so in a route file it is listed as not checked (`info`)
rather than matched.

**Figma.** `GET /v1/files/:key?depth=2` gives the pages and their top-level frames;
sections on those pages are read with `GET /v1/files/:key/nodes?ids=…&depth=1` for the frames
inside them. Each route frame's tree is then read with `GET /v1/files/:key/nodes?ids=…`, and a
hotspot is any node in it with `interactions[].actions[]` of `type: "NODE"` and a
`destinationId` (any `navigation` except `CHANGE_TO`, which swaps a variant), or with the older
`transitionNodeID`. A frame matches a route when its name before ` · ` is the route as written
(`(tabs)/settings`) or names the same URL (`settings`).

**The report.** A summary (routes, route frames, covered routes and percent, hotspots, missing),
then: routes with no frame; frames on a route page with no route, outside a proposal section (put
them in one, or add the route); proposals by section, from the route pages' `Proposal ·`
sections and the Proposals page; navigation in a route file whose screen has a
frame but no hotspot to the target's frame; hotspots whose destination frame has no route;
`// figma:` ids that don't match; and navigation that isn't a string literal (not checked).

```text
Figma route coverage (file FAKEfileKEY123): 7 routes, 6 frames, 4 covered (57%), 3 hotspots, 6 missing

Routes with no frame (3)
  platform  route             file
  --------  ----------------  -------------------------------
  native    items/[id]        src/app/items/[id].tsx
  web       admin/decks       src/routes/admin/decks.tsx
  web       docs/{-$section}  src/routes/docs.{-$section}.tsx

Navigation with no hotspot (2)
  from    to                      at
  ------  ----------------------  --------------------------
  (tabs)  items/[id] (no frame)   src/app/(tabs)/index.tsx:6
  index   admin/decks (no frame)  src/routes/index.tsx:6
```

### Linking a route to its frame

A route file may name its frame's node id in a comment on one of its first five lines, so an
agent can jump from the route to the frame:

```tsx
// figma: 12:345
export default function Settings() { … }
```

`12-345` (as a URL writes it) works too. The check reports a comment whose id isn't one of the
frames named for that route (the frame was replaced, or the comment was copied).

## genesis preview and genesis dev

```bash
genesis dev [--no-stack] [-d <dir>] [-c <file>]
genesis preview up <n|branch> | refresh <n|branch> | stop <n|branch> | list | prune | router | init [--force]
```

- **`genesis dev`** runs `preview.stack.up` (unless `--no-stack`), checks `preview.stack.services`,
  then runs the app's dev server in the foreground at `http://<app>.localhost:3999` through the
  preview router, with `preview.env` as its whole environment.
- **`genesis preview up 12`** fetches `refs/pull/12/head` into `<worktreeDir>/genesis-preview-pr-12`,
  installs from the lockfile (frozen), starts the dev server and waits until it answers at
  `http://pr-12.localhost:3999`. Opening that address does the same. `refresh` fetches new commits
  and restarts, `stop` stops it, `prune` removes stopped previews' worktrees (only ones it made).
- **`genesis preview router`** runs the router in the foreground; the other commands start it in
  the background. `http://localhost:3999` lists the previews and the local stack's health.
- **`genesis preview init`** writes the `preview` block with the values found for the app.

Every setting defaults from the app: its git repository, its `dev` script and its lockfile's package
manager. `-c <file>` reads the block from a JSON file (at its top level or under `preview`) instead
of `genesis.config.json`. The router is the CLI's own `node:http` server on loopback only, with the
setup wizard's request checks. The settings, the environment rules (`env`, its placeholders and
`localOnly`) and the security model are in [docs/LOCAL-PREVIEWS.md](../../docs/LOCAL-PREVIEWS.md).

## genesis client init

```bash
npx @marktiderman/genesis-cli client init [--folder <dir>] [--type <name>] [--force]
```

Starts the app's client layer (ADR 0020), its own layer over Genesis, in `src/client/` (or
`--folder`, which it names in genesis.config.json as `client.dir`): `client-layer.tsx` (the
provider with the app's list defaults, its saved-view store and its router's URL adapter),
`resource-view.tsx` and `record-view.tsx` (the app's ResourceView and RecordView, which screens
render), `cells/`, `components/` and `view-types/`, and with `--type tasks`, `tasks/contract.ts`
(a starting contract to swap for the generated one), `tasks/view.ts` and `tasks/appearance.tsx`.
Files that exist are kept unless `--force`. `--folder` takes a plain folder inside the app (no
`.`, `..`, spaces or backslashes) and is written normalized; moving a folder genesis.config.json
already names takes `--force`. The doctor's `client/layer` and `client/one-view-per-resource`
rules keep screens on it.

## genesis repo

Every Genesis app's repository carries the same GitHub rulesets and merge settings, made and kept by
the CLI rather than by hand (docs/APP-CI.md, "Branch protection", has the why of each):

```bash
genesis repo protect --dry-run   # the diff against the standard; writes nothing
genesis repo protect             # create or converge the rulesets and settings (the repository's admin)
genesis repo prune-staging --dry-run
genesis repo prune-staging       # delete merged staging batches, with the rules left on
```

- **`default`** on the default branch: no deletion, no force push, a pull request with every
  review thread resolved, merge or squash only, and the app's required checks.
- **`staging-branches`** on `staging/**`, when the app releases through staging batches (the
  repository has a staging branch or ruleset, or `repo.staging: true`): no deletion, no force
  push, the checks that run on pull requests into a batch, not enforced when a batch is cut.
- **The admin role bypasses `staging-branches` only** ("always", for `prune-staging`). The default
  branch gets no bypass from Genesis; one it already has is kept as it is.
- **The settings**: head branches deleted on merge, auto-merge on, rebase merging off (merge
  commits are never turned back on). docs/APP-CI.md lists what a real run refuses, with exit 1.

The required checks are read from the app's own workflows, on the default branch through GitHub
(the local checkout only when GitHub can't be read, with a note naming its ref; a real run then
writes nothing without `--use-local`): every job of a workflow that runs on a
pull request into that branch, named as GitHub names its check (`app / App checks` for a job
`app` that calls `app-ci.yml`; the called workflow is read at the commit `uses:` pins). A called
job the caller switches off (`doctor: false`) is left out, and so is Genesis's advisory Claude
review. A workflow with `paths` on its pull request trigger is never required: it doesn't report on
a pull request outside those paths, which would then wait for it forever.

Converging adopts what is there: a ruleset of the same name (or on the same branches) is updated
in place, and a rule, parameter, bypass actor or required check Genesis doesn't name is kept (and
noted).

Genesis's values are a floor, never a ceiling: a ruleset with more approvals, code-owner review,
last-push approval, dismissed stale reviews, strict status checks or fewer merge methods keeps
them, and an existing bypass actor's mode is never changed. A matrix job is never required (GitHub
reports one check per leg). When gh can't read the bypass actors (no admin), the plan says it
can't tell rather than flag them. The fix and the wizard step write only the plan that was shown,
and refuse when the repository changed since; a failed write says which already landed.

Name the checks yourself when the workflows don't say, in `genesis.config.json`:

```json
{
  "repo": {
    "requiredChecks": ["app / App checks", "Adversarial review"],
    "stagingChecks": ["Adversarial review"],
    "staging": true
  }
}
```

Each list is then exact: a check it doesn't name is removed, and a check it names is required even
when its workflow is path-filtered (with a note). `--repo owner/name` picks the
repository (default: the `origin` remote), `--json` prints the plan as data. The wizard offers it
as the `github.branch-protection` step.

`prune-staging` deletes a dated batch (`staging/YYYY-MM-DD/<letter>`) only when everything in it
is on the default branch, no open pull request comes from or goes into it, and it isn't the
newest batch; a staging branch of another name is kept. It deletes through
the staging ruleset's admin bypass, so no rule is ever turned off, and only at the commit it
checked (GraphQL `updateRefs` with `beforeOid`), so a batch that moved since is left alone; an account that can't bypass is told so
and nothing is deleted.

## genesis upstream

What an app needed from Genesis and didn't find goes in `docs/genesis-upstream.md` (or
`genesis-upstream.md` at the app's root), one table:

| id | kind | status | feature | package | local | need |
| --- | --- | --- | --- | --- | --- | --- |
| kanban-swimlanes | extension | candidate | data-views | @marktiderman/genesis-ui | src/components/lanes.tsx | Swimlanes on KanbanBoard |

An entry is a recommendation, never a request for permission: the app builds what it needs first
(FRAMEWORK G3) and adds an entry when it thinks Genesis should have it.

`kind` is `gap` (nothing in Genesis), `extension` (a part with no prop, variant or slot for it)
or `invention` (the app built it). `status` is `candidate`, `proposed`, `promoted` or `declined`.
`local` is the app's own code for it: repo-relative paths, separated by `, ` (a comma and a space)
or `<br>`; a comma with no space after it stays part of the path.

- `genesis upstream check` validates it, and warns when a promoted entry's local code is still
  there (delete your copy and use the Genesis one).
- `genesis upstream export <id>` prints the link to Genesis's gap issue form, filled in from the
  entry (never the local path). It sends nothing; check the text names no app or customer, file
  it, and set the entry to `proposed`.

