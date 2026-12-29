# ADR 0032: The registry, a generated map of what an app has

- Status: proposed
- Date: 2026-12-06
- Features: `cli-registry`, `cli-inventory`, `resource-defaults`
- Related: [ADR 0030](./0030-actions.md) (the inventory), [docs/REGISTRY.md](../REGISTRY.md),
  [docs/INVENTORY.md](../INVENTORY.md), [GLOSSARY](../GLOSSARY.md)

## Context

Before building something, a person or an agent needs to know what already exists: in Genesis
(every primitive of every installed package, used or not), and in the app (its features, tables,
views, actions, settings). Today that knowledge is spread over the catalog (needs and imports, no
options), the inventory (writes only), the feature registry, settings declarations, the generated
contract and each package's types. Nothing answers "what is there, what is it for, and how do I
configure it" in one place, so pieces are rebuilt beside ones that exist.

`genesis features find registry` and the catalog show the parts but no map: the inventory
(ADR 0030) is the closest, and it reads one scan of the app with no file to keep. Extending it,
rather than writing a second scanner, is G2.

## Decision

1. `genesis registry build` (in `@marktiderman/genesis-cli`, tooling) writes the registry, schema 1,
   as JSON to `node_modules/.genesis/registry.json` (or `--out`, or `genesis.config.json`
   `registry.out`). It is a build output: generated each time, never edited, never committed, with
   no timestamps so the same code gives the same bytes. `genesis registry` prints its summary.
2. The registry is nodes (id `type:name`, a layer, a `purpose` and `options`, `data`), edges
   (`partOf`, `uses`, `actsOn`, `opens`, `gatedBy`, each `exact` or `heuristic`) and notes. The
   types are exported from `@marktiderman/genesis-cli/registry`.
3. It grows out of the inventory's scan: the build scans once, the inventory is built from that
   scan, and `genesis inventory` prints the inventory of the same build, its JSON unchanged.
4. Collectors read it: the inventory (tables, resources, views, actions, functions, events), the
   feature registry (features, flags), installed settings, and installed packages' types
   (components). Each node's purpose and options come from what already defines it (JSDoc, the
   generated contract, settings declarations, props types, the catalog's needs), never written by
   hand. Packages and apps add their own collectors (`defineCollector`), through the doctor's plugin
   loader: a package in `package.json` `genesis.registry.plugin`, an app in genesis.config.json
   `registry.plugins`. They run after Genesis's, packages first, and one that fails is a note.
5. The build never fails. A collector that throws is a `collector-failed` note; past its time
   budget the collectors left are skipped with a `time-budget` note; when the whole build fails, the
   last good registry is kept with a note, or an empty one written. It exits 0.
6. Nothing gates on it: no CI check, no doctor rule, no blocking hook. Every command below exits 0
   on what it finds, and what it can't do is a note on stderr.
7. Readers ask it: `genesis registry find|show|uses|similar` and the MCP tools `registry_find`,
   `registry_show`, `registry_uses` and `registry_similar`, over pure functions (`resolveFind`,
   `resolveShow`, `resolveUses`, `resolveSimilar`). A missing registry is built when asked.
8. It runs itself: `genesisRegistry()` (the Vite plugin) builds it at every `vite build` and in
   `vite dev` after changes, in a child process with a time limit so a slow collector can't stall
   the dev server; `genesis init` and `genesis upgrade` add a `postinstall` of
   `genesis registry build || true`.
9. Agents get it without asking: `genesis agents --hooks` installs a `SessionStart` brief and a
   `PreToolUse` hint on a new view, route, component, migration or `define*` file, naming the
   closest existing pieces. Both only add context; neither denies a tool call.
10. `genesis registry opportunities` proposes merges where the same shape has two names, each with
    a stable id, and sends them through a reporter port (`defineOpportunityReporter`,
    `registry.reporter`) so Genesis depends on no tracker.
11. Lists are free by default: `toDefaultView` and `toDefaultRecordView` (genesis-core) derive a
    list and a record page from any resource contract, and `<ListSettings view>` (genesis-ui) is the
    standard settings page. An app's own view replaces the default.

## Glossary

Adds **registry**, **node**, **edge**, **gap** and **collector** (docs/GLOSSARY.md, "The
registry"). A package's component is a node of type `component`, not "primitive": that word stays
the package layer's.

## Alternatives

- **A second scanner for the registry.** Two readings of the same code would disagree; the
  inventory's scan already reads it.
- **A registry file kept in the repository.** It would drift from the code and need a check to
  catch it, which is a gate.
- **Purpose and options written by hand in a manifest.** They would drift from the types they
  describe; the types and JSDoc already say it.
- **Reading types with the TypeScript compiler.** Exact, but slow and a heavy dependency for a
  build that runs often; a light reader of the published `.d.ts` covers props, unions,
  intersections, `extends` and `VariantProps`, and a type it can't follow stays a plain string.

## Consequences

- Apps get the file by running the command; nothing changes for an app that doesn't.
- `genesis inventory` is unchanged for its users (a snapshot test holds its JSON).
- Left for later: routes, record views, widgets, navigation, AI tasks and the other node types,
  non-component exports (`defineView` and the like), the types moving to `genesis-core` with the
  readers, and the data form of a package's collector (`genesis.registry.types` with
  `from: { call }`).
