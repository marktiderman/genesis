---
"@marktiderman/genesis-cli": minor
---

`genesis registry find|show|uses|similar` and the MCP tools `registry_find`, `registry_show`, `registry_uses` and `registry_similar`: ask the app's registry whether something already exists, how to configure it, what depends on it and what looks like it. Pure readers (`resolveFind`, `resolveShow`, `resolveUses`, `resolveSimilar`) over the built registry; a missing registry is built, never a failure.
