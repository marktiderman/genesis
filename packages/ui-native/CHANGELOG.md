# @marktiderman/genesis-ui-native

## 3.21.0

### Minor Changes

- 8861bc3: NativeResourceView and the record header's menu run every action through genesis-core's action runner (ADR 0030, stage c, feature `view-actions`). Additive:

  - `actions`: the app's own `defineAction`s, merged over the view's defaults (create, update, delete) and its own actions by id (`withActions`). A `one` action shows on each row's swipe, long-press menu and screen-reader actions, a `none` action in the list's header; `available` hides it or refuses it with the reason (read to screen readers), and `confirm` asks with the system alert. `NativeRecordViewMenu` and `getNativeRecordViewStackOptions` take `actions` too.
  - `nativeConfirm(spec, action?, { cancelLabel })`: the system alert as the runner's `confirm`, for `createActionRunner` and `useAction`.
  - `onActionEvent`: each action's start, success and error, for the app's analytics.
  - The edit and create sheets save through the update and create actions, and Delete runs the delete action (still optimistic, its refusal inline). `onAction` keeps working.
  - `useNativeResourceView` returns `actionEntries`, `runner`, `runAction` and `availability`; `nativeResourceActions`, `viewActionEntries` and `rowActionsFromEntries` build the same lists headlessly.

  One change to note: an action's confirm now opens on the next tick, after its availability is checked, rather than in the same call as the press.

## 3.20.0

### Minor Changes

- ce112e7: Rows and swipes follow iOS more closely.

  - An inset grouped row (NativeResourceView's list, InboxPage grouped on iOS) clips its swipe to the cell: the margin, corner radius and clipping sit on a view around the swipe (`<row>-inset`), so the buttons stay inside the card and follow its corners. InboxPage adds no inset around a `row` slot of the app's own: that row draws its whole cell, margin and corners included, as before.
  - A swiped row shows only the side it uncovers, and a fill row drawn clear is opaque (the cell's surface) while it slides, so nothing behind it shows through.
  - One row is open at a time: opening a row's actions, touching another swipe row (that touch only closes the open one: its own press is swallowed, never a later one) or opening another row's long-press menu closes the row already open, and NativeResourceView's and InboxPage's lists close it as they start to scroll. `closeOpenSwipeRow` (Beta) is exported, for an app's own list to call from its `onScrollBeginDrag`.
  - Round swipe buttons are icon only by default, as Messages and Mail draw them (`roundLabels` puts a label under each), and their circle shrinks to fit a short row. A NativeListItem open as a round pill draws clear, so the pill's color shows.
  - `NativeSystemMenu` (`@marktiderman/genesis-ui-native/menus/expo-ui`): the system long-press menu for `GenesisModules.menu`, on @expo/ui 58. On iOS it lifts the row as a rounded preview (`previewCornerRadius`, which row menus pass at 12pt); elsewhere it is `MenuView`.
  - NativeListItem's title is iOS's Body (17/22) and its subtitle Subheadline (15/20).
  - InboxPage shows the unread dot on every unread row, a counted one too, and draws its drill-in chevron as the SF Symbol list items use.
  - NativeResourceView's board and calendar take the automatic content inset, so nothing draws under a translucent or large-title header.

- ce112e7: A stat's trend is coloured by whether the change is good news, and the phone's sliders and number input work like iOS controls.

  - genesis-core: `formatTrend` takes an optional `good: "up" | "down"` and also returns `tone` (`good`, `bad` or `neutral`) and `spoken` ("down 0.8% vs last month, better"). Its spoken words are English by default and overridable: a second argument takes `Partial<TrendWords>` (`up`, `down`, `noChange`, `better`, `worse`; the defaults are `TREND_WORDS`). `TrendInput`, `TrendTone`, `TrendWords` and `TREND_WORDS` are exported. `text` and `positive` are unchanged.
  - genesis-ui-native: NativeStatCard colours its trend green when good, red when bad and grey when flat (`trend.good: "down"` for churn), in the text-safe stops the status badges use (`text-emerald-700` / `text-red-700`, with dark-mode stops; the bare status tokens fail WCAG AA as small text), says the direction to a screen reader (`trendWords` for another language), and groups a number value in the reader's locale ("1,284"), keeping every fractional digit it was given (0.001 stays 0.001, and no digit is rounded away; a value that needs more than 20 decimals is written in scientific notation, so 1e-21 is not "0").
  - genesis-ui-native: NativeSlider and NativeRangeSlider keep a sideways drag that starts on them inside a ScrollView, and leave a vertical one to the page: without `GenesisModules.gesture` the PanResponder claims a touch only once it moves mostly sideways, then holds it. The slider, and each range thumb, is one adjustable element with a value and increment and decrement actions. Range thumbs have a 44pt touch target. New optional props: `accessibilityLabel`, `formatValue`, and `thumbLabels` on the range.
  - genesis-ui-native: NativeNumberInput keeps its own width (− value +) so it never runs past its row; `stretch` fills the width instead. To a screen reader, as the web twin, its field is reachable and named by the new `accessibilityLabel` (so a number can be typed, not only stepped), with increment and decrement actions, and its buttons are named "Decrease …" and "Increase …" (`labels` overrides them, as on the web).
  - genesis-ui: StatCard colours its trend by whether the change is good news, as NativeStatCard does, and accepts `trend.good`. Every positive trend's colour changes: it was the primary text colour, and is now the text-safe green when good (red when `good: "down"`). A screen reader hears the trend's meaning in words ("up 12% vs last month, better", an sr-only span, `trendWords` for another language), not by colour alone.
  - genesis-ui-native: a slider (and each range thumb) keeps one drag handler for its life, so a drag follows the finger the whole way instead of moving one step.
  - genesis-ui-native: NativeSwitch is a `switch` to a screen reader with its on / off state, named by `accessibilityLabel` (or `aria-label`). In a SettingsPage row or a NativeSettingsRow it takes the row's title as its name, so it reads "Email digest, switch, off", not "1, button".
  - genesis-ui-native: a new optional module, `GenesisModules.gesture` (react-native-gesture-handler's `{ Gesture, GestureDetector }`), makes a slider's drag a native pan. It takes a sideways drag before the stack's full-width swipe back can, and leaves a vertical one to the page. Without it, the PanResponder as before.
  - genesis-ui-native: NativeToggleRow is one element to VoiceOver: the switch inside it is hidden. `NativeSwitchLabel` is exported, so an app's own row can name its switch, or own it (`owned`) when the row is the switch. The row must then flip it: an owned switch is only drawn, takes no taps and calls no handler of its own.
  - genesis-ui-native: NativeCheckbox and NativeRadioGroupItem take an optional `label` and `description`: the box (or dot) and its words are then one 44pt row and one element to a screen reader, a checkbox or radio named by the label, with its state. A bare box takes `accessibilityLabel`.
  - genesis-ui-native: NativeRangeSlider's thumbs stay one step apart both ways, so they never stack and neither gets trapped under the other.
  - genesis-ui-native: a SettingsPage row or NativeSettingsRow whose control is a controlled NativeSwitch (`checked` or `value`) is itself the switch, as NativeToggleRow is: a tap on the row flips it, and a screen reader gets one element with the row's name and on / off. An uncontrolled switch keeps its row as it was. NativeSwitch draws `checked` (else `value`) and calls `onCheckedChange` (else `onValueChange`), as the row does.
  - genesis-ui-native: when NativeRangeSlider's thumbs are close enough that their touch targets overlap, a drag's direction picks the thumb (left the minimum, right the maximum), once the drag has gone a few points, so the one underneath is never out of reach and sub-point noise can't pick the wrong one.
  - genesis-ui-native: a SettingsPage row and NativeSettingsRow read their trailing value with their name ("Quiet hours, 10 PM – 7 AM"), and a read-only row with a value is one element. A new optional `value` sets the words (`""` reads none, for a control whose handlers are inside it). A control with any press handler (`onPress`, `onLongPress`, `onPressIn`, `onPressOut`), a change handler or an `href` is never swallowed into the row.
  - genesis-ui-native: a checked NativeCheckbox draws a checkmark, drawn with views, so it shows with no icon module installed.
  - genesis-ui-native: NativeInlineAlert's and NativeBanner's dismiss buttons are named by what they dismiss ("Dismiss You're offline", the title, else the description; `dismissLabel` overrides it) and are 44pt targets.
  - genesis-ui-native: a summary tile (NativeSummaryCard's WidgetTile) that can't be pressed reads its detail by `detailLabel` too.
  - genesis-ui-native: VoiceOver's increase or decrease on a range thumb never moves it the other way (a thumb already past its bound, the other thumb, stays put).
  - genesis-ui-native: NativeRangeSlider's thumbs that meet at an end of the range (`[0, 0]`) keep every bound inside the range, so a step or drag can't go past `min` or `max`.

## 3.19.0

### Minor Changes

- c4dd1b5: Review follow-ups on the phone's rows, board and header:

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

## 3.18.1

### Patch Changes

- bffbb84: Review fixes to the swipe row's press guard and the Messages look.

  - **ui-native, `NativeSwipeRow`:**
    - A plain tap presses at once, as before; only while a drag is still reported does a press wait a frame (gesture-handler can report one just after the release). Synchronous press tests pass again.
    - The guard applies only to a row that swipes: a row with no actions on a side, or without gesture-handler, is untouched.
    - The touch's start is read from a wrapper view around the row, `<testID>-touch`, which never takes the touch.
    - The row element (NativeSwipeRow's child, or the element a menu wrapper holds, within five levels) carries the `onPress`; in development a hint says when none is found.
  - **chat:**
    - A bubble's tail is drawn behind it (`ChatBubbleShape`, `MessageBubble`), so it never covers the first letters at the bottom corner (the peek's "It did" read "!t did").
    - The reply arrow hides again when a drag is cancelled (`onSwipeableWillClose`).

## 3.18.0

### Minor Changes

- 22f3199: genesis-chat's native screens draw the platform's Messages pattern (iOS 26) by default, with Messages' colors in their own layer (ADR 0029). Apps must install genesis-design-system.

  - **core:** row actions take an `indigo` accent (`RowActionAccent`, `ROW_ACTION_ACCENTS`).
  - **design-system:**
    - Chat roles, additive and namespaced under chat: `resolveChatRoles({ target, scheme, platformColor })`, `CHAT_ROLES`, `CHAT_ACCENTS`. Every role has an iOS system color where Messages uses one and a light and dark value for Android, the web and the rest. Brand tokens don't change.
    - The native barrel (`index.native.ts`) exports them too, and a test holds both barrels to the same names.
  - **ui-native:**
    - `InboxPage` `variant="plain"` draws full-width rows on the page with no inset group, as Messages and Mail list theirs; `background` sets the page. `"grouped"` stays the default, and a `row` slot gets the `variant`.
    - A long-press menu of a screen's own, in place of the sheet and the system menu: `renderMenu` on `NativeRowActions` and `useRowActions`, InboxPage's `rowMenu` slot and NativeResourceView's `rowMenu` (its inbox rows). It gets `RowActionsMenuProps` (`open`, `onClose`, `actions`, `title`, `preview`, `testID`); the swipe and VoiceOver's actions don't change.
    - `NativeSwipeRow` guards the row's press (the row, or the row inside the system menu): a press whose touch became a drag, or any press while the row is open, doesn't fire, and a tap on an open row closes it. A press it lets through runs a frame later, in case gesture-handler reports the drag just after the release. It reads the swipe's callbacks and the touch's start, and never takes the touch. Every swiped row gets it (`NativeListItem`, InboxPage's and NativeResourceView's rows).
    - The `indigo` accent (systemIndigo on iOS, a fallback that carries white at 4.5:1 elsewhere), and `NativeSwipeRow roundLabels={false}`: round buttons without the labels under them, each then named for VoiceOver. Defaults unchanged.
  - **chat:**
    - **`ChatInboxScreen`:** on InboxPage's `variant="plain"`: plain rows with faces, the unread dot, two lines of the last message, the time and a chevron; pinned faces above; round, unlabelled row actions (Hide Alerts indigo); a long press shows the conversation over a glass menu of its actions (`ChatConversationMenu`, the `rowMenu`); the glass search field at the bottom; the stack's large title with Back (`onBack`), the filter menu and Compose as native header items; no tab bar. New: `filters`, `filter` / `onFilterChange`, `menuItems`, `onOpenArchived`, `onOpenScheduled`, `onSearchMessages`, `onCompose`, `title`, `search`, `pinned`, `nativeHeader`, `slots` and `slotProps` (`row`, `pinned`, `searchField`, `listHeader`, `empty`). `pageProps` still passes through to InboxPage (paging, `formatTime`, its slots).
    - **`ChatThreadScreen`:** bubbles in the chat roles with round corners and a tail, tapbacks on the bubble's corner, "**Today** 9:41 AM" separators (`buildThreadRows(…, { separators: "time" })`), no time under a run (drag left for it), the long press as Messages' layer (`ChatMessageMenu`), a glass jump pill. New: `plusItems`, `slots.bubble`, `slots.composer`, `slots.messageMenu`, `slots.plusList`, `slots.belowHeader`, `slotProps`.
    - **`ChatComposer`:** the glass + circle and "Message" pill, the mic inside it, the Send arrow (hold it to schedule); + opens a glass list with round colored icons (Camera, Photos, Audio, Video, Send Later, Paste). New: `plusItems`, `slots.plusList`.
    - **Header and details:** `useChatThreadStackOptions` draws the face over a glass name pill (`titleLayout`, `faceSize`), the back button as the chevron alone; `ChatDetailsScreen` is new.
    - **Pieces:** `useChatColors`, `ChatFace`, `ChatGlassPanel`, `ChatGlassCircle`, `ChatGlassMenu`, `ChatContextOverlay`, `ChatSymbol`, `ChatBubbleShape`, `ChatConversationPreview`, `ChatConversationMenu`, `CHAT_METRICS`, `CHAT_TYPE`, the times (`timeSeparatorLabel`) and the inbox's rules (`defaultInboxFilters`, `applyInboxFilter`, `pinnedConversations`, `matchesInboxSearch`, `isSelfConversation`); `modules.keyboardStickyView` for the search field.
    - **`createMemoryChatClient`** is also exported from the root entry (`@marktiderman/genesis-chat`), so a native app (a showcase, a demo) reaches the in-memory client without `/web`.
    - **Mentions:** a mention's name is bounded (1 to 80 characters) in `displayBody`, `plainText` and `previewText`, so a hostile body can't make the regular expression backtrack.
    - **Peers:** genesis-design-system `>=1.14.0` is now required: apps on genesis-chat native install it (`pnpm add @marktiderman/genesis-design-system`). genesis-ui-native `>=3.18.0`, the release with `InboxPage`'s `variant` and `rowMenu`.

  ## What changes on upgrade

  Every app on genesis-chat native changes look when it takes this release:

  - The inbox is Messages' plain list on the page instead of the inset grouped list, sets its own header (the large title, the filter menu, Compose) when `GenesisModules.router` is set, and hides the tab bar while it shows (`TabBarVisibilityProvider` in the tabs layout). Pass `nativeHeader={false}` to keep a header of the app's own.
  - A press on a swiped row no longer fires when its touch became a swipe or while the row is open, in every list with swipe actions, and a swiped row's press now runs a frame after the release (a test that presses one should wait for it).
  - Its Hide Alerts is indigo and its round swipe buttons have no labels under them. A long press on a row or a pinned face shows the conversation on a card, its latest messages at the bottom (the screen behind hidden) over a glass menu of its actions instead of the action sheet; the screen reader's actions are unchanged.
  - The inbox's and thread's headers and pages take the page color for the scheme as a plain string, so they follow dark mode and meet without a seam; the thread's back button is the chevron alone.
  - The time and "Sending…" no longer show under the last bubble of a run (drag the thread left for every time; the status line under your last message still says Sending, Delivered or Read). Only a failed send, with Retry and Delete, and "Edited" still show there.
  - Sent bubbles are Messages' blue and received ones its grey, whatever the brand; the thread's background is the page, not the grouped background.
  - A bubble's long press opens Messages' layer instead of the actions sheet; the composer is the glass pill with a + list instead of `NativeComposerBar`, and its emoji button is gone.
  - A thread title given an avatar, subtitle, `onPressTitle` or `conversationId` is the face over the name pill (`titleLayout: "inline"` keeps the old one).

  To keep a piece of the app's own, replace that part through its slot (`slots.row`, `slots.bubble`, `slots.composer`, `slots.messageMenu`, `slots.plusList`, `pageProps.slots.rowMenu`, …), add to the defaults through `filters`, `menuItems` and `plusItems`, and put the app's own strip under the header with `slots.belowHeader`. An app's own Messages layer can be deleted.

### Patch Changes

- bf7c4e8: `ScreenContainer`: a screen with a `testID` and a list as its body now collapses its iOS large title as the list scrolls. The static (non-scroll) body no longer carries a testID (`<testID>-body`): a View with a testID isn't flattened, and that extra native view between the safe area and the list stopped iOS finding the list's scroll view. The loading state's body keeps `<testID>-body`. A test that looked up `<testID>-body` on a static body should look up its own content instead.

## 3.17.1

### Patch Changes

- 982cf53: - **ui-native:** `useThemeRoles().onPrimary` reads on every tint, a named colour too: `tint: "white"` now gives black text, resolved through `processColor`. Before, it fell back to the scheme's token, white on white. A fully transparent tint still takes the token.
  - **ui-native:** `InboxPage` builds a row's swipe, long press and screen-reader actions from the row after the page's `slotProps.row`, so actions given there reach all three; an `actionProps` given there is laid over the generated one, key by key, so a long press of its own keeps the row's screen-reader actions.
  - **chat:** `useConfirmDialog` gives focus back to the control that asked when its dialog closes (a second question asked while it is open keeps the first control). It takes a second, optional argument, `fallbackFocus`, for when that control is gone. `ChatInbox` passes the row whose menu asked, so Cancel goes back to that row, else the list's tab stop. Its row stays until the delete and the refetch come back, so `ChatInbox` also moves focus to the list's tab stop when that row goes, and a confirmed Delete leaves focus in the list (on the list itself once the last conversation is gone).

## 3.17.0

### Minor Changes

- 47bdd79: iOS standards for every native screen (ADR 0028).

  - **One row-action shape, in core:** `@marktiderman/genesis-core/row-actions` is new and platform-neutral. It holds:
    - `RowSwipeAction` (`InboxSwipeAction` in `/conversation` is the same type), `RowActionSide`, `RowActionSwipe`;
    - `RowActionTone`, the meaning: `tint`, `danger`, `success`, `warning`, `info` or `neutral`;
    - `RowActionAccent`, a system color by name to match a system app's look: `blue`, `green`, `orange`, `purple`, `yellow`, `gray` or `red`;
    - the helpers `rowActionSwipe`, `rowActionPlaced`, `rowActionTone` and `rowActionLabel`, and `ROW_ACTION_TONES` / `ROW_ACTION_ACCENTS`.

    An action has one placement field, `swipe: { side, full? } | false`. Unset, it goes on the trailing side, and `side` stays as its deprecated alias. It also takes `icon` (a Genesis icon name; core keeps it a string, and ui-native's `isNativeIconName` checks it), `tone`, `accent`, `confirms` (its own `onPress` asks first or can be undone) and `reason` (a guard's refusal, read to screen readers).

    A view action (`defineView`) takes `swipe` with the bare side as shorthand (`"leading"`), plus `icon`, `tone` and `accent`. A destructive action on a full swipe needs a `confirm`, and NativeResourceView marks the row action `confirms`.

  - **One way a row offers its actions:** NativeRowActions, `NativeListItem` `actions`, InboxPage's rows and NativeResourceView's rows and cards all build them the same way:
    - the system context menu with `GenesisModules.menu` (`@expo/ui`'s `MenuView`), else `NativeContextMenu`'s sheet; a `preview` peek always uses the sheet;
    - the swipe (`NativeSwipeRow`, or the screen's own);
    - the screen reader's actions, a refused one with its reason.

    InboxPage now uses the system menu when the app has one, and its sheet keeps the testID `<page>-menu`. InboxPage's `row` slot gets `actionProps` to spread on its pressable. NativeResourceView's long press opens the sheet instead of an alert, and `card.showActions` opens it too. `showInboxActions` is deprecated. A row whose actions go away while its sheet is open (disabled, or none left) closes the sheet, so it doesn't open again by itself when they return.

  - **NativeSwipeRow:**
    - draws each action's tone or accent in iOS's system colors (info blue, warning orange, success green, neutral gray, danger red, an accent by name), with Android fallbacks at 4.5:1;
    - draws `tint` in the app's primary with its foreground;
    - supports iOS 26's round style (`appearance="round"`: 50pt circles, the open row a pill);
    - runs a side's `full` action on a full swipe: past 0.6 of the row, and 40pt clear of its open actions;
    - puts the actions on the row for VoiceOver;
    - keeps the buttons unseen at rest: the row's translation shows them with `GenesisModules.reanimated`, else one open state;
    - warns in development when a destructive full action doesn't set `confirms`.

    The swipe tracks the finger 1:1, and a swipe action runs before the row closes.

  - **`useThemeRoles` adds `primary` and `onPrimary`:** the app's own `bg-primary` and `text-primary-foreground` on the phone. Under a `GenesisThemeProvider` they are `brandRoleVariables(brand, { platform: "native" })` for the resolved mode (native overrides, dark colors, the contrast-checked foreground). Otherwise they are the tint, with black or white by contrast, read from a hex, `rgb()`/`rgba()` or `hsl()`/`hsla()` tint (a PlatformColor tint takes the theme's foreground).
  - **Round rows and peeks:** NativeRowActions' `preview` and NativeContextMenu's `preview` show a peek above the menu; InboxPage takes `swipeAppearance` and `menuPreview`.
  - **Tab bar per screen:** `TabBarVisibilityProvider`, `useHideTabBar`, `useTabBarHidden`, `ScreenContainer tabBar="hidden"` and `NativeTabBar hidden`, as UIKit's `hidesBottomBarWhenPushed`. `createPlaceExit` remembers where a place that hides the bar for its whole stack (Messages) goes back to.
  - **Native header:** `ScreenContainer header` sets the stack's native header through `GenesisModules.router.StackScreen`, and resets what it set when a screen drops it. `composeHeaderOptions` takes `search` (`headerSearchBarOptions`) and `headerRightItems` / `headerLeftItems`. `NavBarSearchBar` is deprecated.
  - **Also new:**
    - doctor rules `screens-use-native-header` and `tab-bar-hidden-per-screen`;
    - icons `archive`, `bell-off`, `flag`, `mail-open`, `message-unread`, `pin-off`, and `isNativeIconName`;
    - `NativeRowActions` keeps a row's own `onLongPress`.
  - `defineView` refuses a tone or accent outside the sets above. `useHideTabBar` needs `GenesisModules.router.useFocusEffect`; without it the bar stays shown, with a development warning.

  ### Behaviour changes

  Each one is visible on upgrade and has a way out, so no code fails to compile and no codemod is needed:

  - **List rows swipe by default.** With `GenesisModules.swipeable` set, `NativeResourceView` list rows swipe: Edit and Delete on the trailing side, plus the view actions that set `swipe`, at most three a side. View actions without `swipe` stay in the long-press menu and VoiceOver's actions; a screen's own `swipeable` still gets them on the trailing side. Grid cards and `renderCard` rows don't swipe unless the screen passes `swipeable`. `swipeable={null}` turns it off.
  - **`headerLargeTitle: false` is written.** `composeHeaderOptions` now writes `headerLargeTitle: false` when `large` is `false`, where it used to leave the key out, so a navigator's large-title default no longer carries into those screens. That covers ThreadPage and chat's thread, SettingsSubPage (whose default is `large: false`), and any InboxPage, SettingsPage, NotificationsPage or NativeRecordView given `large={false}`. A screen that wants the large title there passes `headerOptions: { headerLargeTitle: true }`, which wins over `large`.
  - **Long press opens a sheet, not an alert.** NativeResourceView's rows used to open the system alert; they now open the sheet, or the system menu with `GenesisModules.menu`.
  - **The optional `react-native-gesture-handler` peer floor rises from `>=2.0.0` to `>=2.21.0`.** 2.20 and earlier name the swipe's open direction the other way, so a `full` swipe action would never run there (the swipe itself and its buttons still work). Upgrade gesture-handler to 2.21 or later (`npx expo install react-native-gesture-handler`; Expo SDK 53 and later already ship it), or leave `full` off your row actions.

  **Muted and pinned marks on an inbox row:** `InboxItem` (`/conversation`) takes `muted` and `pinned`. ui-native's `InboxPage` draws a bell-slash and a pin beside the time, grays a muted row's unread count or dot, and reads both to VoiceOver (`mutedLabel`, default "Alerts off"; `pinnedLabel`, default "Pinned"). The pin is a row mark, as Mail, WhatsApp and Telegram show one; it is not Messages' pinned tiles above the list, which InboxPage doesn't have.

## 3.16.0

### Minor Changes

- 0b34247: - `NativeThreadList` takes `openAt`: it opens with that row (the first unread) at the top, once,
  when the rows and it are known (`undefined` waits, `null` opens at the bottom), and never after
  the reader has scrolled (a drag, or VoiceOver's or a wheel's scroll away from the bottom). A row
  FlatList hasn't measured is retried from an estimated offset, then it opens at the bottom. Under FlashList a scroll to the end after a send happens once: the
  list's bottom anchoring follows the new row, so the second try 180 ms later is gone (FlatList
  keeps it).
  - `InboxPage` builds its rows only when its items change, or the minute does (so times and
    "Yesterday" turn over on the next render), and memoizes the row renderer and `DefaultRow`, so a
    page re-render no longer redraws every row.
  - `GenesisModules.reanimated` may carry `FadeInDown` (`GenesisLayoutAnimation`), for an
    `entering` animation; `GenesisModules.swipeable` takes `leftThreshold` and
    `dragOffsetFromRightEdge`, and `onSwipeableWillOpen` gets the direction. `GenesisSwipeableComponent`
    and `GenesisLayoutAnimation` are exported.

### Patch Changes

- 793246d: Fixes from the release review of the native thread:

  - The scheduled messages sheet scrolls (`NativeSheetScrollView`) once its list is taller than the
    sheet, so the later ones and their Cancel stay reachable.
  - `ChatThreadScreen` opens at the "New messages" line itself, not the message under it (search
    results and pinned messages still go to the message). Showing another conversation or thread in
    the same screen forgets where you had scrolled away, so its messages don't count as new.
  - `NativeThreadList openAt`: a move to the bottom (a send) drops any opening retry still queued, so
    it can't pull the list back; if the opening row goes before the list reaches it, the list opens
    at the newest rows.
  - `InboxPage` gives a `formatTime` of the app's own the exact clock on every render; only the
    default formatter is cached by the minute.

## 3.15.0

### Minor Changes

- 22bfd48: Support on the phone, after the final review. The person's thread asks "Is it fixed?" once support marks a report addressed (`client.verify`; reports carry `verifiedAt`). The agent thread links the requester's email, has an assignee picker and the desk controls (`AgentDeskControls`: send up, hand back, move), and the agent inbox has a tenant admin's desk switch (`AgentDeskSwitch`). Settings has a "Support inbox" row into the agent desk for the app's agents. The dump viewer says when it is loading, heads each dump with its trigger and local time (`dumpHeading`), shows it in the mono font and copies it (saying so when a copy fails). The feedback form shows "About: …" (`openFeedback({ about })`, else the screen's path) with "Not this". The native screens use genesis-ui-native's layout primitives and text presets, and errors show in `NativeInlineAlert`. `healthChecks.runCheck(name)` runs one check again.

  `createSupport` follows live settings (`appSettings` as a function, and `subscribeSettings` to update an open Settings screen): its Settings rows, the idea board, shake to report and "Report this". It forgets queued dumps and feedback on sign-out. `SupportRoute` never throws without a support block: it shows `unavailable` (default an empty state), and `onFeedbackSent` replaces the feedback screen's alert (a toast). Caught errors from a desk move or switch and a failed copy go to `onError` (`SupportErrorSource`).

  A block's Settings row can take a `useShown` hook (genesis-config), and genesis-native's `useBlockSettings` leaves out a row it hides. genesis-native's error screens take `labels` ("Contact support" included, `DEFAULT_FATAL_SCREEN_LABELS`) and offer "Report this" when a block takes reports (`NativeBlock.reportProblem`: the support block opens its feedback form with the error attached). The devtools overlay is a `NativeSheet`, shows health checks in words (`checkLabels`) with a "Try again" for each where the registry has `runCheck`, and its values wrap and can be selected.

  genesis-ui-native: `NativeSettingsRow` takes `descriptionLines` (`null` wraps the description whole) and `selectable`, and `NativeListItem` `subtitleLines` and `subtitleSelectable`.

## 3.14.0

### Minor Changes

- 45cfac6: Declared data access (docs/DATA-ACCESS.md). The Supabase provider takes per-resource `writes` (named database functions for create, update and delete, called with `p_values` / `p_id` / `p_expected_version` unless `args` names them), `actions` (named row actions, now served by `runAction`) and `table` (a declared opt-in to raw table access, with its `why`). `access: "declared"` makes the declarations binding: an undeclared read or write, or a resource missing from `resources`, is refused with a message that names what to declare; the default (`"open"`) refuses nothing and writes exactly as before. On a declared provider a table create or update asks for the row's `id` (and its version) only in its response and reads the record back the way the resource reads (an update over a `source` without `writeColumns` still reads the table's row first, with `table.read`, to learn its columns); a `writes` function that returns an id reads back the same way in either mode. `runAction` is served only when some resource declares an action, and `capabilities().actions` says which; `ResourceView` and `NativeResourceView` hide a view's actions for a resource whose provider runs none, and until the provider's capabilities arrive, and run an action (from a list row, a bulk selection or a record page) at the version the row was read at (`expectedVersion`), so a row changed since is a conflict where the provider checks it. A `{ fn, args }` write function on a versioned resource whose `args` takes no context is reported (it can't pass the expected version on). `accessRules` (`@marktiderman/genesis-core/testing`) turns one function's access rule into runner-neutral test cases, allowed and refused, and `expectAccessRulesCover` fails for each function the provider's options declare without a spec (pass it the specs the cases are registered from) (`declaredFunctions` lists them). The doctor adds `data/declared-access` (a provider left open, a table write in app code) and `data/access-rule-tests` (a Supabase provider with no `expectAccessRulesCover` test), and the generated agent guide states the pattern.

  Features: declared-data-access

## 3.13.0

### Minor Changes

- dfe6adf: Features: view-inbox, record-pages

  The inbox view type: any view as a three-pane inbox. A view's `inbox` block (core: `title`, `preview`, `time`, `from`, `avatar`, `unread`, `badge`, `rail`, `doneAction`, `markRead`; `view.inboxRow(row)`, `view.inboxActions()`, `inboxProblems`) and `<ResourceView type="inbox">` (or `inbox` in a view's `types`): the segments with their counts and saved views in an `InboxViews` rail, the rows in `InboxPage` (unread in bold, preview, relative time, badge, the row's actions, checkboxes for bulk actions with Shift for a range), paged through the provider, and the open record's `RecordView` or the app's `inbox.renderReading(row, { close })`, with `inbox.renderContext` for the sidebar. Selection is the app's (`inbox.selected`, `inbox.onSelectedChange`); a key no row has shows "Not available"; narrow screens go Back; j, k, e (the view's done action) and Escape work; a declared `markRead` action runs on opening an unread row. An inbox block's `title`, `preview` and `from` take a field or a function of the row. A segment's `args` pass a function-backed source its arguments. `RecordView` takes `onEdit` and `onDelete`, and `recordPeekSlot` now forwards a list's own edit and delete to the peek (they were dropped). `InboxPage` takes `checked`, `onCheckedChange` and `checkLabel`. `NativeResourceView type="inbox"` draws the rows as InboxPage's. New part: `inbox`. genesis-support exports `ticketInbox`, `ticketSegments`, `supportQueueSource()` and `TICKET_STATUS_TONES`; genesis-chat exports `conversationInbox`.

- 601fac2: Features: view-filters, view-actions, saved-views, view-inbox, resource-view-board, resource-view-calendar, resource-view-sheet, client-layer, appearance-preferences, data-provider
  The lists release's review, second round:

  - **Core.** A filter a function source took (`take`) belongs to that one read: a later read passing the same array (a table read, its count) keeps it as a filter. `getOne` and `getMany` take `scope` (the list's filters, which a function source takes its scope from; never applied to the record), and `useOne` takes `scope`. `useListState` keeps a declared filter's `default` on a URL-backed list (absent from the URL means the default, `f.<field>=` means cleared), Clear goes back to the defaults, a saved view's segment, filters, search and sort go into the URL in one replacement, and a new viewer or list key starts again from the screen's type. A range filter's day and time must be real (`2026-02-30`, `T25:00` are dropped). The saved-view store keeps a write the storage refused for the page's life. `useViewBoard` refuses a move on a field it can't write (`canMove` says so) and asks the guards again before Keep mine. A calendar's `maxDuration` reads rows with a `durationField` that started before the window and run into it (warned once without it); `defineView` checks it. A nested `ViewerScope` trusts the outer one's cache only over the same `QueryClient`. `AppearancePreferencesProvider` drops a read older than a value its store's `subscribe` delivered, and never sends a write queued for one store to the next.
  - **Web.** A view action is offered by what runs it: the screen's `onAction` (whatever the provider describes), the provider, or a bulk action's own `run`. An action runs once while it's running. A saved-view store that throws is reported. Each `ResourceView` holds its own list state, so a nested one never shares its parent's. `rows` draws on the table, list, grid and gallery only (other types throw, the switcher leaves them out) and without the view's declared filters. `useResourceViewProps` puts an action's confirmation in `ResourcePage`'s new `dialogs`. With the caller's data, an export gets the page's search, sort and status filter, and "Select all matching" ends when the query changes. DataTable's tab stop and arrows skip a closed group's rows; DataGrid keys a group's second run apart. The inbox's e key asks the done action's confirm, and an off-page open record is read in the list's scope. The sheet keeps list fields read-only, ties undo to its resource, asks the guards again before undoing, keeps an undo that failed or was refused, shows a failed read with a retry, and restores a saved view's search and sort. SheetGrid doesn't commit a cell that became read-only while it was edited.
  - **Phone.** `enabled={false}` holds every type's read. The calendar uses the screen's `scopeTimeZone` and shows a failed read with a retry. The inbox loads back pages it dropped (`InboxPage`'s new `onStartReached`).
  - **Support.** `supportQueueSource({ tenant })` takes the list's `tenant_id` out of the query too.
  - **CLI.** `genesis client init --type` takes lowercase words joined by single dashes only. `shadowed-export` lets a file wrap the Genesis component it names through an aliased import it uses (the scaffolded `ResourceView` and `RecordView`). `client/one-view-per-resource` doesn't count two functions' same-named parameters as one contract.
  - **Third round.**
    - **Core.** `useOne`'s `scope` leaves out a text search's `contains` (no record read per keystroke) and keeps the rest, `in` scopes and ranges included.
    - **Core: list state and calendar.** `useListState` drops a type that's no longer offered back to the screen's, without writing the store, so the choice returns once it's offered again. The `maxDuration` lookback reads the latest starts first; on a zoned timestamp it subtracts elapsed time from the window's first instant (a 23-hour day can't drop a row). It warns about a missing `maxDuration` only with no `endField`.
    - **Core: caches and appearance.** A `ViewerScope` keeps restored reads for the persisted viewer only in the `QueryClient` they were restored into. `AppearancePreferencesProvider` drops a choice held for one store's first read when the store changes.
    - **Web.** A held list's rows arriving after the person chose board, calendar, inbox or sheet fall back to the table instead of throwing. `ResourceInbox` and `ResourceSheet` rendered directly refuse `rows` too. The table's deep-linked record and the phone's peek and edit sheet read in the list's scope, as the inbox does. `ResourcePage` takes `restoreKey`, which `useResourceViewProps` sets, so a restored saved view's search and sort reach a screen's own page. A client-paged resource's export and "Select all matching" get the search, sort and status chips the page applies in the browser. The sheet runs one write at a time (undo and saves), ignores a second Undo while one runs, and adds no undo entry for a save that lands after the sheet moved to another resource.
    - **Phone.** `enabled={false}` also holds the segments' counts.
    - **CLI.** `shadowed-export` counts only real uses of the alias: a comment, a string or JSX text doesn't excuse a parallel component. `client/one-view-per-resource` skips a name a function parameter shadows in that file.
  - **Fourth round.**
    - **Web.** A client-paged page's status chip narrows on top of a provider filter on the same field, and the person's sort wins over a provider default, in the export query and the "all matching" selection. "Select all matching" is offered only while the browser narrows nothing (no search or status chip the provider didn't see). The sheet doesn't put back an undo that failed after it moved to another resource.
    - **CLI.** `shadowed-export` no longer blanks quotes before looking for the alias (an apostrophe in JSX text isn't a string, and `${G}` in a template is a use). `client/one-view-per-resource` also treats object and class method parameters as shadowing.
  - **Fifth round.**
    - **Web.** With server or cursor paging, the export and "all matching" query carries the provider's own search (padded or not), so "Select all matching" stays offered. A browser search over other fields than the provider's counts as the page's own query (its fields are in the selection key). A client-paged page that narrows its rows in the browser leaves the server's `total` out of the query.
    - **CLI.** `shadowed-export` and `client/one-view-per-resource` read files through a small scanner that knows code from strings, templates, comments, regular expressions and JSX text, instead of text patterns. An alias only in a string, an attribute value, JSX text or a comment never excuses a parallel component, and a parameter is found by balanced parentheses (a default that calls something included).
  - **Sixth round.**
    - **Web: one normalized search.** `useResourcePage` gives `searchQuery`, the typed text trimmed (spaces only is none), and `searchFields`, the fields the browser really searches. That one value is what the browser filters by, the provider is sent (server and cursor paging), and a list's export and "all matching" query carries. The query is read from whatever fetched the rows (the infinite query under cursor paging), so cursor lists get the server's search, `total` and "all matching" like server paging. In client paging the provider's own search stays in the query and a browser search narrows on top of it (a `contains` filter when it searches one field); a browser search over several fields on top of a provider search can't be one query, so export says so instead of exporting other rows. A deep-linked record reads in the fetching params' scope and honours `resourceOptions.enabled`.
    - **Web: sheet.** A save queued behind another never writes into a resource the sheet moved to; its cells say why.
    - **Core.** `AppearancePreferencesProvider` starts a new store with no `previous`, and keeps values a subscription delivered while a write was out.
    - **CLI.** The scanner runs on an explicit stack (no depth can overflow it), reads `<T,>` and `<T extends X>` in `.tsx` as type parameters, and divides after a literal, `)` or `]`. `boundAsParameter` counts binding positions only (not a default value, a type or a renamed key), finds `function f<T>(name)` and `catch (name)`, and matches parentheses in one pass.
  - **Seventh round.**
    - **Core: data provider.** A function `source` that pages itself declares `pages` (its order and the column with the whole count, `total_count` by default): a list page whose filters it all took, with no search and no other sort, passes `page_limit` and `page_offset` to the function instead of a `range`, and reads its total, and a segment's count, from that column. Any other list reads every row as before. New type `SourcePages`.
    - **Core: appearance.** A held choice stays shown when a subscription delivers values before the first read answers; a new store's writes never wait behind the last store's write; a queued choice is written onto the latest confirmed values, so another device's newer value isn't undone.
    - **Web.** The record peek drops a held delete when it shows another record or closes, so Confirm can't delete a record that's no longer shown. The sheet refuses a yes-or-no cell whose text is neither (it used to save false), and undoes a save queued behind another to the same cell back to what that one wrote. A bulk delete stops when the page moves to another resource. While a typed search waits out the debounce under server or cursor paging, the export query carries it alone, not on top of the old one. An empty list the screen holds exports with a search typed. "Select all matching" ends when the browser's search changes, even when the query can't carry it (several fields over a provider search), and never runs while the browser narrows the rows.
    - **Phone.** `NativeRecordPeek` with `confirmDelete={false}` hands Delete to the handler and leaves closing to it, so a cancelled confirm keeps the peek open.
    - **Support.** `supportQueueSource()` declares `pages`, so a segment's page reads only that page.
    - **CLI.** The scanner reads a JSX attribute's quoted value over newlines, starts a fresh expression inside JSX's `{…}` and a template's `${…}` (so `<span>` there opens an element), and stays linear on a file of `a > (b)`. `boundAsParameter` doesn't take a call before a ternary's `:` for a method, keeps a parameter whose type has a comma inside `<…>` whole (`other: Map<string, typeof contract>` binds `other` only), and binds a method's parameter that has type parameters (`m<T>(contract)`).

- 0c1a3ca: Features: view-filters, view-actions, saved-views, resource-view-board, resource-view-calendar, resource-view-sheet, view-inbox
  One list for the web and the phone (ADR 0017), and the review of the lists release:

  - **Core holds the logic, each platform draws.** `useListState` (segment, declared filters, type, grouping, a saved view's search, sort and columns; the URL both ways, text filters after a pause, no storage read while rendering, filters on the viewer's clock, `snapshot` for saving) and `useSegmentCounts`. `useBoardColumns`, `useViewBoard` (with each platform's `words`), `useViewCalendarRange`, the calendar placement (`calendarWindow`, `shiftAnchor`, `placeEvents`, `eventDays`, `calendarLanes`, `eventDots`), `timeStorage`, `windowBounds`, `displayZone` and `calendarEvents` (a view's rows as events) move to core; genesis-ui re-exports them under the same names. `useResource` takes `thenSort`, a second sort under the list's own.
  - **Saved views per viewer.** `SavedViewStore.forViewer(id)`: the device store keeps each viewer's views and choices apart; lists use it. A server store scopes its rows to the viewer.
  - **Filters.** A date range on a timestamp column is the viewer's whole days (`gte` the first day's start, `lt` the day after the last); a time with no offset is on their clock (`filterParams(values, zone)`). `filterValueFor` and `applicableListState` drop a malformed stored value rather than throw; `isFilterSet` takes anything.
  - **Web.** Bulk Delete comes from ResourcePage's own delete (`bulkDelete`: the screen's `can`, the view's guard, one confirm step with the count, the recycle-bin wording), and isn't offered with `onDelete` or `rows`. The row menu's Edit and Delete go through `can` and show a refusal disabled (`ResourceRowMenuBuiltIn.refused`). A view's `groupBy` no longer groups a table on its own; a grouped list keeps `orderBy` as its second sort. While every matching row is selected, actions that take only loaded rows wait, with a reason. Totals over a server-paged list say they cover the loaded rows (`DataTable footerPartial`, `footerLabel`). Group headers keep unique keys; Shift ranges skip rows in closed groups. The inbox's reading pane offers Edit and Delete only where `can` and the view's guard allow, words its check boxes from the message catalogue, and counts only the picks still shown. `BulkTarget` says a `matching` run checks access itself.
  - **Sheet.** `type="sheet"` (`ResourceSheet`): a view's rows on SheetGrid, the view's writable fields editable on rows its guard and `can` allow, each change through the resource's update row by row, a refused or failed cell marked with its reason, and the last change undone. `SheetGridColumn.cellReadOnly(row)` makes one row's cell read-only with words.
  - **Phone.** `NativeResourceView` holds core's list state: segments as chips with counts (`NativeViewSegments`), declared filters in a sheet (`NativeViewFilterControls`), the type switcher (`NativeViewTypeSwitcher`, `switcher`, `savedViews`), the view's own actions in each row's swipe and long-press menu with their reasons (`onAction`), `type="board"` (`NativeResourceBoard`, a long press moves a card) and `type="calendar"` (`NativeResourceCalendar`, agenda and month). `type="inbox"` needs the view's inbox block and runs its `markRead` on opening an unread row.
  - **Chat.** `conversationInbox({ resolveUser, fallbackTitle })`: a direct conversation's title is the other member's name, and the preview is the latest message. An inbox block's `title`, `preview` and `from` take a function of the row.

## 3.12.1

### Patch Changes

- e7c1f1a: The `@hookform/resolvers` peer now accepts v7 (core and ui-native: `^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0 || ^7.0.0`; studio: `^5.1.0 || ^6.0.0 || ^7.0.0`), and `genesis studio init` installs `>=5.1.0 <8`, so an app already on 7 isn't asked to go back to 6. v7 changes two resolvers: the TypeBox resolver moves to `typebox` 1.x (the legacy `@sinclair/typebox` is no longer supported), and the `fluentvalidation-ts` resolver changes how it reports errors on array items. Genesis uses only the zod resolver, which ships byte-identical in 6.0.2 and 7.0.1, so Genesis's forms are unaffected, and the packages' tests now run on 7.0. `genesis init --template native` starts apps on `@hookform/resolvers` ^7.

## 3.12.0

### Minor Changes

- a6b65a9: Features: ui-twins, custom-views, record-pages, widgets
  A phone twin for every genesis-ui component that had none (ui-parity.json), with the web component's props and its behaviour from `@marktiderman/genesis-core/headless`:

  - Controls: `NativeButtonGroup`, `NativeInputGroup` and `NativePasswordToggleField` (on NativeInput's new `leading` and `trailing`), `NativeInputOTP` (one field under the boxes, so the system's code autofill works), `NativeCalendar` (single, multiple or range), `NativeCarousel`.
  - Data display: `NativeChartContainer` (bar, line and area; lines with react-native-svg passed as the new `GenesisModules.svg`), `NativeSortableList` (a drag handle, a long-press Move menu and screen-reader actions, announced), `NativeStatCard`, `NativeStatusBadge` (NativeBadge gains a tinted `danger` variant), `NativeUserAvatar`.
  - Pages, in `/layouts`: `DashboardPage`, `DetailPage`, `DocumentPage` and `FormPage`, on ScreenContainer. FormPage keeps its Save / Cancel bar above the keyboard through the app's keyboard-aware scroll view, or a KeyboardAvoidingView without one; `KeyboardScrollProvider` takes a new `sticky` view (`KeyboardStickyView`, read with `useKeyboardSticky`) to carry the bar.
  - Forms, in `/data`: `NativeFieldArrayRenderer`, `NativeFileUploadField` (the picker is the new `GenesisModules.filePicker`), `NativeRelationField` (NativeResourceView's link picker) and `NativeWizardForm`; NativeResourceFormFieldRenderer now draws array, file, image and relation fields with them.
  - Resource workspace: `NativeReadinessChip`, `NativeHeadlineNumbers`, `NativeSummaryCard`, `NativeFollowUpList`, `NativeResponsesToolbar`.
  - Records and settings: `NativeRecordPeek` (the record view in a sheet; Edit and Delete follow the screen's `can` and the view's update and delete guards, as the list's swipe actions do; Delete is confirmed once, in the list's words or the bin's, so `onDelete` is the write itself, and a rejected one is shown in plain words), `NativeCustomView` and `useNativeCustomView` (the list type), `NativeResourceSettingsPage`, `NativeSettingsRow` and `NativeToggleRow` (NativeListItem takes `accessibilityRole`, including `radio`, `accessibilityState` and `accessibilityLabel`).
  - `NativeNoFeaturesFound`, `NativeNoFeedbackFound` and `NativeNoSearchResults`, and `NativeWorkspaceSwitcher`.

  NativeNumberInput, NativeSlider, NativeStepper, NativeCombobox and NotificationsPage now take their clamping, snapping, step states, search and day groups from genesis-core. NativeCombobox's default search matches every word typed, in any order, ignoring accents ("cafe" finds "Café"), as the web's Combobox does. It returns more matches than the old substring search (every former match still matches): pass `filter` to keep the old rule. NativeNumberInput keeps what's being typed ("", "-", "1.") until the field is left, then shows its value again, as the web's NumberInput does. It passes a typed number on only while it is inside `min` and `max`, clamps one outside when the field is left or submitted, reads "1,234" as 1234, and takes `locale` to read a locale's own marks. NotificationsPage puts a later day under a first heading, Upcoming. NativeInputOTP tests `pattern` against the whole code, as the web's input-otp does: a change it refuses ("12a" in a digits field) keeps the code as it was. NativeInlineAlert's warning title is the foreground colour, which reads on the tint. NativeNumberInput rounds what's typed to `precision` when it commits, holds back "1,2" while it may still become "1,234", and commits on `onEndEditing` too; FormPage's action bar dismisses the keyboard before a button's press runs, so the focused field commits first.

  The twins take the web twins' props, and the older props still work: NativeChipGroup's `onChange` follows `mode` (`single` gives one string, `multiple` a list; with `mode` left out either, as before) and it takes `allowEmpty`, which clears the chosen chip when it is pressed again (without it, pressing the chosen chip calls `onChange` with its value, as before). Its `value` still takes a string or a list in either mode, unlike the web's ChipGroup, so existing `string | string[]` state keeps compiling; NativeChoiceCard takes a `value` inside a NativeRadioGroup, or `multiple` with `onSelectedChange(next)`, as the web's ChoiceCard (`selected` with `onPress` is deprecated); NotificationsPage takes `timeZone`.

## 3.11.0

### Minor Changes

- a5a8fdf: Custom views (ADR 0019): a screen an app draws itself over a view, while Genesis keeps the view's data and states.

  - genesis-ui (`/data`): `<CustomView view type="list|board|calendar">{(state) => …}</CustomView>` and `useCustomView` load the view's rows with its scope, preset, filters, URL state, live updates and permissions, and draw loading, empty (the view's `copy.empty` words) and error with a retry, each replaceable (`loading`, `empty`, `error`). The headless view query every view type shares is exported: `useViewListParams`, `useViewList` (paging, sort, search, selection, the open record, `urlState`, `can`), `useViewPermissions`, `useViewBoard` (columns from the board block, the move with its guards, refusal and conflict) and `useViewCalendarRange` (one window's rows, live). ResourceBoard and ResourceCalendar now load through `useViewBoard` and `useViewCalendarRange`, unchanged on screen. `useReducedMotion` (`/hooks`, `/data`).
  - genesis-core (`/resource-view`): `groupRows(view, rows, options)` groups rows by the view's `groupBy` on any platform.
  - genesis-design-system: `THEME_PARTS` gains `custom-view` (`data-view-type`, `data-state`), `custom-view-loading`, `custom-view-empty` and `custom-view-error`.
  - genesis-cli: doctor rules `app-part-name` (an app's own `data-slot` starts `app-` and doesn't clash with a Genesis part), `app-part-colors` (custom views and app parts take colours from roles only) and `custom-view-states` (a custom view doesn't draw its own loading, empty or error), all warn.

  View types and record pages (ADR 0021):

  - genesis-ui (`/data`): a view-type registry (`defineViewType`, `registerViewType`, `resolveViewType`, `listViewTypes`); `<ResourceView type>` is the preferred prop (`mode` stays as its alias) and dispatches through it, with `gallery` now its own type. `open` (`side-peek`, `center-peek`, `page`) and `recordView` on ResourceView; ResourcePage's `detail` takes the same words beside `panel`, `modal` and `route` (`detailMode`, `recordOpen`). The board and the calendar honour the open mode (`open`, `recordView`, `onNavigate`). A peek draws the view's record view when it names one: `RecordPeek`, and `RecordView presentation="peek"` (sections as tabs that switch in place; `section` and `sectionHref` are optional there). RecordView draws the document template.
  - genesis-core (`/resource-view`): `defineView`'s `open` (`RecordOpen`, `RECORD_OPEN_MODES`) and `recordView`; `defineRecordView`'s `template` (`standard`, `document`) and `document` (`cover`, `icon`, `properties`, `body`). A field's form-control hint is `control` (`ControlHint`, `fieldControl`); `widget` and `WidgetHint` stay as deprecated aliases every reader still reads.
  - genesis-ui-native: `NativeResourceView` takes `type` (`list`, `grid`, `gallery`), `mode` its alias; `NativeResourceViewType`.
  - genesis-studio, genesis-studio-server and `genesis introspect` read `control` beside `widget`.
  - genesis-design-system: parts `board`, `board-column`, `board-card`, `calendar`, `calendar-event`, `gallery`, `record-page`, `record-peek` and the document template's `record-page-cover`, `-icon`, `-title`, `-properties` and `-body`.
  - genesis-cli: the ui doctor rule `lists-use-resource-view` accepts a file that defines or registers a view type, and a KanbanBoard fed by `useViewBoard`.

## 3.10.0

### Minor Changes

- 273e1fa: `NativeImage` takes a `cacheKey`: with expo-image it caches the picture under that key instead of its URL (`source={{ uri, cacheKey }}`), so a signed URL that rotates (a new expiry or signature for the same file) still hits the memory and disk cache instead of downloading the picture again. `recyclingKey` now defaults to `cacheKey`, then `src`, so a rotated URL for the same picture doesn't reset the view. React Native's `Image` fallback ignores it, as it does `placeholder` and `priority`. `GalleryItem` gains an optional `cacheKey`, which `NativeGalleryGrid` and `NativeLightbox` pass to their images; the web grid ignores it. `GenesisImageProps.source` accepts `{ uri, cacheKey }`.

## 3.9.1

### Patch Changes

- 4261fb1: `primary-text` follow-ups.

  - **design-system:** in light mode, `--primary-text` now also reaches 4.5:1 on the muted fill (message bubbles, muted rows), as muted text does. A gold `#FFC402` on white now gives `#8a6a00` (5.07:1 on white, 4.6:1 on the muted fill). `primaryText` and `dark.primaryText` must be `#rgb` / `#rrggbb` (schema and `validateBrand`), and a brand's own `primaryText` now wins over a design system's accent text in `themeFromBrand`. `generateLightTheme` / `generateDarkTheme` pick a readable `--primary-text` instead of copying the primary. The DTCG themes (and `nativeThemeLight` / `nativeThemeDark`) gain `primary-text`.
  - **ui:** `brandThemeStyle(brand, { mode: "dark" })` and `workspaceThemeStyle(workspace, { mode: "dark" })` lighten `--primary-text` until it reads on the dark background, for a root that renders dark (an inline style can't follow `.dark`). EmptyState's action link underlines on hover instead of fading below 4.5:1.
  - **ui-native:** the TabBar "More" sheet's active row uses `text-accent-foreground` on its accent fill.

  If you override `--primary` on a nested element (a scoped theme), set `--primary-text` beside it: the `:root` fallback `var(--primary)` is resolved at the root.

- 6996d4a: A new theme role, `primary-text`: the primary as text or an icon on the page, readable for every brand.

  `primary` is a fill colour, and a light brand primary (a gold `#FFC402` on white is 1.6:1) made every link, active tab, stat and icon coloured with `text-primary` unreadable. `--primary-text` (the `text-primary-text` class on web and in the NativeWind preset) is now declared in both modes for every brand: the primary where it reads at 4.5:1 on that mode's background, otherwise the primary's hue darkened (light mode) or lightened (dark mode) until it does. The gold above becomes `#947100` (4.54:1) on white. Genesis's own indigo already reads, so nothing changes for the default theme.

  - **design-system:** `brandRoleVariables`, `themeFromBrand`, the NativeWind preset, `themes/genesis.css`, the Tailwind v4 bridge and the design-system colour engine all emit `--primary-text`. A brand can pick the exact shade with the new optional `primaryText` and `dark.primaryText` fields. `brandContrastProblems` checks primary text on the page at 4.5:1.
  - **ui, ui-native, chat, forms, sites, support:** components that coloured text or icons with `text-primary` now use `text-primary-text`. Fills (`bg-primary`), borders and rings are unchanged. `brandThemeStyle` and the sites theme set `--primary-text` too.

  `themes/genesis.css` declares `--primary-text: var(--primary)`, so an app that sets only `--primary` in its own CSS looks exactly as before. If that primary is light, set `--primary-text` beside it (or take the role variables from `brandRoleVariables` / `themeFromBrand`) and drop any app-side "readable primary" token. Use `text-primary-text` in your own screens wherever you colour text with the primary.

## 3.9.0

### Minor Changes

- fcf81d4: Opt-in brand roles, backward compatible: `CanonicalBrand` gains optional `dark` (dark-mode roles that `brandRoleVariables`, `resolveTokens` and sites themes resolve from), `signal`, `accents` (`--brand-accent-<name>`, `theme.accents`), `gradients.primary` (`--brand-gradient-primary`, `theme.buttonGradient`) and `typography.display` (`--font-display`, `--font-weight-display`, `--font-numeric-display`, `theme.display`). New `brandExtraVariables`, `brandGradientCss` and `useOptionalTheme`. `Button` / `NativeButton` gain `variant="gradient"` (falls back to the primary), and new `TierBadge` / `NativeTierBadge` take a tone from `accents`. A brand that sets none of these renders exactly as before.
- b53d341: genesis-chat's web `ChatThread` and `ChatInbox` now sit on genesis-ui's `ThreadPage` and `InboxPage`, with chat's rows and composer in their slots. Their props are unchanged.

  - `ThreadMessage` takes an optional `jumpId`: the id `jumpTo` names a message by, when that isn't its `id`. Both `ThreadPage`s honour it, and web `ThreadList` takes `jumpId`, as `NativeThreadList` already does.
  - Web `InboxPage`: Home and End go to the first and last rows. Web `ThreadList` no longer chains its scroll to the page around it.
  - What a chat reader sees change on the web: the pill says "Jump to latest" whenever they've scrolled up, instead of "New messages" only when one arrived. A message of yours from another device no longer pulls them to the bottom; what they send here still does. A jump that can't load says the load failed, not that the message is gone. Inbox rows have dividers, and are one tab stop that moves with the arrow keys, instead of one stop each. `ChatInbox` shows cached rows when a refresh fails, instead of the error. A screen reader hears "Loading" while a thread's first page loads, instead of "Loading messages".
  - Test ids: `genesis-chat-scroller` is `genesis-chat-thread-page-messages`, `genesis-chat-announcer` is `genesis-chat-thread-page-messages-announcer`, `genesis-chat-new-pill` is `genesis-chat-thread-page-jump-latest`, and `genesis-chat-thread-loading` is `genesis-chat-thread-page-messages-loading`.

  Chat now needs genesis-core 2.13.0 and genesis-ui 2.32.0.

- cff9c4c: `NativeComposerBar`'s `empty` is now `hasContent`, with the opposite sense: pass `hasContent` when attachments are waiting and no text is needed (it was `empty={false}`). No alias: `empty` shipped one release ago and nothing uses it. `genesis upgrade` rewrites it (the `genesis-ui-native-3-8-composer-has-content` codemod); by hand, `empty={false}` becomes `hasContent` and `empty` becomes `hasContent={false}`. The bar's other props from that release now have tests.

  genesis-chat's native `ChatComposer` now sits on `NativeComposerBar`, with the same props and test ids, so it takes the bar's sizes (a 44pt input) and press feedback. Its schedule action on Send is named `schedule` instead of `longpress`, with a new `scheduleHoldHint` in the copy. An app that gave haptics to both Genesis and chat gets one tap on send. Chat now needs genesis-ui-native 3.8.0.

- 3d601c8: What building a support inbox on the layouts asked for. Nothing changes for an app that doesn't use these.

  - `InboxLayout`: below `lg`, a button over the list opens `views` in a sheet (`activeViewLabel` names the chosen one). `thread` can be a function that gets `{ contextToggle }` to place the Details toggle in its own header, and then no row is spent on it from `md` up. A `thread` element keeps the row as before.
  - `ThreadAttachment` takes `kind` (`image`, the default, or `file`) and `name`. A file shows its name and opens `uri`: on the web, http(s) with its host beside the name, or a `blob:` as a download; on the phone, http(s), and a local file only on your own message.
  - `ThreadPage`, web and native: `error`, `errorTitle`, `errorBody`, `onRetry` and `retryLabel`. The `empty` slot gets `actionLabel` and `onAction`.
  - `ThreadComposer` carries `modesLabel`, and `NativeComposerBar` takes it too, as `ComposerBar` does.
  - The web layouts' docs and genesis-ui's README say what Tailwind needs to see the package's classes.

- 76294ce: `NativeButton` answers a touch through `usePressFeedback`, like every Genesis pressable: what's inside it shrinks a little while held, or dims under Reduce Motion, and the background stays still. Its `haptic` prop and each size's gap are unchanged. What's inside now sits a level down, so layout classes in `className` (`justify-*`, `items-*`, `gap-*`, `flex-row`, `flex-col`) are applied there too; other classes stay on the button.

  `sentBubbleColor(roles)` (genesis-ui-native/hooks) names the colour of a message you sent, in one place, for `ThreadPage` and genesis-chat's bubble. It's still `tint`, so nothing changes on screen.

  genesis-chat's native haptics play through `playHaptic`, and `ChatNativeProvider` uses the module the app gave Genesis when it gave chat none, so it's passed once. What plays at each moment is unchanged.

- f342c0d: `NativeSwipeRow`: a row's actions behind a swipe, on the app's `GenesisModules.swipeable` (`ReanimatedSwipeable`); without the module, just the row. `InboxSwipeAction` takes `side` (`leading` or `trailing`, the default). `InboxPage`'s `swipeable` slot defaults to it.

  `NativeContextMenu`: what a long press opens, a sheet of actions with Cancel. An action runs once, after the sheet has gone. `InboxPage` (one menu for the page, `<testID>-menu`) and `NativeComposerBar`'s `sendActions` open it instead of the system alert. `NativeSheet` takes `onDismissed`. `NativeResourceView` still uses `showInboxActions`.

- 3a5703c: A sort can say where empty values go: `nulls: "first" | "last"` on `SortParam`, a view's `orderBy`, a link's `orderBy` and each of `slotProps.filters.sortOptions`. The Supabase provider passes it to both offset and cursor paging, and a cursor made for another placement is refused. Unset, nothing changes.

  `useResource`'s `update` now fails when the provider returns no row (`DataWriteError` with outcome `forbidden`), in every mutation mode, before the write counts as committed. The Supabase provider already threw; this reaches a custom provider that returned `{ data: null }`. ResourceView's board no longer checks this itself.

  A failed board move is no longer logged to the console as well as shown on the board, and a conflict the board's sheet shows no longer reaches the screen's `resourceOptions.onError`.

  `usePersistedUiState`'s follow-ups: `createLocalStorageAdapter` warns once per key and operation rather than on every render, DataTable's column move writes to the current key when `columnOrderKey` changes, and AppShell's Reset clears its stored options.

- 70d4ff4: New `NativeChoiceCard`: one selectable option as a card (a radio, or a checkbox with `multiple`; a `media` slot for a thumbnail or icon; title and description; `invalid` for an unanswered question), read as one radio or checkbox by VoiceOver and TalkBack. `NativeInlineAlert` and `NativeBanner` take `children` (content under the description) and `actions` (a row of buttons). `NativeProgress` takes `indicatorColor` and `trackColor` as colour values, for a screen or package that styles without NativeWind. `NativeRating` matches the web `Rating`: `size="touch"` (a 44pt target per star), `tone="primary"` (the brand's tint), `clearable={false}` and `disabled`.
- 4ed8ce4: New `NativeTabBar` (on NativeTabs; past five tabs the fifth slot is "More", a NativeSheet with the rest; it splits with genesis-core's `splitTabBarItems` and names a badged tab with its count), `NativeBulkBar` (the twin of the web `DataBulkBar`), `NativeShareSheet` (the twin of `ShareDialog`: link, Copy through `onCopy`, the system share sheet with the link sent once per platform, and the host's `renderQr`; no new dependency) and `NativeWhatsNewSheet` (the one "what's new" sheet genesis-native and genesis-product now render). `NativeTabsTrigger` takes `accessibilityLabel`.

### Patch Changes

- 200b7fd: `NativeButton` keeps a caller's `accessibilityState.busy` when `loading` is not set, so a screen reader hears "busy". The form's Button and answer field drop the primitives' fixed height and boxed-field classes, so they grow with the text size and keep the answer line; a long answer no longer takes `NativeTextarea`'s default four lines.

  `NativeProgress` takes `style` and `indicatorStyle`, for colors from a theme object. The form's progress bar uses them, so it keeps the form theme's `tint` on `fill`, and the inner bar is hidden from screen readers, so they hear one progress bar. The form's text parts set their own line height so the ending check, the progress label and the required mark draw at their size.

  `NativeButton` types `style` and `ref`, and `NativeText`, `NativeInput` and `NativeTextarea` type `ref` (React 19 passes it as a prop), so a caller passes them without a cast.

- 34fb7ab: NativeGalleryGrid draws on the first paint (at the window width, corrected by `onLayout`) and sets `contentInsetAdjustmentBehavior="automatic"` (a new prop), so under an iOS large-title header the first row starts below the title instead of under it.
- 29554ef: Jumping to a row in a thread, settled.

  - `useThreadJump` returns `cancel()`, which drops a jump the reader has taken over from.
  - `NativeThreadList`: the reader's touch wins. A drag during a jump cancels the tries still queued (also the second try at the newest row) and a jump still loading, so nothing snaps back.
  - `ThreadList` (web): a wheel, a touch, the scroll keys or the scrollbar drop a jump still loading. A row landing no longer takes focus from a field the reader is typing in. A jump that fails leaves the reader where they are; `NativeThreadList` still goes back to the newest, because FlatList may not have been placed yet.
  - `ThreadPage` (web): with `onJumpFailed`, the app says what happened, as on native. Without it, a screen reader hears `labels.messageGone`.
  - `NativeThreadList` and `ThreadList`: following new rows comes back on after a jump that moved nothing (a short thread).
  - A row is gone when, once `onLoadUntil` has settled or failed, no row answers to its id. What's drawn counts, not what a cache holds: a jump to a message another view has cached, but this thread doesn't draw, loads and then says it's gone. A deleted message's tombstone is a row, so it's found.
  - genesis-chat, web and native: a load that failed says so, and no longer also says the message is gone. A jump whose first page failed waits: it says the read failed and goes ahead when the rows come.
  - For the record, from the release that added `jumpId`: `<testID>-earlier-loading` on chat's list became `<testID>-list-earlier-loading`.

## 3.8.0

### Minor Changes

- 2ccdd11: NativeIcon gains ten semantic names (undo, redo, grid, table, list, sort, upload, eye, grip, link), matching the icons added to the Figma library; the NativeIcon Code Connect template now translates the library's lucide icon names to semantic names.

## 3.7.0

### Minor Changes

- ab4c52d: Haptics and press feedback. `GenesisModules.haptics` takes `expo-haptics` (`import * as`), and `useHaptics()` plays a named haptic through it (`light`, `medium`, `heavy`, `select`, `success`, `warning`, `error`; `playHaptic(module, kind)` outside React): it never throws or rejects, and without the module it does nothing. `usePressFeedback({ haptic })` gives a pressable of your own the shared feel: it shrinks while held on the motion tokens' `press` duration and springs back on `snappy`, or dims under Reduce Motion, with `select` ticking on press-in and other haptics playing on `confirm()` from `onPress`. `NativeButton` takes an optional `haptic` (`select` ticks on press-in, as in `usePressFeedback`), and `NativeComposerBar`'s send button now presses in and taps `light` when a message sends (with the module given). A new doctor rule, `haptics-use-genesis`, warns on new code (not tests) that calls expo-haptics' `impactAsync`, `selectionAsync` or `notificationAsync` directly.

  Features: motion-kit

- 01549d8: NativeComposerBar takes `sendActions`, `idleAction`, `replaceInput`, `onSelectionChange`, `editable` and `empty`, so a chat composer can sit on it.
- 1148741: NativeThreadList: `jumpId`, the id `jumpTo` names a row by when that isn't the row's key. A message keyed by the id the phone gave it (so it keeps its row when the server's copy lands) can now be gone to by the server's id; return `null` for a row that can't be gone to. `keyExtractor` stays the default.

  Fixed: on FlatList (no FlashList module), going to a row scrolled straight back to the bottom. The jump's own scroll starts at the bottom, so its first scroll events read as "at the bottom", which turned following back on. The list now ignores its own scroll events until it settles, each try at the row restarts that, the check for "landed at the bottom" waits until then, and a reader who takes hold of the list (a drag) ends that at once, so their scrolling counts.

## 3.6.0

### Minor Changes

- 9765abf: A save that meets someone else's change now asks the person instead of only showing an error: their value beside yours, then "Keep mine" or "Take theirs". Features: data-offline.

  - **genesis-core:**
    - `writeConflict(error, mine, { changed?, view? })` turns a `conflict` `DataWriteError` into a `WriteConflict`: `theirs`, `mine`, the `fields` this person changed that differ from theirs (a field their row doesn't carry counts as different), and `currentVersion`. Empty values, numbers and their text, dates and object key order compare as a person would.
    - `WriteState` (`pending`, `sending`, `paused`, `failed`, `conflict`) is the one shape for where a write stands.
    - `useResourceForm` returns `conflict`, `keepMine()`, `takeTheirs()` and `dismissConflict()`. What the person typed stays on the form until they save or take theirs, across an optimistic save's refetch too. Keep mine sends this person's changes at the version the conflict reported, with their values for every other field, and rejects with the reason if it fails for anything but a new conflict. After take theirs, the next save is checked against their version.
    - `ExecuteWriteArgs.expectedVersion` names the version a write is checked against.
  - **genesis-ui:** `ConflictSheet`, from `/data`. `ResourceForm` (every layout, and after an optimistic save closed it, without a second toast) and `RecordView`'s settings sections open it on a conflict. It hides keep mine when there's no version to save at. New `conflict` messages.
  - **genesis-ui-native:** `NativeConflictSheet`, from `/data`, announced as it opens. `NativeResourceForm` and `NativeRecordView`'s settings sections open it on a conflict; its words come from `messages.conflict`.
  - **genesis-studio:** the record panel's edit conflict opens `ConflictSheet` (theirs beside yours) instead of replacing what was typed. Its genesis-core floor is now 2.11: upgrade genesis-core with genesis-studio.

- 00ac05c: `GalleryGrid` and `NativeGalleryGrid` take ResourceView's names: `loadMore` (was `onNearEnd`) and `groupBy` (was `getGroup`). The old names still work and are deprecated.

  An item with no image (`src: ""`) draws a neutral 4:3 tile showing its `alt` and `caption`, instead of an empty picture. It stays clickable and selectable, and its accessible name is unchanged. ResourceView's gallery grid uses this for records without an image.

- dcf2b4f: The gallery primitives on the phone, with the web's props and defaults:

  - **`NativeGalleryGrid`:** `onItemPress`, as `NativeResourcePage` pairs with the web's `onItemClick`. The rows are a virtualized list with `header` and `footer`, and `onNearEnd` fires as scrolling nears the end.
  - **`NativeLightbox`:** the one photo viewer.
    - Pinch or double-tap to zoom; paging is off while zoomed.
    - Pull down to close, with the backdrop fading.
    - Tap to show or hide the top bar and caption.
    - An adjustable pager for VoiceOver and TalkBack.
    - `renderMedia` for videos, and `labels`.
    - The gestures are built from genesis-chat's photo viewer (`NativeZoomablePhoto` and the `lightbox*` helpers). genesis-chat still has its own viewer for now; it moves onto this one in a follow-up, which removes chat's copy.
  - **`NativeGalleryCard`, `NativeLiveIndicator`, `NativeRating`.**
  - **Icon names:** clapperboard, folder-plus, maximize, settings-2, aperture, radio and star.

  Features: media-gallery, rating

- dc3b617: Motion tokens, defined once for web and native. genesis-design-system adds `resolveMotion(level, { reducedMotion })` with the shared durations, easings and springs (also at `@marktiderman/genesis-design-system/tokens/motion`), and its design systems now emit their `--ds-dur-*` and `--ds-ease-*` variables from it (the same values, plus `--ds-dur-fast`, `--ds-dur-base` and `--ds-ease-decelerate`). genesis-ui-native adds `useMotion({ level })` and `animateMotion()` (JS thread; under Reduce Motion it returns the final value), plus the worklet-safe `motionSpring()` and `motionTiming(motion, duration, Easing)`, which build Reanimated configs (under Reduce Motion, zero durations and stiff, critically damped springs); Drawer, Toast and Skeleton read their durations from them, unchanged. A new doctor rule, `motion-uses-tokens`, warns on new code that writes a non-zero duration or spring as a number literal in an animation config (Reanimated, React Native `Animated`, and Reanimated layout animations).

  Features: motion-kit

- 00ac05c: Gallery mode for lists. A view's `gallery` block (`defineView`: `image`, `width`, `height`, `caption`, `alt`, `rowHeight`) makes `mode="grid"` a photo per row in justified rows, in place of cards: ResourceView draws it with GalleryGrid, NativeResourceView with NativeGalleryGrid, and both pack the rows with genesis-core's `justifyRows`. A screen's `gallery` prop overrides the block or adds one. Pressing a photo opens the row as a card does; paging, search, the peek and the table and list views are unchanged, and a screen's own `slots.grid` still wins. `view.galleryItem(row)` gives the row as a `GalleryItem` (an empty `src` when it has no image, drawn as a placeholder), and `galleryProblems` checks a block. A ResourcePage grid slot can opt in to its open handler with a static `opensItems = true`, as the gallery does; other grid slots get exactly what they did before.
- e8b47fb: ThreadPage is rebuilt on two new atoms that apps can also use on their own.

  **`NativeThreadList`** is a bottom-anchored conversation list:
  - oldest first, not inverted;
  - holds its place while earlier messages load, both by themselves near the top and with the "Load earlier" button;
  - follows the newest message only while you're at the bottom;
  - goes to a message (`jumpTo`, with `onLoadUntil`) and announces it;
  - uses FlashList v2's chat mode when the app passed `list`, else FlatList.

  **`NativeComposerBar`** is the composer:
  - grows as you type, up to `maxLines`;
  - has a 44pt send button, which shows its label when no icon set is available;
  - takes `modes` with a tone, where `internal` tints the bar;
  - has `leading`, `trailing` and `above` slots.

  ThreadPage adds:
  - event rows (`kind: "event"`);
  - `loading` (a skeleton), `updating` (an "Updating…" line), `firstUnreadId`, and `jumpTo` with `onLoadUntil` (through the new `useThreadJump`, promoted from chat's jump: it waits for the first page, highlights the message, and says when one can't be found);
  - the send states `pending`, `paused` and `conflict`, with `onDiscard`;
  - message `tone` (`MessageTone`; an internal note says so to VoiceOver), composer `modes`, `sendingLabel`, `above` and `trailing`, and a "Jump to latest" pill;
  - the slots `event`, `unreadDivider` and `headerRegion`.

  `GenesisModules` takes `keyboardAvoidingView` (react-native-keyboard-controller's), which ThreadPage uses with `automaticOffset`, so the composer follows the keyboard frame by frame wherever the page sits. The starter passes it. The optional peer react-native-keyboard-controller is now `>=1.21.0` (for `automaticOffset`).

  **Upgrading an existing ThreadPage screen:** if your app sets up react-native-keyboard-controller (the native shell's `keyboardProvider` and `keyboardScroll`), also pass its `KeyboardAvoidingView` as `keyboardAvoidingView` in your Genesis modules, as the starter does (`apps/genesis-rn-starter/src/lib/native-modules.ts`). Without it the composer falls back to React Native's `KeyboardAvoidingView`, and a development warning says so. genesis-chat's `ChatThreadScreen` uses the same module when chat's own `keyboardAvoidingView` isn't passed, so you pass it once.

  **Behaviour changes for existing ThreadPage screens:**
  - ThreadPage no longer uses the app's `KeyboardScrollProvider` (a virtualized list can't sit inside a scroll view). It sits in the keyboard module (with `automaticOffset`; `keyboardVerticalOffset` is extra space there), or React Native's `KeyboardAvoidingView` (`keyboardVerticalOffset` defaults to 100 on iOS, as before; on Android its `behavior` is now `height`, so the composer clears the keyboard under edge-to-edge), under the testID `<testID>-keyboard`. The `-scroll` and `-kav` testIDs are gone.
  - A new message scrolls into view only when you're at the bottom; up the thread, a "Jump to latest" pill shows instead (it used to always scroll to the newest).
  - `header` now renders above the "Load earlier" button, in the list.
  - `ThreadMessage.status` takes three more values (`pending`, `paused`, `conflict`): a custom `slots.message` with an exhaustive `switch` on it needs the new cases.
  - The composer's input stays editable while a message sends (the keyboard stays up); a second send is still blocked.
  - Earlier pages also load by themselves near the top, so `onLoadEarlier` can fire without a tap.
  - With FlashList, rows are recycled, so state inside a custom `slots.message` component must be keyed by the message.
  - The default send button is now a 44pt round button (it was a small "Send" button).
  - Read receipts skip messages that are pending, paused or in conflict.
  - Discard is offered for a pending, paused, failed or conflicted message, not one that's sending.
  - Dragging the list dismisses the keyboard interactively on iOS and on drag on Android.
  - `jumpTo={null}` cancels a jump in progress.

  genesis-chat's own `threadListMode`, `nearBottom`, `AT_BOTTOM_POINTS` and `useJumpToMessage` are deprecated in favour of these; ChatThreadScreen moves onto NativeThreadList next, and the copies go then.

  A new doctor rule, `threads-use-thread-list` (warn, native, newOnly), flags a hand-built inverted or bottom-started FlatList/FlashList in a screen that doesn't render ThreadPage, NativeThreadList or ChatThreadScreen.

  Features: inbox-thread

### Patch Changes

- 00ac05c: The justified gallery layout has one home: `@marktiderman/genesis-core/gallery` exports `GalleryItem`, `GALLERY_DEFAULTS`, `GalleryTileAspect`, `justifyRows`, `galleryItemRatio`, `DEFAULT_GALLERY_RATIO` and the `JustifiedRow`/`JustifiedTile` types. genesis-ui and genesis-ui-native re-export them under the same names, so existing imports keep working, and the native copy (with the test that kept it in step) is gone.
- 00ac05c: A placeholder tile (an item with no image) in a gallery that isn't clickable or selectable is named for screen readers as an image, by its `alt`, then its `caption`.
- e36e6d8: `NativeLightbox` and `NativeGalleryGrid` follow-ups:

  - With `renderMedia`, the pages are no longer one VoiceOver element, so controls inside them (a video player's) can be reached. The counter in the top bar is the adjustable pager instead.
  - `zoomable={false}` turns zoom off while pull-down-to-close stays on. `NativeZoomablePhoto` takes `zoomable`.
  - When a parent doesn't take the page a swipe asks for, the pager scrolls back to `index`.
  - `NativeGalleryGrid`'s docs say not to nest it in a ScrollView; put content in `header` and `footer` instead.

- 00ac05c: `Lightbox` and `NativeLightbox` show no "1 / 1" counter for a single picture.
- 3784e9e: Motion tokens, following triage's review.
  - Drawer, Toast and Skeleton read their durations and Reduce Motion through `useMotion`, the same path every other motion takes.
  - Toast's entrance uses the `decelerate` easing token (the same cubic ease-out curve as before).
  - The `motion-uses-tokens` doctor rule checks every file: mentioning a motion helper no longer exempts a file. Its pattern is held to test fixtures.

  The public `GenesisReanimatedModule` type (what an app passes as `GenesisModules.reanimated`) gains two optional members, `withSpring` and `Easing.bezier`. Both are optional, so an app passing an older module, or a test fake, still type-checks.

- 00ac05c: `RecordView`'s and `NativeRecordView`'s settings sections save through the resource's write path (`useResource`'s `update` with `{ expectedVersion }`) rather than calling the provider directly. The version a save starts from is unchanged: the row the edit started on, and after a save, the version that save left. What changes is that the version a save commits now goes into every cached copy of the row, and a save sent while another of the same record is in flight is checked against the version that one commits. So a board move or list edit of the record right after a settings save is no longer refused as a conflict with that save.

  Features: data-offline

- eb441f9: Versioned writes: two people editing the same record no longer silently overwrite each other. The second save, made on the copy read before the first, comes back as a `conflict`. Features: data-offline.

  - **genesis-core, Supabase provider:** a resource's `version: { field, kind: "integer" | "timestamp" }` rule checks every update and delete against `expectedVersion` (`where id = … and version = …`).
    - When no row matches, the row is read back. At another version it's `conflict`, with `error.current` and `error.currentVersion`; at the same version it's `forbidden`; when it isn't visible it's `gone`.
    - The submitted version is never written.
    - `capabilities(resource)` reports `versionedWrites: true` and the new `version` (`VersionField`).
    - An `update` override gets `{ expectedVersion }` as a third argument when a version is checked; overrides called without one are unchanged.
    - Recycle-bin tables check the version before the delete.
  - **genesis-core, hooks:**
    - `useResource` and `useResourceForm` send the version of the row the change was made on, through `SendContext.expectedVersion`: an edit form's opened record (`ExecuteWriteArgs.base`), else the row cached when the write was made. A write made behind another on the same record is checked against the version that one committed at.
    - After a save they put the new version into every cached copy, so a second edit is checked against it.
    - A resource without the rule, a row that wasn't read first, or a provider without capabilities is sent unchecked, as before. A versioned resource whose rows don't carry the version column is reported once through `reportError`.
    - A timestamp version is compared as an instant (to the microsecond), and a conflict's `error.current` is read through the resource's `source` and `select`.
  - **genesis-ui, genesis-ui-native:** `RecordView`'s settings sections send the version of the row as it was when the person started editing.
  - **genesis-supabase:** migration `0019_genesis_version_bump.sql` (with a pgTAP test), the `versioned-writes` block and `versionedWritesBlock`. `genesis_version_bump('col')` advances the column by one on every update, whatever the update wrote, and refuses a column that isn't an integer.

- 00ac05c: Web messaging, review follow-ups.

  - **genesis-ui:**
    - `ThreadPage` and `InboxPage` show times once hydrated, in the viewer's time zone, so server-rendered HTML matches.
    - The thread's log is a tab stop, so keyboard users can scroll it. "Jump to latest" moves focus to the log before it goes away.
    - Rows don't re-render on each keystroke in the composer.
    - `InboxPage.onEndReached` asks once per page, and the new `hasMore={false}` stops it.
    - The README lists the props that are web only.
  - **genesis-ui-native:** `InboxPage` marks a `selected` row (filled, and `selected` to a screen reader), as the web does.
  - **genesis-chat and genesis-support:** the docs of chat's web thread, inbox and composer, and of support's web-chat threads, name their move onto genesis-ui's components (feature `inbox-thread`). No behaviour change.

  Features: inbox-thread

- 00ac05c: Messaging layouts for the web, on one conversation contract shared with native.

  - **genesis-core:** a new `@marktiderman/genesis-core/conversation` subpath with the contract the messaging layouts share:
    - `ThreadMessage`, `ThreadMessageStatus`, `MessageTone`, `ThreadAttachment`;
    - `ThreadComposer`, `ComposerMode`, `ComposerTone`;
    - `ThreadLabels` and `DEFAULT_THREAD_LABELS`;
    - `InboxItem` (with a new optional `selected`) and `InboxSwipeAction`;
    - `readReceiptFor`, `formatInboxTime`, `formatMessageTime` and `isDelivered`;
    - `useThreadJump`, moved here from genesis-ui-native.
  - **genesis-ui:** `ThreadPage`, `ThreadList`, `ComposerBar`, `InboxPage` and `InboxLayout` (three panes: views, list, thread, context).
    - **`ThreadPage`:** `conversationId` (a new conversation opens afresh). It announces only someone else's new message, and stays at the bottom as content resizes.
    - **`InboxViews`:** the views rail.
    - **`InboxPage`:** controlled `selectedId` and `onSelect`.
    - **`InboxLayout`:** a context sidebar that toggles, can remember its state, and becomes a sheet below `xl`, plus optional keyboard `shortcuts` that stay off while typing. They take the same props and slots as genesis-ui-native's, so one description renders on web and phone. The composer sends on Enter, or on Cmd/Ctrl+Enter with `sendOn="mod-enter"`. Inbox rows move with the arrow keys or j/k, and a row's actions become a "More" menu.
  - **genesis-ui-native:** its ThreadPage and InboxPage types, `readReceiptFor`, `formatInboxTime` and `useThreadJump` now come from genesis-core and are re-exported unchanged.

  Features: inbox-thread

## 3.5.1

### Patch Changes

- 6c76b5e: ResourceView gaps a consumer app found while adopting it. Every new behaviour is opt-in.

  - **ResourceForm from a view.** `<ResourceForm view={tasksView} …>` opens the form ResourceView would, with no list around it: the same fields (one builder, `useViewFormFields`, now exported from `/data`), links as pickers, the viewer's scope and a single-value `filter` filled hidden on create, and the view's noun and `copy.form` words. `filter`, `defaults` and `scoped` work as on ResourceView; `fields`, `title`, `submitLabel`, `description` and `noun` still win. `resource` is optional when a view is given. A view's fields are the whole form even when empty (core's `useResourceForm` takes `inferFields: false` for that), and a value the `filter` fixes is never replaced from the URL (`ResourceFormFieldDef.fromUrl: false`, which ResourceView's own form now sets too).
  - **Calendar mode.** A view's `calendar` block takes `durationField` and `durationUnit` (`minutes`, `hours`, `days`): a row with no end runs from its start for its duration. `phoneLayout` (`"agenda"`, say) is the layout below 768px until the person picks one; unset, phones are unchanged. The screen's `calendar` takes `classNameOf(row)` and `statusOf(row)`, so a cancelled event can be struck through, with words read out and printed, rather than dropped; `EventCalendar`'s `CalendarEvent` takes `className` and `status`. `defineView` checks the new keys.
  - **Calendar subtitle (fix).** Calendar mode now shows the screen's `subtitle`, else the view's `copy.subtitle`, under its title, as the list does; it used to drop it.
  - **A link picker's order.** `fields.<link>.link.orderBy` is `"view"` (the linked view's `orderBy`, a `position` say) or `{ field, direction }`. Unset, a picker sorts by name as before. `relation.orderBy` on a hand-written relation field and `useLinkOptions`' target `orderBy` do the same; web's RelationField and native's link picker both send it.

## 3.5.0

### Minor Changes

- caf90dd: `NativeResourceView` draws a view as cards with `mode="grid"` (`numColumns`, default 2) and an app's own row or card with `renderCard(row, index, card)`, the names the web's ResourceView uses. `card.pressableProps` gives a custom card the built-in press, long press, label and accessibility actions; `card.item`, `card.actions`, `card.open` and `card.showActions` are there to wire it by hand. Sections, cursor paging, pull to refresh, the empty and error states, the peek and swipe actions all stay. Grid lines are cut from each section's real start, so when `maxPages` drops pages from the front or loads them back, every card stays on its line and nothing remounts; `useNativeResourceView` returns `rowOffset`, the rows dropped above the loaded window. Both are opt in: the default list is unchanged.

  `ScreenContainer` takes `onRefresh` and `refreshing` for pull to refresh on a screen that isn't a list, on the theme-tinted `NativeRefreshControl`, as InboxPage and NotificationsPage have it. `onRefresh` makes the body scroll, since pulling needs a scroll view, so never pass it around a list; without it nothing changes.

  The native starter template's Jest suite runs gestures and animations as written: Gesture Handler's mocks (`jestSetup.js`) and Reanimated's test mode (`setUpTests()` and its resolver), with a test that drives a Pan gesture's shared value through `fireGestureHandler`. The template declares `react-native-gesture-handler` ~3.3.0 (Expo SDK 58's version) as a direct dependency.

### Patch Changes

- 8946a6f: `NativeRecordView` settings send only the fields the person edited, as the web `RecordView` does. The other fields follow the live row, so a stale draft can't overwrite someone else's change, and an edit back to the stored value isn't a change. Both compare through genesis-core's new `sameFormValue` (2 and "2", and null, undefined and "", are the same).

## 3.4.0

### Minor Changes

- 51a7b57: Lists and forms on a phone. The list layouts are opt-in; a few small defaults (keyboards, the list search, the default rows and cards) change existing screens, listed at the end.

  - **Phone default for lists (opt-in).** `ResourceViewDefaultsProvider phoneMode="grid"` (or `"list"`) makes every full-page `ResourceView` (`layout="page"`) open in cards (or rows) on a phone and as a table on a desktop, unless its screen sets a mode. Embedded and compact lists are left alone: an embedded list has no view switch, so cards there would have no way back to the table. `phoneMode={null}` turns an outer provider's default off for a subtree. Without the provider nothing changes. `ResourceView`'s `mode` also takes `{ mobile, desktop }`. Calendar is never a phone default. The server renders the desktop default and a phone switches after hydration; a responsive default ignores a value saved under the older `genesis-view-<key>` key (see docs/RESOURCE-VIEW.md, "Phones").
  - **Table cells that clip (opt-in).** `DataTable clipCells`, or `ResourceViewDefaultsProvider clipCells` for every `ResourceView`, clips a cell's content at its column's edge on one line with an ellipsis, so a long link or email doesn't run over the next column on a narrow table. Inline editors are never clipped. A screen's `slotProps.table.clipCells` wins.
  - **Autofill is the field's call.** No input gets an `autocomplete` token from its type: unset, the attribute is left off, so the browser falls back to its own heuristics and may still offer to fill a field. A view field sets one with `autoComplete` (`fields: { email: { autoComplete: "email" } }`), or `"off"` on a form about someone else, so the browser is asked not to fill in the operator's own details. A view field's `inputMode` and `enterKeyHint` pass through the same way.
  - **`tel` fields.** A new `tel` form type renders `type="tel"`. A `ResourceView` form field, and a `RecordView` settings field, is `tel` when its contract declares `widget: "tel"`; a column's name is never read as a type. `RecordView`'s settings inputs now take the same type, keyboard and autofill hints as a `ResourceForm` input.
  - **Native.** The native form sheet gives a `widget: "tel"` field a `tel` kind and the phone keypad, and passes a view field's `autoComplete`, `inputMode` and `enterKeyHint` to the input.

  Small default changes, on existing screens without a switch:

  - **Keyboards.** Email, `tel` and url inputs ask for their keyboard (`inputMode`). A number asks for the decimal keypad only when its `min` is 0 or more, since that keypad has no minus key on an iPhone. A field's own `inputMode`, `autoComplete` and `enterKeyHint` always win.
  - **List search.** The search box is named for screen readers, shows a search keyboard with a Search key, offers no autofill, and its clear button is a bigger target.
  - **Default rows and cards.** `ResourcePage`'s default list row and card are titled by the page's title (`getTitle`, else `titleField`), not the first column's raw value, and leave that column out of the cells. Cells go through a column's `accessor` and `render`, so a computed column is no longer blank. A row is two lines: the title (up to two), then up to three other columns, wrapping.

- 098f35e: Links can be edited in view forms, with a picker, when the view opts in.

  **Before:** a `defineView` field with `references` was always read-only in a form: never sent, left out of a derived form, and filled hidden from the screen's `filter` or `defaults` when a new row needed it. **After:** the same, unless the view opts the link in, with `fields.<link>.link` (`{}` is enough) or a view-wide `editLinks: true`. An opted-in link is edited with a picker over the linked rows unless it's server-owned (generated, `@genesis readonly`, `permissions.update: false`) or the view marks it `readOnly`, and a derived form includes an opted-in link a new row can't do without (no default, never empty). Scope (tenant) links still never appear in a form, and a link the screen's `filter` pins to one value is filled hidden on create and never sent on edit; one the filter holds to a list (`in`) keeps its picker, offering only the list's rows. **The default flips in 3.0:** every link not marked `readOnly` will get a picker.

  The client can't stop a cross-tenant link: the server must (an INSERT/UPDATE policy `WITH CHECK`, or a composite foreign key). Without `link.view` the picker lists under row-level security only: Genesis keeps no registry of views or tenant columns by resource.

  - **genesis-core:** `fields.<link>.link` (`view`, `preset`, `filter`, `searchFields`) opts a link in and narrows the picker to the linked view's scope, its default preset's filter and the link's own filter (fixed or from the form's values); `editLinks` opts in every link. Each opted-in link's resolved form field carries `link` (`ResolvedLink`: `resource`, `field`, `labelField`, `searchFields`, `filters(scope, values)`). A `view` given as a function that doesn't fit throws in development; in production it's reported (`reportError`, `core:resource-view-link`) and the picker drops the view's filters, so the form still renders. `useLinkOptions(target, { filters, search, untitled })` lists the linked rows through the provider, searched and paged on the server, sorted by the naming field then the key; a row with no name shows `untitled` (default "Untitled"), never its key. `filterParams` and `relationNamingField` are exported; `ViewDefinitionError` moved to its own module (still exported from the same places). A `relation` form field accepts a number key and null, its `relation.labelField` is optional (the provider's `describe` names the rows), and `relation.keys: "row"` hands the form keys as the row holds them.
  - **genesis-ui:** `RelationField` lists through `useLinkOptions`. Its props keep the old signature by default (`value: string`, `onChange(value: string)`, `""` for none); `keys: "row"` takes `value: unknown` and `onChange(string | number | null)`, which a view's links use. Behaviour change for a hand-written `type: "relation"` field too: it lists nothing until it opens, then 25 rows a page from the server, searched on the server (`search` across `relation.searchFields` or the naming field) with Show more, in place of the first 100 rows filtered in the browser; an optional one has None. The trigger is a button with `aria-haspopup="listbox"` (the search input is the only combobox), and the chosen row reads "selected". Copy from the UI catalogue (`link.*`, `common.untitled`). ResourceView maps each opted-in link in a view's form to it.
  - **genesis-ui-native:** the form sheet draws an opted-in link as `NativeLinkPicker` (`kind: "link"`): the list opens in place with search, None and Show more; each choice is a radio with its checked state, and an error is read in the field's label and announced as an alert. `formFieldsFor(view, mode, { pinned, within })` keeps links the screen's filter pins read-only and holds a link to a list filter's rows. The messages catalogue gains an optional `link` block.

  Features: resource-view-links

## 3.3.0

### Minor Changes

- b51031f: `GenesisNativeApp` themes React Navigation. Before, nothing set a dark navigation theme, so in dark mode a header showed black text on a light strip.

  - ui-native: `GenesisModules` takes `navigation`: `{ ThemeProvider, DefaultTheme, DarkTheme }` from `expo-router` in an Expo Router app (it bundles its own React Navigation), or from `@react-navigation/native` otherwise. The new types are `GenesisNavigationModule` and `GenesisNavigationTheme`. The starter passes it.
  - native: with `modules.navigation`, the shell wraps the app in React Navigation's `ThemeProvider`, with a theme for the current mode. The theme takes React Navigation's own light or dark theme, keeps its fonts, and replaces primary, background, card, text, border and notification with the app's role colors. Those are `brandRoleVariables(brand)`, with the app's `brandVariables` map over them when it passes one. `navigationTheme` takes a theme of your own (or `{ light, dark }`); `false` sets none.

## 3.2.2

### Patch Changes

- 9551c52: `NativeRecordView` keeps its whole screen, the switcher, readiness and sections included, in one scroll view with `contentInsetAdjustmentBehavior="automatic"`, so iOS insets it below a translucent navigation bar. Before, the first rows sat behind the bar and couldn't be tapped. A list section is its own (already inset) list, with that top as its header, before any `lists[id].header`. A screen's own section (`slots[id]`) is laid out inside the scroll view, or, given as a function `(top) => node`, owns its scroll view (a long FlatList) and renders the top as its header. Taps reach a section's buttons while the keyboard is up (`keyboardShouldPersistTaps="handled"`).
- 1ed0cba: Package layers. Every package's package.json now says where it sits: `genesis.layer`
  (`foundation`, `primitive`, `module` or `tooling`), `genesis.group` (`core`, `data`, `ai`,
  `forms`, `collaboration`, `shells` or `modules`) and, on the foundation packages, `essential`.
  Dependencies only point down, and the repo's CI fails when one doesn't (docs/PACKAGE-STRATEGY.md,
  "Layers").

  - genesis-features: `PackageMeta`, `ModuleMeta`, `PACKAGE_LAYERS`, `PACKAGE_GROUPS`,
    `readPackageMeta` and `packageLayerProblems` (also from `/blocks`). The feature `layer` that
    meant one component is now `"element"`; `"primitive"` is still accepted as its deprecated name,
    and `findFeatures(…, { layer: "element" })` finds both, until the next major.
  - genesis-sites, genesis-support and genesis-product are modules: each declares a
    `genesis.module` card (name, summary, blocks, schema, install line, docs) and ships a
    `SKILL.md`. genesis-product gains a `product-board` block (`genesis add product-board`), and
    marks `/node` and its `genesis-product` bin as tooling.
  - genesis-cli: `genesis features find --layer element` (`--layer primitive` still works).

- 84dc6c8: Package housekeeping, no code changes. genesis-ui and genesis-design-system ship a README (their
  npm pages were empty). chat, collab, native, notifications, sites and supabase ship the MIT
  LICENSE. core, design-system, ui, ui-native, the umbrella and genesis-cli export
  `./package.json`, so tools can read a package's metadata through `exports`. genesis-switchboard's
  repository folder is now `packages/switchboard` (the package name is unchanged). genesis-studio and
  genesis-forms-studio no longer call themselves a "workspace", which in Genesis means where the
  viewer is working.

## 3.2.1

### Patch Changes

- 86e8e26: The optional `@hookform/resolvers` peer now accepts v6 (core and ui-native: `^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0`; studio: `^5.1.0 || ^6.0.0`). v6's listed breaking change is the Effect resolver moving to Effect v4. The zod resolver Genesis uses keeps its API, but builds its errors differently: for a union field it reports the branch with the fewest issues, so an app's messages on union fields can change when it upgrades. Genesis's own forms are unaffected, and the packages' tests now run on 6.0.

## 3.2.0

### Minor Changes

- 5a0c1d2: A record's page is now a **record view**, so "workspace" can mean where the viewer is working (ADR 0004). `defineWorkspace` is `defineRecordView`, `ResourceWorkspace` is `RecordView`, `NativeResourceWorkspace` is `NativeRecordView` (with `NativeRecordViewMenu` and `getNativeRecordViewStackOptions`), and the `Workspace…` types are `RecordView…`. The components take `view` in place of `workspace`, as `ResourceView` does. The old names still work for one minor release, marked deprecated. The doctor rule `ui/record-pages-use-resource-workspace` is now `ui/records-use-record-view`: rename it in an app's config if the app sets its level. Message keys (`messages.workspace`) and default test ids (`resource-workspace`) are unchanged.

## 3.1.0

### Minor Changes

- 4f198a7: NativeResourceView writes like the web ResourceView: form fields carry the contract's `nullable` and `hasDefault`, a create leaves an empty input of a known column out (so its default applies) and an edit clears it to null, while a text column that can't be null keeps `""`. Fields the contract says nothing about still send null. A `filter` value may be a list, sent as `in` and never saved by a create.

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

- 298f8cd: Upgrading: ResourceView and NativeResourceView turn on the form's empty-input handling by themselves, from each field's `nullable` and `hasDefault` in the contract. Before upgrading, (a) regenerate contracts with this release's `genesis introspect`: contracts from an older CLI mark every view column `nullable: true`, so an edit that empties a view's NOT NULL text column would send null; and (b) give defaults to the parameters of any function a `create` rule calls with the whole row as named arguments, since a create now leaves out the keys of inputs left empty.

## 3.0.0

### Major Changes

- 4c5a9f4: Scope-neutral names. Genesis named one app's tenant ("practice") in its scope and clock APIs; it now names whatever the screen is scoped to.

  Breaking:

  - `ResourceScope.practiceId` is gone as a named key. Pass the app's own key in the open slot, as before: `scope={{ practiceId }}`, `scope={{ orgId }}`, `scope={{ leagueId }}`. Views read it as before (`scope: ["practice_id"]` reads `practice_id`, then `practiceId`). To read it typed, augment once: `declare module "@marktiderman/genesis-core" { interface ResourceScope { practiceId?: string } }`.
  - A view field's `timeZone: "practice"` is now `timeZone: "scope"`. `timeZone` is a closed type (`"viewer" | "scope" | TimeZoneName`, the new `TimeZoneName` being `"UTC"`, `"GMT"` or `Area/Location`), so `"practice"` is a type error, and `defineView` throws `ViewDefinitionError` on it (naming the codemod) and on any zone the runtime doesn't know, instead of drawing the column on the viewer's clock.
  - NativeResourceView's `practiceTimeZone` prop is now `scopeTimeZone`; `DisplayTimeZones.practice` is `DisplayTimeZones.scope`, and `resolveZone("practice", …)` is `resolveZone("scope", …)`; `resolveZone` throws on a zone it doesn't know.

  New: `ViewerScope` takes an optional `scopeTimeZone`, the IANA zone of whatever the viewer is scoped to, exposed as `useViewerScope().scopeTimeZone`. When it is absent or empty, the viewer's zone is used. An unknown zone throws in development; in production it is reported once with `reportError` and the viewer's zone is used (the exported `scopeClock` is the check). Web columns with `timeZone: "scope"` read on it (before, the web drew a practice-clock column on the viewer's clock), and NativeResourceView reads its own `scopeTimeZone` prop when given, else the `ViewerScope` value.

  Migrate in one step: `genesis upgrade` runs the `genesis-core-2-scope-names` codemod when genesis-core crosses 2.0.0, or run it by hand with `genesis codemod genesis-core-2-scope-names` (`--dry-run` lists the files). It rewrites `timeZone: "practice"`, `practiceTimeZone` (attribute or object key), `resolveZone("practice", …)` and DisplayTimeZones' `practice` in files that import a Genesis package, and prints the `ResourceScope` augmentation when a file reads `scope.practiceId` and nothing declares it. `genesis doctor`'s `removed-scope-name` rule fails until none are left.

  Migration notes: docs/MIGRATION.md, "Scope-neutral names".

### Patch Changes

- Updated dependencies [1bfdf53]
- Updated dependencies [4c5a9f4]
  - @marktiderman/genesis-core@2.0.0

## 2.9.0

### Minor Changes

- ca5b9e9: - **Relation labels:** a link cell (`relation` hint) shows the linked row's words instead of its id, on web and native, including native's read-only link in the form sheet. The ids on a page go out as one `in` query per linked resource, never one per cell.
  - **`ViewField.labelField`:** names the linked row's field to show. Default: the linked resource's `labelField` (`describe`), else a `name`/`title`-like field. `defineView` refuses it on a field that isn't a link.
  - **A link never shows its raw id:** a linked row the viewer can't see, one that's gone, or a failed read shows `ViewField.missingLabel`, else the new catalogue word `common.hiddenLink` ("Not available") on web and native.
  - **`useRelationLabel(reference, id, { labelField })`** and `loadRelationLabel` in genesis-core, for any screen that shows a link: `undefined` while loading, `null` when there are no words.

### Patch Changes

- f2437dd: - **Fix:** relation labels send each linked id with the type the cell holds (1 and "1" are both sent as given) and match returned rows either way.
  - **Fix:** a native message catalogue written before `common.hiddenLink` still fits; the English is used when it's missing.

## 2.8.1

### Patch Changes

- a082e49: - **ResourceView `defaults`:** values a new row starts with, sent on create only and never a list filter.
  - **ResourcePage `onSaved(row, action)`:** runs after the built-in form saves.
  - **Fix:** an edit no longer sends a field that is read-only on edit (`readOnlyOnEdit`), so saving no longer fails on a column the person may not update. This covers ResourceView's locked fields and its filter-filled hidden fields.
  - **Fix:** an edit with only read-only fields left sends nothing and still succeeds.
  - **Fix:** a `filter` alone no longer turns on New and Edit. Only the view's own form fields do, so `form: []` means a list with no form.
  - **Fix:** the `date` hint shows a timestamp as its day on the column's clock (the viewer's, by default), not its UTC day, on web and native.

## 2.8.0

### Minor Changes

- 41bc738: NativeResourceView sorts within each `groupBy` section by the view's `orderBy` (`defaultSorts: [groupBy, orderBy]`). A provider without `multiSort` still applies only the group sort, so sections stay whole. New `serverSorts(view)`; `serverSort(view)` returns its first entry.

## 2.7.1

### Patch Changes

- 2000540: Badges, form choices, native group titles and read-only form values use the view's `labels` for an enum's words.

## 2.7.0

### Minor Changes

- 796bb53: ResourceWorkspace: one record's screen from a view.

  - `genesis-core/resource-view`: `defineWorkspace(view, { header?: { actions? }, sections, readiness? })`. A section is a child list (`list: { view, filter(row) }`), a few settings (`settings: [...]`, each in `view.writable("edit")`) or a slot the screen fills by `id`. Checked at start-up and frozen; a bad settings field, an unknown header action, a repeated id or a nested workspace throws `ViewDefinitionError`. Pure helpers: `headerFor(row)`, `settingsFields(id?)`, `settingsPatch(id, values)`, `listFilter(id, row)`, `readinessFor(row)` (chip tones only), `readinessSummary(row)` (genesis-core/resource's `readinessOf`), and `isWorkspace`.
  - `genesis-ui`: `<ResourceWorkspace>` puts the header into `AppShellPageHeader` through `ResourceHeader`, registers the sections with `useAppShellSubNav`, draws list sections as embedded `ResourceView`, settings as `SettingsRow` and `ToggleRow` (saving only the section's keys, a zero-row save shown inline as a refusal), and readiness as the `ReadinessChip`. `ResourceHeader` gains a `leading` slot, used for the workspace's `switcher`.
  - `genesis-ui-native`: `<NativeResourceWorkspace>` and `getNativeResourceWorkspaceStackOptions` (title in the navigation bar, actions in the header menu): up to four sections as a segmented control and more as pushed rows, list sections as embedded `NativeResourceView` (its `filter` is the row's `listFilter`), settings as inset grouped rows, readiness as genesis-core/resource's `readinessChip` (its labels in the native messages catalogue) and the checks, and a `switcher` slot.

- 69f509a: NativeResourceView and NativeResourceWorkspace pass the viewer (`useViewer()`) to the view's guards and `when`: cells, the peek, swipe actions, create, header actions and the settings lock. `allowed(view, action, row, screen, viewer?)` and `swipeActionsFor`'s `viewer` option take it for screens that map rows themselves.

  Features: resource-page, resource-workspace

### Patch Changes

- a5a174a: `NativeButton` takes `accessibilityLabel`, `accessibilityHint` and `accessibilityState` (merged with its own `disabled` and `busy`), so a button can say what it is for ("Vote for Dark mode") and whether it is on (`{ selected: true }`).
- 76ea9e4: ResourceView and ResourceWorkspace review fixes.

  - `genesis-core/resource-view`:
    - view actions can be `destructive`; names are trimmed before the checks; `canAction` allows only `true` and turns any other non-reason into a refusal.
    - `rowPicture` takes only http(s) or root-relative image sources.
    - workspaces reject settings that are JSON, lists, links or sensitive, and section keys they don't know.
    - new workspace helpers: `settingsLocked(row)`, `recordId(row)` (by key fields), and `headerFor(row, { can, runnable, served })`.
    - `listFilter` refuses an empty or non-single-valued filter in development; a bad readiness tone falls back to muted with a warning; readiness checks carry a stable `key`.
  - `genesis-ui`: `ResourceWorkspace` shows settings read-only with the reason when update is refused, takes a `can` prop, hides actions nothing can run or the provider doesn't serve, styles destructive actions, and never saves NaN.
  - `genesis-ui-native`: the workspace menu is an action sheet on iOS and a sheet elsewhere (Android alerts show at most three buttons), runs one action at a time, and prefixes accessibility action names. More than four sections open in place with a way back when there is no `onOpenSection`. Settings lock like the web's, and numbers accept a comma decimal and never save NaN. `NativeResourceView` keys rows by the view's key fields.

## 2.6.0

### Minor Changes

- 31e6a0a: `<NativeResourceView view={...} />`: a native list screen from a `genesis-core/resource-view` view, in one line. It reads the same view as the web's `ResourceView`.

  **What maps where:**
  - `view.summary(row)` gives a row's title, subtitle and chip in a `NativeListItem`. The subtitle is the summary's only, never a raw column.
  - The view's `groupBy` gives `SectionList` sections, inset grouped on iOS. The server sorts by it first, so later pages never land mid-section.
  - `view.can()` gives the swipe actions (InboxPage's shape: long press, accessibility actions and a `swipeable` slot). A refused action keeps its place and says why. Delete reads "Move to Bin" when the provider bins deletes.
  - `view.form(mode)` and `view.writable(mode)` give the form sheet, over the record fetched by id. JSON and list fields stay out, and an edit sends only the fields the person changed (a cleared optional value as null). The sheet has Cancel and Save in the bar, sections as groups, native date and time pickers, choices as a segmented control or a list. Read-only fields (a required link, for one) show as text, never inputs. An edit sends only writable keys; a create also saves the screen's `filter` values, so a new row lands in the list it was made from.

  **Behaviour:**
  - Paging is by cursor on `onEndReached`, keeping at most 10 pages, and search waits 300 ms after the last keystroke. Rows are memoised, so typing doesn't redraw them.
  - A read that fails with rows on screen keeps them and shows a banner.
  - Timestamps read on the viewer's clock, or the practice's (`practiceTimeZone`), through `wallClock`.
  - A delete is optimistic and comes back if the server refuses; the refusal shows inline in plain words.
  - A row press calls `onRowPress` (push a detail route) or opens a peek sheet. The peek fetches the record by id, is titled by `summary(row).title`, and shows `view.columns()` drawn like the web's, so `when` and sensitive values stay hidden. Its Edit and Delete follow the guards and the bin wording, and a refused one shows its reason.

  **Also new:**
  - `NativeDetailPanel` takes `title` and `footer`.
  - `useNativeResourceView` is the headless form.
  - `DisplayRenderersProvider` replaces how a display hint draws, with the web's shape. Links and images go through core's `isSafeUrl`, and calendar days are formatted from their parts.

### Patch Changes

- 54447e8: NativeResourceView fixes:
  - An open edit sheet diffs a save against the values it opened with, so a field someone else changed while it was open isn't sent back.
  - Pages that `maxPages` drops from the front load back when the list reaches the top (`onStartReached`), and the rows on screen keep their place (`maintainVisibleContentPosition`). `useNativeResourceView` returns `loadPrevious`, `hasPrevious` and `loadingPrevious`.
  - A create form leaves out the fields the screen's `filter` fixes, since the filter's value is what's saved.
- 10cfaef: NativeResourceView rows draw `summary(row).image` through core's `rowPicture` as the list item's leading picture: the image (decorative unless it has `alt`, with initials if it fails to load), initials alone, or nothing. An unsafe src, or one a phone can't load (a root-relative path), draws initials. `NativeImage` takes `onError`.

## 2.5.0

### Minor Changes

- 6f725f8: - `NativeLoadingState`: a centred spinner in the theme tint for a screen that is waiting (a redirect, a first load), announced as one "Loading" progress bar or by its `label`. Full screen inside the safe area by default; `fullScreen={false}` for a screen body, a section or a list footer.
  - `ScreenContainer` takes `loading` (and `loadingLabel`): the loading state replaces the body inside the same safe area and background.
  - `InboxPage`'s first load and "Loading more" footer use it.

### Patch Changes

- e1de4c1: - `native-screen-layout` counts a route as a screen through `NativeLoadingState` only when a full-screen loading state is all it renders (header options and fragments aside). A route that also renders other content, imports it, or uses `fullScreen={false}` still needs a Genesis layout.
  - Docs: `ScreenContainer`'s `loading` is for first loads (the body is unmounted while it's on); `loadingLabel` is visible and read aloud, so pass translated text; spread `notificationsPushPreferences` after your own keys.

## 2.4.1

### Patch Changes

- 28439ee: Chat on native, from a simulator check: a video pauses when the app goes to the background and when it unmounts, and `ChatThreadScreen focused={false}` (the navigator's `useIsFocused()`) pauses what the thread is playing, since a tab switch keeps it mounted (`pauseChatPlayback`). Each scheduled row's Cancel names its message. The long-press sheet's caption has room under the sheet's top edge and names an app card by its kind's title, as the inbox preview now does (`attachmentPreview`). A newly added topic's chip scrolls into view. The topic and schedule sheets fit their content. A closed topic with no messages says it is closed. App attachment kinds get `{ mine }` as a second argument (`ChatCardContext`), so the sender's card can drop its button.

  genesis-ui-native: `NativeSheet fitContent`, a sheet as tall as its content (on iOS a bottom panel over a scrim, kept above the keyboard; under `NativeSheetProvider`, the library's dynamic sizing).

- c024135: `NativeSheet fitContent`: capped at 90% of the window's height, so long content never grows the sheet under the status bar.

## 2.4.0

### Minor Changes

- 099084a: Native chat: async video messages, link previews and app attachment cards. `ChatVideoRecorder` records in the thread on expo-camera (`modules.camera`): tap to start and tap to send, or hold and let go; flip between takes; the time against the role's limit; close to throw a take away; camera and microphone asked for when it opens. A recording goes through `ChatProvider videoUpload` (a Mux direct upload, minted when recording starts) in resumable chunks (`chunkedPut`, retried and resumed after a dropped connection), with progress and Retry above the composer (`VideoUploadTray`), then is sent through the outbox as a pending Mux attachment; without `videoUpload` it goes to storage as a file. `ChatVideoPlayer` plays HLS and files on expo-video (`modules.video`): poster and duration, tap to play, pause, mute, 1x / 1.5x / 2x, full screen, "Processing" until Mux is done, one at a time with voice notes. `ChatLinkPreviewCard` shows a link's site, title and description under its message (no preview for hidden messages; the image only with `linkPreviewImages`), opening in expo-web-browser when given (`modules.webBrowser`), else the system browser. `ChatAttachmentCard` draws `ChatProvider attachmentKinds` (a form, a check-in) with its button, or `ChatThreadScreen onOpenAttachment`. Genesis UI Native adds the icons `video`, `camera-flip`, `volume`, `volume-off`, `expand` and `stop`.

### Patch Changes

- 9c63a78: Native chat polish:
  - Full emoji picker (`ChatEmojiPicker`, `ChatEmojiPickerSheet`): search, category tabs and a grid, with the person's recent emoji kept with their drafts (cleared on sign-out by `clearDrafts`). About 1,870 emoji are bundled from emojibase-data (MIT), with no network and no CDN, and written as keyboards type them, so a picked 👍 counts with the quick one. The long-press sheet has "+" beside the quick reactions, and the composer has an emoji button that types at the cursor.
  - Photo viewer (`ChatPhotoViewer`): full screen on black instead of a white page sheet, swiping through the tapped message's photos, pinch and double-tap zoom, and swipe down to close. Share and Save to Photos appear when the app passes `modules.sharing` (expo-sharing), `modules.mediaLibrary` (expo-media-library) and `modules.downloadFile`. `ChatMediaViewer` now opens the same viewer.
  - `ChatAutoRetry` / `useChatAutoRetry`: `retryAll()` runs when the app comes back to the front and, with `modules.netInfo`, when the connection comes back (messages the server refused for good, `permanent`, are left alone).
  - The thread shows `ChatAccessError` with Retry (`refetchAccess`) in place of the composer when your role couldn't be read.
  - genesis-ui-native: `NativeFullScreenModal` (full-screen media and camera content, dark by default), and the `smile` and `download` icons.

## 2.3.1

### Patch Changes

- da7fef7: `InboxPage`: `avatarLabel` says who a row's avatar shows when its title doesn't name them (screen readers read it before the title). The docs now say an unread count shows at the end of the row.
- 4514072: `NativeRefreshControl` no longer throws inside `GenesisNativeApp`: its tint is the theme's `tint` role (`useThemeRoles`) rather than `useGenesisTheme` from `providers/native`, a context the shell never mounts. `InboxPage` uses it for pull to refresh, draws its empty and loading states in a scroll view so they sit below a large-title header (and can be pulled to refresh), and takes an `avatar` per row, between the unread dot or count and the text, with the separator starting at the text.

  `NativeIcon` gains the names a chat screen needs, with an SF Symbol and a lucide icon each: `arrow-up`, `camera`, `compose`, `copy`, `file`, `image`, `message`, `mic`, `paperclip`, `pause`, `pin`, `play`, `reply`.

## 2.3.0

### Minor Changes

- 03e1fa0: `InboxPage` and `ThreadPage`, two generic conversation layouts in `SettingsPage`'s iOS inset grouped style.

  `InboxPage`: unread dot or count, a short time, a preview and a status line, pull to refresh, paging and an empty state with an action. Swipe actions are always reachable as accessibility actions and on long press; the `swipeable` slot takes a gesture-handler wrapper for the swipe itself.

  `ThreadPage`: messages with attachments, a read receipt, "load earlier", optimistic sending and retry, and a composer kept above the keyboard through `KeyboardScrollProvider` (or a `KeyboardAvoidingView` without it); `composer={null}` is read-only.

  The React Native type stubs gain the props these use (`accessibilityActions`, `onAccessibilityAction`, `onPressIn` / `onPressOut`, `onContentSizeChange`, FlatList's `refreshControl` and `contentInsetAdjustmentBehavior`), and the test shim renders FlatList headers and footers and accessibility actions.

  `NativeSegmentedControl` shows the selected segment's lift as a style instead of toggling a `shadow-sm` class, which crashed in development when the selection changed (NativeWind's upgrade warning).

- a7db4d0: **`NativeSheet` no longer crashes on open when `@gorhom/bottom-sheet` is installed somewhere in the workspace.** It used the library whenever `require("@gorhom/bottom-sheet")` resolved, but the library throws on open without its `BottomSheetModalProvider` (and needs gesture-handler's `GestureHandlerRootView` and Reanimated), which nothing mounted.

  - By default the sheet is now React Native's own `Modal`, which needs no provider.
    - iOS: the system page sheet (`presentationStyle="pageSheet"`), which follows the finger when swiped down (`allowSwipeDismissal`).
    - Android: a bottom panel over a scrim, drawn under the system bars. A tap on the scrim or back closes it.
    - Content gets the sheet's own safe area, and the bottom inset is padded.
    - `disableBackdropDismiss` keeps it up against every way of dismissing it.
    - A sheet mounted open waits for the Reduce Motion setting before presenting.
  - The library is used only when the app opts in, in either of two ways:
    - `GenesisNativeApp`'s new `bottomSheet` prop (`import * as BottomSheet from "@gorhom/bottom-sheet"`, then `bottomSheet={BottomSheet}`). It mounts the provider inside the data, session and blocks providers, since sheet content renders in the library's portal.
    - The new `NativeSheetProvider`.
    - A module missing an export is reported with `console.error`, and sheets fall back to the modal.
  - On that path:
    - `enableDynamicSizing` is off, so `snapPoints` and `initialSnapIndex` mean what they say.
    - A dismiss that finishes after the app reopened the sheet isn't reported as the user closing it.
  - New `NativeSheetScrollView`: the library's `BottomSheetScrollView` under the provider, React Native's `ScrollView` otherwise. The what's-new notes scroll in it.
  - What may change for existing sheets:
    - The modal adds no padding of its own. The old fallback padded its content with `p-4`.
    - On iPhone the page sheet is nearly full height.
    - Sheets don't move above the keyboard.

  **Classes inside `@marktiderman/genesis-native` now style its screens.** Its exports only pointed at `dist/`, whose JSX tsup compiles to `react/jsx-runtime` calls, which NativeWind's JSX transform never sees, so the update screens' (force upgrade, maintenance, banner, what's new) and the push prompt's `className`s did nothing. Like ui-native, it now ships `src` and has `react-native` export conditions pointing at it, so Metro compiles it with the app's NativeWind transform.

  **`genesisNativewindContent()`** in `presets/nativewind` gives Tailwind the `src` and `dist` globs of every Genesis React Native package the app uses, found the way Node finds them (the app's node_modules, a hoisted workspace root or a workspace link), following their dependencies. `packages` adds starting points (your own wrapper package), and a listed package that isn't installed is warned about. `genesis init --native` and the starter use it in place of hand-written `node_modules` globs, which find nothing when a package is hoisted above the app.

- 46f8fcb: Optional native modules, passed in rather than required: `GenesisModulesProvider` (and
  `GenesisNativeApp`'s `modules`) hands components FlashList v2 (`NativeResourcePage`,
  `NotificationsPage`), expo-image (`NativeAvatar`, new `NativeImage`), Reanimated 4 (toast, drawer,
  skeleton; Reduce Motion respected), expo-glass-effect (new `NativeGlassSurface`: default toasts,
  the update banner, popovers and menus as iOS 26 Liquid Glass when both availability checks pass
  and Reduce Transparency is off), expo-symbols and a lucide icon set (new `NativeIcon` with
  semantic names, `lucideIcons` from `/icons/lucide`), and @expo/ui's drop-in date picker.
  `KeyboardScrollProvider` takes a `toolbar` (`KeyboardToolbar`), shown on `AuthScreen` and
  `SettingsSubPage`; `GenesisNativeApp` takes it as `keyboardToolbar`. Every module left out falls
  back to what the component drew before. `lucide-react-native` is now an optional peer, only the
  `/icons/lucide` subpath imports it, and its range is `>=0.475.0` (the names that subpath uses): an
  app on 0.400-0.474 that never imports it sees a peer warning on upgrade and nothing else.
- 99af0cd: The push block, `@marktiderman/genesis-native/push`: `createPush({ notifications, platform, projectId, backend: supabasePushBackend(supabase), categories, storage, appState, openSettings, links, hold, onOpen })`, a `defineBlock` block (`id: "push"`) for `<GenesisNativeApp blocks={[push]}>`. It contributes a Settings row (`useBlockSettings`, the permission as its subtitle), a bounded boot step that reads the permission, its route and its migration. `NativeAppSlots` gains `pushPrompt`.

  - **Permission**: never asked at launch. `usePushPrompt().offer(reason)` shows a soft pre-prompt (the `pushPrompt` slot, default `PushPromptSheet`) only after a launch grace, while signed in and while the system can still ask, with a cooldown after "Not now" and a cap on how often; its "Turn on" brings up the system prompt.
  - **Registration**: once permission is granted, the signed-in person's Expo push token is registered (`getExpoPushTokenAsync({ projectId })`), again when the OS rotates it, and forgotten on sign-out, account switch and deletion, even after the session has ended; a forget that fails offline is retried at the next start. No `projectId` is reported once, loudly.
  - **Android channels**: `default` plus one per category, private on the lock screen, made before the permission prompt and the token.
  - **Foreground and taps**: a foreground handler (`useSuppressNotifications` hides a screen's own kind), tap routing through `normalizeLink` and GenesisNativeApp's held link (the launching tap too, once), and the badge (`useBadge`).
  - **NotificationSettings**: a `SettingsPage` with `permission`, `categories`, `quietHours` and `privacy` parts, each a slot and a hook (`usePushPermission`, `useNotificationCategories`, `useQuietHours`, `usePrivacyPreviews`); saved at once, put back when a save fails.

  `@marktiderman/genesis-supabase` ships `migrations/0005_genesis_push.sql` (`push_devices`, `notification_preferences`, `push_receipts`, owner-only row level security, functions granted by name, `genesis_push_targets` honouring categories, time-zone-aware quiet hours and hidden previews) with a pgTAP test, and the `genesis-push-send` Edge Function template: Expo sends in batches of 100, neutral text for hidden previews, a receipt per ticket, a receipts poll, `DeviceNotRegistered` devices forgotten, and no token or content in its logs or answers.

  `@marktiderman/genesis-ui-native`: `SettingsPageSection` takes `children`, rendered inside the section's group after its rows, so a pattern built on `SettingsPage` can put a replaced part in the same section. On iOS, `NativeTimePicker` and `NativeDatePicker` render the compact picker alone (it is its own button); the extra button beside it showed the value twice.

  Features: push, push-sender

- e930dda: Native Google sign-in. `@marktiderman/genesis-supabase/native` adds `signInWithGoogle(client, GoogleOneTapSignIn, { digest, randomNonce? })`: a fresh 32-byte nonce, its SHA-256 to Google through the Universal sign-in module's `authenticate({ nonce })`, a check that the ID token carries that hash (`google_nonce_missing` otherwise, before anything reaches Supabase), then `signInWithIdToken({ provider: "google", token, nonce })` with the raw nonce, as Supabase's Google guide describes. `@react-native-google-signin/google-signin` is an optional peer and is passed in, never imported. `@marktiderman/genesis-ui-native` adds `googleProvider({ onPress, label?, icon?, enabled? })` for `AuthScreen`'s `providers`. The Apple nonce docs no longer suggest `randomUUID`: the default is 32 random bytes.

  Features: account

- e930dda: `createNativeQueryClient` defaults queries and mutations to `networkMode: "offlineFirst"` instead of `"always"`. A request still runs once whatever the network says; its retries now pause while NetInfo (through `connectQueryLifecycle`) reports offline and continue when the network is back, and stale queries refetch on reconnect (`"always"` turned `refetchOnReconnect` off, so the NetInfo wiring did nothing). Offline, a query with saved data keeps showing it; one with nothing saved stays `pending` with `isPaused` instead of failing after its retries; a mutation, with no retries by default, still fails at once. Pass `networkMode: "always"` in `defaultOptions` to keep the old behaviour. `NativeResourcePage` shows an offline message (`offlineState` to replace it) in place of the empty state while its list is paused with nothing saved (search and filters stay above it), and its pull-to-refresh spinner stops while a refetch is paused offline. `connectQueryLifecycle`'s cleanup sets the app back online, so no query stays paused on a stale "offline".

  Features: native-app-shell

- b3ee22b: `NotificationsPage`'s section headers stick under the native header instead of under the status bar. Under a large-title header the list runs beneath the header (iOS insets its rows), and FlashList pinned the current header at the list's top, y = 0. It now passes FlashList `stickyHeaderConfig.offset`: by default on iOS the safe area's top plus the compact navigation bar (44 pt, 54 pt from iOS 26; `defaultStickyHeaderOffset`, `iosCompactNavigationBarHeight`), 0 elsewhere; `stickyHeaderOffset` sets it (the safe area's top without a header). React Native's `SectionList` fallback has no offset, so there the headers scroll with their rows when the offset isn't 0. `GenesisListProps` gains `stickyHeaderConfig`.

  Features: native-layouts

### Patch Changes

- 1718648: `FormFocus` no longer uses `InputAccessoryView`, which React Native 0.88 deprecates (Metro warned on every form with a number or phone question). While a keyboard with no return key is up (iOS's number and phone pads before iOS 26), the app's keyboard toolbar (`keyboardToolbar` on `GenesisNativeApp`, react-native-keyboard-controller's `KeyboardToolbar`) shows with its arrows hidden and a done button that says Next (or Send) and moves the step on; iOS 26 shows the pad's return key itself, so the bar stays away there and on every keyboard that has one. Without a toolbar, the form's own Next button stays in view. Next keeps the keyboard up (it calls `preventDefault()` on the done event); Send closes it. `KeyboardToolbarProps` in genesis-ui-native now lists the optional `showArrows`, `doneText` and `onDoneCallback` Genesis may pass (all `KeyboardToolbar`'s own). `FormNativeContextValue` gains `needsKeysBar` and `setNeedsKeysBar`: a hand-built value (a test's mock) needs them.

  `InboxPage` lets a tap in its header land while the keyboard is up (`keyboardShouldPersistTaps="handled"`): the idea board's first tap on "Suggest" pressed nothing and only closed the keyboard.

  Features: forms-native, inbox-thread

- 3e596b9: `SettingsPage` looks like the system Settings app on iOS (inset grouped). Section headers were a full-width gray band with a rule under it. Now a header is an uppercase footnote caption in `secondaryLabel` on the grouped background, inset so it lines up with the cell text. VoiceOver reads the title as written, and the header scales with the footnote Dynamic Type style. Cells sit in groups on `secondarySystemGroupedBackground` with a 16pt margin and UIKit's corner radius (10pt, or 26pt from iOS 26). Hairline `separator` lines run between cells only. They start at the cell text, past any leading icon, and follow right-to-left layouts. The footnote under a group is `secondaryLabel`. On Android a header is a Material subheader in the theme's primary color, with no band. Colors come from `useThemeRoles` and the theme, so they follow dark mode. The slots API is unchanged.
- 0b8987b: Fixes from an end-to-end run of the native starter on an iOS 26 simulator.

  - `NotificationsPage`: the empty state sat under the large-title header, behind the Dynamic Island. It is now in a scroll view with `contentInsetAdjustmentBehavior="automatic"`, as the list is, so iOS insets it below the header and above the tab bar; pull to refresh works on it too.
  - `SettingsSubPage`: with `KeyboardToolbar`, the toolbar floated about a tab bar's height above the keyboard, and with the keyboard closed it showed above the tab bar. The keyboard-scroll layout no longer pads its bottom edge (the toolbar sticks to the keyboard from that edge); the scroll view's automatic inset keeps the last field clear instead.
  - Starter: `genesis-starter://check-in?gym=hilltop`, the link the check-in screen documents, opened Home. The link map now has `/check-in` (with `features.checkIn` on).

- 0fd477c: Fixes from running the native starter on an iOS simulator.

  **PKCE uses S256 on React Native.** Hermes has no `crypto.subtle`, so supabase-js sent the PKCE challenge as `plain` (the verifier itself), and with no `crypto` at all made the verifier with `Math.random`. `createGenesisSupabase` takes `crypto` (`import * as ExpoCrypto from "expo-crypto"`), which installs `crypto.getRandomValues` and a SHA-256-only `crypto.subtle.digest` on `globalThis` from it, never replacing real WebCrypto. A PKCE client made with neither, on any platform, throws in development and logs an error in a release build. With the polyfill in place, `auth.getClaims()` always has the server check the token (`getUser`), because the polyfill can hash but can't verify a signature; supabase-js would otherwise try to verify asymmetric tokens locally and throw. `installWebCrypto`, `hasPkceCrypto`, `assertPkceCrypto` and `isDigestOnlyPolyfill` are on `/native`.

  **The keyboard moves the form.** `GenesisNativeApp` takes `keyboardProvider` (react-native-keyboard-controller's `KeyboardProvider`) and mounts it once around the app. `keyboardScroll`'s `KeyboardAwareScrollView` did nothing without it. It is read once, so an inline wrapper can't remount the app. In development, `keyboardScroll` without `keyboardProvider` logs an error. The ui-native `KeyboardScrollProvider` docs say it needs `KeyboardProvider` above it.

  **Genesis components are styled under NativeWind v4.** New `presets/nativewind` (`genesisNativewindPreset`): the Tailwind v3 preset plus the theme's role colors (`bg-primary`, `border-input`, `text-foreground`, `text-destructive`…, as `hsl(var(--…))`) and their variables, light on `:root` and dark under `prefers-color-scheme: dark`, with the same values as `themes/genesis.css`. With `presets/tailwind` alone, none of those classes were generated and `--radius` was never declared, so inputs had black square borders and primary buttons had no fill. The CLI's scaffolder writes the new preset into an Expo app's Tailwind config.

- 697c18c: `GenesisNativeApp` mounts `NativeToastProvider` around the screens, so `useToast()` from genesis-ui-native works on every screen without the app mounting one (it threw before). Toasts sit at the top by default, where a tab bar can't cover them; `toast={{ position, disableAnimation }}` places them and `toast={null}` leaves the provider to the app. A top toast now sits below the safe area's top (the status bar and the Dynamic Island) when a `SafeAreaProvider` is above it. `FeedbackForm` takes `sentAlert={false}` to leave the confirmation to `onSent`; the starter shows a toast after a sent report.

  Features: native-app-shell, native-components, support-feedback

## 2.2.0

### Minor Changes

- 47b13ff: The Account block, native first. `@marktiderman/genesis-supabase/native` adds `signInWithApple(client, AppleAuthentication, { digest })` (availability check, name and email scopes, a SHA-256 hashed nonce, `signInWithIdToken`; closing Apple's sheet is `{ canceled: true }`, and the full name Apple shares on the first sign-in comes back to save) and `completeOAuthRedirect(client, url)` (exchanges a PKCE `code`, or returns the redirect's `error` as a typed `GenesisAuthError`). `@marktiderman/genesis-supabase` adds `deleteMyAccount(client)` and ships `migrations/0001_genesis_account_deletion.sql` (`public.delete_my_account()`, security definer, `search_path = ''`, executable by `authenticated` only) with a pgTAP test. `@marktiderman/genesis-ui-native` adds `appleProvider()` and `AppleSignInButton`, which draw Apple's own button on iOS and nothing elsewhere; `AuthScreen` skips `null` providers and `SocialAuthProvider` takes a `render` for a provider's own button.

  Features: account

### Patch Changes

- e649267: From review of the Account block.

  `completeOAuthRedirect` passes `sb_flow_id` to `exchangeCodeForSession` and returns `redirectType` (`"recovery"` after a password reset). A redirect error's `message` is now fixed copy chosen by its code; the redirect's own `error_description` is only on the new, untrusted `GenesisAuthError.providerMessage`. `redirectParams` reads keys such as `constructor`.

  `signInWithApple` returns Apple's `authorizationCode`, which a server needs in order to revoke the Apple tokens on deletion; the README documents that step under "Not covered yet". It refuses a digest that isn't lowercase hex (`bad_digest`), and keeps `fullName` on the error result.

  `delete_my_account()` now:
  - refuses an aal1 session when the person has a verified MFA factor (`42501`);
  - runs `private.genesis_before_account_delete(uuid)` first when an app defines it, and maps a refusal from it to `GA001`;
  - comes with `private.genesis_require_recent_sign_in(interval)`, which an app can call from that hook to require a recent sign-in (`GA002`).

  The migration header is corrected: Supabase documents that a person who owns Storage objects can't be deleted (`23503`), and the comment about blanket grants is fixed.

  `AppleSignInButton` ignores a second tap while a sign-in is open, reports disabled and busy on the button itself, and its `label` and `height` docs are corrected.

  Features: account

- a38a00f: Fixes found by building the native starter (`apps/genesis-rn-starter`, Expo SDK 58 / React Native 0.88) on the packages.

  - `@marktiderman/genesis-ui-native`: `AppleButtonModuleLike`'s button now types `style` as a `ViewStyle`, so the real `expo-apple-authentication` module can be passed to `appleProvider` and `AppleSignInButton` under strict TypeScript (with `unknown` it was refused). `ScreenContainer` compiles against React Native 0.88, which dropped `translucent` and `backgroundColor` from `StatusBar`'s props (Android is always edge to edge there); they are still passed for earlier versions. `NativeTextarea`'s `rows` is documented (the generated docs showed React Native's Android-only `rows` description for it).
  - `@marktiderman/genesis-design-system`: `./presets/*` and `./providers/native` gain a `default` export condition, so a CommonJS loader (NativeWind's Tailwind v3 config loader, Metro) resolves them; before, `tailwind.config` importing `presets/tailwind` failed with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
  - `@marktiderman/genesis-cli`: the doctor's `store-readiness` rule counts export compliance and the privacy manifest as set when the Expo config lists this package's own config plugin, which sets them (unless its `exportCompliance` / `privacyManifest` option is `false`, and the manifest only when a dependency needs one). Apps on `withGenesis()` no longer get those two warnings. In a dynamic config, only `withGenesis(` or the package's name outside an `import` / `require` counts as listing the plugin.
  - `@marktiderman/genesis-supabase`: the README had merge-conflict markers between the Account section and "Choices, and why"; both sections are kept.

  Features: native-starter

## 2.1.0

### Minor Changes

- 7ae53e5: From review: `AuthForm`'s return key on the email field moves focus to the password field (React Native doesn't do it by itself) and keeps the keyboard open, and both fields carry AutoFill hints (`textContentType`, `autoComplete`). `AuthScreen` keeps the form above the keyboard and, in development on iOS, warns when a third-party provider is offered without Sign in with Apple (App Store Review Guideline 4.8). `SettingsPage` takes its colors from theme roles: on iOS, inset rounded cells on the grouped background, like the Settings app. `ScreenContainer` takes a `style`. `NotificationsPage` no longer builds a new separator component on every render.
- ddac1fc: `AuthScreen`: a whole sign-in screen from props, assembling `AuthBranding`, `SocialAuthRow`, `AuthForm` and `ForgotPasswordLink` (shown for password sign-in when `onForgotPassword` is set), plus a footer. Each part (`branding`, `social`, `form`, `footer`) is a slot. `NotificationsPage` takes `slots` and `slotProps` for `sectionHeader`, `row` and `empty`; the `emptyState` prop still works. Defaults render as before.

  Features: native-components

- 2657c06: `SettingsPage` takes `slots` and `slotProps`, the same contract as web patterns (from `@marktiderman/genesis-core/slots`). Replace or drop (`null`) any of `sectionHeader`, `row`, `footnote` and `dangerousActions`; your component receives exactly the props the default would (`SettingsPageSlotMap`), and `slotProps` feeds a default part more props. The rendered output and test ids are unchanged.

  Features: native-components

- d7b0389: The native `GenesisThemeProvider` takes `syncNativeAppearance`: on the root provider it passes an in-app light or dark choice to `Appearance.setColorScheme`, so iOS system colors and native controls follow it, not only Genesis tokens; "system" and unmounting hand it back to the OS ("unspecified", or "auto" on React Native 0.87+). The react-native-keyboard-controller peer range starts at 1.11 (KeyboardAwareScrollView). `KeyboardScrollProvider` lets an app supply react-native-keyboard-controller's `KeyboardAwareScrollView` once; `AuthScreen` and `SettingsSubPage` use it, and fall back to `KeyboardAvoidingView` without it. `NotificationsPage` memoizes its date grouping. The genesis-supabase README explains the Keychain storage choice, the URL polyfill and where to call `refreshWhileActive`.

  Features: design-tokens, native-layouts, supabase-kit

- a154019: Theme roles, from review: off iOS, `destructive` is a text-safe red in both schemes (the dark token was a background red at about 2:1); dark-mode `surface` is raised above `groupedBackground` the way iOS grouped lists are (they were inverted); the default `tint` comes from the Genesis brand preset instead of a literal. `resolveThemeRoles({ androidDynamic })` and `useThemeRoles({ materialYou })` use Material You dynamic colors on Android 12+.

  Features: theme-roles

- bd07203: Theme roles: twelve colors named for what they are for (`background`, `groupedBackground`, `surface`, `label`, `secondaryLabel`, `tertiaryLabel`, `separator`, `fill`, `tint`, `destructive`, `success`, `warning`), resolved per platform. `resolveThemeRoles({ target, scheme, platformColor, tint })` in the design system gives the theme's CSS variables on web, iOS system colors through `PlatformColor` on iOS, and the Genesis token for the current scheme on Android, so Android dark mode follows the system. A brand sets `tint`. The design system has no React Native import; ui-native adds `useThemeRoles({ tint })`, which reads the platform and color scheme itself.

  Features: theme-roles

### Patch Changes

- e91765c: From review: `keychainStorage` queues reads with writes (a read could see the old generation disappear mid-read), lets every chunk write settle before reporting a failure (so a late write can't outlive the sweep), and removes chunks before the manifest. `refreshWhileActive`'s unsubscribe also stops auto-refresh. `wipeSessionOnReinstall` removes every indexed PKCE flow verifier and the index. `defineFeatures` skips schema-invalid entries in its relation checks instead of throwing, and `statusOn` treats `node` in `apps` as the `server` platform. `SettingsPage` rows are transparent so the theme-role cell color shows.

  Features: supabase-kit, feature-registry, native-components

## 2.0.3

### Patch Changes

- 1a9d899: Release-pipeline only, no code changes. This version is published by CI through npm Trusted Publishing, which now requires the `npm` GitHub environment (main only).

## 2.0.2

### Patch Changes

- 7cfc703: First publish from the new public repo. No functional changes — every package's current version already matches what's published from the predecessor repo, so this bump is required before this repo's release workflow can publish anything at all (npm rejects republishing an existing version).

## 2.0.1

### Patch Changes

- 88ad204: Fix Badge `success`/`warning`/`info` status text failing WCAG AA contrast. The variants rendered same-hue text on a tinted chip (e.g. `text-success` on `bg-success/15`), measuring ~1.9–3.1:1 against the 4.5:1 AA floor. Native now uses the AA-safe darker status token (`text-success-dark` etc. → ~6.3–7.4:1); web uses the matching 700-weight ramp (`text-emerald-700`/`text-amber-700`/`text-blue-700`, with `dark:` 300 stops for the darkened chip). Chip backgrounds and all other variants are unchanged.
- 38d08d3: Design-system self-consumption (dogfooding) cleanups.
  - **design-system:** the React Native theme (`nativeThemeLight` / `nativeThemeDark`) is now generated from the canonical DTCG themes (`tokens/dtcg/themes/{light,dark}.json`) via a Style-Dictionary target, instead of a hand-rolled palette hardcoded in `providers/native.ts`. Behavior-preserving — the resolved light/dark surface colors are byte-identical to the previous literals. The `brand-genesis` neutral ramp drift (stops `300` and `900`) is corrected to match the canonical DTCG source, so there is one palette.
  - **ui-native:** `Input`, `Textarea`, and the nav-bar search field now default `placeholderTextColor` to the design-system `nativeColors.neutral[400]` token instead of a hardcoded hex (input/textarea unchanged visually; the nav-bar moves off an off-palette gray onto the zinc scale).

- e37afdd: Declare `className` on `NativeTextProps`. `NativeText` already applies `className` internally, but its public type inherited the prop from react-native's `TextProps` via NativeWind's global augmentation, which does not resolve across the RN 0.85 / nativewind 4.2 / react-native-css-interop 0.2 type matrix — so consumers type-checking against the real react-native types saw `Property 'className' does not exist on NativeTextProps`. The prop is now declared explicitly, matching the implementation and every other ui-native primitive (Button, Tooltip, ChipGroup).
- Updated dependencies [38d08d3]
- Updated dependencies [1e56f68]
  - @marktiderman/genesis-design-system@1.1.0

## 2.0.0

### Major Changes

- e972635: Rename the npm scope from the old pre-public scope to `@marktiderman` across all Genesis packages: `genesis-*` → `@marktiderman/genesis-*`.

  The data-layer package additionally shortens its name to `@marktiderman/genesis-switchboard` (dropping the redundant `data-` prefix while keeping the `genesis-` family prefix consistent with the other packages).

  **Breaking change.** Consumers must update every import specifier and dependency entry (e.g. `genesis-ui` → `@marktiderman/genesis-ui`, and `genesis-data-switchboard` → `@marktiderman/genesis-switchboard`). Per npm best practice the previous pre-public-scope names will be `npm deprecate`d with a pointer to the new names once the `@marktiderman/*` packages are published. The legacy `genesis@2.0.0` umbrella package under the old scope is unaffected (separate lineage).

### Minor Changes

- 54a8afb: Add tokens-only layout primitives (`Stack`, `Inline`, `Box`, `Grid`) plus the `spaceScale` token and `spacingClass()` resolver. Promoted from the Acme incubator (PRD-46 WC-A4); primitives own all gap/padding/margin via the spacing token so spacing stays consistent and never hard-codes a px value.

### Patch Changes

- 41cd84d: Mark `react-native` as an optional peer dependency (`peerDependenciesMeta`), matching the other React Native peers (nativewind, gesture-handler, reanimated, …) that are already optional here. This makes the `@marktiderman/genesis` umbrella's promise true: a pure-web consumer that pulls `genesis-ui-native` transitively no longer gets an unmet `react-native` peer warning at install. Native apps are unaffected — they depend on `react-native` directly at their app root. A new web-install smoke test (`packages/genesis/scripts/smoke-web-install.mjs`) packs the umbrella + granular deps and asserts the web-only install is react-native-clean.
- Updated dependencies [e972635]
  - @marktiderman/genesis-core@1.0.0
  - @marktiderman/genesis-design-system@1.0.0

## 1.1.0

### Minor Changes

- a4d4872: feat(theme): unified `<GenesisThemeProvider>` + `useTheme()` API across web and native (PRD-07 A2b).

  `useTheme()` returns the same TypeScript shape on web + native:
  `{ brand, mode, resolvedMode, setMode, tokens }`. Build-time codegen via the
  `tailwindFromBrand` (web) / `themeFromBrand` (native) factories shipped in
  A4.0 (the cross-platform-factory spike) feeds the provider's runtime layer; consumers no
  longer maintain three parallel theme mechanisms.

  This PR ships the unified API ADDITIVELY behind the `GENESIS_THEME_V2` env
  flag. The legacy v1 native provider at
  `@marktiderman/genesis-design-system/providers/native` continues to work — it
  will be removed in the final commit of A2b once visual parity is confirmed
  on `apps/sample` + `apps/sample-native`, OR in a follow-up `G-PR-3b` PR if
  parity is deferred. See `docs/MIGRATION.md` `v0.2.x → v0.3.0`.

  Ships in v1.1.0.

### Patch Changes

- 0f73e78: fix: critical bug fixes for Accordion / Slider / Drawer / Combobox / Toast primitives + surface gaps from Acme migration.
  - `accordion`: replace NativeWind-incompatible `last:` Tailwind variant with an `isLast` prop, AND auto-detect the trailing item via `Children.toArray()` so consumers don't have to thread the prop manually. Manual `isLast` always wins over auto-detection.
  - `slider` / `range-slider`: wrap `PanResponder` in `useMemo` keyed on `value` / `width` / `min` / `max` / `step` / `onChange` so closures never read stale mount-time values; fix `snap()` math so non-zero `min` produces the correct discrete grid.
  - `drawer`: same `useMemo` pattern keyed on `side` / `drawerWidth` / `onOpenChange` so swipe-to-dismiss threshold + direction track the latest props.
  - `combobox`: wrap option list in `<ScrollView keyboardShouldPersistTaps="handled">` so long lists scroll; close the dropdown on input blur (with a 120ms delay so option-press still registers) so users can dismiss without selecting.
  - `toast`: hold the latest `onDismiss` in a ref so the auto-dismiss `setTimeout` doesn't re-arm on every parent render.
  - `exports`: add `./utils` subpath so consumers can `import { cn } from "@marktiderman/genesis-ui-native/utils"` without pulling the components barrel.
  - `types`: re-export `TextPreset` as a named type alongside `NativeText` / `NativeTextProps`.

- Updated dependencies [0f73e78]
- Updated dependencies [a4d4872]
  - @marktiderman/genesis-design-system@0.2.2

## 1.0.1

### Patch Changes

- Critical bug fixes for Accordion / Slider / Drawer / Combobox / Toast
  primitives, surface gaps surfaced by the Acme migration, and a new
  `./utils` subpath export, and a `TextPreset` named type re-export.
  No breaking API changes; the new `./utils` and `TextPreset` exports
  are additive, and all bug fixes are drop-in compatible with 1.0.0
  call sites.

  **Component fixes:**
  - `accordion`: replace NativeWind-incompatible `last:` Tailwind variant
    with an `isLast` prop, AND auto-detect the trailing item via
    `Children.toArray()` so consumers don't need to thread the prop
    manually. Manual `isLast` always wins over auto-detection.
  - `slider` / `range-slider`: wrap `PanResponder` in `useMemo` keyed on
    `value` / `width` / `min` / `max` / `step` / `onChange` so the
    gesture handler closures never read stale mount-time values; fix
    `snap()` math so non-zero `min` produces the correct discrete
    grid (`Math.round((clamped - min) / step) * step + min`).
  - `drawer`: same `useMemo` pattern keyed on
    `side` / `drawerWidth` / `onOpenChange` so swipe-to-dismiss
    threshold + direction track the latest props.
  - `combobox`: wrap option list in
    `<ScrollView keyboardShouldPersistTaps="handled">` so long lists
    scroll instead of clipping; close the dropdown on input blur (with
    a 120ms delay so option-press still registers) so users can dismiss
    without selecting.
  - `toast`: hold the latest `onDismiss` in a ref so the auto-dismiss
    `setTimeout` doesn't re-arm on every parent render — the timer now
    runs to completion based on the toast's `duration` alone.

  **Surface gaps (Acme migration follow-ups):**
  - Re-export `TextPreset` as a named type alongside `NativeText` /
    `NativeTextProps`. Defined as `NonNullable<NativeTextProps["preset"]>`
    so it stays single-source-of-truth on the cva variants.
  - Add `./utils` subpath export so consumers can
    `import { cn } from "@marktiderman/genesis-ui-native/utils"` without
    pulling the entire components barrel (and react-native) into
    util-only consumer trees (e.g. brand packages).

  **Install:**

  ```sh
  pnpm add @marktiderman/genesis-ui-native@1.0.1
  ```

## 1.0.0

### Major Changes

- 00b2743: First publish from the canonical `marktiderman/genesis` repo. Bumps the existing `@marktiderman/genesis-*` v0.1.0 packages (originally published 2026-04 from prior fork repos PRD-07 Phase A6 retires) to v0.1.1 with the canonical genesis-repo content. Consumers install with zero auth: `pnpm add @marktiderman/genesis-ui-native`. Each publish emits a Sigstore provenance attestation linking the tarball back to this commit + the workflow run via OIDC. Publishing infrastructure: Changesets + `changesets/action` + `.github/workflows/release.yml` using **OIDC Trusted Publishing** (no NPM_TOKEN secret; short-lived token issued at publish time via GitHub Actions identity).
- Updated dependencies [5020d70]
- Updated dependencies [210aa8f]
- Updated dependencies [00b2743]
  - @marktiderman/genesis-design-system@0.2.0
  - @marktiderman/genesis-core@0.1.1
