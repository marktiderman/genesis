---
"@marktiderman/genesis-ui-native": minor
---

Review follow-ups on the phone's rows, board and header:

- The board's "Move to" choices open in `NativeContextMenu`'s sheet, one for every other column. They were the system alert, which holds three buttons at most on Android, so a board with four or more columns lost some of its moves there.
- `NativeContextMenu` scrolls its peek, title and actions inside the sheet once they pass its 90% height, with Cancel kept under them, so a long list (a board with a dozen or more columns) no longer leaves its last moves and Cancel out of reach.
- `NativeSwipeRow` guards a row whose press sits beside its siblings (a row and the separator under it, as NativeResourceView's rows are): a tap on a swiped-open row closes it instead of opening the record, and the "no onPress" development warning no longer fires for it.
- A round swipe button with no icon keeps its label when `roundLabels={false}`, so its circle is never empty.
- `NativeSwipeRow` and `NativeRowActions` merge a row's accessibility actions in one place. When the row's own action has a row action's name, the row's own still wins, and development now warns once for that name instead of dropping the row action silently.
- The long-press menu's peek (`preview`) stays while the sheet slides away, so the panel no longer shrinks as it closes.
- `InboxPage` with a `formatTime` of the app's own keeps its rows (and their memo) across re-renders while every label reads the same; it still gets the exact clock. The docs say which props to keep stable.
- `ScreenHeaderProps.headerRightItems` / `headerLeftItems` take the stack's arguments (`ScreenHeaderItemsArgs`: `tintColor`, `canGoBack`), so a callback can read them without a cast. A zero-argument callback still fits; code that calls the prop itself (`base.headerRightItems?.()`) now passes those arguments.
- `ScreenContainer` warns once in development when it has a `header` but no `GenesisModules.router.StackScreen` to set it, rather than doing nothing.
- `readableOn` gives undefined for a fully transparent color however it's spelled (`#00000000`, `#0000`, `rgba(0, 0, 0, 0)`, `hsla(…, 0)`), as for `"transparent"`, so `useThemeRoles` falls back to the theme's `primaryForeground` instead of reading it as black.
- Tests: the test setup puts back every test's spies and `__DEV__` after it, pass or fail; a jump test checks the list scrolled before checking how.
