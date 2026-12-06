---
"@marktiderman/genesis-cli": minor
"@marktiderman/genesis-ui": patch
---

`genesis agents --hooks` installs the registry's two agent hooks, which inform and never block: a `SessionStart` brief of what the app already has (`genesis agents --hook session-start`), and on a `Write` or `Edit` that creates a new view, route, component, migration or `define*` file, the closest existing pieces with their options (`genesis agents --hook pre-tool-use`). Both exit 0, print only context, and stay silent until a registry is built. The agent guide and the genesis-ui skill now say to run `genesis registry find <need>` at planning.
