---
"@marktiderman/genesis-cli": minor
---

`genesis doctor`:

- `undefined-token` reads the app's brands. List the modules that export them in `appBrands` (`"appBrands": ["src/brand/app-brand.ts"]`); every variable the installed design system's `appBrandVariables` writes for each exported brand (`--brand-accent-<name>`, `--brand-gradient-primary`, roles, fonts) counts as defined. A brand written at run time in a style tag had no token file, so its accents were reported as undefined. A listed module that doesn't load or exports no brand is reported.
- `page-layout` passes a page whose header the shell draws: its header in `AppShellPageHeader` (as `resource-workspace` and `BuilderLayout` ask) and its body in `Container` or `BuilderLayout`, on the page or a layout route around it. Every page layout draws its own title, so such a page had no way to pass without a second header. A shell header over a body laid out by hand is still reported, naming `Container`.
