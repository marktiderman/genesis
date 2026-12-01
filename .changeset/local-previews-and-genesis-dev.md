---
"@marktiderman/genesis-cli": minor
---

`genesis preview` and `genesis dev`: any pull request's app on your own computer at `http://pr-<n>.localhost:3999` (`genesis preview up <n>`, or just open the address), each in its own worktree at the pull request's head, and the checkout you're in at `http://<app>.localhost:3999` (`genesis dev`, after the app's declared local stack), through one router the CLI runs. Every setting defaults from the app (its git repository, its `dev` script and its lockfile's package manager), so an app needs no config; a `preview` block in `genesis.config.json` holds what differs, and the doctor checks it with the rest of the file. A preview's dev server gets `preview.env` and nothing else from the shell, and `localOnly` (on by default) refuses any host but this computer. The router is `node:http` on loopback only and takes the setup wizard's request checks. The agent guide (`genesis agents`) names the two commands. docs/LOCAL-PREVIEWS.md.
