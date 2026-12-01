---
"@marktiderman/genesis-core": patch
---

Actions (ADR 0030), before their first release:

- The runner runs once per action, target **and input**: two quick creates, or editing one field and then another on the same row, are two writes (a second run with other input got the first run's promise and its write was dropped). The same input pressed twice is still one run. A row whose `id` is null or an object is keyed by the row itself.
- `createActionRunner().run`, `availability` and `isRunning`, and `useAction`, are typed by the definition: the target is what its `run` takes (nothing, one item or a list), the input its input, the result its `run`'s (`ActionTargetOfDefinition`, `ActionInputOf`, `ActionResultOf`).
- `undo` and `run`'s `signal` are gone until the runner runs them (ADR 0030 lists them as planned).
- `input` (a Standard Schema) is checked before `run`: a refused input fails with the schema's first message and nothing runs, and `run` gets the schema's output. The default `create` and `update` write only the view's writable fields.
- `actionsOfView` takes every name `defineView` accepts: a name that isn't a camelCase segment is made one (`"mark paid"` → `tasks.markPaid`); an id two actions would share is reported and the later one left out, and a name that matches a default action's id is reported. `refusals: "hide"` hides a refused action. `ActionRegistry` names both resources when two share an id.
- A bulk run's result and its success event carry `failedCount`. `invalidates` that isn't a list is refused by `defineAction` (and a function's answer that isn't one is skipped), and a failed run refreshes the action's listed keys as well as its resource's.
