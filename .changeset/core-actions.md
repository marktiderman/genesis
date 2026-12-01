---
"@marktiderman/genesis-core": minor
"@marktiderman/genesis-ui": patch
---

Actions (ADR 0030, stage a; beta). `@marktiderman/genesis-core/actions`:

- `defineAction`: one definition for an operation a person runs, on nothing, one item or many (`target`), with its words, `available` (hidden, or disabled with a reason; a hint, never a security check), `confirm`, `run` (given the provider and the viewer), `outcome` for a bulk run, `invalidates`, `success`, `emits` and `writes` (the rows it wrote, so the provider's own keys go stale too). `input` takes a Standard Schema the runner checks before `run`.
- `defineEvent`: a committed fact an action `emits`, recorded by the database function in the write's transaction (the table lands with the `audit-log` feature).
- `resourceActions(view)`: a resource's default `create`, `update` and `delete` as actions, guarded by the view's `can`, worded by its copy, run by the provider's writes; configured by verb (`false` leaves one out). `withActions(defaults, own)` lets an app's own action of the same id replace a default.
- `actionsOfView(view)`: a view's named actions (and their bulk forms, reporting each row's outcome) as definitions.
- `createActionRunner`: the one runner (availability, the input's schema, confirm, run once per action, target and input, invalidate, outcome, `onActionEvent` for analytics), typed by the definition; `ActionRegistry` finds actions by id. `useAction(def)` (`@marktiderman/genesis-core/hooks`) runs one from a drawer, a wizard or a button.

A provider's `WriteEvent` carries `action` when the write was `runAction`; the Supabase provider now sets it (it reported a plain update and dropped the name).

genesis-ui's `ItemOutcome` (OutcomeList) is now genesis-core's type, re-exported unchanged.
