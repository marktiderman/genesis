---
"@marktiderman/genesis-cli": minor
---

The registry runs itself. `genesisRegistry()` (from `@marktiderman/genesis-cli/vite`) builds it at the start of every `vite build` and in `vite dev` after changes, debounced; a failing or slow build is only a warning, the last registry stays, and its own output never triggers a rebuild. `genesis init` and `genesis upgrade` add a `postinstall` of `genesis registry build || true`, the plugin beside `genesisDoctor()` in a Vite config that has it, and a `.gitignore` line for an output outside `node_modules`; `genesis upgrade` then rebuilds the registry.
