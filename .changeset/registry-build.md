---
"@marktiderman/genesis-cli": minor
---

`genesis registry build` writes the registry: a generated map of what an app has (features, flags, tables with their columns, resources, views, actions, database functions, events, settings, and every component of every installed Genesis package, with its purpose and options), as JSON to `node_modules/.genesis/registry.json`. It grows out of the inventory's scan, never fails (what it can't read is a note) and gates nothing. Types and `buildRegistry` are exported from `@marktiderman/genesis-cli/registry`. `genesis inventory` now prints the inventory of the same build; its output is unchanged. ADR 0032.
