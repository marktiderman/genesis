---
"@marktiderman/genesis-ui": minor
---

Server components:

- `cn` is server-safe again. `utils.ts` reached the client messages module (for `fillMessage`), which could put `cn` in a "use client" chunk, so a server component rendering a presentational primitive (`Card`, `Table`, `Input`, `Textarea`) got a client reference. `fillMessage` lives beside the catalogue now (`messages-en.ts`) and is still exported from the same places.
- `@marktiderman/genesis-ui/themes` is server-safe: `AppearanceProvider`, the one client part, is its own chunk (also at `@marktiderman/genesis-ui/themes/appearance`), so `defineAppTheme`, `appShellBrandProps` and the starters run in a server component.

`extendClassMerge(extension)` teaches `cn` the app's own utilities (tailwind-merge's `extendTailwindMerge` configuration), so a class like `text-title-lg` or `shadow-theme-card` isn't dropped as a conflict with `text-foreground` or `shadow-sm`.
