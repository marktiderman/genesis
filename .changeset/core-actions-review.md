---
"@marktiderman/genesis-core": patch
---

Actions (ADR 0030), before their first release:

- The runner runs once per action, target **and input**: two quick creates, or editing one field and then another on the same row, are two writes (a second run with other input got the first run's promise and its write was dropped). The same input pressed twice is still one run. The input is keyed by all of its contents (a File, Blob, Map or Set by its identity); a row whose `id` is null or an object is keyed by the row itself.
- `createActionRunner().run`, `availability` and `isRunning`, and `useAction`, are typed by the definition: the target is what its `run` takes (nothing, one item or a list), the input its input, the result its `run`'s (`ActionTargetOfDefinition`, `ActionInputOf`, `ActionResultOf`).
- `undo` and `run`'s `signal` are gone until the runner runs them (ADR 0030 lists them as planned).
- `input` (a Standard Schema) is checked before `run`: a refused input fails with the schema's first message and nothing runs, and `run` gets the schema's output. It's checked before the confirm, so nobody confirms a run that would be refused. The default `create` and `update` write only the view's writable fields (a create keeps the view's `scope` keys).
- `actionsOfView` takes every name `defineView` accepts: a name that isn't a camelCase segment is made one (`"mark paid"` → `tasks.markPaid`), and so is the resource's name (`UserProfiles` → `userProfiles.create`); an id two actions would share is reported and the later one left out, and a name that matches a default action's id is reported. `refusals: "hide"` hides a refused action. `ActionRegistry` names both resources when two share an id.
- A bulk run's result and its success event carry `failedCount`. `invalidates` that isn't a list is refused by `defineAction` (and a function's answer that isn't one is skipped), and a failed run refreshes the action's listed keys as well as its resource's.
- The run-once key is a value's contents with each kind tagged (`1n` isn't `"1n"`, a Date is its time), a row by all of it (never an `id` alone), a selection element by element. A run is registered before any app code runs, so `onActionEvent`'s `start` sees it running. A bulk selection is copied before the confirm.
- `run(action, …)` and `useAction`'s `run` require the target and input the action's `run` needs (`ActionRunParams`). `useAction` keeps a run of the action before out of the next one's `last`.
- Definitions say what they `writes`, and the runner makes the provider's own keys for those writes stale (`DataProvider.invalidates`); the default and view actions say theirs. A key list whose entries aren't lists falls back to the resource's keys. An async `onActionEvent` that rejects is reported.
- `withActions` refuses two of your own actions with one id; `ActionRegistry` holds a definition two callers registered until both take it back. A view action whose name has no ASCII letter or digit gets an id by its code points. A view's `bulk.run` commits all of its rows or none: when it rejects, the run fails for the whole selection.
