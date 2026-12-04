---
"@marktiderman/genesis-ui-native": minor
---

Rows and swipes follow iOS more closely.

- An inset grouped row (NativeResourceView's list, InboxPage grouped on iOS) clips its swipe to the cell: the margin, corner radius and clipping sit on a view around the swipe (`<row>-inset`), so the buttons stay inside the card and follow its corners. InboxPage adds no inset around a `row` slot of the app's own: that row draws its whole cell, margin and corners included, as before.
- A swiped row shows only the side it uncovers, and a fill row drawn clear is opaque (the cell's surface) while it slides, so nothing behind it shows through.
- One row is open at a time: opening a row's actions, touching another swipe row (that touch only closes the open one: its own press is swallowed, never a later one) or opening another row's long-press menu closes the row already open, and NativeResourceView's and InboxPage's lists close it as they start to scroll. `closeOpenSwipeRow` (Beta) is exported, for an app's own list to call from its `onScrollBeginDrag`.
- Round swipe buttons are icon only by default, as Messages and Mail draw them (`roundLabels` puts a label under each), and their circle shrinks to fit a short row. A NativeListItem open as a round pill draws clear, so the pill's color shows.
- `NativeSystemMenu` (`@marktiderman/genesis-ui-native/menus/expo-ui`): the system long-press menu for `GenesisModules.menu`, on @expo/ui 58. On iOS it lifts the row as a rounded preview (`previewCornerRadius`, which row menus pass at 12pt); elsewhere it is `MenuView`.
- NativeListItem's title is iOS's Body (17/22) and its subtitle Subheadline (15/20).
- InboxPage shows the unread dot on every unread row, a counted one too, and draws its drill-in chevron as the SF Symbol list items use.
- NativeResourceView's board and calendar take the automatic content inset, so nothing draws under a translucent or large-title header.
