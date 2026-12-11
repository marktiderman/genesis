---
"@marktiderman/genesis-ui-native": minor
---

`NativeButton`, `NativeInput`, `NativeCard` (and its header, content and footer) and `NativeBadge` read design-system's component tokens (`--control-height`, `--control-padding-x`, `--control-radius`, `--input-padding-x`, `--input-border-width`, `--card-radius`, `--card-border-width`, `--card-shadow`, `--card-padding`, `--badge-radius`), as genesis-ui's do on the web, so an app style can change their size and shape on the phone.

Each read falls back to the token's default (`h-[var(--control-height,2.5rem)]`), so an app that sets no token draws what it drew before, with one exception: on NativeWind 4 (Tailwind 3), a card's default shadow is now Tailwind 4's `shadow-sm` (the web's, `COMPONENT_TOKENS`' `card-shadow`), a little darker than Tailwind 3's.

New: `@marktiderman/genesis-ui-native/tokens.css` declares those tokens at their defaults. Import it into your Tailwind entry before any app style that sets one; without it, NativeWind inlines a token an app style declares in its own scope across the whole app.
