---
"@marktiderman/genesis-cli": minor
---

The doctor drops rules that policed process rather than the app's behaviour. These ids no longer exist, so a `rules`, `packageRules` or `allow` entry naming one is now stale; delete it:

- `starter-leftover`, `resource-workspace`, `scope-practice-id`, `beta-import`, `genesis-eslint-config`, `repo-protection`
- `overlay-age`, `overlay-version`, `package-rule-override`, `release-trigger-github`
- the packages pack's `package-unregistered`, `package-unversioned-change` and `package-untagged-tests`

What stays: `genesis repo protect` (and the `repo.protect` fix and setup step) still converges branch protection; the `genesis-cli-eslint-config` upgrade codemod still adds the lint pieces; `deprecated-import` still reports deprecated imports; the packages pack keeps `package-migration-edited`, whose "skipped" notice without a base ref is now reported under that id. `setup-incomplete` stays as an info finding the setup wizard reads its dormant-feature checklist from. `genesis agents check` keeps `first-version` and drops `batch-ci` (and its `--batch` option).
