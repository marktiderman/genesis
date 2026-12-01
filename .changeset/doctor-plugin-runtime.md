---
"@marktiderman/genesis-cli": patch
---

Doctor plugins written in TypeScript load under Node, and a plugin that needs Bun runs under Bun.

- `doctor.plugins` loads a `.ts`, `.mts`, `.cts` or `.tsx` plugin through jiti under Node (the loader features.ts and blocks already use), so parameter properties, namespaces, enums and extensionless relative imports work. Node's own type stripping refused them, and `genesis doctor` and `genesis setup` stopped with `doctor.plugins: could not load …`. Under Bun a plugin loads natively, as before.
- A plugin is the app's code, so it runs in the app's runtime. In a Bun workspace (a `bun.lock` or `bun.lockb` at or above the config) that declares `doctor.plugins`, `genesis doctor`, `setup`, `fix`, `upgrade` and `mcp` started under Node run themselves again under Bun (`bun --bun genesis …`) when `bun` is on the PATH, and say so on stderr, so a plugin that uses Bun's API (`Bun.*`, `import.meta.dir`) loads.
- Where that can't happen (no `bun` on the PATH, or the doctor called as a library, as the Vite plugin does), a plugin that fails to load in a Bun workspace, or with an error that names Bun, says why and what to run: `bun --bun genesis <command>`.
- `genesis setup` with no terminal (or in CI) and no `--yes` still prints the checklist and applies nothing, and now says so on stderr: why it didn't open the wizard, and to run it in a terminal or use `--yes` (or `--step <id>`).
