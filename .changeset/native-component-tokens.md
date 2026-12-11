---
"@marktiderman/genesis-ui-native": minor
---

`NativeButton`, `NativeInput`, `NativeCard` (and its header, content and footer) and `NativeBadge` read design-system's component tokens (`--control-height`, `--control-padding-x`, `--control-radius`, `--input-padding-x`, `--input-border-width`, `--card-radius`, `--card-border-width`, `--card-shadow`, `--card-padding`, `--badge-radius`), as genesis-ui's do on the web, so an app style can change their size and shape on the phone.

Each read falls back to its native default: the token's design-system default, except the two corners, which take the app's own `--radius-md` and `--radius-xl` first (what `rounded-md` and `rounded-xl` read under Tailwind 4). So an app that sets no token draws what it drew before, with one exception: on NativeWind 4 (Tailwind 3), a card's default shadow is now Tailwind 4's `shadow-sm` (the web's, `COMPONENT_TOKENS`' `card-shadow`), a little darker than Tailwind 3's.

The card's shadow class is typed (`shadow-[shadow:…]`), so a caller's `shadow-none` or `shadow-lg` replaces it in `cn`, and a shadow colour (`shadow-black/50`) tints it, as with `shadow-sm` before.

New: `@marktiderman/genesis-ui-native/tokens.css` declares those tokens at their native defaults. **An app that declares any of these tokens itself (an app style) must import it first** (MIGRATION.md): NativeWind inlines a variable it sees declared once, across the whole app, so a token declared only inside a scope would set every button, input or card.
