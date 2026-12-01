---
"@marktiderman/genesis-ui": minor
"@marktiderman/genesis-design-system": minor
---

Component gaps a consumer app hit:

- `CardAction`: what acts on a card (a link, a menu, a picker) beside its title. In `CardHeader` the header becomes a grid with the action on the right, level with the title. `CardHeader` spaces its rows with `gap` instead of `space-y` (the same 6px).
- `CardTitle` takes `size="sm"` (1.125rem) for a card that is a section inside a page. The default stays 1.5rem, now the `card-title-size` component token, so an app style can set it; a `className` size still wins.
- `Tabs` takes `defaultValue` as optional, as Radix does, so it can be controlled (`value`, `onValueChange`).
- `Chip` takes `onRemove` (and `removeLabel`): an × after the label, for a picked person, an applied filter or a tag. Not with `onSelectedChange`.
- `relativeTime`'s compact style says a time ahead in its own words ("in 5m", new `time.inMinutesShort` and `time.inSecondsShort`) instead of "now".
- `RelativeTime` shows `fallback` (default "—") for a missing or unreadable value instead of "null" or "Invalid Date"; takes `style="compact"`; and with `seconds` counts the last minute in seconds ("12 sec ago") on a one-second clock shared by every such time on the page. `relativeTime` takes `seconds` too, with the new words `time.secondsAgo`, `time.inSeconds` and `time.secondsShort`.
- `ToggleGroup type="single"` is a radio group (Radix): a test pins it.
- `AlertDialogAction` and `AlertDialogCancel` are at least 44px tall on a touch screen (`pointer-coarse:min-h-11`, as `Button`), so `ConfirmDialog`, `ConfirmDeleteDialog` and every alert dialog's buttons meet the touch-target size; they were 40px.
