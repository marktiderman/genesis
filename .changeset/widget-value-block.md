---
"@marktiderman/genesis-ui": patch
---

A widget tile's value is a `<div>`, not a `<p>`: a loading widget put its `Skeleton` (a `<div>`)
there, which is invalid inside `<p>` and raised a hydration warning on every server render.
