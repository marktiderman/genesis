---
"@marktiderman/genesis-cli": patch
---

The doctor and `genesis upgrade` no longer read files outside the app's own code. Every walk over an app's files (the doctor's scan, its test-file and `.cjs`/`.mjs` reads, and the upgrade codemods) now leaves out tool dot-folders (`.claude`, `.vercel`, `.git`, `.next`, …) and any folder holding its own checkout (a git worktree or nested repository). Dot-folders the app wrote, such as `.storybook`, are still read. Before, the studio-server import check walked the whole app folder: an app keeping agent worktrees under `.claude/worktrees` had every copy and its build output read, and the dev server's doctor overlay ran out of memory on the first request. Upgrade codemods could also rewrite files inside those copies.
