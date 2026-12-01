---
"@marktiderman/genesis-cli": patch
---

Fixes security issues in 1.37.0's `genesis preview` router. A pull request's address opened from another site no longer writes a record to `state.json`, and a request without `Sec-Fetch-Site` starts a preview only when its Origin and Referer are pages on this computer. `localOnly` now reads each env URL's host as a URL parser does, so a value such as `https://abc.supabase.co?x=a@localhost` is refused instead of passing as `localhost`. Fetches, `gh pr view` and the pull request poll run without blocking the router, each with a time limit. `genesis preview init` no longer accepts `--config` (it always writes `genesis.config.json`), and the docs say that a block's `branches` replaces the default `{ "main": "main" }`.
