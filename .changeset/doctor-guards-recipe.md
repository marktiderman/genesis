---
"@marktiderman/genesis-cli": major
---

The doctor is a recipe now: Genesis requires a short list of guards of every app, and everything else is the app's choice.

- **Required** (`REQUIRED_GUARDS` in `src/doctor/guards.ts`, each with the harm it prevents): `duplicate-genesis-package` (now an error when a second copy ships), `resource-view-tree`, `studio-server-auth-import`, `removed-scope-name`, `migration-pending` (now an error), `genesis-behind`'s high or critical advisories, and the server-only package rules (`ai/ai-server-on-server`, `data-server/handler-on-server`, `studio-server/handler-on-server`, now errors). With a database (a `supabase/migrations` folder, or the supabase pack): `migration-grants`, `migration-rls`, `migration-view-rls`, `migration-definer-search-path`, `migration-testing-kit`, `migration-edited`, which now run without listing the pack. In a native app (the native pack, or `eas.json` with genesis-ui-native): `release-lane-twice`, `release-lane-live`'s errors, `preview-environment`, `eas-workflow-size`, `expo-native-deps`'s errors. A `rules` or `packageRules` entry that would lower one is refused; except one finding with an `allow` entry and its reason.
- **Everything else is opt-in by pack**: `recommended`, `design`, `process` and `security`, beside `supabase`, `native` and `packages`. With `doctor.packs` left out, none runs. To keep today's checks, list the packs: `"packs": ["recommended", "design", "process"]` (plus your surface packs). `doctor.rules` turns one rule on without its pack.
- `allow-grew`, `rules-weakened` and `ratchet-skipped` are the `process` pack's, and `rules` can set them. `extension-invalid` stays config validation. A declared extension's reason no longer needs 6 words and 40 characters.
- `genesisDoctor()` fails `vite build` only on a required guard or a config it can't read; the rest print as warnings (`strict: true` fails on all, as before).
- New: `genesis guards` lists every guard in the app and its repository (the required set by surface, each pack's rules and where they are set, exceptions, rulesets, workflow jobs, Claude Code hooks, git hooks, the Vite plugin, Vercel's commands). `--json` for agents.
- The generated agent guide says the doctor enforces the required guards and the packs the app turned on.
