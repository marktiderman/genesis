# ADR 0032: The registry, a generated map of what an app has

- Status: proposed
- Date: 2026-12-06
- Features: `cli-registry`, `cli-inventory`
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
   hand. Packages and apps adding their own collectors is left for later.
5. The build never fails. A collector that throws is a `collector-failed` note; past its time
   budget the collectors left are skipped with a `time-budget` note; when the whole build fails, the
   last good registry is kept with a note, or an empty one written. It exits 0.
6. Nothing gates on it: no CI check, no doctor rule, no hook.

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
- Left for later: query commands (`find`, `show`, `uses`, `similar`), MCP tools, building on change
  (a dev-server plugin, after install), routes, record views, widgets, navigation, AI tasks and
  the other node types, non-component exports (`defineView` and the like), the types moving to
  `genesis-core` with readers, and collectors declared by packages and apps.
