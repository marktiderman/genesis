---
"@marktiderman/genesis-ui": patch
"@marktiderman/genesis-forms-builder": patch
"@marktiderman/genesis-forms-web": patch
"@marktiderman/genesis-support": patch
---

Keyboard handlers no longer throw on a keydown that carries no `key` (browser autofill sends
these): the command palette's Cmd/Ctrl+K hotkey, the form builder's undo shortcut, a form page's
letter shortcuts, the sheet grid's type-to-edit and the feedback shortcut read `key` with `?.`.
