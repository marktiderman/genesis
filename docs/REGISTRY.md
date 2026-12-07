# The registry: every piece an app has, generated from its code

`genesis registry build` reads an app once and writes what it has as JSON: its features and flags,
tables (with their columns), resources, views, actions, database functions, events and settings,
and every component of every installed Genesis package, used or not, each with what it is for
(`purpose`) and how to configure it (`options`). ADR 0032 is where it comes from.

**A build output, not a gate.** Like a compiler's output it is generated from the code each time,
never written by hand and never committed. It never exits non-zero: what it can't read is a note.

## Use

```sh
genesis registry build                 # write it; print counts and notes
genesis registry build --json          # print the registry itself
genesis registry build --out reg.json --budget 5000 -d apps/web
genesis registry                       # the last build's summary (builds when there is none)
```

It writes `node_modules/.genesis/registry.json`, which every app already ignores. Set another
path with `--out`, or in `genesis.config.json`:

```json
{ "registry": { "out": ".genesis/registry.json" } }
```

The file changes only when what it records changes, so a watcher isn't woken for nothing.

## What's in it

```ts
import { buildRegistry, type Registry } from "@marktiderman/genesis-cli/registry";
```

- `nodes`, sorted by id (`type:name`). Each has a `type`, a `layer` (`genesis`, `package:<name>` or
  `app`), the collector that found it (`by`), where it is (`at`), `purpose`, `options` and `data`.
- `edges` between nodes: `partOf`, `uses`, `actsOn`, `opens`, `gatedBy`, each `exact` or
  `heuristic`, with where it was read (`via`).
- `notes`: what couldn't be read. `unresolved-ref` (a reference to nothing found),
  `duplicate-id`, `collector-failed`, `stale-contract` (the generated contract and the migrations
  disagree: re-run `genesis introspect`), `unreadable`, `time-budget`.
- `inputs.hash`: a hash of what was read. There are no timestamps, so the same code gives the same
  bytes.

| Node type | Id | Read from |
| --- | --- | --- |
| feature, flag | `feature:<id>`, `flag:<name>` | the feature registry (`defineFeatures`) |
| table | `table:<schema>.<name>` | the migrations; columns from the generated contract. A database view the contract lists is variant `view` |
| resource | `resource:<name>` | a resource that isn't a migration table |
| view, action, event | `view:<name>` (`view:<name>@<file>` when two modules declare a view of one name), `action:<id>`, `event:<id>` | `defineView`, `defineAction` and the defaults, `defineEvent` |
| function | `function:<schema>.<name>` | the migrations' `create [or replace] function`, a later replace winning and a `drop function` removing it; its options are its parameters (kind `param`), its purpose the `comment on function` or the `--` lines above it. One only the provider names keeps `function:<name>`; one the provider doesn't declare has `data.declared: false` |
| setting | `setting:<key>` | installed packages' `defineSettings` |
| component | `component:<package>/<Name>` | every installed Genesis package's types: an export `Name` with a `NameProps` type |
| component (app) | `component:<file without extension>/<Name>` | an exported PascalCase function or component const in the app's `.tsx`/`.jsx` files (not routes, tests or stories) |
| route | `route:<path>` | TanStack `createFileRoute`, a React Router `routes.ts` config, Expo Router's `app/` folder. Pathless (`_x`) and group (`(x)`) segments drop out of the path; a pathless layout, or a path two routes share, is `route:<route id>` |
| record-view | `record-view:<name>` | `defineRecordView`: its template is the variant, its sections in `data` |
| widget | `widget:<id>` | `defineWidget` |
| nav-item | `nav-item:<id or path>` | in a navigation file (named nav, navigation, menus, destinations or sidebar, or importing `NavItem`, `NavigationNode` or `AppShell`), any object with a `label` or `title` and a `to`, `path`, `route` or `href` starting with `/` |

A component's options are its props: a union of two or more string literals is a `variant` with its
`values`, a `ReactNode`, element or component type is a `slot`, the rest a `prop`. `@default` in a
prop's JSDoc gives its default. Its purpose is its JSDoc, else the catalog's need that names it.

## Edges

Each edge is `exact` when the code names its target, with the file and line (`via`), or
`heuristic` when it is inferred.

| Edge | Exact when | Heuristic when |
| --- | --- | --- |
| route or component `uses` view, record view, widget, action, component | it imports the target (relative, tsconfig `paths`, index files, re-exports) and references it | it imports a hook or function whose file references a view (one step through a helper) |
| route or component `uses` function | `.rpc("name")` with a literal name | |
| view `uses` table or resource | its contract traces to a `name` (through `defineResource`, spreads, imports and aliases) | |
| view `uses` action, view `opens` record view | its `actions` and `recordView` | |
| record view, widget `uses` view | its view argument | |
| resource `uses` function, function `actsOn` resource | the provider's `writes` and `actions` | |
| nav item `opens` route | its path is a route's path | its path matches a route's `$param` segments |
| nav item `gatedBy` / `partOf` feature | its `feature` or `access.feature` | |
| component `gatedBy` / `partOf` feature | `useFeature`, `featureOn`, `requireFeature` or `<FeatureGate feature>` names it | |
| node `partOf` feature | | its file is under the feature's `links.code` (migrations and generated files left out), or every node that reaches it is one feature's |

Attribution takes the strongest way only: a node a gate or nav item names gets no `links.code` or
reach edge beside it. A path no route has is an `unresolved-ref` note.

## How it's built

The registry is the inventory's scan (docs/INVENTORY.md) turned into nodes, plus collectors for
what the inventory doesn't read. There is one scan: `genesis inventory` prints the inventory of the
same build. A collector is `{ name, layer, collect(ctx, out) }`; it runs in order, sees the nodes
earlier ones found, and hands back nodes, edges and notes. A collector that throws, or a build past
its time budget (20 seconds by default), is a note, and the rest of the registry is kept; the nodes
that collector had in the last registry are carried into the new one, with a note saying so. When
the whole build fails, the last good file is kept with a note (or an empty one written).

## Adding a collector

A package or an app adds its own node types with a collector, loaded the way the doctor loads
rules and plugins (the same loader). A package names its module in its `package.json`:

```json
{ "genesis": { "registry": { "plugin": "./dist/registry.js" } } }
```

An app lists its own in `genesis.config.json`, as a path from the app's folder or a package, alone
or as `[path, options]`:

```json
{ "registry": { "plugins": ["./registry/app.collector.ts"] } }
```

The module default-exports a collector, an array of them, or a function of the options returning
either. A new node type, with its purpose and options, is a few lines:

```ts
import { defineCollector } from "@marktiderman/genesis-cli/registry";
import { zones } from "../src/navigation";

export default defineCollector({
  name: "zones",
  types: { "app/zone": { title: "Zone" } },
  collect(_ctx, out) {
    for (const z of zones) {
      const id = out.node({ type: "app/zone", name: z.id, title: z.label, purpose: z.purpose, options: [{ name: "order", kind: "option", type: "number", default: z.order }] });
      out.edge(id, "gatedBy", `feature:${z.feature}`, "exact", { file: "src/navigation.ts", line: 1 });
    }
  },
});
```

- `out.node` takes the node without `id` (it is `type:name`), `layer` (where it was loaded from:
  `package:<name>` or `app`) or `data` (`{}`), and returns its id. `out.edge` and `out.note` are a
  core collector's.
- `ctx` is what core collectors get: the root, the config, the scanned files, the inventory, the
  installed packages, and the nodes found so far, read-only.
- Collectors run after Genesis's own, packages first and then the app. Name your types with a
  prefix (`app/zone`, `<package>/thing`): unprefixed types are Genesis's.
- Two collectors can't add the same id: the second gets a `duplicate-id` note. A module that can't
  be found or loaded, or a collector that throws, is a `collector-failed` note; the rest of the
  registry is built as usual.

`packages/genesis-cli/test/fixtures/registry-extension` is an app that adds its zones, menus and
kinds this way.

## Asking it, and keeping it current

- `genesis registry find|show|uses|similar` (and the MCP tools `registry_find`, `registry_show`,
  `registry_uses`, `registry_similar`) answer from the built file: the genesis-cli README has them.
- A `postinstall` of `genesis registry build || true` rebuilds it at every install, and
  `genesisRegistry()` in the Vite config in `vite dev` and once per `vite build`, so each deploy builds
  its own commit's registry (for the planned database mirror to publish). `genesis init` and
  `genesis upgrade` add the `postinstall` to any app, and `genesisRegistry()` only beside a
  `genesisDoctor()` in a plugin array (an upgrade, only when the release it installs has it). Where
  they can't (no `genesisDoctor()`, or a config of another shape), they say so, and the app adds
  `genesisRegistry()` to its plugins by hand; until then the registry rebuilds only at install.
- Beside it, the build writes `site.json`, the app's lists (`toSiteManifest`), which
  `genesisRegistry()` serves as `virtual:genesis/site` for Site contents (docs/RESOURCE-VIEW.md,
  "Site contents"). A view's `copy.title`, as a literal, is its node's `title`.
- `genesis registry map <feature>` (MCP `registry_map`, `resolveMap`) is the feature's chain: its
  nav items, routes with the views and components each renders, views with their tables, actions
  and where they're rendered, and the functions it calls. `uses` walks 5 steps by default, and
  stops at a table or resource, so a table's dependents aren't every screen of the tables it
  references.
- `genesis agents --hooks` installs a session-start brief and a hint before a new file is written;
  they only add context.
- `genesis registry opportunities` proposes merges of the same shape under two names
  (docs/INVENTORY.md, "Opportunities").

Every one of them exits 0 on what it finds.
