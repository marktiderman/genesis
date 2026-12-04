---
"@marktiderman/genesis-ui-native": minor
---

NativeResourceView and the record header's menu run every action through genesis-core's action runner (ADR 0030, stage c, feature `view-actions`). Additive:

- `actions`: the app's own `defineAction`s, merged over the view's defaults (create, update, delete) and its own actions by id (`withActions`). A `one` action shows on each row's swipe, long-press menu and screen-reader actions, a `none` action in the list's header; `available` hides it or refuses it with the reason (read to screen readers), and `confirm` asks with the system alert. `NativeRecordViewMenu` and `getNativeRecordViewStackOptions` take `actions` too.
- `nativeConfirm(spec, action?, { cancelLabel })`: the system alert as the runner's `confirm`, for `createActionRunner` and `useAction`.
- `onActionEvent`: each action's start, success and error, for the app's analytics.
- The edit and create sheets save through the update and create actions, and Delete runs the delete action (still optimistic, its refusal inline). `onAction` keeps working.
- `useNativeResourceView` returns `actionEntries`, `runner`, `runAction` and `availability`; `nativeResourceActions`, `viewActionEntries` and `rowActionsFromEntries` build the same lists headlessly.

One change to note: an action's confirm now opens on the next tick, after its availability is checked, rather than in the same call as the press.
