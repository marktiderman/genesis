---
"@marktiderman/genesis-core": minor
---

Actions (ADR 0030, beta) after their review: fixes and tightened types for 2.23.0's actions API.

**Breaking (beta):**

- `undo` and `run`'s `signal` are removed from `defineAction`: nothing ran them. ADR 0030 lists both as planned.
- The target and input an action's `run` needs are required (`ActionRunParams`): `run(rename)` without its row and input no longer compiles. An action with no target and no input still runs as `run(save)`.
- `ActionRunner.run`, `availability` and `isRunning`, `useAction` and `UseActionResult` have new signatures, typed by the definition (`ActionTargetOfDefinition`, `ActionInputOf`, `ActionResultOf`) instead of `unknown` and a free result type.
- The run-once key is the action, its target and its input, each by its full contents: two quick creates, or editing one field and then another on the same row, are two writes, and a row is no longer keyed by `id` alone.
- `input`'s Standard Schema is checked before the confirm, so nobody confirms a run that would be refused.

**Fixed and added:**

- The key tags each kind (`1n` isn't `"1n"`, a Date is its time, an array its length and holes, a symbol its identity), keys a File, Blob, Map, Set or class instance by identity, and keeps a selection's boundaries. `targetKey` on a definition says how a target item is known (the default and view actions use the row's declared key as the provider has it, so `1` and `"1"` are two ids, so the same row read twice is one run and two rows with one `id` field are two). A run is registered before any app code runs, so `onActionEvent`'s `start` sees it running, and a bulk selection is copied before the confirm.
- `input` is validated before `run`, which gets the schema's output; a refused input fails with the schema's first message. The default `create` and `update` write only the view's writable fields (a create keeps the view's `scope` keys).
- `writes` on a definition names the rows it wrote, and the runner makes the provider's own keys for them stale (`DataProvider.invalidates`); the default and view actions say theirs. A bulk run's result and success event carry `failedCount`. `invalidates` must be a list of keys (or a function returning one); a malformed answer falls back to the resource's keys, and a failed run refreshes the listed keys too. An async `onActionEvent` that rejects is reported.
- `actionsOfView` takes every name `defineView` accepts (`"mark paid"` → `markPaid`, `"保存"` by its code points), and so does the resource's name (`UserProfiles` → `userProfiles`); an id two actions would share is reported and the later one left out, and `refusals: "hide"` hides a refused action. A view's `bulk.run` commits all of its rows or none.
- `withActions` refuses two of your own actions with one id. `ActionRegistry` names both resources when two share an id, and holds a definition two callers registered until both take it back.
- `useAction`'s `last` belongs to the runner and action id whose run made it: a run of the action before never shows as the next one's, whenever either started, and an action built inline on each render keeps its result.
