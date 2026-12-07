---
"@marktiderman/genesis-cli": minor
"@marktiderman/genesis-ui": minor
---

Blocks install themselves. A block's manifest can name an installer (`genesis.blocks.<id>.installer`), an ES module whose default export says which setups it supports and what to do through an install API (`@marktiderman/genesis-cli/installer`: `addRoute`, `addVitePlugin`, `addTypes`, `addFile`, `step`). `genesis add` detects the app's setup and writes through an adapter for it: React Router (a screen and its `route(…)` in `app/routes.ts`), TanStack Router (a file route), Vite (the plugin's import and call), and a Genesis types file. Every write is planned first (`--dry-run` prints it), what it writes is the app's own from then on (upgrade doesn't refresh it), and in a setup the installer doesn't support the block's `steps` are printed as before. genesis.config.json `install.signedIn` says where signed-in screens go.

genesis-ui's `site-contents` block is the first with an installer: `genesis add site-contents` adds `genesisRegistry()`, the module's types, a shared `useSite` hook and the Site contents and Site settings screens, in a React Router or TanStack Router app on Vite.
