---
"@marktiderman/genesis-ui": minor
---

Pieces a consumer app built for itself, now in Genesis:

- `ConfirmDialog`: the confirm step in front of any action. The button names the action, `tone` is `"destructive"` by default (`"default"` for a step that can be undone), it stays busy while `onConfirm` runs (Escape and Cancel wait, a double press runs once), closes when it resolves and shows the failure in place when it rejects. `ConfirmDeleteDialog` is now this with a delete's words (same props and test ids).
- `useConfirm()`: `{ confirm, dialog }`; `await confirm({ title, confirmLabel, onConfirm })` answers `true` once the action ran and `false` on Cancel, on a second ask, or on unmount.
- `CopyButton`: copies a value and says "Copied", or that it failed (never silently), on the button and to screen readers; `onCopy` replaces the clipboard write, `iconOnly` names it by its label.
- `OutcomeList` and `outcomeCounts`: what a bulk action did to each item (`ItemOutcome`: done, done with a note, or failed with why), under a counted summary.
- `ColorInput` (`@marktiderman/genesis-ui/color-input`) and `normalizeHexColor`: the system colour picker behind a swatch, with the hex beside it to type or paste.
- `DetailPanel` takes a body of its own with no record (a drawer about anything), `eyebrow` (a word above the title), `actions` in its header, and `width="xl"`; opening focuses the panel itself, not its first action, and closing gives focus back to the control that opened it.
- `AppShell` takes `sidebarClassName` and `sidebarStyle` for the desktop sidebar, and `contentPadding={false}` for a page that runs edge to edge.

New words in the messages: `copy.*` and `outcome.*`.
