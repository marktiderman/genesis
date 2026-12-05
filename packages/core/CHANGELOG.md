# @marktiderman/genesis-core

## 2.26.0

### Minor Changes

- da50ac8: `actionsOfView` takes `run`, the screen's own executor for a view action (its `onAction`), used in place of the provider for a row and for each row of a bulk run. `viewActionId(view, name)` gives the id a view action's definition gets (`tasks.markPaid`).

## 2.25.0

### Minor Changes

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

## 2.24.0

### Minor Changes

- 95b7eca: Actions (ADR 0030, beta) after their review: fixes and tightened types for 2.23.0's actions API.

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

## 2.23.0

### Minor Changes

- 1ff2991: Actions (ADR 0030, stage a; beta). `@marktiderman/genesis-core/actions`:

  - `defineAction`: one definition for an operation a person runs, on nothing, one item or many (`target`), with its words, `available` (hidden, or disabled with a reason; a hint, never a security check), `confirm`, `run` (given the provider and the viewer), `outcome` for a bulk run, `invalidates`, `success`, `emits` and `undo`.
  - `defineEvent`: a committed fact an action `emits`, recorded by the database function in the write's transaction (the table lands with the `audit-log` feature).
  - `resourceActions(view)`: a resource's default `create`, `update` and `delete` as actions, guarded by the view's `can`, worded by its copy, run by the provider's writes; configured by verb (`false` leaves one out). `withActions(defaults, own)` lets an app's own action of the same id replace a default.
  - `actionsOfView(view)`: a view's named actions (and their bulk forms, reporting each row's outcome) as definitions.
  - `createActionRunner`: the one runner (availability, confirm, run once per action and target, outcome, invalidate, `onActionEvent` for analytics); `ActionRegistry` finds actions by id. `useAction(def)` (`@marktiderman/genesis-core/hooks`) runs one from a drawer, a wizard or a button.

  A provider's `WriteEvent` carries `action` when the write was `runAction`; the Supabase provider now sets it (it reported a plain update and dropped the name).

  genesis-ui's `ItemOutcome` (OutcomeList) is now genesis-core's type, re-exported unchanged.

## 2.22.0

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

## 2.21.0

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

## 2.20.0

### Minor Changes

- f934d70: A `ResourceView` over rows it was given (`rows`) no longer needs a data provider: nothing is read
  or run through one, so it renders without `GenesisProvider`. core adds `useOptionalDataProvider`
  and `requireDataProvider`, and `useResource`, `useInfiniteResource` and `useOne` take the provider
  only when they use it:
  - an enabled hook (one that reads) without a provider still throws as it renders, with the same
    error;
  - a disabled hook used only to write (`useResource(name, { enabled: false })`, then `create`,
    `update` or `remove`) renders without one, and its first write fails with that error instead.

  `useCapabilities` and live updates ask nothing without a provider. genesis-ui's list actions and
  export run through the provider only when there is one.

## 2.19.0

### Minor Changes

- 5d6b970: `NavigationNode.subNav` takes `"list"` and `"hub"` beside `"section"`, `"tabs"`, `"sidebar"` and `"off"`, and the union is exported as `NavigationSubNav`. Each node in a trail is drawn by its own setting (unset: its nearest ancestor's), so any depth can pick its variant.

## 2.18.0

### Minor Changes

- 45cfac6: Declared data access (docs/DATA-ACCESS.md). The Supabase provider takes per-resource `writes` (named database functions for create, update and delete, called with `p_values` / `p_id` / `p_expected_version` unless `args` names them), `actions` (named row actions, now served by `runAction`) and `table` (a declared opt-in to raw table access, with its `why`). `access: "declared"` makes the declarations binding: an undeclared read or write, or a resource missing from `resources`, is refused with a message that names what to declare; the default (`"open"`) refuses nothing and writes exactly as before. On a declared provider a table create or update asks for the row's `id` (and its version) only in its response and reads the record back the way the resource reads (an update over a `source` without `writeColumns` still reads the table's row first, with `table.read`, to learn its columns); a `writes` function that returns an id reads back the same way in either mode. `runAction` is served only when some resource declares an action, and `capabilities().actions` says which; `ResourceView` and `NativeResourceView` hide a view's actions for a resource whose provider runs none, and until the provider's capabilities arrive, and run an action (from a list row, a bulk selection or a record page) at the version the row was read at (`expectedVersion`), so a row changed since is a conflict where the provider checks it. A `{ fn, args }` write function on a versioned resource whose `args` takes no context is reported (it can't pass the expected version on). `accessRules` (`@marktiderman/genesis-core/testing`) turns one function's access rule into runner-neutral test cases, allowed and refused, and `expectAccessRulesCover` fails for each function the provider's options declare without a spec (pass it the specs the cases are registered from) (`declaredFunctions` lists them). The doctor adds `data/declared-access` (a provider left open, a table write in app code) and `data/access-rule-tests` (a Supabase provider with no `expectAccessRulesCover` test), and the generated agent guide states the pattern.

  Features: declared-data-access

## 2.17.0

### Minor Changes

- 34842f5: Features: appearance-preferences, data-provider, resource-view-links
  Fixes a consumer app reported:

  - `AppearancePreferencesProvider` copies a successful store read onto the device, holds a choice the person makes while the read is in flight and writes it merged onto the read (`previous` the read), leaves its last confirmed value alone when a read lands after a write, sends writes one at a time (a newer one replacing a waiting one), and passes the store's last answer as `write(values, { previous })` so a store can write conditionally. `onWriteError` (on the definition or the provider) hears a failed write.
  - A Supabase function source's `args` gets the list's filters, which carry the viewer's scope (`args({ filters, take })`); `take(field)` reads an equality filter and keeps it out of the query (`SourceArgsContext`).
  - A `ViewerScope` nested inside one for the same viewer, over the same `QueryClient`, keeps the query cache when it mounts (another client between them is emptied); `persistedViewer` also names a viewer whose session filled the cache before the scope mounted (a router's loaders).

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

- b3001d4: Features: data-provider, resource-view-sheet, support-helpdesk, client-layer
  Follow-ups to the lists release's review.

  - **Core.** `SourceArgsContext.takeIn(field)` takes an `in` (or `eq`) filter's values out of the query, for a function that filters by a list. A `pages` source's count asks the function for `page_limit: 0`, which it answers with one row carrying the count.
  - **Support.** Migration 0018's `support_agent_queue` is now `support_agent_queue(tenant, inbox_view, statuses, page_limit, page_offset)`: `statuses` applies before paging, and `page_limit` 0 returns the count alone, with no message preview built. It drops the overload an earlier draft of 0018 left, `(uuid, text, integer, integer)`. `supportQueueSource()` passes the list's status filter, so the Open segment's page and every segment's count stay paged. A text search or a sort other than newest activity still reads every ticket in the segment, by design (about 130 to 210 ms a page at 5,000 tickets).
  - **Web.** A sheet save queued behind another is checked against the row as that save left it, so a row the first save locked refuses the second.
  - **CLI.** `boundAsParameter` doesn't bind a name only read in a computed destructuring key (`{ [String(contract)]: other }`).

- 34842f5: Features: view-filters, view-actions, saved-views, view-export, list-emphasis, resource-view-shaping, view-inbox
  Lists v-next (ADR 0017): a view declares what its lists do, and `ResourceView` draws it.

  - **Segments and filters.** `defineView`'s `segments` (named tabs with a `where` or a function of the viewer, and `count: true` for a count from the provider) and `filters` (choices, a range or contains, from the field). They go to the server, count toward Clear filters, and, once the app registers its router adapter (`ResourceViewDefaultsProvider urlState`), live in the URL (`seg`, `f.<field>`); only declared filters are read back. Core: `view.filters()`, `segments()`, `segmentFilters()`, `filterParams()`, `readListUrl`, `listUrlParams`, `whereParams`, `isFilterSet`.
  - **Row and bulk actions.** With `rowActions` (screen or provider), each table row gets a More menu and the same on right-click: edit, the view's actions, delete, refusals shown with their reasons (`refusals: "hide"` leaves them out). An action with `bulk` (`true`, or `{ label, confirm, run, matching }`) joins the bulk bar, runs per allowed row (or once through `run`) and names the rows it skipped. Shift-click selects a range; "Select all matching" reaches every row for a `run` that takes the list's filters.
  - **Saved views.** A `SavedViewStore` (`list`, `save`, `remove`, personal or team, with `readCurrent`/`writeCurrent`) on `ResourceViewDefaultsProvider savedViews`; `createLocalSavedViewStore()` is the device store, and `applicableListState` applies an older saved state as far as it fits.
  - **The type switcher.** A view's `types` (default table, list, grid and each type it has a block for) gives a page list one switcher across table, list, grid, board, calendar, gallery and registered types (`ViewTypeSwitcher`), with the person's choice kept in the store. Segments and filters carry across types.
  - **Grouping and totals** on the web: `groupBy` draws group headers with counts, totals and a toggle in the table, grid and list; `totals` (`sum`, `avg`, `min`, `max`, `count`) per group and in a footer (`groupTotals`).
  - **Tone, emphasis and column hints.** `rowTone(row)`, `fields.<f>.emphasis` (`title`, `secondary`, `muted`), and `sortable: false`, `hideBelow` and `width`.
  - **Export.** `export` (true or `{ columns, filename, maxRows, raw }`) offers Export CSV through `exportCsv`, which now takes a `format` for headers and values.
  - **Rows a screen holds.** `ResourceView rows` draws them with nothing fetched.
  - ResourcePage gains `rowMenu`, `onExport`, `heldFilters`, `viewMode`/`onViewModeChange`, and a second argument to `bulkActions[].onAction` (the rows, `allMatching` and the list's query); `bulkActions[].reason` and `.matching`. DataTable gains `rowTone`, `rowClassName`, `groups`, `footer`, `rowContextMenu` and a column's `emphasis`; DataGrid `groupOf` and `groupSummary`; DataBulkBar `matchingTotal`, `allMatching`, `onSelectAllMatching` and an action's `reason`; DataFilters `leading`, `extra` and `extraActive`. New parts: `table-group`, `table-footer`, `grid-group`, `view-segments`, `view-type-switcher`, `view-list-bar`.

## 2.16.1

### Patch Changes

- cd2d239: The catalog names the look-and-feel pieces, so `genesis agents` writes them into an app's guide (and `genesis catalog` lists them): custom views, view types of your own, record pages (open modes and the document template), widgets, the shell's navigation style and frame, DocumentPage, appearance preferences, and an organization's brand.

  The TimePicker row names its `timeZone` prop and points at the README's TimePicker section, beside the rule for a time of day in a form; the calendar, board and gallery rows write `<ResourceView mode="…">` as code, so a rendered guide keeps it.

- e7c1f1a: The `@hookform/resolvers` peer now accepts v7 (core and ui-native: `^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0 || ^7.0.0`; studio: `^5.1.0 || ^6.0.0 || ^7.0.0`), and `genesis studio init` installs `>=5.1.0 <8`, so an app already on 7 isn't asked to go back to 6. v7 changes two resolvers: the TypeBox resolver moves to `typebox` 1.x (the legacy `@sinclair/typebox` is no longer supported), and the `fluentvalidation-ts` resolver changes how it reports errors on array items. Genesis uses only the zod resolver, which ships byte-identical in 6.0.2 and 7.0.1, so Genesis's forms are unaffected, and the packages' tests now run on 7.0. `genesis init --template native` starts apps on `@hookform/resolvers` ^7.

## 2.16.0

### Minor Changes

- a6b65a9: Features: ui-twins
  `@marktiderman/genesis-core/headless`: the behaviour genesis-ui's controls and their genesis-ui-native twins share, written once with no React and no DOM. `clampNumber`, `snapToStep`, `stepNumber`, `canStepNumber`, `parseNumberInput` ("1,5" reads as 1.5 and "1,234" as 1234; pass `locale` to read a locale's own marks, as strictly: a group mark only between whole groups, one decimal mark; runs of spaces or apostrophes, ’ included, are a group mark checked the same way), `readNumberDraft` (whether a number being typed is ready to pass on), `commitNumberDraft` (what's typed, rounded to the precision and clamped) and `clampRange`; `matchesQuery` and `filterOptions` (every word typed, ignoring case and Latin accents); `moveItem`, `dropIndex` and `movedAnnouncement`; `parseTimeOfDay` ("2:30 pm", "14:30", "1430"), `formatTimeOfDay`, `timeToValue`, `timeOfDate`, `withTimeOfDay` and `timeSlots`; `chartSeriesColor`, `chartTokenOf`, `defaultChartToken`, `chartDomain` (a stack's positive and negative values apart), `chartPosition` and `chartSummary` (what a screen reader hears for a chart); `OTP_PATTERN_DIGITS`, `stripOtpSeparators`, `sanitizeOtp` (the pattern tested against the whole code, as input-otp does), `otpSlots` and `otpComplete`; `fieldArrayLimits`, `fieldArrayAddLabel`, `wizardStepFields`, `wizardProgressLabel`, `formatFileSize`, `fileProblem` and `fieldAccept`; `formatTrend`, `STATUS_BADGE_TONES`, `statusBadgeLabel`, `stepState`, `NOTIFICATION_DAY_BUCKETS`, `notificationDayBucket`, `groupNotificationsByDay` (Upcoming, Today, Yesterday and Earlier, counted on a given `now` and `timeZone`) and `customViewStatus`; `carouselIndex` and `carouselOffset`; and a month grid's days (`monthWeeks`, `dayOfDate`, `dateOfDay`, `dayInRange`, `pickRangeDay`, `weekdayDays`; weeks start on Monday by default, as genesis-core's dates do).

  A repeating group's field takes `arrayItemLabel`, its one item's name for the add button ("Add Person").

  `@marktiderman/genesis-core/workspaces` adds `WORKSPACE_SWITCHER_SEARCH_THRESHOLD`, `DEFAULT_WORKSPACE_KIND_LABELS`, `hasWorkspaceBadge` and `workspaceBadgeLabel` (genesis-ui's WorkspaceSwitcher re-exports the first two, unchanged), and `filterWorkspaces` matches through `matchesQuery`, with the same results.

  `@marktiderman/genesis-design-system/tokens` exports `nativeThemeLight` and `nativeThemeDark`, each scheme's colours as hex, for what a class can't reach on a phone (a chart's SVG strokes).

## 2.15.0

### Minor Changes

- 234414b: Layouts (ADR 0022): an app's navigation style, frame, density and a document page template, plus zones in Genesis navigation (ADR 0003). Every default renders as before.

  - genesis-ui: `AppShellOptions.navigation` (`"sidebar"` default, `"rail"`, `"top-tabs"`, `"bottom-bar"`, `"page-tree"`) over the same navigation tree, `AppShellOptions.frame` (`"flush"` default, `"inset"`), and `density` gains `"spacious"` (types `AppShellNavigation`, `AppShellFrame`, `AppShellDensity`). New page template `DocumentPage` (cover, icon, title, reading column) at `/layout` and `/document-page`. New parts: `shell-frame`, `shell-top-tabs`, `shell-page-tree`, `tab-bar`, `tab-bar-item`, `sub-nav`, `sub-nav-item`, `page-header`, `page-header-title` and the document page's; the `shell` part carries `data-navigation`, `data-frame` and `data-zone`. `AppThemeLayout` gains `navigation` and `frame` (and `spacious`), passed by `appShellOptionsFromTheme`; the starter themes name a navigation style and a frame. `resolveNavigationZones` and the zone types are re-exported.
  - genesis-design-system: one density vocabulary, `DENSITY_LEVELS` (`compact`, `comfortable`, `spacious`), `DensityLevel` and `resolveDensity`; sites' design systems accept `comfortable` and `spacious` as aliases of `normal` and `generous`. Component tokens `--shell-frame-gap`, `--shell-frame-radius`, `--shell-frame-border-width` and `--shell-frame-shadow` (read only by the inset frame).
  - genesis-core: `NavigationNode.zone`, `ResolvedNavigation.zone`, `NavigationZone` and `resolveNavigationZones(tree, pathname, { zones, rollUp })`.
  - genesis-features: `BlockNavItem.zone`.

  Features: shell-navigation-styles, navigation-zones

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

- 1e435fb: Widgets (ADR 0023), app brand logos and names, and who sets the look (ADR 0024).

  - **Totals over a list.** `DataProvider` gains an optional `aggregate(resource, { metrics, filters, search })`: `count`, and `sum`, `avg`, `min` and `max` of a field, over the rows `getList` would return. The mock provider serves it; the Supabase provider counts in the database and totals the rest with PostgREST's aggregate functions when `aggregateFunctions: true`, else from the rows. `resolveAggregate` works for any provider (a count from `getList`'s total, other metrics from its rows, refusing past `maxRows`), `toAggregateValues` totals rows in hand, and `useAggregate` (genesis-core/hooks) reads them cached under the resource's key, `live` on request.
  - **Widgets.** `defineWidget` (genesis-core/resource-view): a tile fed by a view, of kind `number`, `progress`, `streak`, `list` or `chart`, with a preset, a filter, a label, a format and an optional `can`. `resolveWidgetRequest`, `resolveWidgetAccess`, `resolveStreak`, `resolveChartSeries`, `resolveProgress` and `toWidgetText` are the pure halves both platforms compute. genesis-ui/data adds `<Widget>` (loading, error with retry and empty states, live by default, hidden over a field the viewer can't read), `WidgetGrid` for a dashboard's body, and `WidgetTile`, the one tile under `StatCard`, `HeadlineNumbers` and `SummaryCard`, which keep their APIs and markup. A `DashboardPage`'s `stats` take `<Widget>`s as they are.
  - **Parts.** `THEME_PARTS` gains `widget` (with `data-kind`, `data-state`), `widget-label`, `widget-value`, `widget-detail`, `widget-body`, `widget-grid`, `stat-card`, `headline-numbers`, `headline-number` and `summary-card`.
  - **App brands.** `AppBrandInput` gains `appName`, `logo` and `mark` (`AppBrandImage`: `src`, `alt`, `darkSrc`), checked. genesis-ui/themes adds `appShellBrandProps(brand)`, AppShell's `appName` and `logo` from a brand.
  - **Appearance and density are the person's.** genesis-core adds `defineAppearancePreferences` (a store the app backs with its own table, the device as the fallback, and the app's lock), `AppearancePreferencesProvider`, `useAppearancePreferences` and `resolveAppearancePreferences`, in the order app lock > person > organization default > theme default > Genesis default. genesis-ui/themes adds `AppearanceProvider`, `GenesisThemeProvider` fed from those preferences; `AppShell` takes its density and its theme toggle from them when they're there, and works as before when they aren't. `GenesisThemeProvider` gains `onModeSelect`, and design-system exports `Appearance` and `ResolvedAppearance` as the glossary's names for `ThemeMode` and `ResolvedThemeMode`.
  - **Organization brands.** `WorkspaceTheme` gains `brand` (an app brand id) and `defaults` (the organization's appearance and density); `resolveWorkspaceBrand` and `resolveWorkspaceAppearance` (genesis-core/workspaces) read them.

## 2.14.0

### Minor Changes

- 273e1fa: `NativeImage` takes a `cacheKey`: with expo-image it caches the picture under that key instead of its URL (`source={{ uri, cacheKey }}`), so a signed URL that rotates (a new expiry or signature for the same file) still hits the memory and disk cache instead of downloading the picture again. `recyclingKey` now defaults to `cacheKey`, then `src`, so a rotated URL for the same picture doesn't reset the view. React Native's `Image` fallback ignores it, as it does `placeholder` and `priority`. `GalleryItem` gains an optional `cacheKey`, which `NativeGalleryGrid` and `NativeLightbox` pass to their images; the web grid ignores it. `GenesisImageProps.source` accepts `{ uri, cacheKey }`.

## 2.13.0

### Minor Changes

- b53d341: genesis-chat's web `ChatThread` and `ChatInbox` now sit on genesis-ui's `ThreadPage` and `InboxPage`, with chat's rows and composer in their slots. Their props are unchanged.

  - `ThreadMessage` takes an optional `jumpId`: the id `jumpTo` names a message by, when that isn't its `id`. Both `ThreadPage`s honour it, and web `ThreadList` takes `jumpId`, as `NativeThreadList` already does.
  - Web `InboxPage`: Home and End go to the first and last rows. Web `ThreadList` no longer chains its scroll to the page around it.
  - What a chat reader sees change on the web: the pill says "Jump to latest" whenever they've scrolled up, instead of "New messages" only when one arrived. A message of yours from another device no longer pulls them to the bottom; what they send here still does. A jump that can't load says the load failed, not that the message is gone. Inbox rows have dividers, and are one tab stop that moves with the arrow keys, instead of one stop each. `ChatInbox` shows cached rows when a refresh fails, instead of the error. A screen reader hears "Loading" while a thread's first page loads, instead of "Loading messages".
  - Test ids: `genesis-chat-scroller` is `genesis-chat-thread-page-messages`, `genesis-chat-announcer` is `genesis-chat-thread-page-messages-announcer`, `genesis-chat-new-pill` is `genesis-chat-thread-page-jump-latest`, and `genesis-chat-thread-loading` is `genesis-chat-thread-page-messages-loading`.

  Chat now needs genesis-core 2.13.0 and genesis-ui 2.32.0.

- 80e6b92: New `splitTabBarItems` and `TAB_BAR_MAX` (`@marktiderman/genesis-core/navigation`): the one phone bottom tab bar split (up to five slots; past that, four and "More"), shared by genesis-ui's `TabBar`, AppShell's phone bottom nav and genesis-ui-native's `NativeTabBar`.
- 3d601c8: What building a support inbox on the layouts asked for. Nothing changes for an app that doesn't use these.

  - `InboxLayout`: below `lg`, a button over the list opens `views` in a sheet (`activeViewLabel` names the chosen one). `thread` can be a function that gets `{ contextToggle }` to place the Details toggle in its own header, and then no row is spent on it from `md` up. A `thread` element keeps the row as before.
  - `ThreadAttachment` takes `kind` (`image`, the default, or `file`) and `name`. A file shows its name and opens `uri`: on the web, http(s) with its host beside the name, or a `blob:` as a download; on the phone, http(s), and a local file only on your own message.
  - `ThreadPage`, web and native: `error`, `errorTitle`, `errorBody`, `onRetry` and `retryLabel`. The `empty` slot gets `actionLabel` and `onAction`.
  - `ThreadComposer` carries `modesLabel`, and `NativeComposerBar` takes it too, as `ComposerBar` does.
  - The web layouts' docs and genesis-ui's README say what Tailwind needs to see the package's classes.

- f342c0d: `NativeSwipeRow`: a row's actions behind a swipe, on the app's `GenesisModules.swipeable` (`ReanimatedSwipeable`); without the module, just the row. `InboxSwipeAction` takes `side` (`leading` or `trailing`, the default). `InboxPage`'s `swipeable` slot defaults to it.

  `NativeContextMenu`: what a long press opens, a sheet of actions with Cancel. An action runs once, after the sheet has gone. `InboxPage` (one menu for the page, `<testID>-menu`) and `NativeComposerBar`'s `sendActions` open it instead of the system alert. `NativeSheet` takes `onDismissed`. `NativeResourceView` still uses `showInboxActions`.

- 3a5703c: A sort can say where empty values go: `nulls: "first" | "last"` on `SortParam`, a view's `orderBy`, a link's `orderBy` and each of `slotProps.filters.sortOptions`. The Supabase provider passes it to both offset and cursor paging, and a cursor made for another placement is refused. Unset, nothing changes.

  `useResource`'s `update` now fails when the provider returns no row (`DataWriteError` with outcome `forbidden`), in every mutation mode, before the write counts as committed. The Supabase provider already threw; this reaches a custom provider that returned `{ data: null }`. ResourceView's board no longer checks this itself.

  A failed board move is no longer logged to the console as well as shown on the board, and a conflict the board's sheet shows no longer reaches the screen's `resourceOptions.onError`.

  `usePersistedUiState`'s follow-ups: `createLocalStorageAdapter` warns once per key and operation rather than on every render, DataTable's column move writes to the current key when `columnOrderKey` changes, and AppShell's Reset clears its stored options.

- 29554ef: Jumping to a row in a thread, settled.

  - `useThreadJump` returns `cancel()`, which drops a jump the reader has taken over from.
  - `NativeThreadList`: the reader's touch wins. A drag during a jump cancels the tries still queued (also the second try at the newest row) and a jump still loading, so nothing snaps back.
  - `ThreadList` (web): a wheel, a touch, the scroll keys or the scrollbar drop a jump still loading. A row landing no longer takes focus from a field the reader is typing in. A jump that fails leaves the reader where they are; `NativeThreadList` still goes back to the newest, because FlatList may not have been placed yet.
  - `ThreadPage` (web): with `onJumpFailed`, the app says what happened, as on native. Without it, a screen reader hears `labels.messageGone`.
  - `NativeThreadList` and `ThreadList`: following new rows comes back on after a jump that moved nothing (a short thread).
  - A row is gone when, once `onLoadUntil` has settled or failed, no row answers to its id. What's drawn counts, not what a cache holds: a jump to a message another view has cached, but this thread doesn't draw, loads and then says it's gone. A deleted message's tombstone is a row, so it's found.
  - genesis-chat, web and native: a load that failed says so, and no longer also says the message is gone. A jump whose first page failed waits: it says the read failed and goes ahead when the rows come.
  - For the record, from the release that added `jumpId`: `<testID>-earlier-loading` on chat's list became `<testID>-list-earlier-loading`.

### Patch Changes

- 65b3063: `readReceiptFor` skips internal notes: the other side never sees one, so it can't have read it.

## 2.12.0

### Minor Changes

- 753891c: `usePersistedUiState(key, initial, { parse, serialize })` (`@marktiderman/genesis-core/hooks`) keeps a piece of UI state in the app's storage adapter: SSR-safe with no hydration flash, in step across every hook on the key and across tabs, never writing the default, and keeping a value storage refused while mounted. A `null` key is plain state. genesis-ui's AppShell (collapsed sidebar, options), PageHeader (options), DataTable (column visibility, order, widths), InboxLayout (context panel), `useSavedViews` and `useViewPreference` now use it, each under its existing storage key, so saved choices carry over; they also follow the storage adapter `GenesisProvider` is given instead of reading localStorage directly.

## 2.11.0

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

- 00ac05c: The justified gallery layout has one home: `@marktiderman/genesis-core/gallery` exports `GalleryItem`, `GALLERY_DEFAULTS`, `GalleryTileAspect`, `justifyRows`, `galleryItemRatio`, `DEFAULT_GALLERY_RATIO` and the `JustifiedRow`/`JustifiedTile` types. genesis-ui and genesis-ui-native re-export them under the same names, so existing imports keep working, and the native copy (with the test that kept it in step) is gone.
- 00ac05c: Lists and records open at once from the device, then refresh. Features: data-offline.

  - **genesis-core, new `/offline` entry:** the `LocalCache` contract with `memoryLocalCache` and `indexedDbLocalCache` (the web, plain IndexedDB), and `persistOffline({ cache, resources, buster, maxAge? })`.
    - It keeps the listed resources' reads, each record stored once.
    - It saves only reads a fetch returned, never an optimistic change.
    - It restores them into the QueryClient marked with when they were fetched, so screens refetch, and never over a newer read.
    - Buckets are keyed to the person and workspace with `cacheScope(userId, workspace)`. A device is one person's: restoring someone deletes everyone else's reads, and a start with nobody signed in deletes them all.
    - A newer read replaces a stored row, a record that comes back empty is deleted, and each start deletes expired reads and the rows nothing refers to.
  - **genesis-core, `GenesisProvider`:** new `persist` and `persistScope` props (`undefined` while the session loads, `null` once nobody is signed in). Saved reads are restored before the first render, which waits at most 400 ms, and new reads are saved as they arrive. A `ViewerScope` inside keeps them for the restored person.
  - **genesis-native, new `/offline` entry:** `sqliteLocalCache({ db })` on expo-sqlite, plus `persistOffline` and `cacheScope`, for `GenesisNativeApp`'s `persist`. Its genesis-core floor is 2.12.
  - **Deprecated:** `persistQueries` and `createQueryPersistence` (`/persist`). Use `persistOffline` with `sqliteLocalCache` (docs/MIGRATION.md). They're removed in the next major.
  - **TanStack Query:** the workspace resolves one `@tanstack/query-core`, and `check:single-query-core` (in `lint:genesis`) keeps it that way.

- 992b788: Board mode for lists: `<ResourceView view={tasksView} mode="board" />` shows a view's rows as cards in a column per value of one field, and moving a card writes that field.

  - **genesis-core:** a view's `board` block (`ViewBoard`): `field` (an enum or a yes/no field), `columns` (which values, in order; default the field's choices, then "No value" when it can be empty), `cardFields` and `limits` (work-in-progress limits by value). `defineView` checks every name and value; `boardProblems` and `boardChoices` check a screen's overrides the same way. `view.column(name)` resolves one field as a column preset would, for a card's fields.
  - **genesis-ui:** `mode="board"` on ResourceView, drawn by the new `ResourceBoard` (`board={…}` overrides the view's block and adds `onSelect`, `renderCard`, `onMoveError`, `perPage`). Each column is one paged `getList` under core's list keys, inside the viewer's scope and the screen's filters. A move is the resource's own `update(id, { [field]: value })`, so the provider's write rules apply and a versioned resource's check refuses a stale move; a refused move leaves the card where it was and says why. `useBoardColumns` is the loader on its own, for boards over rows that aren't one view's. `KanbanColumn.limit` shows a column's count against its limit ("4 / 3") and says when it's over. The `lists-use-resource-view` doctor rule also accepts a KanbanBoard fed by `useBoardColumns`, and `genesis catalog` points a board at `mode="board"`.
  - **genesis-studio:** the board loads through `useBoardColumns`, the same loader ResourceView's board uses. No change in what it shows.

  Features: resource-view-board

- 00ac05c: Gallery mode for lists. A view's `gallery` block (`defineView`: `image`, `width`, `height`, `caption`, `alt`, `rowHeight`) makes `mode="grid"` a photo per row in justified rows, in place of cards: ResourceView draws it with GalleryGrid, NativeResourceView with NativeGalleryGrid, and both pack the rows with genesis-core's `justifyRows`. A screen's `gallery` prop overrides the block or adds one. Pressing a photo opens the row as a card does; paging, search, the peek and the table and list views are unchanged, and a screen's own `slots.grid` still wins. `view.galleryItem(row)` gives the row as a `GalleryItem` (an empty `src` when it has no image, drawn as a placeholder), and `galleryProblems` checks a block. A ResourcePage grid slot can opt in to its open handler with a static `opensItems = true`, as the gallery does; other grid slots get exactly what they did before.
- 00ac05c: `useResource`'s `update(id, data, { expectedVersion })` (`UpdateOptions`) checks a write against the version given instead of the cached row's: "keep mine" after a conflict, at `WriteConflict.currentVersion`. It goes through the resource's write path like any update, so its committed version is what the next change of the row is checked against.

  ResourceView's board sends "Keep my version" this way. Before, it called the provider directly, and a move made right after it came back as a false conflict against the save it had just made. A "keep mine" save that changed no row now shows as a refusal in the sheet. The board's edge fades work right to left, and a board on another surface sets `--board-edge` to match it.

  Features: resource-view-board, data-offline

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

### Patch Changes

- 00ac05c: `useResource` no longer logs a conflict as a failed mutation (the caller shows it). A form that stays open after a save checks its next save against the version that save left, instead of reporting its own save as someone else's change. A conflict that comes back after `ResourceForm` closed (a route change during the undo delay) is toasted, since no sheet is left to show it.
- 00ac05c: `view.galleryItem`'s docs say a row without an image (an empty `src`) is left out of a Lightbox's items: the grid draws it as a placeholder, a viewer has nothing to show.

## 2.10.0

### Minor Changes

- 6c76b5e: ResourceView gaps a consumer app found while adopting it. Every new behaviour is opt-in.

  - **ResourceForm from a view.** `<ResourceForm view={tasksView} …>` opens the form ResourceView would, with no list around it: the same fields (one builder, `useViewFormFields`, now exported from `/data`), links as pickers, the viewer's scope and a single-value `filter` filled hidden on create, and the view's noun and `copy.form` words. `filter`, `defaults` and `scoped` work as on ResourceView; `fields`, `title`, `submitLabel`, `description` and `noun` still win. `resource` is optional when a view is given. A view's fields are the whole form even when empty (core's `useResourceForm` takes `inferFields: false` for that), and a value the `filter` fixes is never replaced from the URL (`ResourceFormFieldDef.fromUrl: false`, which ResourceView's own form now sets too).
  - **Calendar mode.** A view's `calendar` block takes `durationField` and `durationUnit` (`minutes`, `hours`, `days`): a row with no end runs from its start for its duration. `phoneLayout` (`"agenda"`, say) is the layout below 768px until the person picks one; unset, phones are unchanged. The screen's `calendar` takes `classNameOf(row)` and `statusOf(row)`, so a cancelled event can be struck through, with words read out and printed, rather than dropped; `EventCalendar`'s `CalendarEvent` takes `className` and `status`. `defineView` checks the new keys.
  - **Calendar subtitle (fix).** Calendar mode now shows the screen's `subtitle`, else the view's `copy.subtitle`, under its title, as the list does; it used to drop it.
  - **A link picker's order.** `fields.<link>.link.orderBy` is `"view"` (the linked view's `orderBy`, a `position` say) or `{ field, direction }`. Unset, a picker sorts by name as before. `relation.orderBy` on a hand-written relation field and `useLinkOptions`' target `orderBy` do the same; web's RelationField and native's link picker both send it.

## 2.9.0

### Minor Changes

- 7e0d4bb: `EventOccurrence` in `@marktiderman/genesis-core/dates`: the one shape a dated event occurrence has across calendar readers, writers and screens (title, location, `allDay`, `start` and `end` as a day or an instant with an exclusive end, `timeZone`, `recurring`, `visibility`, `status`). Type only, additive.

## 2.8.0

### Minor Changes

- 8946a6f: `NativeRecordView` settings send only the fields the person edited, as the web `RecordView` does. The other fields follow the live row, so a stale draft can't overwrite someone else's change, and an edit back to the stored value isn't a change. Both compare through genesis-core's new `sameFormValue` (2 and "2", and null, undefined and "", are the same).
- eb9cbc4: Forms: custom words, an empty-state create button, and keyboard focus that lands somewhere useful.

  New, and changing nothing unless used:

  - `ResourceForm` takes `submitLabel` (the submit button's words, over "Create" / "Save") and `description` (read out with the title, over the catalogue's `form.createDescription` / `form.editDescription`).
  - `ResourcePage` `formTitles` also takes `createSubmit`, `editSubmit`, `createDescription` and `editDescription`, and a view's `copy.form` takes the same four (genesis-core `ViewCopy`); `ResourceView` merges the screen's over the view's, per entry, as it does the titles.
  - `ResourcePage` `emptyCreate` (opt-in): an empty list that nothing filters shows its create button in the empty state instead of the header, and leaves out the search and sort row. Any search, status or filter, or `emptyFiltered` (the screen narrows the list itself, say with a tab), keeps the button in the header and the filter row. An `emptyState` action still wins.
  - `ResourcePage` `createdToast` (opt-in): after the built-in form creates a row, a "Created {name}" toast with an Open action that opens it as a row click would, with focus moved to Open; Tab, Escape or the toast closing returns focus to New. Needs a mounted `<Toaster />`. New catalogue words: `form.created`, `form.createdUnnamed`.

  Fixes, on by default:

  - Closing a `ResourceForm` dialog or sheet (Cancel, Escape or a save) hands focus back to what had it when the form opened, usually the host's New or Edit button. It fell to the page body before, because the form opens from the host's own button rather than a Radix trigger, so a keyboard user started again from the top of the page.
  - A `ResourceForm` dialog or sheet resets to its defaults before its fields mount (a page form is drawn with its fields at once, on the server too). The form stays mounted while closed and, with `shouldUnregister`, its values start empty, so with some react-hook-form versions a field registering corrected the dirty state during render and React logged "Cannot update a component while rendering a different component". The reset runs in a layout effect, before paint, and nothing typed is lost (no field is registered yet).

- ebf31da: Record and display additions, all opt-in except the fixes marked below.

  - `RecordView` takes `sectionIcons` (an icon per section id for the shell's tab row and the phone's bottom bar) and `settingsLocked(sectionId, row)` (a screen's own reason to make a settings section read-only; it only narrows the view's update guard).
  - `ResourceHeader` takes `chips` (more chips after the status) and `subtitle` (a muted line under the title).
  - Relative times have one wording, `relativeTime` (exported from `@marktiderman/genesis-ui/utils` and `/data`): "just now", "3 min ago", "2 hours ago", "yesterday", "in 5 min", then the date past a week, with days counted on the viewer's calendar, and a `style: "compact"` for dense lists ("now", "5m", the clock time, "Yesterday", the weekday, "12 Mar"). Its words are the catalogue's `time` group, and hours, days and dates are formatted in `time.locale`, so a translation gets its own language. Opt in with `relativeDatetimeRenderer` (and the `RelativeTime` component, which reads the messages in effect and shares one clock across the page) under `DisplayRenderersProvider` (`renderers={{ datetime: relativeDatetimeRenderer }}`), `formatRelativeTime(date, { style: "short", words })` or `DateCell({ relative: "short", words })`. The defaults keep date-fns' wording; switching the default is planned for 3.0. New messages: `time.locale`, `time.justNow`, `time.minutesAgo`, `time.inMinutes`, `time.now`, `time.minutesShort`, `time.yesterday`.
  - `UserAvatar` takes `distinct`: a stable chart-colour wash per name behind foreground text (14:1 or better in light and dark), and two letters for a one-word name ("Pr", "Po") so names that share an initial differ. The letters come from genesis-core's `initialsOf`, which takes `{ distinct: true }` for the same.

  Fixes, which change what existing screens show:

  - `RecordView` now passes every summary chip after the first, and the summary's `subtitle`, to its header. It used to drop them.
  - `RecordView` settings send only the fields the person edited. The other fields follow the live row, so a stale draft can't overwrite someone else's change, and an edit back to the stored value (2 and "2", null and "") isn't a change.
  - A settings field with options that can be empty, and that the view doesn't require, gets a "None" choice that sets it back to empty (the catalogue's `link.none`, the same words and value as the link picker's). Before, a value once chosen couldn't be cleared.
  - `Textarea` wraps a long unbroken run (`overflow-wrap: anywhere`). Before, a long URL or a pasted token set the textarea's minimum width, which pushed a dialog wider than the screen.

### Patch Changes

- a25a997: ResourceView's calendar mode now honours the list's options. `resourceOptions.enabled` holds the requests while a screen waits on its scope. `resourceOptions.select` is sent with both requests, so joined columns show. `live` subscribes and refetches as a list does. The list and the calendar build their filters and peek from one place, so they can't drift. In development, a `select` that leaves out the calendar's own fields warns. "+N more" no longer disappears once opened: it becomes "Show fewer". Focus stays put when it opens (it moves to the first revealed event, or stays on the toggle) and when PageDown leaves a lane the next week doesn't have (it goes to the same day in the first lane). A bad `timeZone` throws a `ResourceView(resource): …` error. The lanes layout buckets events once, so moving focus is fast with thousands of events. Lanes from a link (`laneBy` on a field with `references`) show the linked row's words, never the raw id. Studio's calendar is busy while a new month loads. Focus also stays in the grid when new data removes the focused lane. The last day of an overnight event says when it ends ("until 2:00 AM") instead of "All day". A change of scope or filter no longer shows the previous scope's rows while it loads; only a move of the window keeps them up. The open peek follows the row's current data, after a save or a refetch.
- 7cf7951: `genesis-core/dates` fixes from the 2.5.0 review:
  - **Recurrence:** a series that began more than 400 years before the window is found, and a sparse rule whose INTERVAL doesn't divide 400 years (`FREQ=YEARLY;INTERVAL=300` on 29 February) keeps going: the no-match guard now counts empty periods over the calendar's full cycle. A weekly series in late 9999 stops at the year's end instead of throwing.
  - **Rules:** a UTC UNTIL with an out-of-range time is refused. A BYMONTH and BYMONTHDAY that never meet (`BYMONTH=2;BYMONTHDAY=30`) are refused when parsed, and sparse daily rules run fast. Rule objects whose BYDAY, BYMONTHDAY or BYMONTH isn't a list, or is empty, are refused. So are an invalid EXDATE and an invalid `start.at`. Instant EXDATEs match to the second.
  - **Years 1 to 99** are real days everywhere: `Date.UTC` had read them as 1900 to 1999.
  - **`readEventTime`:** throws for an unknown `timeZone`, gives a `Date`'s day with `dateOnly`, reads `z` and offsets with seconds, and truncates fractions the same way in every branch.
  - **`defineView`:** checks the calendar block at run time (an object, with `field`, and only calendar keys). Its doc comment and `RecurrenceStart`'s are restored.

  Also notes exports earlier changesets left out: `isDevelopment` (genesis-core/errors, added in a patch), and `calendarProblems`, `ViewCalendar` and `ViewCalendarLayout` (genesis-core/resource-view, with the calendar mode).

- 708dd1e: Fix an optimistic or undoable write throwing "undefined is not a function" on React Native. The page-unload listeners a waiting write adds were guarded only by `typeof window !== "undefined"`, but React Native's global `window` has no `addEventListener` on Hermes, so a `NativeResourceView` delete (swipe or row sheet) failed before the provider's `deleteOne` was called. Core now adds those listeners only where `window` can take them (`pageWindow()`), and the same guard covers `useDraft` and `useUnsavedChangesGuard`. The web keeps its `beforeunload` / `pagehide` handling unchanged.

## 2.7.0

### Minor Changes

- 7e0d4bb: `EventOccurrence` in `@marktiderman/genesis-core/dates`: the one shape a dated event occurrence has across calendar readers, writers and screens (title, location, `allDay`, `start` and `end` as a day or an instant with an exclusive end, `timeZone`, `recurring`, `visibility`, `status`). Type only, additive.

## 2.6.0

### Minor Changes

- 51a7b57: Form fields can say which keyboard and autofill a phone should offer.

  - `FieldType` gains `tel` (a phone number, stored as text). It is also a contract's `widget`, so declare `widget: "tel"` on a phone column. **If you keep an exhaustive `Record<FieldType, …>` (or a `switch` with an exhaustive check), add a `tel` entry**, or it stops type-checking.
  - `ResourceFormFieldDef` gains `autoComplete`, `inputMode` and `enterKeyHint`. None of them is set for you except `inputMode` from the type; autofill is never a type default.
  - A view field takes `autoComplete` (`fields: { email: { autoComplete: "email" } }`), `inputMode` and `enterKeyHint`, and `view.form()` carries them. Unset, no token is set, which leaves the browser to its own heuristics (it may still autofill); set a token on forms about the viewer, and `"off"` on a form about someone else, where autofill would fill in the person at the keyboard.
  - `blankValues` treats an emptied `tel` input like any text input: a column that can't be null keeps `""`.

- 098f35e: Links can be edited in view forms, with a picker, when the view opts in.

  **Before:** a `defineView` field with `references` was always read-only in a form: never sent, left out of a derived form, and filled hidden from the screen's `filter` or `defaults` when a new row needed it. **After:** the same, unless the view opts the link in, with `fields.<link>.link` (`{}` is enough) or a view-wide `editLinks: true`. An opted-in link is edited with a picker over the linked rows unless it's server-owned (generated, `@genesis readonly`, `permissions.update: false`) or the view marks it `readOnly`, and a derived form includes an opted-in link a new row can't do without (no default, never empty). Scope (tenant) links still never appear in a form, and a link the screen's `filter` pins to one value is filled hidden on create and never sent on edit; one the filter holds to a list (`in`) keeps its picker, offering only the list's rows. **The default flips in 3.0:** every link not marked `readOnly` will get a picker.

  The client can't stop a cross-tenant link: the server must (an INSERT/UPDATE policy `WITH CHECK`, or a composite foreign key). Without `link.view` the picker lists under row-level security only: Genesis keeps no registry of views or tenant columns by resource.

  - **genesis-core:** `fields.<link>.link` (`view`, `preset`, `filter`, `searchFields`) opts a link in and narrows the picker to the linked view's scope, its default preset's filter and the link's own filter (fixed or from the form's values); `editLinks` opts in every link. Each opted-in link's resolved form field carries `link` (`ResolvedLink`: `resource`, `field`, `labelField`, `searchFields`, `filters(scope, values)`). A `view` given as a function that doesn't fit throws in development; in production it's reported (`reportError`, `core:resource-view-link`) and the picker drops the view's filters, so the form still renders. `useLinkOptions(target, { filters, search, untitled })` lists the linked rows through the provider, searched and paged on the server, sorted by the naming field then the key; a row with no name shows `untitled` (default "Untitled"), never its key. `filterParams` and `relationNamingField` are exported; `ViewDefinitionError` moved to its own module (still exported from the same places). A `relation` form field accepts a number key and null, its `relation.labelField` is optional (the provider's `describe` names the rows), and `relation.keys: "row"` hands the form keys as the row holds them.
  - **genesis-ui:** `RelationField` lists through `useLinkOptions`. Its props keep the old signature by default (`value: string`, `onChange(value: string)`, `""` for none); `keys: "row"` takes `value: unknown` and `onChange(string | number | null)`, which a view's links use. Behaviour change for a hand-written `type: "relation"` field too: it lists nothing until it opens, then 25 rows a page from the server, searched on the server (`search` across `relation.searchFields` or the naming field) with Show more, in place of the first 100 rows filtered in the browser; an optional one has None. The trigger is a button with `aria-haspopup="listbox"` (the search input is the only combobox), and the chosen row reads "selected". Copy from the UI catalogue (`link.*`, `common.untitled`). ResourceView maps each opted-in link in a view's form to it.
  - **genesis-ui-native:** the form sheet draws an opted-in link as `NativeLinkPicker` (`kind: "link"`): the list opens in place with search, None and Show more; each choice is a radio with its checked state, and an error is read in the field's label and announced as an alert. `formFieldsFor(view, mode, { pinned, within })` keeps links the screen's filter pins read-only and holds a link to a list filter's rows. The messages catalogue gains an optional `link` block.

  Features: resource-view-links

## 2.5.0

### Minor Changes

- bc1bd20: `genesis-core/dates` gains calendar ranges and recurrence. `startOfMonth`, `addMonths` (clamps to the month's last day), `daysInMonth`, `startOfQuarter`, `addWeeks`, `monthRange`, `quarterRange`, `weeksRange` (1 to 4 weeks from a day, Sunday or Monday first), `monthGridRange` (whole weeks covering a month), `eachDay`, and `rangeIn` (a range of days as instants on a zone's clock). `instantIn` and `wallTimeIn` convert between a wall time and an instant, with RFC 5545's rules for skipped and repeated hours. `parseRRule` and `expandRecurrence` (it returns `{ occurrences, truncated }`, `truncated` true when `limit` cut it) expand a repeating series (FREQ DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY with positions, BYMONTHDAY, BYMONTH, WKST, EXDATE) into a required window (at most 1,000 occurrences by default); any other part, a repeated part or a combination RFC 5545 forbids throws a `RangeError` naming it, for text and rule objects alike; a floating UNTIL is read on the series' clock, keeping the series' wall time across daylight saving. No dependencies.
- bc1bd20: A view can describe its calendar: `defineView(contract, { calendar: { field, endField, allDayField, laneBy, layout, weeks, weekStartsOn } })`, checked by `defineView` and read by every platform. ResourceView gains a calendar mode: `<ResourceView view={v} mode="calendar" />` places a view's rows by a date or timestamp field in a month grid, 1 to 4 weeks, a printable day-by-day agenda, or one lane per person. It asks the provider for the rows that overlap the visible window (long events that began earlier included), inside the view's scope and filters and under core's list keys so saves refresh it, and says "+N more" past its row cap (500 per request; two requests with an `endField`) and in busy day cells; lands timestamps on the field's display clock (its own zone, the scope's or the viewer's), with `timestamp without time zone` read as wall time; gives events with no lane an Unassigned lane; shows an event that spans days on each day, all-day events first; draws a dot per person (named for screen readers); moves between days with the arrow keys, Home/End and PageUp/PageDown, each day read with its event count; and opens the list's peek on click (or `calendar.onSelect`). `EventCalendar` and its placement helpers (`calendarWindow`, `placeEvents`, `readEventTime`, `windowBounds`…) are exported from `/data` for events that aren't one view's rows. `readEventTime` (stored dates and timestamps as calendar values) is in `genesis-core/dates`. Studio's month calendar is now drawn by `EventCalendar` and fetches the whole grid it shows.

### Patch Changes

- bc1bd20: Calendar follow-ups. A `layout` or `anchor` that isn't valid (a hand-edited URL) shows the month and today, with a warning in development (once per value), instead of crashing; configuration mistakes still throw. ResourceCalendar loads rows starting in the window and rows running into it as one query that neither overlaps nor misses anything, so a zero-length event at the window's first midnight is fetched and two windows' rows never mix. `expandRecurrence` checks `until` on a rule object and carries an `at` start's milliseconds to every occurrence. `genesis-core/errors` exports `isDevelopment()` for development-only hints.
- bc1bd20: The default error reporter (and `isDevelopment`) now stays quiet in a production browser build:
  it reads `process.env.NODE_ENV` written out in full, which Vite, webpack and esbuild replace at
  build time. It used to read it with optional chaining, which no bundler replaces, so a browser
  build with no `process` counted as development and warned in the console.

## 2.4.1

### Patch Changes

- b51031f: Navigation: `splitHref`'s doc comment sits on `splitHref` again, not on the trailing-slash helper.

## 2.4.0

### Minor Changes

- 9551c52: New doctor rule `core/views-stay-platform-neutral` (warn): a `*.view.ts` file, a view description web and native share, may not import a router (`react-router*`, `@tanstack/react-router`, `@tanstack/react-start`, `next`, `expo-router`), `react-dom`, `react-native` or `react-native-*`, `expo*`, icon sets (`lucide-react`, `lucide-react-native`), or Genesis UI (`genesis-ui`, `genesis-ui-native`, `genesis-native`). One such import stops the other platform loading the view, and nothing on the platform that added it fails. It checks the file's own imports.

### Patch Changes

- a8c3ae8: `isPathActive`'s path normalising trims trailing slashes in one linear pass instead of a regex that could slow down on a path of many slashes. Same results.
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

## 2.3.0

### Minor Changes

- 558da11: WorkspaceSwitcher: named parts and theming, badges, search, keyboard shortcuts and typed actions. Every addition is opt-in or additive: without the new props the switcher renders the same menu as before (same footer placement, and the classes it had). Three visible differences: each row carries `data-*` part attributes and a `group/workspace-item` class, and a row's hover and focus highlight now also recolors its second line for contrast.

  - Every element carries `data-scope="workspace-switcher"` and a `data-part`, with state attributes (`data-state`, `data-variant`, `data-kind`, `data-current`, `data-highlighted`). `classNames` adds a class per part; `slots`/`slotProps` (genesis-core's slot contract) replace or drop the `image`, `item`, `badge`, `empty` and `search` parts and pass props to the `trigger` and the `content` (whose `ref` is composed with the switcher's own).
  - `Workspace.badge` shows a count or status beside a workspace (or `renderBadge`); screen readers hear `badgeLabel` ("3 new") instead of the bare value. `Workspace.theme.accent` brands its tile and row through the new `workspaceThemeStyle`, built on `brandThemeStyle`.
  - `search` (opt-in; `"auto"` past seven workspaces, using core's new `filterWorkspaces`): the list becomes a combobox over a listbox, with arrow keys, Escape (which empties the box first, then closes), Enter (ignored mid-IME-composition and when nothing matches), `searchPlaceholder` and `emptyText`. In this mode `footer` must hold plain links or buttons, not menu items: `footer` also takes a function of the mode (`"menu"` or `"search"`), and `"auto"` stays a menu (warning in development) when the footer is not one.
  - `shortcuts`: a configurable shortcut opens and closes the menu, and Alt+1 to 9 (`jump: true`; never while typing) jump to a workspace in the menu's order (core's new `orderedWorkspaces`), through `onNavigate` (warns in development without it). `jump: "mod"` uses ⌘/Ctrl+digit, best effort only, since browsers keep those for tabs. Off by default; only the copy on screen answers.
  - `actions`: typed items at the bottom of the menu; `open`/`defaultOpen`/`onOpenChange`; `onSelect`.
  - `LinkComponent` is documented to pass `ref`, `id`, `role`, `aria-*`, `tabIndex`, event handlers, `style` and `data-*` through to its `<a>`, which the switcher's rows need.

## 2.2.1

### Patch Changes

- 86e8e26: The optional `@hookform/resolvers` peer now accepts v6 (core and ui-native: `^3.0.0 || ^4.0.0 || ^5.0.0 || ^6.0.0`; studio: `^5.1.0 || ^6.0.0`). v6's listed breaking change is the Effect resolver moving to Effect v4. The zod resolver Genesis uses keeps its API, but builds its errors differently: for a union field it reports the branch with the fewest issues, so an app's messages on union fields can change when it upgrades. Genesis's own forms are unaffected, and the packages' tests now run on 6.0.

## 2.2.0

### Minor Changes

- 5a0c1d2: A record's page is now a **record view**, so "workspace" can mean where the viewer is working (ADR 0004). `defineWorkspace` is `defineRecordView`, `ResourceWorkspace` is `RecordView`, `NativeResourceWorkspace` is `NativeRecordView` (with `NativeRecordViewMenu` and `getNativeRecordViewStackOptions`), and the `Workspace…` types are `RecordView…`. The components take `view` in place of `workspace`, as `ResourceView` does. The old names still work for one minor release, marked deprecated. The doctor rule `ui/record-pages-use-resource-workspace` is now `ui/records-use-record-view`: rename it in an app's config if the app sets its level. Message keys (`messages.workspace`) and default test ids (`resource-workspace`) are unchanged.
- 4e2d436: Workspaces (ADR 0004): `@marktiderman/genesis-core/workspaces` describes where the viewer is working (one organization, the roll-up, or personal) and reads it from the URL (`workspaceAt`, `workspaceHref`, `defaultWorkspace`, `groupWorkspaces`). `WorkspaceScope` replaces `ViewerScope` in an app with workspaces: it scopes every view under it to the current workspace and remembers it per viewer.

  `scopeFilter(view, scope)` (resource-view): a view's scope keys as a list filter, accepting a list per key and skipping keys the scope doesn't set.

### Patch Changes

- 0a4b8fd: Workspaces: trailing slashes are trimmed with a loop instead of a regular expression, which was slow on a path with very many slashes (CodeQL js/polynomial-redos).

## 2.1.0

### Minor Changes

- 6e58627: Behaviour change in `useResourceForm`: an input left empty (`""`) is no value, for fields whose column the form knows about. `ResourceFormFieldDef` gains `nullable` and `hasDefault` (ResourceView fills them from the contract). For such a field, a create leaves an empty input out, so the column's default applies (for example `created_by default auth.uid()`), and an edit sends null when the person emptied it. A text field that isn't nullable keeps `""` (on a create, only without a default), and a value the screen started the field at (a `filter` or `defaults` value) is kept. A field without `nullable`, and an edit of a field nobody touched, send exactly what they did before. A `create` rule that forwards every value as named function arguments no longer receives the left-out keys. `blankValues` is exported for custom forms.

  A cleared number input (`undefined`) counts as empty too, so an edit that clears an optional number sends null. An optional field's schema accepts null, so a field a screen started at null (`filter={{ due_on: null }}`) no longer blocks the submit.

- 5c80a38: The Supabase provider reads and writes resources named `schema.table` (as generated contracts name them): `public` through `client.from(table)`, any other schema through `client.schema(name).from(table)`. The name splits on the first dot outside double quotes (`"my.s"."we.ird"`); a bare name still means `public`. A client without `schema()` gets the name as given for other schemas, but a `public.x` resource now reaches it as `from("x")` (it used to get `from("public.x")`). A `public` resource's config and a `binTables` or `realtime` list match either spelling: the key spelled as the caller names the resource wins, the other is used only when it's absent. A `binTables` or `realtime` test is asked once, with the name as the caller gives it, as before.

  `defineView` makes plurals that invert its singulars (entry → entries, person → people) instead of adding "s", and with only a derived noun takes the contract's label as the plural when it reads as one ("People"). `ViewCopy` gains `form` (create and edit titles) and `count` (the count's words). `plural` and `singular` are exported from `genesis-core/resource-view`.

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

- 298f8cd: Upgrading: ResourceView and NativeResourceView turn on the form's empty-input handling by themselves, from each field's `nullable` and `hasDefault` in the contract. Before upgrading, (a) regenerate contracts with this release's `genesis introspect`: contracts from an older CLI mark every view column `nullable: true`, so an edit that empties a view's NOT NULL text column would send null; and (b) give defaults to the parameters of any function a `create` rule calls with the whole row as named arguments, since a create now leaves out the keys of inputs left empty.

## 2.0.0

### Major Changes

- 4c5a9f4: Scope-neutral names. Genesis named one app's tenant ("practice") in its scope and clock APIs; it now names whatever the screen is scoped to.

  Breaking:

  - `ResourceScope.practiceId` is gone as a named key. Pass the app's own key in the open slot, as before: `scope={{ practiceId }}`, `scope={{ orgId }}`, `scope={{ leagueId }}`. Views read it as before (`scope: ["practice_id"]` reads `practice_id`, then `practiceId`). To read it typed, augment once: `declare module "@marktiderman/genesis-core" { interface ResourceScope { practiceId?: string } }`.
  - A view field's `timeZone: "practice"` is now `timeZone: "scope"`. `timeZone` is a closed type (`"viewer" | "scope" | TimeZoneName`, the new `TimeZoneName` being `"UTC"`, `"GMT"` or `Area/Location`), so `"practice"` is a type error, and `defineView` throws `ViewDefinitionError` on it (naming the codemod) and on any zone the runtime doesn't know, instead of drawing the column on the viewer's clock.
  - NativeResourceView's `practiceTimeZone` prop is now `scopeTimeZone`; `DisplayTimeZones.practice` is `DisplayTimeZones.scope`, and `resolveZone("practice", …)` is `resolveZone("scope", …)`; `resolveZone` throws on a zone it doesn't know.

  New: `ViewerScope` takes an optional `scopeTimeZone`, the IANA zone of whatever the viewer is scoped to, exposed as `useViewerScope().scopeTimeZone`. When it is absent or empty, the viewer's zone is used. An unknown zone throws in development; in production it is reported once with `reportError` and the viewer's zone is used (the exported `scopeClock` is the check). Web columns with `timeZone: "scope"` read on it (before, the web drew a practice-clock column on the viewer's clock), and NativeResourceView reads its own `scopeTimeZone` prop when given, else the `ViewerScope` value.

  Migrate in one step: `genesis upgrade` runs the `genesis-core-2-scope-names` codemod when genesis-core crosses 2.0.0, or run it by hand with `genesis codemod genesis-core-2-scope-names` (`--dry-run` lists the files). It rewrites `timeZone: "practice"`, `practiceTimeZone` (attribute or object key), `resolveZone("practice", …)` and DisplayTimeZones' `practice` in files that import a Genesis package, and prints the `ResourceScope` augmentation when a file reads `scope.practiceId` and nothing declares it. `genesis doctor`'s `removed-scope-name` rule fails until none are left.

  Migration notes: docs/MIGRATION.md, "Scope-neutral names".

### Minor Changes

- 1bfdf53: Tree mode for lists. `<ResourceView tree={{ getParentId, defaultExpanded, cascadeSelect }} />` (and ResourcePage's `tree`) nests rows under their parent, built from the flat list: depth is computed, the table and list views draw an indent and an expand arrow in the first cell, a sort applies within siblings, search and the status filter keep each match's ancestors (muted), open state is uncontrolled (`defaultExpanded`) or controlled (`expanded`, `onExpandedChange`), and `cascadeSelect` opts in to selecting a row's descendants with it. The table is a WAI-ARIA treegrid (`aria-level`, `aria-expanded`, `aria-posinset`, `aria-setsize`; → opens, ← closes). Client data only: `pagination="server"` or `"cursor"` with `tree` throws. Grid, sheet and NativeResourceView don't draw trees yet.

  genesis-core/resource-view holds the logic, with no React: `treeRows`, `initialExpanded`, `setExpanded`, `cascadeSelection` and the `ResourceTree` type. `useResourceView` / `useResourceTable` surface it: `rows` are the visible rows in order and `tree` holds each row's node, the open set and `setExpanded`. genesis-ui exports `TreeIndent` (the indent and arrow) and the `DataTableTree` and `ResourcePageTreeState` types. See docs/RESOURCE-VIEW.md, "Tree mode".

  Features: resource-tree

## 1.17.0

### Minor Changes

- ca5b9e9: - **Relation labels:** a link cell (`relation` hint) shows the linked row's words instead of its id, on web and native, including native's read-only link in the form sheet. The ids on a page go out as one `in` query per linked resource, never one per cell.
  - **`ViewField.labelField`:** names the linked row's field to show. Default: the linked resource's `labelField` (`describe`), else a `name`/`title`-like field. `defineView` refuses it on a field that isn't a link.
  - **A link never shows its raw id:** a linked row the viewer can't see, one that's gone, or a failed read shows `ViewField.missingLabel`, else the new catalogue word `common.hiddenLink` ("Not available") on web and native.
  - **`useRelationLabel(reference, id, { labelField })`** and `loadRelationLabel` in genesis-core, for any screen that shows a link: `undefined` while loading, `null` when there are no words.

### Patch Changes

- f2437dd: - **Fix:** relation labels send each linked id with the type the cell holds (1 and "1" are both sent as given) and match returned rows either way.
  - **Fix:** a native message catalogue written before `common.hiddenLink` still fits; the English is used when it's missing.

## 1.16.1

### Patch Changes

- a082e49: - **ResourceView `defaults`:** values a new row starts with, sent on create only and never a list filter.
  - **ResourcePage `onSaved(row, action)`:** runs after the built-in form saves.
  - **Fix:** an edit no longer sends a field that is read-only on edit (`readOnlyOnEdit`), so saving no longer fails on a column the person may not update. This covers ResourceView's locked fields and its filter-filled hidden fields.
  - **Fix:** an edit with only read-only fields left sends nothing and still succeeds.
  - **Fix:** a `filter` alone no longer turns on New and Edit. Only the view's own form fields do, so `form: []` means a list with no form.
  - **Fix:** the `date` hint shows a timestamp as its day on the column's clock (the viewer's, by default), not its UTC day, on web and native.
- a082e49: - **Edit validation:** a `readOnlyOnEdit` field is no longer checked, so a row loaded without a required read-only field can still be saved.
  - **Hidden fields:** they are never filled from the URL. They belong to the screen, as its filter or defaults.
  - **Create forms:** a mounted create form follows new screen defaults. Hidden values always update; the rest update only while the form is untouched.
  - **Saved row:** an edit with nothing to write passes its id to `onSuccess`.
  - **Web timestamps:** a timestamp is read on the ViewerScope's clock when its column has no zone of its own.

## 1.16.0

### Minor Changes

- 74b63da: Sort by several fields. `useInfiniteResource` takes `defaultSorts` and returns `setSorts`; it sends them as `ListParams.sorts`, with the first also as `sort` for providers that sort by one field. The Supabase provider now reports `multiSort` and orders by every sort column and then the key, in offset and cursor paging alike. Its keyset cursor holds every sort column's value and handles mixed directions and nulls one column at a time, the same way as before. A sort on the key ends the list and sets the key's order. One-column cursors keep their shape. The mock provider sorts by `sorts` too.

  Features: supabase-provider, resource-page

## 1.15.0

### Minor Changes

- 2000540: `ViewField.labels` gives an enum value its words (`{ draft: "In progress" }`). Columns carry them and form fields get resolved `options`. `view.valueLabel(field, value)` and `valueText(labels, value)` say a value in words. A label for a value the field doesn't have fails `defineView`.

## 1.14.1

### Patch Changes

- 137f05b: ViewerScope reports roles that aren't plain JSON through `reportError` rather than `console.warn`.

## 1.14.0

### Minor Changes

- c103d2d: `/errors` (also exported from the root): one way for every package to report a caught error, and one way to say what kind of error it is.

  - `reportError(error, context)` sends an error a package caught and handled to the host's reporter (`setErrorReporter`, which returns the undo). With none registered it is written with `console.warn` in development and dropped in production. It never throws; the reporter is shared through `globalThis`, so two copies of the package still agree.
  - `classifyError(error)` returns `{ kind, message, report }`: `offline`, `unauthenticated`, `forbidden`, `not-found`, `conflict`, `invalid` or `unexpected`, built on the read and write outcomes (`DataWriteError`, `DataReadError`, Postgres and PostgREST codes), HTTP statuses, Supabase's auth and fetch errors and each runtime's "network request failed". `message` is a safe sentence from `errorMessages` (reword with `{ messages }`), never the error's own text; `report` is true only for what is worth a crash report.

- 796bb53: ResourceWorkspace: one record's screen from a view.

  - `genesis-core/resource-view`: `defineWorkspace(view, { header?: { actions? }, sections, readiness? })`. A section is a child list (`list: { view, filter(row) }`), a few settings (`settings: [...]`, each in `view.writable("edit")`) or a slot the screen fills by `id`. Checked at start-up and frozen; a bad settings field, an unknown header action, a repeated id or a nested workspace throws `ViewDefinitionError`. Pure helpers: `headerFor(row)`, `settingsFields(id?)`, `settingsPatch(id, values)`, `listFilter(id, row)`, `readinessFor(row)` (chip tones only), `readinessSummary(row)` (genesis-core/resource's `readinessOf`), and `isWorkspace`.
  - `genesis-ui`: `<ResourceWorkspace>` puts the header into `AppShellPageHeader` through `ResourceHeader`, registers the sections with `useAppShellSubNav`, draws list sections as embedded `ResourceView`, settings as `SettingsRow` and `ToggleRow` (saving only the section's keys, a zero-row save shown inline as a refusal), and readiness as the `ReadinessChip`. `ResourceHeader` gains a `leading` slot, used for the workspace's `switcher`.
  - `genesis-ui-native`: `<NativeResourceWorkspace>` and `getNativeResourceWorkspaceStackOptions` (title in the navigation bar, actions in the header menu): up to four sections as a segmented control and more as pushed rows, list sections as embedded `NativeResourceView` (its `filter` is the row's `listFilter`), settings as inset grouped rows, readiness as genesis-core/resource's `readinessChip` (its labels in the native messages catalogue) and the checks, and a `switcher` slot.

- 69f509a: Viewer-aware ResourceView guards. Guards, action guards and `when` get the viewer as their last argument (`create(viewer)`, `update(row, viewer)`, `delete(row, viewer)`, action `can(row, viewer)`, `when(row, viewer)`), and `view.can(...)`, `view.canAction(...)`, `workspace.settingsLocked(row, viewer)` and `workspace.headerFor(row, { viewer })` accept it. New `useViewer()` (`{ id, scope, roles }`, or `NO_VIEWER` outside a ViewerScope, so guards fail closed), the `Viewer` type, and `GenesisViewerRoles`, an empty interface apps fill by module augmentation. `ViewerScope` takes an optional `roles`, plain JSON compared by value with lists in any order (a Set, Map or class instance throws in development; in production it warns once and the roles count as unknown, so guards refuse): equal roles change nothing, roles arriving keep the cache, and different roles send the viewer's waiting writes and then reread every query, without remounting (a write the new roles refuse fails like any refused write). `ResolvedColumn.when`'s viewer is optional (no viewer answers for no one), and `view.can("create", row, viewer)` throws rather than reading the row as the viewer. One-argument guards keep working. Guards narrow what a page shows; row-level security stays the boundary.

  Features: resource-page, resource-workspace

### Patch Changes

- b779f13: `ViewTone` (genesis-core/resource-view) is now an alias of `ChipTone` (genesis-core/resource), so there is one tone set.
- 76ea9e4: ResourceView and ResourceWorkspace review fixes.

  - `genesis-core/resource-view`:
    - view actions can be `destructive`; names are trimmed before the checks; `canAction` allows only `true` and turns any other non-reason into a refusal.
    - `rowPicture` takes only http(s) or root-relative image sources.
    - workspaces reject settings that are JSON, lists, links or sensitive, and section keys they don't know.
    - new workspace helpers: `settingsLocked(row)`, `recordId(row)` (by key fields), and `headerFor(row, { can, runnable, served })`.
    - `listFilter` refuses an empty or non-single-valued filter in development; a bad readiness tone falls back to muted with a warning; readiness checks carry a stable `key`.
  - `genesis-ui`: `ResourceWorkspace` shows settings read-only with the reason when update is refused, takes a `can` prop, hides actions nothing can run or the provider doesn't serve, styles destructive actions, and never saves NaN.
  - `genesis-ui-native`: the workspace menu is an action sheet on iOS and a sheet elsewhere (Android alerts show at most three buttons), runs one action at a time, and prefixes accessibility action names. More than four sections open in place with a way back when there is no `onOpenSection`. Settings lock like the web's, and numbers accept a comma decimal and never save NaN. `NativeResourceView` keys rows by the view's key fields.

## 1.13.0

### Minor Changes

- 4712a93: `genesis-core/resource`: the resource workspace's pure rules, with no React: `readinessOf`, `readinessChip`, `dayLabel`, `SAVE_STATE_LABEL`, `prefilledUrl`, `embedSnippet` and the types `ChipTone`, `SaveState`, `Readiness`, `ReadinessFinding`, `ReadinessOptions`, `ReadinessLabels` and `PrefillChoice`, moved from genesis-ui. New `HeadlineNumber` (a headline number as data: `value` is a string or number) and `HeadlineTone`, which a server or a phone app can build.

  Features: resource-workspace

- eb4d080: Count modes for lists: `count: "exact" | "estimated" | "planned" | "none"` on a Supabase resource or per `getList`, with `totalIsEstimate` for approximate totals. `ViewerScope` takes a `scope` (practice, person, space or a set of people), read with `useViewerScope()` / `useOptionalViewerScope()`, plus the viewer's `timeZone` and today on their clock (`day`), which query keys take as their day.
- c098d74: ResourcePage `pagination="cursor"` now searches, sorts and filters on the server, as `pagination="server"` already did. Before, the toolbar's search, the status filter and a header sort worked only on the rows already loaded, so a match on an unloaded page never showed.

  - **What happens now:** each change restarts from the first page with the server's count, and search waits for a pause in typing.
  - **Search box:** it shows only when the list has `searchFields`, since the server needs to know which columns to match.
  - **`useResourceTable`'s `total`:** in cursor mode it's the server's count of matches.

  Cursor lists sort on the server only. Column headers aren't client-sortable there, since a header sort would reorder just the loaded rows, in an order the next page disagrees with. A URL sort on a computed column is ignored. A new search, sort or filter keeps the loaded rows on screen until it lands (core: `useInfiniteResource({ keepPreviousData })`). A shared link starts from its search and sort in one request.

- 2bf5afd: Resource facts from `@genesis` comments: tables take `noun` and `nounPlural`, columns `readonly` and `sensitive` (booleans). `genesis introspect` emits each resource as `as const satisfies ResourceContract<Row>` with a field-name union, so a bad setting fails to compile; row types are now type aliases. Core's `ResourceContract` gains `label`, `labelField`, `noun` and `nounPlural`, and `FieldSchema` gains `readOnly` and `sensitive`.
- f8df3a4: Live updates scale: the Supabase provider shares one realtime channel per resource and list filter (the first equality filter narrows inserts on the server; updates and deletes arrive unfiltered so a row leaving a list is still heard; no server filter for a resource read from a view or function). A write's own realtime echo is skipped once, matched by row and event kind, within `REALTIME_ECHO_MS` (2s). Updates carry the row for resources read from their own table: `live` patches the fields cached rows already have at once (values show as the payload has them until the refetch settles them) and refetches only the lists the change could touch. Each distinct filter value is its own channel; mind the realtime per-client channel limit for screens with many.
- 35145a1: `live` reads resync on an interval while the page is visible (`resyncMs`, default 60s; 0 turns it off). Realtime checks each change against the row's new state, so a row the viewer can no longer read (binned, made a draft, moved) sends them nothing; the resync removes it.
- a93108d: Cursor pages go both ways: the Supabase provider returns `prevCursor` (the rows before a page's first row, read in reverse and turned around), and `useInfiniteResource` takes `maxPages` to keep only that many pages loaded, loading dropped ones again when scrolled back. Realtime echo marks are now skipped once per channel, so two lists of one table don't refetch for your own write.
- bcb938c: **An edit never blanks what it didn't load.** `useResourceForm` (and so ResourcePage, ResourceView and ResourceForm) sends a field the opened record didn't carry only when the person changed it. A list that didn't load a column, or a value the server left out, can no longer be overwritten with an empty one by an unrelated edit. `updates: "all"` restores the old behaviour.

  On a create, a field's `defaultValue` now wins over the blank template ResourcePage builds.

  **ResourceView:**
  - A link named in a view's form is read-only until there's a relation picker, so no one sends a hand-typed id.
  - A screen's `filter` fills those fields on create.

- af29d35: `genesis-core/resource-view`: `defineView(contract, {...})` describes what a resource means to people (labels, display hints, column presets, tabs, form sections, guards, summary) with no React, checked once and frozen. A name the contract doesn't have throws `ViewDefinitionError` at start-up.

  `isSafeUrl` and `normalizeLinkUrl` move to core (`genesis-core/urls`, also the root), so native and the extension use the same link check; genesis-ui re-exports them. The CSV helpers move to `genesis-core/csv`, and a cell that starts with spaces and then a formula character is now neutralised too.

- 32bdd36: `genesis-core/resource-view`: a view's `summary` can carry a picture, `image: { src?, name?, alt? }`. `rowPicture(summary)` says what to draw: the image when `isSafeUrl` accepts its `src` (with initials for when it fails to load), the initials of `name` when the `src` is unsafe or missing, or `null`. `alt` defaults to empty, so the picture is decorative. `initialsOf(name)` takes whole characters, so an emoji or accented letter is never split.

  `genesis-ui`: `ResourceView` draws the summary's picture as an avatar beside the first column of the table.

- 32bdd36: `genesis-core/resource-view`: `scopeValues(view, scope)` returns `{ key: value }` for the scope keys a view declares, read from `ViewerScope`'s `scope` (`practice_id`, then `practiceId`), for a screen's `filter`. In development a declared key with no single value throws `ViewDefinitionError`. Action names `create`, `update` and `delete` are reserved for the view's own operations, and initials come from letters only, so a name with none (`"  "`, `"🎉🎉"`) has no initials and no picture.
- 32bdd36: `genesis-core/resource-view`: a view can declare `actions`, named operations on one row shaped like core's `RowAction` (`name`, `label`, `confirm`, `description`) plus an optional `can(row)` guard that returns `true` or a reason. `defineView` checks them at start-up (unique names, a name and label each, a function guard) and throws `ViewDefinitionError` otherwise. `view.actions()` lists them, frozen, and `view.canAction(name, row)` answers for one row; guards only narrow what the server allows.

### Patch Changes

- f0146a4: A failed search with `keepPreviousData` no longer keeps the old search's count, and a realtime channel reopened on the same topic just after your write hears a teammate's update instead of taking it for your echo.

## 1.12.0

### Minor Changes

- a9e6ea7: `createOrAdopt` takes `scope`: extra filters on the adopt lookup for a partial unique index (e.g. `deleted_at is null`, `kind = 'worksheet'`), so the row adopted is the one the index actually covers.

## 1.11.0

### Minor Changes

- e35cabb: `createOrAdopt` takes `final(existing)`: a row already there that's finished (a sent answer) comes back with `final: true` and is never merged into. The result now always carries `final`.

## 1.10.0

### Minor Changes

- 32c5146: New `@marktiderman/genesis-core/testing`: contract checks an app runs against its own schema (`expectRefused`, `expectServerOwned`, `expectNeverShows`, `expectSees`, `expectBinned`, `expectPlainMessage`), the shared fixture ids `genesis_testing` uses, and `fixtureAccessToken` for signing in as one on a test database.

## 1.9.0

### Minor Changes

- fd09919: `@marktiderman/genesis-core/dates`: calendar days on the right clock.

  - `personDay(person)` is today in the person's saved zone, else the device's, else UTC.
  - `dayIn`, `wallClock`, `startOfDayIn` and `dayRangeIn` give a day's instants. They handle 23- and 25-hour days, and a midnight that doesn't exist.
  - `addDays`, `daysBetween`, `weekdayOf`, `startOfWeek` and `isDay` do `YYYY-MM-DD` arithmetic.

  No dependencies.

- 927b32f: Query keys: `defineQueryKeys(domain, queries)` builds viewer-scoped keys (`for({ viewer, group?, day? })`) and invalidates by domain, kind or any field (`where(fields, kind?)`, which also finds one person inside a multi-person key); `resourceKeys(resource)` names the keys Genesis's own hooks use; `<ViewerScope viewer>` mounts screens only for a known viewer and empties the cache when it changes (`clearViewerCache` for apps without it).
- 5344767: Supabase resources can read from a view or a set-returning database function (`source: "view"` or `source: { rpc, args }`) and name their default columns (`select`), keeping paging, filters, search, sort, totals, cursors and live updates; writes still go to the table.
- 66e1a5d: New `useDraft` (and `DraftController`, the same rules without React): autosave one row as it's edited. It saves a moment after the last change, one write at a time, adds the row on the first save with something in it, and merges into a row another tab started (`adopt`). It starts again when the server's copy wins (`revision`, with `discarded` and `onRevision`), retries network failures only, saves on leaving the page, and has a final `commit`. See the README's "Autosave a draft".
- b755b3e: One-off writes: `callRpc(client, fn, args, { messages })` calls a database function with plain error words per code; `createOrAdopt(provider, resource, data, { key, merge })` keeps one live row per key; `useWrite(write, { invalidates })` runs any write from a component with pending state, plain errors and invalidation.

### Patch Changes

- c054142: Sourced resources: `writeColumns` (and, without it, updates that send only the table row's columns) so a view's read-only columns never reach the table; keyless views list again; docs say a source view must be `security_invoker` and a function `security invoker`, or the read bypasses RLS.
- 75965c0: A viewer switch never sends or re-applies the previous viewer's unsent undoable writes: `ViewerScope` drops them, `clearViewerCache` sends them first while the old session holds. New `flushPendingWrites` and `dropPendingWrites`. `where()` no longer matches every list for an empty list, or a key lacking a field asked for as undefined.

## 1.8.0

### Minor Changes

- 6c180f6: A unique violation (`23505`) is now its own write outcome, `duplicate`, instead of `invalid`. A caller that keeps one live row per key (a draft, a natural-key upsert) can adopt the existing row; `fields` and the safe message are unchanged. Studio server answers it with 409.

## 1.7.0

### Minor Changes

- e5462fb: The slot contract and the navigation resolver move to core, which has no DOM, so native patterns and shells can share them. New subpaths: `@marktiderman/genesis-core/slots` (`Slots`, `SlotOverride`, `SlotPropsFor`, `renderSlot`) and `@marktiderman/genesis-core/navigation` (`NavigationNode`, `ResolvedNavigation`, `resolveNavigation`, `isPathActive`). `@marktiderman/genesis-ui` re-exports both unchanged, so existing imports keep working.

  Features: app-shell, resource-page

## 1.6.0

### Minor Changes

- b28e674: Cursor (keyset) paging:

  - **Contract.** `PaginationParam.cursor` is now `string | null`: `null` asks for the first page by cursor. `ListResult` gains `nextCursor?: string | null`, and `ProviderCapabilities` gains `cursorPagination`.
  - **Supabase provider.**
    - Pages by keyset: the sort column, then the `orderKey` to break ties. The cursor is opaque base64 JSON.
    - Handles ascending and descending sorts and null sort values, and counts only the first page.
    - Refuses with a clear `invalid` error when there is no key, when sorting on an embedded field, when a cursor was made for another sort, and when the select leaves out the sort or key column.
    - Offset paging is unchanged.
  - **`useInfiniteResource(resource, options)`.** Built on TanStack `useInfiniteQuery`. Returns `rows`, `total`, `fetchNextPage`, `hasNextPage`, `setSort`, `setFilters` and `setSearch`. It falls back to offset pages for providers without cursor paging.
  - **Load more de-duplicates rows.** `useInfiniteResource` shows a row once if it moved into a later page.
  - **Look-ahead row fits under max-rows.** A cursor page is at most `maxPerPage - 1` rows, so PostgREST's `max-rows` never drops the extra row that tells whether a next page exists.
  - **Search with reserved characters.** Search terms are quoted, so commas, dots and parens in a search work, including inside the keyset filter.
  - **`useOne({ live })` sees deletes.** The Supabase channel for one record is no longer filtered on the server, where Realtime would drop DELETE events; the id is matched on arrival instead.
  - **Pending writes.** Optimistic and undoable writes are now also patched into every loaded page of `[resource, "infinite", …]` queries, and they survive refetches.

- 30aca5c: Live updates (realtime):

  - **`DataProvider.subscribe?(resource, params, callback)`** returns an unsubscribe function. The callback gets `{ type: "created" | "updated" | "deleted", id? }`, or `{ type: "changed" }` when changes may have been missed. New types: `ResourceChangeEvent` and `SubscribeParams`. `ProviderCapabilities.realtime` reports which resources it serves.
  - **The Supabase provider** serves it through Supabase Realtime `postgres_changes`. It is opt-in per resource (`resources[name].realtime: true`) or for several at once (the `realtime` option: `true`, a list, or a test). It opens one channel per subscription and removes it on unsubscribe. Events carry only the row's id. The minimal client shape gains an optional `channel()` and `removeChannel()`, and supabase-js is still not a dependency.
  - **`useResource({ live: true })` and `useOne(resource, id, { live: true })`** subscribe while mounted and refetch the resource's cached reads on events, once per burst (`live: { debounceMs }`, default 250). Payloads are never written to the cache, and pending optimistic and undoable writes stay applied over the refetch. While the tab is hidden, reads are only marked stale.

  The README covers setup: the `supabase_realtime` publication, RLS, what delete events reveal, and cost.

## 1.5.1

### Patch Changes

- ed8083f: Release #92 review fixes (round 3):

  - Undoable writes check `undo` through the same provider-scoped capabilities cache as `useCapabilities` (`capabilitiesQueryKey`), so a swapped-out provider's answer never offers undo.
  - Supabase `getList`'s retry for a view without `id` only fires for that resource's own key column (`column "id" does not exist` or `column <table>.id does not exist`), not a related table's `id` or another column, so a real error is no longer read as an id-less view.

- ed8083f: `useResourceTable` returns an explicit, documented `ResourceTableState`:

  - rows, total, loading and error;
  - search, sort and the status filter;
  - paging;
  - selection;
  - the open record;
  - create and edit, with the form's state;
  - delete, with its confirm step.

  It no longer exposes ResourcePage's internal names, so renaming them inside Genesis can't break an app. The hook now lives in its own module, so importing it from `/hooks` doesn't load ResourcePage's markup.

  Two fixes:

  - In a virtualized DataTable, the table's tab stop falls back to the first row in view, not an overscan row above the viewport.
  - The Supabase provider recognises a quoted table name in a missing-`id` error, such as `column "Report-View".id does not exist`.

- ed8083f: **Undoable / optimistic writes: review fixes from #106.** Only the opt-in `optimistic` / `undoable` paths change; `pessimistic` is untouched.

  - **Undo outlives the form.** Pending writes now belong to the `QueryClient`, not to the hook. A dialog that closes on success (or any unmount) no longer sends its waiting write at once, so its Undo toast still works; the write goes out when the delay ends.
  - **Writes on one record compose.** They are sent in order, one after another. Undoing (or a failure of) an earlier edit takes only its own fields out of the cache, and a later pending edit that kept those values (a form opened from the patched cache) has them put back before it is sent, so undone values are never sent. A later edit that cannot be fixed (form-shaped values) is dropped and reported through `onError`. Sending a later write first sends the earlier ones still waiting.
  - **Refetches keep the patch.** Pending patches are re-applied to any list or detail data that lands in the cache (a refetch, a new page, filter or search), so a deleted row no longer comes back during the undo window. Fetches in flight are no longer cancelled, and invalidation no longer waits for pending writes (a write that never settled used to block it).
  - **Page unload.** Waiting writes are sent on `beforeunload` and `pagehide` with `keepalive: true` in their params (new optional `keepalive` on `CreateParams` / `UpdateParams` / `DeleteParams`, and `keepaliveWrites` in `ProviderCapabilities`). The "Leave site?" prompt shows only while a write is sent without that guarantee.
  - **Late failures** reach the form (field errors, unsaved again) only while it is mounted, visible and still shows what it saved; otherwise only `onError`. New `useResourceForm` option `visible` (ResourceForm passes `open`).
  - **Supabase errors:** a unique index on `lower(email::text)` maps to `email`; an unreadable unique key gets "This value is already in use." instead of the raw database text.
  - **genesis-ui:** `showUndoToast` and `showWriteErrorToast` are exported from `/data`.

## 1.5.0

### Minor Changes

- 0156f89: **Forms: unsaved-changes guard, field-level server errors, and optimistic / undoable writes.** Additive; defaults keep today's behaviour.

  - **`warnWhenUnsaved`** on `useResourceForm` and `ResourceForm` (default off). While the form is dirty, closing or reloading the tab prompts; `ResourceForm` asks before Cancel / Esc / outside click close it. `useResourceForm` returns `isDirty` and `confirmLeave()`, and `ResourceForm` reports them through `onDirtyChange`, for router blockers (SKILL.md "Unsaved changes" shows React Router and TanStack Router `useBlocker`). New core `useUnsavedChangesGuard({ when, message, confirm })`.
  - **Field-level server errors.** `DataWriteError` gains optional `fields` (field → safe message), and `DataWriteErrorOptions.fields`. `useResourceForm` sets each on its field (`setError(field, { type: "server" })`), focuses the first, and keeps a summary in `errors.root`. The Supabase provider maps `23505` unique (column from PostgREST's `details`), `23502` not-null and `23503` missing foreign key to their columns via the new `fieldErrorsFromPostgrest`; when it does, the error's message becomes a plain sentence ("Email is already in use.") instead of the database's text, which stays on `cause`.
  - **`mutationMode`** (`"pessimistic"` default | `"optimistic"` | `"undoable"`) on `useResource`'s `create` / `update` / `remove`, `useResourceForm`, `ResourceForm` and `ResourcePage`, with `undoDelayMs` (default 5000) and `onUndoable(write)`. Optimistic patches the TanStack Query list and detail caches at once and rolls back (reporting through `onError`) on failure. Undoable also offers an undo and sends after the delay, or at once with `provider.undo` when capabilities report `undo`. Waiting writes are sent when the hook unmounts or the tab closes. genesis-ui shows a sonner Undo toast and toasts background failures. New exports: `MutationMode`, `MutationModeOptions`, `UndoableWrite`, `DEFAULT_UNDO_DELAY_MS`, `pendingWriteCount`.
  - `useResourceForm`'s `onSuccess` fires at once in optimistic / undoable modes (with the submitted values over the record); `useResource`'s `onCreateSuccess` / `onUpdateSuccess` / `onDeleteSuccess` still fire after the commit.

- 0156f89: Deletes say what they do and never fail silently:

  - `ProviderCapabilities.softDelete`: a delete moves the record to a recycle bin. The Supabase provider reports it per resource for `binTables`.
  - New core hook `useCapabilities(resource)`: the provider's capabilities, cached per resource.
  - `ConfirmDeleteDialog` `kind="recycle"` reads "It moves to the recycle bin, where it can be restored." instead of "This can't be undone." The default stays `"permanent"`.
  - `ResourcePage` asks the provider in provider mode and picks the wording itself.
  - An unconfirmed built-in delete that fails used to go only to `console.error`. It now goes to `resourceOptions.onError` when set, or to a toast otherwise.

- 0156f89: The Supabase provider's reads are stable and fail in plain words:

  - **Stable paging:** a sorted list also orders by the key column (`id`), so rows with equal sort values keep one order and none repeats or is skipped between pages. `resources[name].orderKey` names another column; set it to `false` for a table or view without `id`.
  - **Safe read errors:** `getList`, `getOne` and `getMany` throw a `DataReadError`, a new export. Its `outcome` is `unauthenticated`, `forbidden`, `gone`, `invalid` or `error`. Its `message` is a sentence users can see ("These tasks couldn't be loaded."). The store's raw error is its `cause`. A new `onReadError` option sees every failed read, for logging. `readOutcomeFromCode` maps store codes.
  - **Page cap:** `maxPerPage` (default 1000) is the largest page `getList` serves; a larger `perPage` is refused with an `invalid` `DataReadError`, and `capabilities()` reports the cap. The provider now implements `capabilities()`: search, sort, the filter operators it serves, create and delete. It reports no bulk, versioned or multi-sort writes.

  ResourcePage shows a `DataReadError`'s message in its error panel when `errorMessage` isn't set.

  Behaviour change: a sorted `getList` adds `.order("id")`. A resource without an `id` column needs `orderKey: false`. Read errors used to be thrown as plain `Error`s carrying the raw message.

- 0156f89: A list's state can live in the URL:

  - `useResourceUrlState({ searchParams, params? })` reads and writes the open record (`id`), page, sort (`field:asc`) and search (`q`) through any `SearchParamsAdapter`: the browser's, React Router's or TanStack Router's. Opening a record adds a history entry, so Back closes it. Page, sort and search replace the entry, and default values leave the URL.
  - `ResourcePage` takes `urlState` (an adapter, or `{ searchParams, params }` to rename keys):
    - A copied link reopens the same record with the same search and sort.
    - With `pagination="server"` it also restores the page.
    - A server-controlled page owns its own page, sort and search, so it uses the hook directly.
  - genesis-core: `useResource` gains `defaultPage` and `defaultSearch` for starting where a restored URL says.

### Patch Changes

- 0156f89: Release #92 review fixes:

  - `useCapabilities` keys its cache by the provider as well as the resource, so swapping `GenesisProvider`'s `provider` (another tenant or store) asks the new provider instead of reusing the old one's answer.
  - Supabase `onReadError` may be async: it is awaited and its rejection swallowed, then the original `DataReadError` is thrown, so a failing logger never leaves an unhandled rejection.
  - Supabase `getList` refuses a `perPage` above `maxPerPage` with an `invalid` `DataReadError` (its `cause` names the cap) instead of silently serving a shorter page, which shifted later page boundaries and skipped or repeated rows.
  - Supabase `getList` keeps reading a table or view without an `id` column when `orderKey` is left at its default: on PostgREST `42703` naming `id` it retries once without the key order, remembers that for the resource, and warns once in development.

- 0156f89: - Supabase provider: a per-resource `searchFields` sets the columns a search covers. `[]` makes `capabilities(resource).search` false, so a UI hides the search box.
  - ResourcePage: a caller's unconfirmed `onDelete` that rejects is reported to `resourceOptions.onError` or shown as a toast, instead of becoming an unhandled rejection.
- 0156f89: Supabase provider follow-ups to #96:

  - An unsorted page is ordered by the key column, so pages come back in a stable order.
  - New per-resource `nounPlural` for list messages ("categories", not "categorys").
  - `readFailureMessage` takes an optional plural.

## 1.4.0

### Minor Changes

- 9453f10: **`createSupabaseProvider` is safe to use directly under Supabase RLS.** Additive; a **minor**.

  - **Zero rows is a typed failure.** `update` and `deleteOne` now ask for the affected rows instead of ending in `.single()`. When RLS skips the row, the provider reads it back and throws `DataWriteError("forbidden")` (still visible) or `DataWriteError("gone")` (no longer visible), instead of PostgREST's cryptic `PGRST116` error.
  - **Write errors are typed.** Every create/update/delete error is a `DataWriteError` whose outcome comes from its Postgres/PostgREST code (`42501` forbidden; `22***`/`23***` such as `23505`, `23503` invalid; `PGRST301`–`303` unauthenticated; `PGRST116` gone; else error). The code stays on `error.code` and the raw error is the `cause`. New helpers: `writeOutcomeFromCode`, `toDataWriteError`. Reads are unchanged.
  - **Recycle-bin tables:** `createSupabaseProvider(client, { binTables })` (or per-resource `deleteMode: "bin"`). A delete succeeds when the row leaves the caller's view and is `forbidden` when it is still visible.
  - **Per-resource rules** (`resources: { [name]: … }`): `prepare(values, context)` before every write, `create` and `update` overrides (e.g. RPCs; an `update` that returns nothing is read back and reported as `forbidden`/`gone`, never as saved), `toFormValues(row)`, `invalidates`, and `noun` for messages.
  - **Write events and invalidation:** `onWrite(event)` after every committed write (its failure never fails the write). New optional `DataProvider.invalidates(event)` and `DataProvider.toFormValues(resource, row)`: `useResource` and `useResourceForm` invalidate the provider's related keys after their writes, and `useResourceForm` starts edit forms from `toFormValues`. Both hooks also take an `invalidates` option.
  - `GenesisProvider` takes an optional `queryClient`, so an app can share its existing cache; documented alongside `DataProviderRoot`.
  - `DataWriteError` gains an optional `code`, and `DataWriteErrorOptions` gains `code` and `cause`.
  - New `packages/core/README.md`.

  Behavior note: a zero-row update or delete through `createSupabaseProvider` already threw; it now throws a `DataWriteError` (still an `Error`) with a clear outcome and message.

- 9453f10: ResourcePage, ResourceForm and DataPageShell: close the gaps a real screen hit moving onto `ResourcePage`. All additive; the behaviour changes are listed at the end.

  **ResourcePage**
  - `resource` mode reaches every row. New `pagination`: `"client"` (default) fetches up to `clientRowLimit` (1000) rows in one request and keeps client-side search, sort and header sorting; past the limit a "Showing the first N of M records" notice (and a console warning) replaces the old silent cut at 25. `"server"` pages through the provider: the pager drives `useResource`'s page, the header's page size its `perPage`, and search (debounced, needs `searchFields`), sort and status chips become provider queries; the current page stays on screen while the next loads.
  - `canEdit(item)` / `canDelete(item)` gate the peek's Edit and Delete separately; `canEditItem` (which gates both) still applies on top.
  - Built-in confirmed delete: `allowDelete` (resource mode: confirm, `remove(item.id)`, close the peek), or `onDelete` + `confirmDelete`. Copy via `confirmDelete={{ title, description, confirmLabel, cancelLabel }}` (title/description may be functions of the row), `onDeleted` after success; a failure shows in the dialog. New `deleteDialog` slot and exported `ConfirmDeleteDialog`.
  - `getSubtitle(item)` for the peek; the peek re-resolves its row by key, so after an edit it stays open and shows the saved values.
  - `header="toolbar"`. (Empty-state copy uses `emptyMessage`, `emptyDescription` and `emptyIcon`, which #85 added.)
  - `defaultView` accepts `{ mobile, desktop }`.
  - `/data` now exports `ResourcePageSlots`, `ResourcePageSlotMap`, `ResourcePageSlotProps`, `ResourceDeleteConfirmCopy`, `ConfirmDeleteDialogProps`, `ResponsiveViewMode`, `ViewModeDefault` and the generic `Slots` / `SlotOverride` / `SlotPropsFor`.

  **ResourceForm**
  - A failed save (`errors.root`) renders as an alert.
  - Labels are tied to their controls (`htmlFor`/`id` from `useId`), and `aria-describedby` points at the description and the error; `RelationField` and `FileUploadField` accept `id` and the aria props.
  - `maxLength` on text-like fields (input attribute plus schema validation).
  - New `autoPlaceholder` (default `false`) and `prefillFromUrl` (default `true`, as before) props. The form sets `noValidate` so the schema's accessible messages are not pre-empted by browser bubbles.

  **DataPageShell / PageHeader**
  - `DataPageShell`: `emptyDescription`, and `header="toolbar"` (the header's actions without the title block), built on `PageHeaderOptions.showTitle`.

  **genesis-core**
  - `ResourceFormFieldDef.maxLength`; `useResourceForm` options `autoPlaceholder` (default `true`, unchanged) and `prefillFromUrl` documented; `useResource` option `keepPreviousData`.

  **Behaviour changes to check on upgrade**
  - `resource`-mode `ResourcePage` now requests up to 1000 rows instead of 25 (set `resourceOptions.defaultPerPage` to keep a smaller page, or use `pagination="server"`).
  - `ResourceForm` no longer generates "Enter …" placeholders unless `autoPlaceholder` is set (select prompts stay).
  - The peek stays open after a built-in edit save instead of closing.
  - `useViewPreference` no longer writes the default to storage on mount; only an explicit choice is stored. It reads storage through `useSyncExternalStore`, so SSR hydrates against the default.

## 1.3.0

### Minor Changes

- 9667f9a: **Data Studio P1 contract** (docs/DATA-STUDIO.md P1). Additive; a **minor**.

  - **genesis-core:**
    - `ResourceSchema` gains `labelField`, `relations` (`ResourceRelation`: `one`, `many`, or `through` a junction) and `createFields`.
    - `ResourceAccess` gains optional `create`, `delete` and `history`, each with a reason in `reasons`.
    - `ProviderCapabilities` gains optional `multiSort`, `create`, `delete` and `history`.
    - `ListParams.sorts` sorts by several fields.
    - `DeleteParams.expectedVersion` version-checks deletes.
    - `CreateResult` and `DeleteResult` carry an optional `audit`.
    - New optional `DataProvider.history(resource, { id, limit })`.
  - **genesis-ui:**
    - `ResourcePage` gains `capabilities` (`{ search?, sort? }`): a control the data source can't serve is hidden, not left to error (decision 9).
    - `DataFilters` gains `showSearch` and `showSort`.
    - `ResourceColumnDef.editable` and `accessor` now reach `DataTable` in client-side mode too.

- a642bc0: **Data Studio P2 contract and the sheet grid.** Additive; a **minor**.

  - **genesis-core:** new optional `DataProvider` methods.
    - `updateMany` and `deleteMany` run in one transaction and are exact: all rows change or none do, and `BulkResult.failures` lists every row that failed.
    - `importRows` adds rows, with a dry run that lists every row that would fail.
    - `undo` makes a compensating write from an audit entry.
    - New types: `BulkChange`, `BulkResult`, `RowFailure`, `ImportParams`. `ProviderCapabilities` gains `import` and `undo`.
  - **genesis-ui:**
    - **`@marktiderman/genesis-ui/sheet-grid`** (new subpath, **Experimental**): `SheetGrid`, a spreadsheet grid with virtualized rows.
      - Keyboard: an active cell and range, and Enter, F2 or typing to edit.
      - Copy and paste go through the system clipboard as TSV (`parseTsv`, `toTsv`), so they round-trip with Sheets and Excel.
      - Delete clears the range, and Ctrl/Cmd+Z undoes.
      - Each cell shows a saving or failed state; `SheetCommitError` marks only the cells that failed.
      - It follows the WAI-ARIA grid pattern.
      - `@tanstack/react-virtual` is an **optional** peer, needed only by this subpath (DATA-STUDIO.md decision 20).

- 69d7f90: **Data Studio P3 contract, and a movable KanbanBoard.** Additive; a **minor**.

  - **genesis-core:**
    - New optional `DataProvider` methods: `runAction` (a row action at the row's version), `comments` and `addComment`.
    - New types `RowAction` and `RecordComment`. `ResourceSchema.actions` lists the row actions the user may run. `ResourceAccess` gains `comment` and `reasons.comment`. `ProviderCapabilities` gains `actions` and `comments`.
    - `FieldSchema.label`: what a person calls the field.
    - `AuditEntry.action` may now be `"run"`, with `rowAction` naming the action. Code that switches on `action` exhaustively should add the case.
  - **genesis-ui:** `KanbanBoard` gains, all opt-in:
    - `getKey`, for stable card keys.
    - `onMoveItem`: cards drag between columns, and each card gets a **Move to** menu that does the same from the keyboard.
    - `getItemLabel`, which names the card in that menu.
    - `KanbanColumn.total` (the badge shows it when a column is paged) and `renderColumnFooter` (e.g. **Load more**).

- 69d7f90: **The Data Studio turns on in any app, for every table.**

  - **genesis-cli:** `genesis studio init` writes one migration to review (the studio's `NOINHERIT` login and the audit trail), the server and a page, then prints the remaining steps. The server is a Next.js route, or a Supabase Edge Function for Vite and Lovable apps.
  - **studio-server:**
    - **`supabaseStudio({ url, database })`:** the handler for a Supabase project in one call.
    - **`databaseDecides()`:** every table, every action, bounded by the user's grants and row-level security. `who` defaults to any signed-in, non-anonymous user.
    - **No version trigger needed.** A table without a trusted version column is checked against a fingerprint of the row's readable values (`VersionField.kind: "row"`), so it's editable and stale edits are still refused. A configured `versionField` that can't be trusted still makes the table read-only.
    - **Policies are read too.** A granted table that no row-level security policy lets you update, insert or delete shows that action as off, with the reason, instead of failing on every try.
    - **CORS:** the handler answers preflights for `allowedOrigins`, so it can run on another origin.
    - **`supabaseAuth` inside the local Supabase stack** (`http://kong:8000`) also accepts the browser's localhost issuer. Hosted projects keep the exact issuer check.
    - **`createSupabaseStudioProvider(supabase)`** in `/client`: it sends the session's token and reports user changes.
  - **studio:**
    - `router` is optional (the page's query string), and no `sessionKey` is needed with a provider that reports its session.
    - **`standalone.css`:** every class the studio uses, prebuilt, for apps without Tailwind v4. Its small reset applies only inside the studio and its pop-ups, and the app's own theme variables win.
  - **core:** `VersionField.kind` may be `"row"`.

## 1.2.0

### Minor Changes

- 8b251da: **One schema model in genesis-core** (DATA-STUDIO.md decisions 11–13, 30). Additive; per `docs/FRAMEWORK.md` rule 5, a **minor**.

  - **`@marktiderman/genesis-core/schema`** (new, React-free subpath; also on the root barrel): `FieldSchema`, `ResourceContract`, `DataRow` and `StorageType`, promoted from the switchboard. A field now carries its storage `type` plus an optional `widget` hint (the existing form `FieldType`), `dbType`, `nullable`, `hasDefault`, `generated`, `enumValues`, `references`, and per-user `permissions` (`{ read, update, reason? }`). `ResourceContract.key` is `string | readonly string[]` for composite keys. New: `ResourceSchema` (a contract plus `access` and an optional trusted `version` field), `ResourceSummary`, `ProviderCapabilities`, `AuditEntry`, and `keyFields` / `encodeRecordKey` / `decodeRecordKey`, which carry a composite key through the existing `Identifier` slot as a canonical string.
  - **`DataWriteError` / `isDataWriteError`** with a `WriteOutcome` (`conflict`, `gone`, `forbidden`, `invalid`, `audit_failed`, `unauthenticated`, `error`) — also exported from `/provider`.
  - **`DataProvider`** gains optional `describe`, `listResources` and `capabilities`; `UpdateParams` gains optional `expectedVersion`; `UpdateResult` gains optional `version` and `audit`. Existing providers are unaffected.
  - **genesis-switchboard:** `FieldSchema`, `FieldType`, `DataRow` and `ResourceContract` are now **deprecated aliases** of the core types (`FieldType` → `StorageType`). The Level-bound contract is `SwitchboardContract` (core's `ResourceContract` plus `sourceOfTruth`, with a single-field `key`). The aliases stay until the next major. The published types inline the core definitions, so genesis-core stays an optional peer.

### Patch Changes

- 1a9d899: Release-pipeline only, no code changes. This version is published by CI through npm Trusted Publishing, which now requires the `npm` GitHub environment (main only).

## 1.1.2

### Patch Changes

- 7cfc703: First publish from the new public repo. No functional changes — every package's current version already matches what's published from the predecessor repo, so this bump is required before this repo's release workflow can publish anything at all (npm rejects republishing an existing version).

## 1.1.1

### Patch Changes

- e1e5b94: Fix `useOne` sharing one cache entry across different `select` projections.

  `useOne(resource, id, { select })` keyed its query on `[resource, "detail", id]` only. `select` is part of the _request_ — two callers asking for the same row with different projections get different rows back — so leaving it out of the key made them collide. Whichever mounted first won for the whole `staleTime` window (five minutes under `GenesisProvider`'s defaults), and the second silently rendered a record missing the joined fields it had asked for: no error, no refetch, no refetch-on-mount, just absent data. The key is now `[resource, "detail", id, select]`.

  `useResource`'s list key has always included `select` — it keys on the whole `params` object, which carries it — so this was the one place the projection was dropped. That asymmetry is the evidence it was an oversight rather than a decision.

  **Patch, not minor or major.** No signature changes, no option changes, no return-shape change; `useOne` accepts and returns exactly what it did. The only observable difference is that a query which previously served another projection's row now fetches its own — a defect being removed, which is what a patch is for. There is no persisted-cache migration to worry about: react-query keys live in memory for the life of the page, so the worst an upgrade costs is one extra fetch per distinct projection on first mount.

  Found while building `ResourceDetailPage` (`@marktiderman/genesis-ui`), which exposes `select` as a prop so a detail route can join its relations. Shipping that prop on top of the broken key would have handed every consumer a cache collision that looks like missing data, so the fix belongs here rather than being worked around in the component.

## 1.1.0

### Minor Changes

- c3d1c7e: `useResource`'s `defaultFilters` now resyncs whenever its _value_ changes (order-independent deep-equality, not just identity), not just on first render. Previously the initial `defaultFilters` array was only read into state once via `useState`'s initializer, so a caller whose scope/audience changed on an already-mounted, already-enabled hook (e.g. switching teams without a remount) kept querying with the stale filters — consumers were working around this with an app-level `useEffect` + `setFilters` re-sync. The resync now happens during render, so a filter change already applies before that render's fetch goes out.

  This covers filters _changing_ after mount; it can't help a hook whose `defaultFilters` starts `undefined` while the real value is still resolving — `undefined` is inherently ambiguous between "this caller doesn't use `defaultFilters`" and "not ready yet," so a caller in the latter case must also gate `enabled` on that same readiness signal for its very first fetch to be scoped correctly.

  `createSupabaseProvider` now accepts a new, separate `SupabaseClientInput` type for its `client` parameter — deliberately looser than the existing public `SupabaseClient` type, which is unchanged. A real `@supabase/supabase-js` client's generic, table-typed `PostgrestQueryBuilder` never structurally matched `SupabaseClient`'s `from()` return type, forcing every consumer to pass their client through an `as never` cast. `SupabaseClientInput.from()` returns `unknown` instead, which any real client satisfies without a cast; `createSupabaseProvider` narrows to the internal query-builder shape itself, once, right after each `from()` call. `SupabaseClient` keeps its original, stricter shape for any caller that types its own client against it directly.

## 1.0.0

### Major Changes

- e972635: Rename the npm scope from the old pre-public scope to `@marktiderman` across all Genesis packages: `genesis-*` → `@marktiderman/genesis-*`.

  The data-layer package additionally shortens its name to `@marktiderman/genesis-switchboard` (dropping the redundant `data-` prefix while keeping the `genesis-` family prefix consistent with the other packages).

  **Breaking change.** Consumers must update every import specifier and dependency entry (e.g. `genesis-ui` → `@marktiderman/genesis-ui`, and `genesis-data-switchboard` → `@marktiderman/genesis-switchboard`). Per npm best practice the previous pre-public-scope names will be `npm deprecate`d with a pointer to the new names once the `@marktiderman/*` packages are published. The legacy `genesis@2.0.0` umbrella package under the old scope is unaffected (separate lineage).

## 0.1.1

### Patch Changes

- 00b2743: First publish from the canonical `marktiderman/genesis` repo. Bumps the existing `@marktiderman/genesis-*` v0.1.0 packages (originally published 2026-04 from prior fork repos PRD-07 Phase A6 retires) to v0.1.1 with the canonical genesis-repo content. Consumers install with zero auth: `pnpm add @marktiderman/genesis-core`. Each publish emits a Sigstore provenance attestation linking the tarball back to this commit + the workflow run via OIDC. Publishing infrastructure: Changesets + `changesets/action` + `.github/workflows/release.yml` using **OIDC Trusted Publishing** (no NPM_TOKEN secret; short-lived token issued at publish time via GitHub Actions identity).
