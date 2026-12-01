---
"@marktiderman/genesis-design-system": minor
---

An app brand's CSS now carries its opt-in variables. `appBrandVariables` (and so `appBrandCss` and `renderAppStylesCss`) adds what `brandExtraVariables` writes for the brand: `--brand-accent-<name>` for each of its `accents`, `--brand-gradient-primary` for `gradients.primary`, `--brand-signal` and the display type, scoped to the brand like its roles. Before, an app on an app brand got none of them, so `TierBadge` tones and `Button variant="gradient"` found no variables; an app that wrote them itself can delete that.

A brand's `dark` block takes `accents`: a dark stop for an accent by its light name (`dark: { accents: { gold: "#f5c542" } }`), written under `.dark`; an accent it leaves out keeps its light colour, and a name the light `accents` lacks is a validation error. `tailwindFromBrand` and the native theme's `accents` stay light-only.

`brandExtraVariables`, `brandRoleVariables` and `brandGradientCss` are also exported from `@marktiderman/genesis-design-system/app-styles`, which loads no React, so a server component can call them (the package root loads the theme provider's context).
