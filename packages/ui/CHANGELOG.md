# @marktiderman/genesis-ui

## 3.6.1

### Patch Changes

- 127840e: Keyboard handlers no longer throw on a keydown that carries no `key` (browser autofill sends
  these): the command palette's Cmd/Ctrl+K hotkey, the form builder's undo shortcut, a form page's
  letter shortcuts, the sheet grid's type-to-edit and the feedback shortcut read `key` with `?.`.
- e91d650: A widget tile's value is a `<div>`, not a `<p>`: a loading widget put its `Skeleton` (a `<div>`)
  there, which is invalid inside `<p>` and raised a hydration warning on every server render.

## 3.6.0

### Minor Changes

- da50ac8: Declared actions on the web (ADR 0030, stage b). `ResourceView` and `RecordView` take `actions`: a list of `defineAction` definitions, merged with the resource's defaults and the view's own actions under one id `<resource>.<verb>` (an app's action with a taken id replaces it). A `one` action shows in the row menu and the record header, a `many` action in the bulk bar, a `none` action in the toolbar, each run through core's `createActionRunner`: availability (hidden, or disabled with a reason screen readers hear), its form for input, its confirm, one run, the list refreshed, and a bulk run's outcome listed item by item. `ActionsProvider` lets `CommandPalette` offer the actions on show: `none` actions while their screen is mounted, `one` actions while a screen shows a record; `useRegisterActions` and `useActionCommands` do the same for a screen or palette of your own, and `CommandPaletteItem` takes `disabled` and `description`. `useActionSurface` and `ActionButton` draw an action anywhere else. `useConfirm` takes a `testID`. `useListActions` runs on the runner and is deprecated; its behaviour is unchanged except that a bulk run that skips or fails rows now also lists them in a dialog. RecordView's confirm before a view action now opens a moment after the click (test id `<testID>-confirm`, unchanged).

### Patch Changes

- Updated dependencies [da50ac8]
  - @marktiderman/genesis-core@2.26.0

## 3.5.1

### Patch Changes

- 633b78f: Site editor fixes from a walk-through:

  - The canvas lays a page out at the device's width (desktop 1280, tablet 768, phone 390) and scales it to fit; the device toggles work, and the section toolbar stays readable.
  - A list item still being filled in no longer shows a raw validation error: the rest of the section draws, with a note naming the unfinished item; problems read in plain words ("Items › 3 › Question: fill this in.").
  - The Photo grid and Logo row start with sample pictures drawn inline instead of broken images; the check flags a sample picture left in a section.
  - A form section picks from the host's forms (`listForms`), and `checkSite`/`publishSite` flag a form that doesn't exist.
  - The app chooses what those two checks do (`checks: { sampleImages, missingForms }`): block, warn or off; left out, they warn.
  - A Blog page template (the post page with its Post section and the latest posts).
  - The editor's panels follow the theme's light and dark tokens; check messages drop developer terms; a page titled with the site's name isn't named twice in its title.
  - Form embeds served over http from this computer are framed, for local development.
  - genesis-ui: `BreadcrumbLink` with `asChild` renders its child instead of nesting an anchor.

- ac7e01b: SKILL.md: `allow-grew` applies in an app that turned the doctor's `process` pack on.

## 3.5.0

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

### Patch Changes

- Updated dependencies [ce112e7]
  - @marktiderman/genesis-core@2.25.0

## 3.4.0

### Minor Changes

- 3ed4df7: Pieces a consumer app built for itself, now in Genesis:

  - `ConfirmDialog`: the confirm step in front of any action. The button names the action, `tone` is `"destructive"` by default (`"default"` for a step that can be undone), it stays busy while `onConfirm` runs (Escape and Cancel wait, a double press runs once), closes when it resolves and shows the failure in place when it rejects. `ConfirmDeleteDialog` is now this with a delete's words (same props and test ids).
  - `useConfirm()`: `{ confirm, dialog }`; `await confirm({ title, confirmLabel, onConfirm })` answers `true` once the action ran and `false` on Cancel, on a second ask, or on unmount.
  - `CopyButton`: copies a value and says "Copied", or that it failed (never silently), on the button and to screen readers; `onCopy` replaces the clipboard write, `iconOnly` names it by its label.
  - `OutcomeList` and `outcomeCounts`: what a bulk action did to each item (`ItemOutcome`: done, done with a note, or failed with why), under a counted summary.
  - `ColorInput` (`@marktiderman/genesis-ui/color-input`) and `normalizeHexColor`: the system colour picker behind a swatch, with the hex beside it to type or paste.
  - `DetailPanel` takes a body of its own with no record (a drawer about anything), `eyebrow` (a word above the title), `actions` in its header, and `width="xl"`; opening focuses the panel itself, not its first action, and closing gives focus back to the control that opened it.
  - `AppShell` takes `sidebarClassName` and `sidebarStyle` for the desktop sidebar, and `contentPadding={false}` for a page that runs edge to edge.

  New words in the messages: `copy.*` and `outcome.*`.

- f608598: Component gaps a consumer app hit:

  - `CardAction`: what acts on a card (a link, a menu, a picker) beside its title. In `CardHeader` the header becomes a grid with the action on the right, level with the title. `CardHeader` spaces its rows with `gap` instead of `space-y` (the same 6px).
  - `CardTitle` takes `size="sm"` (1.125rem) for a card that is a section inside a page. The default stays 1.5rem, now the `card-title-size` component token, so an app style can set it; a `className` size still wins.
  - `Tabs` takes `defaultValue` as optional, as Radix does, so it can be controlled (`value`, `onValueChange`).
  - `Chip` takes `onRemove` (and `removeLabel`): an × after the label, for a picked person, an applied filter or a tag. Not with `onSelectedChange`.
  - `relativeTime`'s compact style says a time ahead in its own words ("in 5m", new `time.inMinutesShort` and `time.inSecondsShort`) instead of "now".
  - `RelativeTime` shows `fallback` (default "—") for a missing or unreadable value instead of "null" or "Invalid Date"; takes `style="compact"`; and with `seconds` counts the last minute in seconds ("12 sec ago") on a one-second clock shared by every such time on the page. `relativeTime` takes `seconds` too, with the new words `time.secondsAgo`, `time.inSeconds` and `time.secondsShort`.
  - `ToggleGroup type="single"` is a radio group (Radix): a test pins it.
  - `AlertDialogAction` and `AlertDialogCancel` are at least 44px tall on a touch screen (`pointer-coarse:min-h-11`, as `Button`), so `ConfirmDialog`, `ConfirmDeleteDialog` and every alert dialog's buttons meet the touch-target size; they were 40px.

- eb2c149: Server components:

  - `cn` is server-safe again. `utils.ts` reached the client messages module (for `fillMessage`), which could put `cn` in a "use client" chunk, so a server component rendering a presentational primitive (`Card`, `Table`, `Input`, `Textarea`) got a client reference. `fillMessage` lives beside the catalogue now (`messages-en.ts`) and is still exported from the same places.
  - `@marktiderman/genesis-ui/themes` is server-safe: `AppearanceProvider`, the one client part, is its own chunk (also at `@marktiderman/genesis-ui/themes/appearance`), so `defineAppTheme`, `appShellBrandProps` and the starters run in a server component.

  `extendClassMerge(extension)` teaches `cn` the app's own utilities (tailwind-merge's `extendTailwindMerge` configuration), so a class like `text-title-lg` or `shadow-theme-card` isn't dropped as a conflict with `text-foreground` or `shadow-sm`.

### Patch Changes

- 1ff2991: Actions (ADR 0030, stage a; beta). `@marktiderman/genesis-core/actions`:

  - `defineAction`: one definition for an operation a person runs, on nothing, one item or many (`target`), with its words, `available` (hidden, or disabled with a reason; a hint, never a security check), `confirm`, `run` (given the provider and the viewer), `outcome` for a bulk run, `invalidates`, `success`, `emits` and `undo`.
  - `defineEvent`: a committed fact an action `emits`, recorded by the database function in the write's transaction (the table lands with the `audit-log` feature).
  - `resourceActions(view)`: a resource's default `create`, `update` and `delete` as actions, guarded by the view's `can`, worded by its copy, run by the provider's writes; configured by verb (`false` leaves one out). `withActions(defaults, own)` lets an app's own action of the same id replace a default.
  - `actionsOfView(view)`: a view's named actions (and their bulk forms, reporting each row's outcome) as definitions.
  - `createActionRunner`: the one runner (availability, confirm, run once per action and target, outcome, invalidate, `onActionEvent` for analytics); `ActionRegistry` finds actions by id. `useAction(def)` (`@marktiderman/genesis-core/hooks`) runs one from a drawer, a wizard or a button.

  A provider's `WriteEvent` carries `action` when the write was `runAction`; the Supabase provider now sets it (it reported a plain update and dropped the name).

  genesis-ui's `ItemOutcome` (OutcomeList) is now genesis-core's type, re-exported unchanged.

- Updated dependencies [1ff2991]
  - @marktiderman/genesis-core@2.23.0

## 3.3.0

### Minor Changes

- 55a887e: `InboxRowMenu`: a row's actions as the web offers them, a More button opening a menu (destructive items in red). It's the twin of the phone's swipe and long-press menu. InboxPage's default row draws it, and a row of your own (the `row` slot) draws it the same way. Each item is `<testID>-action-<id>`, unchanged. An action a guard refused (`reason`) stays in the menu, dimmed, with its reason beneath it and in its accessible name (`Delete: <reason>`), as on the phone; choosing it runs its `onPress`, which explains instead of acting.

  `InboxPage` draws an `InboxItem`'s `muted` and `pinned` as on the phone: a bell-slash and a pin beside the time (one group at the row's end), the unread count or dot in gray when muted, and both said to a screen reader after the title (`mutedLabel`, default "Alerts off"; `pinnedLabel`, default "Pinned").

### Patch Changes

- Updated dependencies [47bdd79]
  - @marktiderman/genesis-core@2.21.0

## 3.2.2

### Patch Changes

- 90972ca: Stepper: a step's label and description render in blocks, not paragraphs, so they can hold block content such as a `Progress` under each step (before, a `Progress` there nested a `<div>` inside a `<p>`). Web only: NativeStepper still takes strings. Progress is announced as a `progressbar` with `aria-valuemin`, `aria-valuemax` and its clamped `aria-valuenow` (a value that isn't a number counts as 0), named "N% complete" unless you pass `aria-label`.

## 3.2.1

### Patch Changes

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

- Updated dependencies [f934d70]
  - @marktiderman/genesis-core@2.20.0

## 3.2.0

### Minor Changes

- 5d6b970: Sub-navigation at any depth. Every node in the navigation trail draws its own children by its `subNav`, so a tabbed node inside another shows a second, quieter tab row (`SubNavTabs variant="secondary"`). A third tabbed level folds the outer rows into a breadcrumb picker (`SubNavBreadcrumb`), so there are never more than two rows. An outer level shows only while one of its items is the way to the current page.

  New `subNav` values:
  - `"list"`: a list beside the page (`SubNavList`). On a phone it is a list page on the level's own page, then the item with a link back to the list.
  - `"hub"`: cards on the level's own page, one per child, under the page's own title and intro (`SubNavHub`). One column on a phone.

  An item for a list or hub level's own page (a "General" or "Overview" at its path) doesn't count as an open child: that page still shows the phone's list page or the hub's cards. A page with no children of its own under a `"sidebar"` level keeps that level's children in the sidebar and the phone's drawer. An app theme's `layout.subNav` takes `"list"` and `"hub"` too.

  Phones:
  - `options.phoneTabs`: `"bottom"` (default, as before) makes the first tab row the bottom bar. `"top"` keeps tab rows at the top as a row you swipe, and the bar keeps the app's own items.
  - A second row is a segmented control (`SubNavSegmented`) in both modes.

  AppShell takes `headerItems`, the top bar's links. They're drawn at the end of the top-tabs bar, in a thin row above the page on other wide layouts, and in the phone's drawer.

  What changes for you (sub-navigation is `@stability Beta`): a node with `subNav: "tabs"` now keeps its tab row on a child page reached through one of its items. Before, the child page showed only its own items.
  - **Wide screens:** the parent's row shows above the child's, which becomes a quieter second row, and the content's "← parent" link is left out when that parent's row already shows.
  - **Phones, with the default `phoneTabs: "bottom"`:** the bottom bar carries the parent's row (the outermost tab row), not the child page's own items. Its back item goes to the parent's own parent (an app's `parentNavigation` still wins), and the child's items become a segmented control at the top of the page.

### Patch Changes

- Updated dependencies [5d6b970]
  - @marktiderman/genesis-core@2.19.0

## 3.1.0

### Minor Changes

- 45cfac6: Declared data access (docs/DATA-ACCESS.md). The Supabase provider takes per-resource `writes` (named database functions for create, update and delete, called with `p_values` / `p_id` / `p_expected_version` unless `args` names them), `actions` (named row actions, now served by `runAction`) and `table` (a declared opt-in to raw table access, with its `why`). `access: "declared"` makes the declarations binding: an undeclared read or write, or a resource missing from `resources`, is refused with a message that names what to declare; the default (`"open"`) refuses nothing and writes exactly as before. On a declared provider a table create or update asks for the row's `id` (and its version) only in its response and reads the record back the way the resource reads (an update over a `source` without `writeColumns` still reads the table's row first, with `table.read`, to learn its columns); a `writes` function that returns an id reads back the same way in either mode. `runAction` is served only when some resource declares an action, and `capabilities().actions` says which; `ResourceView` and `NativeResourceView` hide a view's actions for a resource whose provider runs none, and until the provider's capabilities arrive, and run an action (from a list row, a bulk selection or a record page) at the version the row was read at (`expectedVersion`), so a row changed since is a conflict where the provider checks it. A `{ fn, args }` write function on a versioned resource whose `args` takes no context is reported (it can't pass the expected version on). `accessRules` (`@marktiderman/genesis-core/testing`) turns one function's access rule into runner-neutral test cases, allowed and refused, and `expectAccessRulesCover` fails for each function the provider's options declare without a spec (pass it the specs the cases are registered from) (`declaredFunctions` lists them). The doctor adds `data/declared-access` (a provider left open, a table write in app code) and `data/access-rule-tests` (a Supabase provider with no `expectAccessRulesCover` test), and the generated agent guide states the pattern.

  Features: declared-data-access

### Patch Changes

- Updated dependencies [45cfac6]
  - @marktiderman/genesis-core@2.18.0

## 3.0.0

### Major Changes

- fc8db97: The responsive contract (docs/RESPONSIVE.md):

  - **Lists answer to their own width.** `ResourceView` measures its frame (`useListWidth`, from the `use-list-width` hook). A list is narrow on a phone (viewport below 768px, as before) and also when its frame is under 40rem (`LIST_NARROW_REM`), such as a side panel on a wide screen. A responsive default (`{ mobile, desktop }`), or an app's `ResourceViewDefaultsProvider phoneMode`, takes its narrow side there, and narrow card walls stack in one column. `phoneMode` now covers embedded lists as well as page lists. It measures the list's own root (`DataPageShell` takes a `rootRef`), so no wrapper is added and a parent's spacing still reaches the list.
  - **A narrow panel keeps its own view pick.** A pick made while a list is narrow only by its frame is stored apart from the same list's pick at full width.
  - **A list row keeps what the screen drew itself.** A column with a screen's own cell (ResourceView `cells`, or `keepInList` on a ResourcePage column) stays in the narrow list row. On the title column its cell is the row's title; any other such column shows beside the first three.
  - **Default list rows and cards are never buttons themselves**, since a cell may draw a link. A row opens from its own Open button (`resource-list-row-open`) and a card from its title (`resource-card-open`); a click elsewhere on either still opens it, and a click on a control inside never does. With `detail="none"` they are plain.
  - **Side sheets fill a phone's width** below `sm` (`max-sm:w-full`) and stay `w-3/4 sm:max-w-sm` from there. AppShell's drawer and the inbox's views sheet stay `w-72` on a phone; the inbox's context sheet is full width there.
  - **Tabs** are at least 44px wide on coarse pointers, as well as 44px tall.
  - **PageHeader actions:** beside at least 10rem of title (its icon included) they keep their size and the title truncates, as before. When they can't fit, they move to their own line and wrap within it instead of pushing past the edge.
  - **Focus stays clear of bars** (WCAG 2.4.11): AppShell's scroller keeps a scroll padding the size of the phone's bottom bar, and of the sticky header when the window scrolls (set on `<html>` while the shell is mounted); DataTable's rows keep a scroll margin the height of its sticky pager and of its sticky header; with `navigation: "top-tabs"` the window keeps the top bar's height too.
  - **`touchTarget`** (exported beside `cn`) is an invisible 44×44px hit area on coarse pointers. Switch, Checkbox, RadioGroupItem, pressable Chip and ChipGroupItem use it. On touch, RadioGroup and ChipGroup space their items (unless you set a gap) so hit areas don't land on neighbours, and DataTable's selection column is 56px.

  What changes for you (docs/MIGRATION.md has the full entry):

  - **A `phoneMode` app's embedded lists change.** They now open as rows or cards on phones and in narrow panels. A list that must stay a table there sets `mode="table"`. A person's own pick of view still wins everywhere.
  - **Your own side-sheet width now applies from `sm` only.** A right or left `SheetContent` you gave a plain `w-*` (`w-80`) is full width on phones. Add `max-sm:w-*` to keep it narrow there.
  - **Default rows and cards open from their own button.** A default list row or card is no longer a `role="button"` with a tab stop of its own: a row has an Open button, a card's title is a button. Tests that click the row or card still work; tests that focus it and press Enter, or find it by `role="button"` with its title as name, should use the Open button or the title.
  - **Touch spacing grows.** RadioGroup and ChipGroup items sit further apart on touch screens, unless you pass your own `gap-*`.
  - **Selectable tables are wider on touch.** The selection column is 56px instead of 40px, so pinned columns move 16px and the table's minimum width grows by as much.
  - **A gallery view's list and table no longer get the gallery's item click.** Rows open from their own Open button, once.

## 2.36.0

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

### Patch Changes

- b3001d4: Features: data-provider, resource-view-sheet, support-helpdesk, client-layer
  Follow-ups to the lists release's review.

  - **Core.** `SourceArgsContext.takeIn(field)` takes an `in` (or `eq`) filter's values out of the query, for a function that filters by a list. A `pages` source's count asks the function for `page_limit: 0`, which it answers with one row carrying the count.
  - **Support.** Migration 0018's `support_agent_queue` is now `support_agent_queue(tenant, inbox_view, statuses, page_limit, page_offset)`: `statuses` applies before paging, and `page_limit` 0 returns the count alone, with no message preview built. It drops the overload an earlier draft of 0018 left, `(uuid, text, integer, integer)`. `supportQueueSource()` passes the list's status filter, so the Open segment's page and every segment's count stay paged. A text search or a sort other than newest activity still reads every ticket in the segment, by design (about 130 to 210 ms a page at 5,000 tickets).
  - **Web.** A sheet save queued behind another is checked against the row as that save left it, so a row the first save locked refuses the second.
  - **CLI.** `boundAsParameter` doesn't bind a name only read in a computed destructuring key (`{ [String(contract)]: other }`).

- Updated dependencies [34842f5]
- Updated dependencies [dfe6adf]
- Updated dependencies [601fac2]
- Updated dependencies [0c1a3ca]
- Updated dependencies [b3001d4]
- Updated dependencies [34842f5]
  - @marktiderman/genesis-core@2.17.0

## 2.35.1

### Patch Changes

- cd2d239: The catalog names the look-and-feel pieces, so `genesis agents` writes them into an app's guide (and `genesis catalog` lists them): custom views, view types of your own, record pages (open modes and the document template), widgets, the shell's navigation style and frame, DocumentPage, appearance preferences, and an organization's brand.

  The TimePicker row names its `timeZone` prop and points at the README's TimePicker section, beside the rule for a time of day in a form; the calendar, board and gallery rows write `<ResourceView mode="…">` as code, so a rendered guide keeps it.

- Updated dependencies [cd2d239]
- Updated dependencies [e7c1f1a]
  - @marktiderman/genesis-core@2.16.1

## 2.35.0

### Minor Changes

- a6b65a9: Features: ui-twins
  A web twin for every genesis-ui-native component that had none (ui-parity.json), with the phone component's props: `Banner` and `InlineAlert` (the Alert, tinted, with dismiss and actions), `ChoiceCard` (the RadioGroup's item, or with `multiple` a checkbox), `ChipGroup` with `ChipGroupItem` (the toggle Chip on Radix's ToggleGroup, `multiple` or `single`), `Combobox` (Command in a Popover), `NumberInput` (a spinbutton with − and + on the InputGroup, with a ref, `name` and `onBlur` for a form; a typed number is rounded to `precision` when it is committed), `RangeSlider`, `Stepper`, `TimePicker` (an "HH:MM" string or a Date, read on the browser's clock once hydrated or on a given `timeZone`, keeping its calendar day on that clock across a daylight-saving change; named by its visible label and the time; typed times read as on the phone), `WhatsNewSheet` (a dialog that rises as a sheet on a phone-width screen) and `NotificationsPage` (day headings counted in the browser or on a given `now` and `timeZone`, unread rows, Mark all read). Each takes its behaviour from `@marktiderman/genesis-core/headless`.

  `Slider` draws a thumb per value and takes `thumbLabels`. SortableList, ChartContainer's ChartStyle, StatCard's trend, FieldArrayRenderer, WizardForm and FileUploadField now use the same genesis-core rules as their phone twins; what they render is unchanged.

  A new doctor rule, `times-use-time-picker` (warn, new files), points a browser `<Input type="time">` at TimePicker. `InputOTP` strips the spaces, dashes and dots of a pasted code, as the phone's does.

### Patch Changes

- d0b5676: InboxPage rows shrink to their list (`min-w-0`), so a long title truncates instead of widening the row past a narrow panel such as the support messenger's sheet. The support messenger says where the answer will come (`copy.messenger.awaitingReply`) under a conversation support hasn't answered yet.
- Updated dependencies [a6b65a9]
  - @marktiderman/genesis-core@2.16.0

## 2.34.0

### Minor Changes

- 56aba49: App brands, app styles and app themes (ADR 0018): how an app looks, as pieces that combine freely. An app brand (`data-app-brand`) is colours and typefaces; an app style (`data-app-style`) is every component's size, shape and parts, with colours only from roles, so any brand goes with any style. An app theme bundles a brand, a style and a layout under one name.

  - genesis-design-system: `@marktiderman/genesis-design-system/app-styles` exports `defineAppBrand` (a brand, `roles`, `fonts`), `appBrandCss`, `appBrandVariables`, `appBrandContrastProblems`; `defineAppStyle` (`tokens`/`darkTokens`, `parts`/`darkParts`, raw `css`), `appStyleCss`, `appStyleVariables`; `COMPONENT_TOKENS` (including the base `radius`) and `THEME_PARTS`. `themes/genesis.css` declares every component token at the value genesis-ui's classes had. Seven starter brands and seven starter styles ship in matching pairs (`tracker`, `repository`, `checklist`, `notebook`, `press`, `journal`, `arena`) in `themes/starter.css`; every brand reaches WCAG AA light and dark.
  - genesis-ui: core components and the AppShell read component tokens in place of fixed sizes, shapes and weights (unchanged at the defaults; a `className` still wins), and mark their parts with `data-slot` plus `data-variant`, `data-size`, `data-active`, `data-side` and `data-density`. New `@marktiderman/genesis-ui/themes`: `defineAppTheme` (`brand`, `style`, `layout`, each optional), `appThemeAttributes`, `appShellOptionsFromTheme`, and seven starter themes (`STARTER_THEMES`, `getStarterTheme`, `withPairedBrand`).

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

### Patch Changes

- 5f9f52c: Agent guidance: extend a close Genesis piece, invent freely in the app.

  - **genesis-cli.** The guide `genesis agents` writes no longer tells an app to write a gap up for Genesis before inventing. It now says: when a Genesis piece is close and does the same job, extend it (a prop, a variant, a slot, or your own component that wraps it), never a parallel copy; when nothing does the job, invent it in the app, with nothing written up or approved first, and add it to `docs/genesis-upstream.md` when Genesis should have it. The catalog gains a row for the first case. `local-primitives` now says where the app's own components go. Run `genesis agents` after upgrading; `agent-guide-stale` warns until you do.
  - **genesis-ui.** `EXTENDING.md` gains "Your own components" (a wrapper around a Genesis component, and an invention of the app's own), and `SKILL.md` gains "When the ladder doesn't reach".

- Updated dependencies [234414b]
- Updated dependencies [a5a8fdf]
- Updated dependencies [1e435fb]
  - @marktiderman/genesis-core@2.15.0

## 2.33.0

### Minor Changes

- 9c33383: Doctor: a sanctioned path for defensible customizations, one finding per element, and a ratchet that counts.

  - **Declared extensions.** A package rule may declare extension points (`extensible`: the Genesis exports an app may build on in ways the rule doesn't recognize), and an app records a file that uses one in `doctor.extend: [{ rule, file, buildsOn, reason, upstream? }]`. Unlike `allow` (debt, which only shrinks), an extension is a reviewed decision, bounded three ways: only package rules with declared points can be extended, at those points (built-in rules such as `deprecated-import` can't); it covers only the findings its file had when declared (under `--base`, a file with more than at the merge base reports them all); and a new one is an `extension-added` info, listed with its reason in the report's summary (`extensionsAdded` in `--json`) for the pull request's review, which is where it is accepted. `allow-grew` and `rules-weakened` don't count it. `reason` needs at least six words and 40 characters, `file` is one file (no globs), `extension-invalid` (error) refuses one outside the rule's points, whose file doesn't import `buildsOn` from a Genesis package or doesn't use it (renders or calls it, or passes the slot prop on its element), whose `buildsOn` is what a package rule replaces, or that the doctor flags in that file, and `stale-extension` (warn) reports one whose file no longer has the finding. (The key is `extend` because `extensions` already lists the file extensions to scan.)
  - **One finding per element.** Findings of different rules on the same file, line and subject (an app's own rule and a package rule on the same element) are reported once, at the higher level, with every rule id in the finding's new `rules` field and in the report.
  - **Count-based ratchet.** Under `--base`, a ratcheted rule's findings keep their level only in a new file or in a file that now has more of them than at the merge base; an edit to a file with old debt no longer makes all of it due. Counts are per rule and file. A renamed or moved file keeps its count (git's rename detection); a copy's findings are new debt. The base counts come from the changed files as they were at the merge base; only the package rules run again when they are all that's counted, and never the build, the database contract or Figma. When git can't read them, a changed file keeps every level, as before. An unreadable base now also fails a config with `extend` (`ratchet-skipped`).
  - **Package rules:** a new `unless.inside` exempts elements, not files: a forbidden element nested inside one of its elements, or inside an app component the file imports that renders its `{children}` inside one. Tags in strings and template literals don't count. A rule with `extensible` or `unless.inside` needs this genesis-cli (an older one skips it with a `package-rules-invalid` warning).
  - **genesis-ui:** `ui/records-use-record-view` no longer flags `ResourceHeader` and `AppShellPageHeader`, Genesis's own parts for the page around one publishable thing; it still flags `DetailPage`, except inside `BuilderLayout` (directly or inside an app component around it), which replaces the file-wide `BuilderLayout` exemption. `ui/lists-use-resource-view` and `ui/records-use-record-view` declare their extension points.

## 2.32.1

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

## 2.32.0

### Minor Changes

- fcf81d4: Opt-in brand roles, backward compatible: `CanonicalBrand` gains optional `dark` (dark-mode roles that `brandRoleVariables`, `resolveTokens` and sites themes resolve from), `signal`, `accents` (`--brand-accent-<name>`, `theme.accents`), `gradients.primary` (`--brand-gradient-primary`, `theme.buttonGradient`) and `typography.display` (`--font-display`, `--font-weight-display`, `--font-numeric-display`, `theme.display`). New `brandExtraVariables`, `brandGradientCss` and `useOptionalTheme`. `Button` / `NativeButton` gain `variant="gradient"` (falls back to the primary), and new `TierBadge` / `NativeTierBadge` take a tone from `accents`. A brand that sets none of these renders exactly as before.
- b53d341: genesis-chat's web `ChatThread` and `ChatInbox` now sit on genesis-ui's `ThreadPage` and `InboxPage`, with chat's rows and composer in their slots. Their props are unchanged.

  - `ThreadMessage` takes an optional `jumpId`: the id `jumpTo` names a message by, when that isn't its `id`. Both `ThreadPage`s honour it, and web `ThreadList` takes `jumpId`, as `NativeThreadList` already does.
  - Web `InboxPage`: Home and End go to the first and last rows. Web `ThreadList` no longer chains its scroll to the page around it.
  - What a chat reader sees change on the web: the pill says "Jump to latest" whenever they've scrolled up, instead of "New messages" only when one arrived. A message of yours from another device no longer pulls them to the bottom; what they send here still does. A jump that can't load says the load failed, not that the message is gone. Inbox rows have dividers, and are one tab stop that moves with the arrow keys, instead of one stop each. `ChatInbox` shows cached rows when a refresh fails, instead of the error. A screen reader hears "Loading" while a thread's first page loads, instead of "Loading messages".
  - Test ids: `genesis-chat-scroller` is `genesis-chat-thread-page-messages`, `genesis-chat-announcer` is `genesis-chat-thread-page-messages-announcer`, `genesis-chat-new-pill` is `genesis-chat-thread-page-jump-latest`, and `genesis-chat-thread-loading` is `genesis-chat-thread-page-messages-loading`.

  Chat now needs genesis-core 2.13.0 and genesis-ui 2.32.0.

- 3d601c8: `Rating` takes `size="touch"` (a 44px target), `tone` (`warning`, the default, or `primary`), `clearable` (default true), `disabled`, `getItemProps` and the root's own attributes (`aria-*`, `data-*`, handlers). forms-web's star question is now `Rating`, with the same names, targets and colour; the stars' icon is Rating's.
- 3d601c8: What building a support inbox on the layouts asked for. Nothing changes for an app that doesn't use these.

  - `InboxLayout`: below `lg`, a button over the list opens `views` in a sheet (`activeViewLabel` names the chosen one). `thread` can be a function that gets `{ contextToggle }` to place the Details toggle in its own header, and then no row is spent on it from `md` up. A `thread` element keeps the row as before.
  - `ThreadAttachment` takes `kind` (`image`, the default, or `file`) and `name`. A file shows its name and opens `uri`: on the web, http(s) with its host beside the name, or a `blob:` as a download; on the phone, http(s), and a local file only on your own message.
  - `ThreadPage`, web and native: `error`, `errorTitle`, `errorBody`, `onRetry` and `retryLabel`. The `empty` slot gets `actionLabel` and `onAction`.
  - `ThreadComposer` carries `modesLabel`, and `NativeComposerBar` takes it too, as `ComposerBar` does.
  - The web layouts' docs and genesis-ui's README say what Tailwind needs to see the package's classes.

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

- 5286e29: `Chip` takes `selected`, `onSelectedChange` and `disabled`: with `onSelectedChange` it is a filter chip, a toggle button with `aria-pressed`. New `TabBar` (`@marktiderman/genesis-ui/layout`): a bottom tab bar with any number of items, where past `max` (5) the last slot is "More", opening a sheet with the rest; a badged tab is named with its count, as AppShell's bottom nav does. AppShell's phone bottom nav and `TabBar` split with genesis-core's `splitTabBarItems`.

### Patch Changes

- 5d145c4: DataTable's pager wraps its controls, so it no longer pushes a phone's page wider than the screen.
- Updated dependencies [b53d341]
- Updated dependencies [80e6b92]
- Updated dependencies [3d601c8]
- Updated dependencies [f342c0d]
- Updated dependencies [65b3063]
- Updated dependencies [3a5703c]
- Updated dependencies [29554ef]
  - @marktiderman/genesis-core@2.13.0

## 2.31.1

### Patch Changes

- 753891c: `usePersistedUiState(key, initial, { parse, serialize })` (`@marktiderman/genesis-core/hooks`) keeps a piece of UI state in the app's storage adapter: SSR-safe with no hydration flash, in step across every hook on the key and across tabs, never writing the default, and keeping a value storage refused while mounted. A `null` key is plain state. genesis-ui's AppShell (collapsed sidebar, options), PageHeader (options), DataTable (column visibility, order, widths), InboxLayout (context panel), `useSavedViews` and `useViewPreference` now use it, each under its existing storage key, so saved choices carry over; they also follow the storage adapter `GenesisProvider` is given instead of reading localStorage directly.
- Updated dependencies [753891c]
  - @marktiderman/genesis-core@2.12.0

## 2.31.0

### Minor Changes

- fc40349: The chat dock. `@marktiderman/genesis-chat/web` adds `ChatDockProvider`, `useChatDock` and `ChatDock`: conversations that stay open while people move around the app.

  - **Wide screens:** up to three windows bottom-right, or as many as fit, with the rest behind a "+N" menu. Each window is a thread and composer that minimizes to a bar with its unread count. Opening a fourth replaces the one used longest ago.
  - **Narrow screens:** one side sheet with a keyboard-navigable switcher, and an unread bubble.
  - **Expand** opens the conversation on the app's Messages page.
  - **Panels:** `openPanel` opens anything else in the dock, such as a help desk messenger, and `updatePanel` keeps its unread count live.
  - **Out of sight:** a minimized window or a hidden tab keeps its thread mounted, with read-marking paused. A draft survives minimizing, and nothing is marked read behind the viewer's back.
  - **Focus:** opening a window focuses its composer. Escape minimizes and leaves focus on the window's bar.
  - **Restoring:** open conversations are kept per signed-in person and restored after hydration, so server-rendered pages don't mismatch. `forgetChatDock` clears them on sign-out.

  `ChatThread` takes `markRead` (default true) and `autoFocus`.

  `AppShell` takes a `dock` slot, fixed bottom-right outside the scrolling page and lifted clear of the phone's bottom bar. That's where `ChatDock` goes.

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

- dcf2b4f: Gallery primitives in the patterns tier, with the same props and defaults as their native twins (`GALLERY_DEFAULTS`):

  - **`GalleryGrid`:** justified rows or a fixed-column grid. Grid tiles are square by default; `aspectRatio` sets a ratio, or `"item"` uses each photo's own. Off-screen rows skip layout.
  - **`GalleryCard`:** a cover with overlaid badges and actions. A clickable card is named by its title and described by its subtitle and badges.
  - **`Lightbox`:** a full-screen viewer with prev/next, a counter, a caption and keyboard control.
    - `renderMedia(item, index)` replaces a picture with a video or a compare view.
    - A picture with no `alt` is named by its position.
    - At an end, focus moves to the other arrow.
    - `labels` changes its words.
  - **`LiveIndicator`:** a pulsing live pill.
  - **`Rating`:** read-only, or chosen on Radix's `RadioGroup`; re-clicking the chosen star clears it.

  Features: media-gallery, rating

- 00ac05c: Board mode: a move that meets someone else's change opens `ConflictSheet`, showing their column beside yours. **Keep my version** sends the move again at the version their change left; **Take their version** (or closing the sheet) leaves the card where their row puts it. A screen with `onMoveError` still gets the conflict itself, and the sheet doesn't open. A conflict that comes back after the board has gone (a route change mid-save) is toasted rather than dropped. The board's columns scroll inside a strip, and a fade at either edge shows when there are more columns that way.

  Features: resource-view-board

- 80a52f2: Board mode, from its review:

  - A move narrows by the screen's own `can` as well as the view's guard, and the screen's `resourceOptions` (`invalidates`, `onError`, `onUpdateSuccess`) apply to it. A move stays pessimistic.
  - A card either guard refuses has no handle or menu and can't be dragged (the new `KanbanBoard` `canMoveItem`), instead of being refused after the drop.
  - While a card's move is saving the card is dimmed and a second move of it is turned away, so it is never sent from the column it is leaving.
  - A yes/no board filters its columns by `true` and `false`, not the strings (`useBoardColumns` `toValue`).
  - A row that shows on two loaded pages of a column is drawn once (`useBoardColumns` `getKey`). Studio's board passes it too.
  - A bad screen `board={…}` override warns in development and shows the view's own block, instead of throwing.

  Features: resource-view-board

- 992b788: Board mode for lists: `<ResourceView view={tasksView} mode="board" />` shows a view's rows as cards in a column per value of one field, and moving a card writes that field.

  - **genesis-core:** a view's `board` block (`ViewBoard`): `field` (an enum or a yes/no field), `columns` (which values, in order; default the field's choices, then "No value" when it can be empty), `cardFields` and `limits` (work-in-progress limits by value). `defineView` checks every name and value; `boardProblems` and `boardChoices` check a screen's overrides the same way. `view.column(name)` resolves one field as a column preset would, for a card's fields.
  - **genesis-ui:** `mode="board"` on ResourceView, drawn by the new `ResourceBoard` (`board={…}` overrides the view's block and adds `onSelect`, `renderCard`, `onMoveError`, `perPage`). Each column is one paged `getList` under core's list keys, inside the viewer's scope and the screen's filters. A move is the resource's own `update(id, { [field]: value })`, so the provider's write rules apply and a versioned resource's check refuses a stale move; a refused move leaves the card where it was and says why. `useBoardColumns` is the loader on its own, for boards over rows that aren't one view's. `KanbanColumn.limit` shows a column's count against its limit ("4 / 3") and says when it's over. The `lists-use-resource-view` doctor rule also accepts a KanbanBoard fed by `useBoardColumns`, and `genesis catalog` points a board at `mode="board"`.
  - **genesis-studio:** the board loads through `useBoardColumns`, the same loader ResourceView's board uses. No change in what it shows.

  Features: resource-view-board

- 00ac05c: Gallery mode for lists. A view's `gallery` block (`defineView`: `image`, `width`, `height`, `caption`, `alt`, `rowHeight`) makes `mode="grid"` a photo per row in justified rows, in place of cards: ResourceView draws it with GalleryGrid, NativeResourceView with NativeGalleryGrid, and both pack the rows with genesis-core's `justifyRows`. A screen's `gallery` prop overrides the block or adds one. Pressing a photo opens the row as a card does; paging, search, the peek and the table and list views are unchanged, and a screen's own `slots.grid` still wins. `view.galleryItem(row)` gives the row as a `GalleryItem` (an empty `src` when it has no image, drawn as a placeholder), and `galleryProblems` checks a block. A ResourcePage grid slot can opt in to its open handler with a static `opensItems = true`, as the gallery does; other grid slots get exactly what they did before.
- 00ac05c: Touch screens and reduced motion:
  - **44px targets on touch screens.** Buttons of every size, tab triggers, inputs, select triggers, select options and menu items are now at least 44px on a touch screen (a coarse pointer). A mouse keeps the compact sizes. The sizes are `min-` sizes, so a screen's own `h-8 w-8` icon button grows on touch too.
  - **No zoom on focus.** Inputs and textareas keep 16px text on a touch screen, an iPad included, so iOS Safari no longer zooms in on focus; only a mouse gets 14px from `md` up.
  - **Reduced motion.** `styles.css` stops every animation and transition when the person asks their device for less motion. Spinners still turn.
  - **DashboardPage.** Two stat cards side by side on a phone, not one per row.
  - **SettingsPage.** On a phone the section links are one compact row of 44px links that scrolls sideways, instead of a full list that filled the first screen. The sticky rail starts at `navAt`, and a section that is jumped to clears the phone header.
  - **New doctor rule.** `ui/overlays-fit-the-phone` warns when an app sizes a dialog or sheet in `vh`.
  - **Contract doc.** `docs/MOBILE.md` is the mobile contract.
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
- 00ac05c: The justified gallery layout has one home: `@marktiderman/genesis-core/gallery` exports `GalleryItem`, `GALLERY_DEFAULTS`, `GalleryTileAspect`, `justifyRows`, `galleryItemRatio`, `DEFAULT_GALLERY_RATIO` and the `JustifiedRow`/`JustifiedTile` types. genesis-ui and genesis-ui-native re-export them under the same names, so existing imports keep working, and the native copy (with the test that kept it in step) is gone.
- 00ac05c: A placeholder tile (an item with no image) in a gallery that isn't clickable or selectable is named for screen readers as an image, by its `alt`, then its `caption`.
- 00ac05c: `Lightbox` and `NativeLightbox` show no "1 / 1" counter for a single picture.
- 00ac05c: `RecordView`'s and `NativeRecordView`'s settings sections save through the resource's write path (`useResource`'s `update` with `{ expectedVersion }`) rather than calling the provider directly. The version a save starts from is unchanged: the row the edit started on, and after a save, the version that save left. What changes is that the version a save commits now goes into every cached copy of the row, and a save sent while another of the same record is in flight is checked against the version that one commits. So a board move or list edit of the record right after a settings save is no longer refused as a conflict with that save.

  Features: data-offline

- 976a058: Board mode: two moves of one card sent before the board re-renders (a fast Alt+→ Alt+→) no longer both go through; the second is turned away while the first saves. `KanbanBoard`'s `canMoveItem` is documented as whether an item can be moved at all; a move that should wait is refused from `onMoveItem`, so keyboard focus stays on the card's handle.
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

- Updated dependencies [00ac05c]
- Updated dependencies [9765abf]
- Updated dependencies [00ac05c]
- Updated dependencies [00ac05c]
- Updated dependencies [00ac05c]
- Updated dependencies [992b788]
- Updated dependencies [00ac05c]
- Updated dependencies [00ac05c]
- Updated dependencies [eb441f9]
- Updated dependencies [00ac05c]
  - @marktiderman/genesis-core@2.11.0

## 2.30.0

### Minor Changes

- 8ced6d0: `AuthForm`: four fixes.

  - **Before hydration**, a server-rendered form's submit is disabled (drawn as enabled, so nothing changes on screen) and the form is `method="post"`. An early click or Enter no longer sends the browser's GET, which dropped what was typed and the `next` value and could put the email in the URL. A client-only render is ready at once.
  - **`notice`**: a notice above the form's first step, drawn with `Alert`. Pass `{ kind: "reset-link-expired" | "provider-cancelled" | "account-deleted" }` for the catalogue's copy (`auth.notices`), a `message` of your own, or a plain string. An expired link is announced as an error, the others politely; `tone` overrides it. New types `AuthFormNotice` and `AuthFormNoticeKind`.
  - **`offerCodeOnConfirm`** (opt-in, default off): with `"email-code"` in `methods`, the "check your email" screens after a magic link and after sign-up offer "Enter the code instead" (`auth.enterCodeInstead`), which opens the code step for the same email. For someone in an embedded browser, where the link opens in another browser.
  - **Code copy**: `auth.codeSent` and `auth.codeSentIfAccount` no longer read "a 8-digit code": they now say "We sent a code to {email}. It has {length} digits." `codeLength` is documented as having to match the project's `otp_length`, and in development a refused code logs a hint to compare the two. genesis-supabase's docs say the same.

- 3678bbb: `AuthForm` and `createAuthFormClient`: provider redirects, sign-up fields, a texted code, and the email beside a new password. Everything that changes what people see is opt-in.

  - **Provider redirect** (genesis-supabase): `createAuthFormClient` takes `providerRedirectTo` (a string, or a function of the provider's id) and `providerQueryParams` (a record, or a function of the provider's id), passed to `signInWithOAuth` as `redirectTo` and `queryParams`. An app no longer overrides `signInWithProvider` to set them. `emailRedirectTo` sets where the emailed links (a magic link, the sign-up confirmation, and by default the reset link) come back to, apart from `redirectTo`.
  - **Sign-up fields** (opt-in): `signUpFields={["full_name"]}`, fields of your own (`{ name, label, … }`), or a slot (`({ values, setValue, disabled }) => …`). Their values go to `client.signUp` as `data`, which genesis-supabase passes as `options.data` (the user's metadata). Without it `signUp` gets no `data`, as before.
  - **A texted code** (opt-in): the `"phone-code"` method in `methods` asks for a phone number, texts a code (`client.sendPhoneCode`, on Supabase `signInWithOtp({ phone })`) and checks it in the same code step (`client.verifyPhoneCode`, `verifyOtp({ phone, token, type: "sms" })`). Both calls are optional on `AuthFormClient`; a client without them leaves the method out. New copy: `auth.phone`, `phoneHint`, `phoneCodeSent`, `sendPhoneCode`, `usePhoneCode`, `useDifferentPhone`, `fullName`, `errors.phoneRequired`, `errors.phoneInvalid`, `errors.fieldRequired`, `errors.over_sms_send_rate_limit`, `errors.sms_send_failed`, `errors.phone_exists`.
  - **The email beside a new password**: in `mode="new-password"`, a known email (`initialEmail`, else the new optional `client.currentEmail()`, which genesis-supabase reads from the session) is in the form as a hidden `autocomplete="username"` field, so password managers save the new password with its account. Nothing changes on screen; `showAccountEmail` (opt-in) shows it read-only.

- 0aae5e3: ResourceView's calendar mode: a weeks switch, a toolbar slot, all-day rows stored as UTC midnight, and a colour per lane.

  - `calendar.weeksOptions` (`[1, 2, 4]`) adds a weeks switch beside `layouts`' switch, for every layout but `month`. Its pick is kept as the layout's is: with `onWeeksChange` the screen owns it (`weeks`), else the calendar does. Opt-in.
  - `calendar.toolbar` puts the screen's own controls (a Print button, a mode switch) beside the switches: a node, or a function given `{ layout, weeks, anchor }` (`ResourceCalendarToolbarState`). Opt-in.
  - Bug fix: an all-day row (`allDayField` true) stored as instants at UTC midnight, as Google's API and most sources write one, showed on the day before for a viewer behind UTC. Such a row is now read on UTC, so it stays on its day on every clock, and the window asks for a day more each side so one on its edge loads. Rows stored as days were already right and are drawn with no zone arithmetic; other all-day instants (midnights on the viewer's clock) still read on the viewer's clock.
  - `laneColor(i)` (`/data`): a distinct, theme-aware colour for any lane index. The five chart tokens first, then colours made from them in OKLCH and deepened toward `--foreground`, so lane six no longer repeats lane one and contrast against the background rises rather than falls. EventCalendar's `colorLanes` (and the calendar's `colorLanes`) gives each lane with no colour of its own `laneColor(i)`; off by default, so nothing changes until a screen turns it on.

- 6c76b5e: ResourceView gaps a consumer app found while adopting it. Every new behaviour is opt-in.

  - **ResourceForm from a view.** `<ResourceForm view={tasksView} …>` opens the form ResourceView would, with no list around it: the same fields (one builder, `useViewFormFields`, now exported from `/data`), links as pickers, the viewer's scope and a single-value `filter` filled hidden on create, and the view's noun and `copy.form` words. `filter`, `defaults` and `scoped` work as on ResourceView; `fields`, `title`, `submitLabel`, `description` and `noun` still win. `resource` is optional when a view is given. A view's fields are the whole form even when empty (core's `useResourceForm` takes `inferFields: false` for that), and a value the `filter` fixes is never replaced from the URL (`ResourceFormFieldDef.fromUrl: false`, which ResourceView's own form now sets too).
  - **Calendar mode.** A view's `calendar` block takes `durationField` and `durationUnit` (`minutes`, `hours`, `days`): a row with no end runs from its start for its duration. `phoneLayout` (`"agenda"`, say) is the layout below 768px until the person picks one; unset, phones are unchanged. The screen's `calendar` takes `classNameOf(row)` and `statusOf(row)`, so a cancelled event can be struck through, with words read out and printed, rather than dropped; `EventCalendar`'s `CalendarEvent` takes `className` and `status`. `defineView` checks the new keys.
  - **Calendar subtitle (fix).** Calendar mode now shows the screen's `subtitle`, else the view's `copy.subtitle`, under its title, as the list does; it used to drop it.
  - **A link picker's order.** `fields.<link>.link.orderBy` is `"view"` (the linked view's `orderBy`, a `position` say) or `{ field, direction }`. Unset, a picker sorts by name as before. `relation.orderBy` on a hand-written relation field and `useLinkOptions`' target `orderBy` do the same; web's RelationField and native's link picker both send it.

### Patch Changes

- e3e7e9c: Two list fixes. Both are bug fixes to how existing chrome draws, not design changes, so neither is opt-in:

  - **DataTable's pager** is pinned to the bottom of a scrolling table, but drew translucent (`bg-muted/30`), so rows scrolling under it showed through. It now draws opaque (`bg-card`, with the table's rounded bottom corners).
  - **ResourcePage's default list row** added its own padding, bottom border and hover on top of the ones DataGrid's list wrapper already draws, so list rows had doubled padding, two dividers and two hover tints. The row now adds none, and each is drawn once by the wrapper. A `renderCard` you pass is unchanged.

- Updated dependencies [6c76b5e]
  - @marktiderman/genesis-core@2.10.0

## 2.29.0

### Minor Changes

- 0cdd586: Print a calendar per person: `PrintableAgenda` prints one sheet per lane for a week (each lane's own events by day, every day listed, the app's `sections` under each week, a page break per sheet), and `PrintButton` opens the browser's print dialog and hides itself on the page. `lanes` is required and titles each sheet (a lane's key is an id, never a title); `headingLevel` sets the sheet's heading. Each event shows its start and end ("9:00 – 10:30 AM", in the locale's range form), "until 2:00 AM" on the last day of an overnight one, and the zone when the clock shows a time twice. No blank page after the last sheet. `PrintButtonProps` is exported. A calendar view prints these sheets from its own rows with `calendar={{ print: { sections } }}`, and AppShell leaves its navigation off printed pages and stops clipping the content to the screen. Messages `calendar.print` and `calendar.weekOf`.

  Features: resource-view-calendar

- eb9cbc4: Forms: custom words, an empty-state create button, and keyboard focus that lands somewhere useful.

  New, and changing nothing unless used:

  - `ResourceForm` takes `submitLabel` (the submit button's words, over "Create" / "Save") and `description` (read out with the title, over the catalogue's `form.createDescription` / `form.editDescription`).
  - `ResourcePage` `formTitles` also takes `createSubmit`, `editSubmit`, `createDescription` and `editDescription`, and a view's `copy.form` takes the same four (genesis-core `ViewCopy`); `ResourceView` merges the screen's over the view's, per entry, as it does the titles.
  - `ResourcePage` `emptyCreate` (opt-in): an empty list that nothing filters shows its create button in the empty state instead of the header, and leaves out the search and sort row. Any search, status or filter, or `emptyFiltered` (the screen narrows the list itself, say with a tab), keeps the button in the header and the filter row. An `emptyState` action still wins.
  - `ResourcePage` `createdToast` (opt-in): after the built-in form creates a row, a "Created {name}" toast with an Open action that opens it as a row click would, with focus moved to Open; Tab, Escape or the toast closing returns focus to New. Needs a mounted `<Toaster />`. New catalogue words: `form.created`, `form.createdUnnamed`.

  Fixes, on by default:

  - Closing a `ResourceForm` dialog or sheet (Cancel, Escape or a save) hands focus back to what had it when the form opened, usually the host's New or Edit button. It fell to the page body before, because the form opens from the host's own button rather than a Radix trigger, so a keyboard user started again from the top of the page.
  - A `ResourceForm` dialog or sheet resets to its defaults before its fields mount (a page form is drawn with its fields at once, on the server too). The form stays mounted while closed and, with `shouldUnregister`, its values start empty, so with some react-hook-form versions a field registering corrected the dirty state during render and React logged "Cannot update a component while rendering a different component". The reset runs in a layout effect, before paint, and nothing typed is lost (no field is registered yet).

- 5ae3b1a: List options, opt-in except the fix below.

  - `ResourceViewDefaultsProvider sizeColumns`: each table column gets a width for what it shows (a badge 130px, a number 96px, a date 120px, other text 140px), the record's name column takes the spare width, and the table keeps room for every column, scrolling sideways below that. Unset, columns share the width as before.
  - `DataTable minWidth`: the narrowest the table may be before it scrolls sideways. `"auto"` is each column's pixel width plus 200px for each column without one; a number is that many pixels.
  - `ResourcePage compactWhenShort` (and `ResourceView`): an embedded list with ten rows or fewer and nothing filtering it drops its search and sort row, Columns bar and pager. Past ten rows, or while anything filters it, they come back.
  - `pagerJumps` on `ResourcePage`, `DataTable` and `ResourceViewDefaultsProvider`: first and last page buttons, "Page n of m" in the table's own pager, and "Previous page" / "Next page" as the arrows' names; on a phone the page pager shows only the arrows. New messages: `page.first`, `page.last`, `page.previousPage`, `page.nextPage`.

  Fix, on by default:

  - A `DataTable` cell keeps what it draws inside its column (`overflow-hidden`; inline editors excepted). Under the table's fixed layout, a long value in a custom-rendered column (an email of 226px in a 122px column) was drawn over the next column's text. The ellipsis on one line stays `clipCells`.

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

- 224375f: Web sign-in: `AuthForm` in genesis-ui and its Supabase client in genesis-supabase.

  - **genesis-ui**: `AuthForm` (root and `/patterns`), the form inside `AuthPage`. Modes `sign-in` (password, magic link or emailed code), `sign-up`, `forgot-password` and `new-password`, controlled or not. The code step is `InputOTP` (`one-time-code`), verifies on the last digit and resends after a cooldown. Provider buttons from a list or from `client.providers()`. Every call goes through the `AuthFormClient` it is given; failures show the catalogue's copy for the error code (the new `auth` part of the UI messages), else the generic line, never the server's text (that goes to `reportError`, as does a throw), announced and tied to the field the code is about. Without sign-up, an email with no account is answered as sent, in neutral copy. "Check your email" takes focus; the code field stays focusable while it verifies. Every field is labelled with the autocomplete password managers need.
  - **genesis-supabase**: `createAuthFormClient(supabase, { url, publishableKey, redirectTo, resetRedirectTo })`, that client on the app's Supabase client (`signInWithPassword`, `signInWithOtp`, `verifyOtp`, `signUp`, `resetPasswordForEmail`, `updateUser`, `signInWithOAuth`), never throwing, also with `throwOnError: true`; a missing session is `session_not_found`, and without sign-up an unknown email is answered as sent. `fetchAuthSettings` reads `/auth/v1/settings` for the OAuth providers turned on (only those in `SUPABASE_OAUTH_PROVIDERS`) and whether sign-up is closed, with a 5-second timeout and an optional `signal`, and refuses a secret key.

### Patch Changes

- a25a997: ResourceView's calendar mode now honours the list's options. `resourceOptions.enabled` holds the requests while a screen waits on its scope. `resourceOptions.select` is sent with both requests, so joined columns show. `live` subscribes and refetches as a list does. The list and the calendar build their filters and peek from one place, so they can't drift. In development, a `select` that leaves out the calendar's own fields warns. "+N more" no longer disappears once opened: it becomes "Show fewer". Focus stays put when it opens (it moves to the first revealed event, or stays on the toggle) and when PageDown leaves a lane the next week doesn't have (it goes to the same day in the first lane). A bad `timeZone` throws a `ResourceView(resource): …` error. The lanes layout buckets events once, so moving focus is fast with thousands of events. Lanes from a link (`laneBy` on a field with `references`) show the linked row's words, never the raw id. Studio's calendar is busy while a new month loads. Focus also stays in the grid when new data removes the focused lane. The last day of an overnight event says when it ends ("until 2:00 AM") instead of "All day". A change of scope or filter no longer shows the previous scope's rows while it loads; only a move of the window keeps them up. The open peek follows the row's current data, after a save or a refetch.
- Updated dependencies [a25a997]
- Updated dependencies [7cf7951]
- Updated dependencies [708dd1e]
- Updated dependencies [8946a6f]
- Updated dependencies [eb9cbc4]
- Updated dependencies [ebf31da]
  - @marktiderman/genesis-core@2.8.0

## 2.28.0

### Minor Changes

- d2c47c2: `AppShell` on a phone. Two visible changes, so check your app's phone layout:
  - **The bottom bar holds five slots at most.** The back item counts as one. An app with six or more bar items now shows the first four and a fifth slot, "More", which opens the rest in a bottom sheet. Before, every item was squeezed into the bar until labels clipped. More is highlighted when the current page is under it, and screen readers hear "More, includes the current page".
  - **The drawer is wider:** 18rem (was 15rem), at most 85% of the screen. Its rows and buttons are at least 44px tall.

  Also:
  - **The drawer is genesis-ui's `Sheet` (`side="left"`), so Radix runs the modal.** Focus moves in and stays in, including away from toasts and other portals. Escape closes only the topmost layer: a dialog or popover opened from the drawer closes first, then the drawer. Scroll locking doesn't shift the layout and stacks with other dialogs. Closing hands focus back to the menu button, also after a drawer link navigates. The drawer still closes on a route change and when the screen widens past the phone breakpoint, and the shell's keyboard shortcuts still stand down while it's open. Closed, the drawer is no longer in the page at all, rather than kept off-screen and inert. When the screen widens with the drawer open, focus goes to the desktop sidebar's collapse toggle rather than the hidden menu button.
  - **The drawer's content mounts each time it opens.** What you pass in the user slot and the footer is mounted when the drawer opens and unmounted when it closes, so effects in them re-run on every open.
  - **The More sheet closes when the screen widens** past the phone breakpoint, and its scrim is hidden from that width up. Before, widening with it open left the page frozen under a scrim.
  - **Safe areas.** The phone header, drawer, bottom bar and More sheet pad clear of the notch, the home indicator and the side insets, for apps that run edge to edge (`viewport-fit=cover`).
  - **Reduced motion.** The drawer doesn't slide when reduced motion is asked for.
  - **New copy in the UI message catalogue,** under `shell`: `navigation`, `openNavigation`, `closeNavigation`, `expandSidebar`, `collapseSidebar`, `primaryNavigation` (the bottom bar's name), `more`, `moreDescription` and `moreCurrent`. The sidebar toggle's "Expand sidebar" and "Collapse sidebar", and the bottom bar's "Primary", were hardcoded before. Reword or translate them with `UiMessagesProvider`.

- cd02d94: Dialogs, alert dialogs, sheets and drawers fit a phone.

  What changes by default, for every existing overlay:

  - **Height caps in `dvh`.** `DialogContent` and `AlertDialogContent` are capped to the screen's height (`dvh`, inside the top and bottom safe areas on a phone) and scroll inside themselves, so the actions at the bottom can always be reached. Bottom and top `SheetContent` and `DrawerContent` are capped below the notch. `DetailPanel`'s dialog and `ResourceForm`'s fields use `dvh` where the browser has it (a phone's toolbar cuts `vh` off), and keep `85vh` and `60vh` where it doesn't. A caller's own `max-h-*`, padding, border or width on `DialogContent` still wins at every size.
  - **Safe areas.** Side sheets pad clear of the notch and the home indicator; bottom sheets and drawers pad above the home indicator. A dialog on a phone keeps its side gutters and stays clear of both.
  - **44px close buttons** on `DialogContent` and `SheetContent` (the icon is unchanged; its hit area grows).
  - **Reduced motion.** Overlays and their backdrops don't animate when reduced motion is asked for.
  - **`ResourceForm` on a phone pins Save and Cancel.** It already opens as a side sheet on a phone. The fields now scroll inside the sheet and the actions stay pinned at the bottom, above the home indicator, where before they sat after a `60vh` scrolling box inside a sheet that scrolled too, and scrolled out of reach. (iOS Safari's keyboard doesn't resize the viewport, so with the keyboard up the footer can still sit under it.) The sheet's header and footer gain a border line; its width is unchanged. This also applies to `layout="sheet"` on a desktop.

  - **Small visual changes.** Bottom sheets get `rounded-t-xl` corners. Every sheet scrolls inside itself (`overflow-y-auto`). The close buttons of dialogs and sheets show their focus ring for keyboard focus only (`focus-visible`), drop the open-state background, and sit about 2px closer to the corner. `DetailPanel`'s sheet and the chat thread's search sheet pad clear of the notch and the home indicator themselves, since their `p-0` replaces the sheet's.

  The dialog's position on a phone does not change: it is still the centred box.

  Added:

  - **`DialogContent mobileLayout`** (`"center" | "sheet" | "fullscreen"`, type `DialogMobileLayout`), opt-in per dialog. `center` is the default and today's layout. `sheet` docks the dialog to the bottom edge at full width on a phone, as tall as its content up to the top safe area. `fullscreen` fills the screen inside the safe areas, for long forms, editors and media. From `sm` up every layout is the same centred box.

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

### Patch Changes

- Updated dependencies [51a7b57]
- Updated dependencies [098f35e]
  - @marktiderman/genesis-core@2.6.0

## 2.27.0

### Minor Changes

- bc1bd20: A view can describe its calendar: `defineView(contract, { calendar: { field, endField, allDayField, laneBy, layout, weeks, weekStartsOn } })`, checked by `defineView` and read by every platform. ResourceView gains a calendar mode: `<ResourceView view={v} mode="calendar" />` places a view's rows by a date or timestamp field in a month grid, 1 to 4 weeks, a printable day-by-day agenda, or one lane per person. It asks the provider for the rows that overlap the visible window (long events that began earlier included), inside the view's scope and filters and under core's list keys so saves refresh it, and says "+N more" past its row cap (500 per request; two requests with an `endField`) and in busy day cells; lands timestamps on the field's display clock (its own zone, the scope's or the viewer's), with `timestamp without time zone` read as wall time; gives events with no lane an Unassigned lane; shows an event that spans days on each day, all-day events first; draws a dot per person (named for screen readers); moves between days with the arrow keys, Home/End and PageUp/PageDown, each day read with its event count; and opens the list's peek on click (or `calendar.onSelect`). `EventCalendar` and its placement helpers (`calendarWindow`, `placeEvents`, `readEventTime`, `windowBounds`…) are exported from `/data` for events that aren't one view's rows. `readEventTime` (stored dates and timestamps as calendar values) is in `genesis-core/dates`. Studio's month calendar is now drawn by `EventCalendar` and fetches the whole grid it shows.
- bc1bd20: `FileUploadField` takes react-dropzone 14 through 20; the peer range was `^14 || ^15`. Nothing in its
  use changed across those majors. On 19 and later, dropping several files on a single-file field
  keeps the first and reports the rest as too many, where 15 rejected them all.

### Patch Changes

- bc1bd20: Calendar follow-ups. A `layout` or `anchor` that isn't valid (a hand-edited URL) shows the month and today, with a warning in development (once per value), instead of crashing; configuration mistakes still throw. ResourceCalendar loads rows starting in the window and rows running into it as one query that neither overlaps nor misses anything, so a zero-length event at the window's first midnight is fetched and two windows' rows never mix. `expandRecurrence` checks `until` on a rule object and carries an `at` start's milliseconds to every occurrence. `genesis-core/errors` exports `isDevelopment()` for development-only hints.
- Updated dependencies [bc1bd20]
- Updated dependencies [bc1bd20]
- Updated dependencies [bc1bd20]
- Updated dependencies [bc1bd20]
  - @marktiderman/genesis-core@2.5.0

## 2.26.0

### Minor Changes

- f2154f1: The chart's `ChartTooltipContent` and `ChartLegendContent` type-check against Recharts 2 and 3 (the peer range stays `^2.12.0 || ^3.0.0`). `<Tooltip>`'s own props on the content keep the types of the installed Recharts, and payload entries take every field either version sets, so code that compiled before still does. New exported types: `ChartPayloadItem`, `ChartTooltipContentProps`.

### Patch Changes

- 41c1ccb: DataTable now runs on TanStack Table 9. Its props, exported types, sorting, pagination and virtualization are unchanged.

## 2.25.1

### Patch Changes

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
- 4516ead: `ui/lists-use-resource-view` accepts a `KanbanBoard` when the same file feeds it from `useResourceView` or `useResourceTable` and renders no other forbidden list, the catalogue's answer for a board over a list.
- c9fcb99: genesis-ui type-checks under `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature`; no behaviour change. Optional props an app may pass as `undefined` now say so (`?: T | undefined`), index-signature reads use brackets, and settings handed to hooks drop their `undefined` values first. genesis-forms-studio's `NavItemShape` widens `icon` and `disabled` the same way, so a `SubNavItem` still fits it under `exactOptionalPropertyTypes`.

  A consumer with `exactOptionalPropertyTypes` that copies one of these exported types into its own `?: T` fields may need to add `| undefined` there too: `filterProps.statusChips`, `ViewSettings.defaultSort`, the WorkspaceSwitcher slot props `shortcut` and `classNames`, and `SubNavItem.icon` and `children`. `packages/ui/tsconfig.strict.json` now runs in CI so the source stays strict-clean.

- Updated dependencies [a8c3ae8]
- Updated dependencies [9551c52]
- Updated dependencies [1ed0cba]
- Updated dependencies [84dc6c8]
  - @marktiderman/genesis-core@2.4.0

## 2.25.0

### Minor Changes

- 558da11: WorkspaceSwitcher: named parts and theming, badges, search, keyboard shortcuts and typed actions. Every addition is opt-in or additive: without the new props the switcher renders the same menu as before (same footer placement, and the classes it had). Three visible differences: each row carries `data-*` part attributes and a `group/workspace-item` class, and a row's hover and focus highlight now also recolors its second line for contrast.

  - Every element carries `data-scope="workspace-switcher"` and a `data-part`, with state attributes (`data-state`, `data-variant`, `data-kind`, `data-current`, `data-highlighted`). `classNames` adds a class per part; `slots`/`slotProps` (genesis-core's slot contract) replace or drop the `image`, `item`, `badge`, `empty` and `search` parts and pass props to the `trigger` and the `content` (whose `ref` is composed with the switcher's own).
  - `Workspace.badge` shows a count or status beside a workspace (or `renderBadge`); screen readers hear `badgeLabel` ("3 new") instead of the bare value. `Workspace.theme.accent` brands its tile and row through the new `workspaceThemeStyle`, built on `brandThemeStyle`.
  - `search` (opt-in; `"auto"` past seven workspaces, using core's new `filterWorkspaces`): the list becomes a combobox over a listbox, with arrow keys, Escape (which empties the box first, then closes), Enter (ignored mid-IME-composition and when nothing matches), `searchPlaceholder` and `emptyText`. In this mode `footer` must hold plain links or buttons, not menu items: `footer` also takes a function of the mode (`"menu"` or `"search"`), and `"auto"` stays a menu (warning in development) when the footer is not one.
  - `shortcuts`: a configurable shortcut opens and closes the menu, and Alt+1 to 9 (`jump: true`; never while typing) jump to a workspace in the menu's order (core's new `orderedWorkspaces`), through `onNavigate` (warns in development without it). `jump: "mod"` uses ⌘/Ctrl+digit, best effort only, since browsers keep those for tabs. Off by default; only the copy on screen answers.
  - `actions`: typed items at the bottom of the menu; `open`/`defaultOpen`/`onOpenChange`; `onSelect`.
  - `LinkComponent` is documented to pass `ref`, `id`, `role`, `aria-*`, `tabIndex`, event handlers, `style` and `data-*` through to its `<a>`, which the switcher's rows need.

### Patch Changes

- 70a7da4: List screens name their icon-only controls for screen readers: the sort menu ("Sort"), the clear-search button ("Clear search"), the rows-per-page menu and the previous/next page buttons. Two new copy keys, `filters.sort` and `filters.clearSearch`.
- Updated dependencies [558da11]
  - @marktiderman/genesis-core@2.3.0

## 2.24.1

### Patch Changes

- 93574a4: `@marktiderman/genesis-ui/router/react-router` now accepts React Router 8 as well as 7: the optional `react-router` peer range is `^7.0.0 || ^8.0.0`. The adapters use only `Link`, `useLocation`, `useNavigate` and `useSearchParams`, which v8 keeps unchanged, and their tests run on 8.5. React Router 8 needs Node.js 22.22+ and React 19.2.7+.
- Updated dependencies [86e8e26]
  - @marktiderman/genesis-core@2.2.1

## 2.24.0

### Minor Changes

- 5a0c1d2: A record's page is now a **record view**, so "workspace" can mean where the viewer is working (ADR 0004). `defineWorkspace` is `defineRecordView`, `ResourceWorkspace` is `RecordView`, `NativeResourceWorkspace` is `NativeRecordView` (with `NativeRecordViewMenu` and `getNativeRecordViewStackOptions`), and the `Workspace…` types are `RecordView…`. The components take `view` in place of `workspace`, as `ResourceView` does. The old names still work for one minor release, marked deprecated. The doctor rule `ui/record-pages-use-resource-workspace` is now `ui/records-use-record-view`: rename it in an app's config if the app sets its level. Message keys (`messages.workspace`) and default test ids (`resource-workspace`) are unchanged.
- 4e2d436: `WorkspaceSwitcher` (`@marktiderman/genesis-ui/layout`): the workspace picker for AppShell's sidebar header, collapsed rail and phone top bar, with app-set labels, pictures, rows and footer. AppShell gains `mobileHeaderSlot`, which replaces the app name in the phone's top bar.

  `ResourceView` now follows the viewer's scope by itself: inside a `ViewerScope` or `WorkspaceScope`, each of the view's `scope` keys filters the list (a list value, as in a roll-up, matches any of its values) and starts new rows. A screen's own `filter` wins over a scope key it also sets; `scoped={false}` opts a list out.

### Patch Changes

- Updated dependencies [5a0c1d2]
- Updated dependencies [4e2d436]
- Updated dependencies [0a4b8fd]
  - @marktiderman/genesis-core@2.2.0

## 2.23.0

### Minor Changes

- 2be81f2: ResourceView names records with the view's noun, so the count reads "1 goal" / "3 goals" and the form "New goal" / "Edit goal". Words override in steps: the resource name, the contract's `noun`, the view's `copy` (now with `form.createTitle`, `form.editTitle` and `count`), then the screen's props. New props: ResourcePage `noun`, `nounPlural`, `countFormat`, `formTitles`; ResourceForm `noun`; DataPageShell and PageHeader `entityNamePlural`, `countFormat`. New catalogue entries `page.countOne`, `page.countOther`, `page.countFiltered` and `form.*`. ResourceView passes each field's `nullable` and `hasDefault` to the form, and a `filter` value may be a list, sent as `in` and never used to start a new row.

  A screen `noun` without `nounPlural` gets that noun's plural, and a screen's `formTitles` and `countFormat` replace only the entries they name, keeping the view's others.

### Patch Changes

- 9a254df: Declares its doctor rules (`ui/lists-use-resource-view`: lists are a view rendered by ResourceView, with ResourcePage only inside a component that renders it; `ui/record-pages-use-resource-workspace`: route files with a `$param` or `[param]` segment or name, `.tsx` or `.jsx`, that build their own record header instead of rendering ResourceWorkspace; a list rendered on the page doesn't exempt it) and its primitives. SKILL.md's "Reach for this first" and "Data views without hand-rolling" now lead with `defineView` + `ResourceView`, `ResourceWorkspace` and `NativeResourceView`; ResourcePage is the escape hatch.

  Features: doctor-package-rules

- 298f8cd: Upgrading: ResourceView and NativeResourceView turn on the form's empty-input handling by themselves, from each field's `nullable` and `hasDefault` in the contract. Before upgrading, (a) regenerate contracts with this release's `genesis introspect`: contracts from an older CLI mark every view column `nullable: true`, so an edit that empties a view's NOT NULL text column would send null; and (b) give defaults to the parameters of any function a `create` rule calls with the whole row as named arguments, since a create now leaves out the keys of inputs left empty.
- Updated dependencies [9a254df]
- Updated dependencies [298f8cd]
- Updated dependencies [6e58627]
- Updated dependencies [5c80a38]
  - @marktiderman/genesis-core@2.1.0

## 2.22.1

### Patch Changes

- 2bd8b0d: DataTable tree mode: when `openColumn` names a column the viewer has hidden, no row renders an open button, so the expand arrow now stays a tab stop (before, it dropped out of the tab order and the tree couldn't be opened from the keyboard).

## 2.22.0

### Minor Changes

- 1bfdf53: Tree mode for lists. `<ResourceView tree={{ getParentId, defaultExpanded, cascadeSelect }} />` (and ResourcePage's `tree`) nests rows under their parent, built from the flat list: depth is computed, the table and list views draw an indent and an expand arrow in the first cell, a sort applies within siblings, search and the status filter keep each match's ancestors (muted), open state is uncontrolled (`defaultExpanded`) or controlled (`expanded`, `onExpandedChange`), and `cascadeSelect` opts in to selecting a row's descendants with it. The table is a WAI-ARIA treegrid (`aria-level`, `aria-expanded`, `aria-posinset`, `aria-setsize`; → opens, ← closes). Client data only: `pagination="server"` or `"cursor"` with `tree` throws. Grid, sheet and NativeResourceView don't draw trees yet.

  genesis-core/resource-view holds the logic, with no React: `treeRows`, `initialExpanded`, `setExpanded`, `cascadeSelection` and the `ResourceTree` type. `useResourceView` / `useResourceTable` surface it: `rows` are the visible rows in order and `tree` holds each row's node, the open set and `setExpanded`. genesis-ui exports `TreeIndent` (the indent and arrow) and the `DataTableTree` and `ResourcePageTreeState` types. See docs/RESOURCE-VIEW.md, "Tree mode".

  Features: resource-tree

- 4c5a9f4: Scope-neutral names. Genesis named one app's tenant ("practice") in its scope and clock APIs; it now names whatever the screen is scoped to.

  Breaking:

  - `ResourceScope.practiceId` is gone as a named key. Pass the app's own key in the open slot, as before: `scope={{ practiceId }}`, `scope={{ orgId }}`, `scope={{ leagueId }}`. Views read it as before (`scope: ["practice_id"]` reads `practice_id`, then `practiceId`). To read it typed, augment once: `declare module "@marktiderman/genesis-core" { interface ResourceScope { practiceId?: string } }`.
  - A view field's `timeZone: "practice"` is now `timeZone: "scope"`. `timeZone` is a closed type (`"viewer" | "scope" | TimeZoneName`, the new `TimeZoneName` being `"UTC"`, `"GMT"` or `Area/Location`), so `"practice"` is a type error, and `defineView` throws `ViewDefinitionError` on it (naming the codemod) and on any zone the runtime doesn't know, instead of drawing the column on the viewer's clock.
  - NativeResourceView's `practiceTimeZone` prop is now `scopeTimeZone`; `DisplayTimeZones.practice` is `DisplayTimeZones.scope`, and `resolveZone("practice", …)` is `resolveZone("scope", …)`; `resolveZone` throws on a zone it doesn't know.

  New: `ViewerScope` takes an optional `scopeTimeZone`, the IANA zone of whatever the viewer is scoped to, exposed as `useViewerScope().scopeTimeZone`. When it is absent or empty, the viewer's zone is used. An unknown zone throws in development; in production it is reported once with `reportError` and the viewer's zone is used (the exported `scopeClock` is the check). Web columns with `timeZone: "scope"` read on it (before, the web drew a practice-clock column on the viewer's clock), and NativeResourceView reads its own `scopeTimeZone` prop when given, else the `ViewerScope` value.

  Migrate in one step: `genesis upgrade` runs the `genesis-core-2-scope-names` codemod when genesis-core crosses 2.0.0, or run it by hand with `genesis codemod genesis-core-2-scope-names` (`--dry-run` lists the files). It rewrites `timeZone: "practice"`, `practiceTimeZone` (attribute or object key), `resolveZone("practice", …)` and DisplayTimeZones' `practice` in files that import a Genesis package, and prints the `ResourceScope` augmentation when a file reads `scope.practiceId` and nothing declares it. `genesis doctor`'s `removed-scope-name` rule fails until none are left.

  Migration notes: docs/MIGRATION.md, "Scope-neutral names".

- 314b7a1: Slot class props for parts a component draws for itself, merged after the defaults:

  - `DialogContent`, `AlertDialogContent` and `SheetContent` take `overlayClassName` for their backdrop, e.g. `<DialogContent overlayClassName="z-[60]" className="z-[60]">` to open a dialog above a side panel at `z-50`. Raise the content's `className` to the same layer, or the backdrop sits above the content and takes its clicks.
  - `Table` takes `containerClassName` for its scroll box (now `data-slot="table-container"`), so a sticky header can scroll inside it: `<Table containerClassName="max-h-96">`. `TableProps` is exported.

### Patch Changes

- Updated dependencies [1bfdf53]
- Updated dependencies [4c5a9f4]
  - @marktiderman/genesis-core@2.0.0

## 2.21.0

### Minor Changes

- ca5b9e9: - **Relation labels:** a link cell (`relation` hint) shows the linked row's words instead of its id, on web and native, including native's read-only link in the form sheet. The ids on a page go out as one `in` query per linked resource, never one per cell.
  - **`ViewField.labelField`:** names the linked row's field to show. Default: the linked resource's `labelField` (`describe`), else a `name`/`title`-like field. `defineView` refuses it on a field that isn't a link.
  - **A link never shows its raw id:** a linked row the viewer can't see, one that's gone, or a failed read shows `ViewField.missingLabel`, else the new catalogue word `common.hiddenLink` ("Not available") on web and native.
  - **`useRelationLabel(reference, id, { labelField })`** and `loadRelationLabel` in genesis-core, for any screen that shows a link: `undefined` while loading, `null` when there are no words.

### Patch Changes

- Updated dependencies [f2437dd]
- Updated dependencies [ca5b9e9]
  - @marktiderman/genesis-core@1.17.0

## 2.20.0

### Minor Changes

- a082e49: - **ResourceView `defaults`:** values a new row starts with, sent on create only and never a list filter.
  - **ResourcePage `onSaved(row, action)`:** runs after the built-in form saves.
  - **Fix:** an edit no longer sends a field that is read-only on edit (`readOnlyOnEdit`), so saving no longer fails on a column the person may not update. This covers ResourceView's locked fields and its filter-filled hidden fields.
  - **Fix:** an edit with only read-only fields left sends nothing and still succeeds.
  - **Fix:** a `filter` alone no longer turns on New and Edit. Only the view's own form fields do, so `form: []` means a list with no form.
  - **Fix:** the `date` hint shows a timestamp as its day on the column's clock (the viewer's, by default), not its UTC day, on web and native.

### Patch Changes

- a082e49: - **Edit validation:** a `readOnlyOnEdit` field is no longer checked, so a row loaded without a required read-only field can still be saved.
  - **Hidden fields:** they are never filled from the URL. They belong to the screen, as its filter or defaults.
  - **Create forms:** a mounted create form follows new screen defaults. Hidden values always update; the rest update only while the form is untouched.
  - **Saved row:** an edit with nothing to write passes its id to `onSuccess`.
  - **Web timestamps:** a timestamp is read on the ViewerScope's clock when its column has no zone of its own.
- Updated dependencies [a082e49]
- Updated dependencies [a082e49]
  - @marktiderman/genesis-core@1.16.1

## 2.19.2

### Patch Changes

- bbf2be5: ResourcePage: New opens the form on an empty list. The built-in form, the peek and the delete dialog now mount beside the shell instead of inside it, because the shell swaps its children for the empty state. Before this, New on an empty list did nothing, so a screen with no records couldn't make its first one.
- Updated dependencies [74b63da]
  - @marktiderman/genesis-core@1.16.0

## 2.19.1

### Patch Changes

- 2000540: Badges, form choices, native group titles and read-only form values use the view's `labels` for an enum's words.
- Updated dependencies [2000540]
  - @marktiderman/genesis-core@1.15.0

## 2.19.0

### Minor Changes

- 796bb53: ResourceWorkspace: one record's screen from a view.

  - `genesis-core/resource-view`: `defineWorkspace(view, { header?: { actions? }, sections, readiness? })`. A section is a child list (`list: { view, filter(row) }`), a few settings (`settings: [...]`, each in `view.writable("edit")`) or a slot the screen fills by `id`. Checked at start-up and frozen; a bad settings field, an unknown header action, a repeated id or a nested workspace throws `ViewDefinitionError`. Pure helpers: `headerFor(row)`, `settingsFields(id?)`, `settingsPatch(id, values)`, `listFilter(id, row)`, `readinessFor(row)` (chip tones only), `readinessSummary(row)` (genesis-core/resource's `readinessOf`), and `isWorkspace`.
  - `genesis-ui`: `<ResourceWorkspace>` puts the header into `AppShellPageHeader` through `ResourceHeader`, registers the sections with `useAppShellSubNav`, draws list sections as embedded `ResourceView`, settings as `SettingsRow` and `ToggleRow` (saving only the section's keys, a zero-row save shown inline as a refusal), and readiness as the `ReadinessChip`. `ResourceHeader` gains a `leading` slot, used for the workspace's `switcher`.
  - `genesis-ui-native`: `<NativeResourceWorkspace>` and `getNativeResourceWorkspaceStackOptions` (title in the navigation bar, actions in the header menu): up to four sections as a segmented control and more as pushed rows, list sections as embedded `NativeResourceView` (its `filter` is the row's `listFilter`), settings as inset grouped rows, readiness as genesis-core/resource's `readinessChip` (its labels in the native messages catalogue) and the checks, and a `switcher` slot.

### Patch Changes

- 69f509a: ResourceView and ResourceWorkspace pass the viewer (`useViewer()`) to the view's guards and `when`: cells, the peek, create, edit and delete, header actions and the settings lock. A new viewer or new roles asks them again.

  Features: resource-page, resource-workspace

- 76ea9e4: ResourceView and ResourceWorkspace review fixes.

  - `genesis-core/resource-view`:
    - view actions can be `destructive`; names are trimmed before the checks; `canAction` allows only `true` and turns any other non-reason into a refusal.
    - `rowPicture` takes only http(s) or root-relative image sources.
    - workspaces reject settings that are JSON, lists, links or sensitive, and section keys they don't know.
    - new workspace helpers: `settingsLocked(row)`, `recordId(row)` (by key fields), and `headerFor(row, { can, runnable, served })`.
    - `listFilter` refuses an empty or non-single-valued filter in development; a bad readiness tone falls back to muted with a warning; readiness checks carry a stable `key`.
  - `genesis-ui`: `ResourceWorkspace` shows settings read-only with the reason when update is refused, takes a `can` prop, hides actions nothing can run or the provider doesn't serve, styles destructive actions, and never saves NaN.
  - `genesis-ui-native`: the workspace menu is an action sheet on iOS and a sheet elsewhere (Android alerts show at most three buttons), runs one action at a time, and prefixes accessibility action names. More than four sections open in place with a way back when there is no `onOpenSection`. Settings lock like the web's, and numbers accept a comma decimal and never save NaN. `NativeResourceView` keys rows by the view's key fields.

- Updated dependencies [c103d2d]
- Updated dependencies [796bb53]
- Updated dependencies [b779f13]
- Updated dependencies [69f509a]
- Updated dependencies [76ea9e4]
  - @marktiderman/genesis-core@1.14.0

## 2.18.0

### Minor Changes

- c098d74: ResourcePage `pagination="cursor"` now searches, sorts and filters on the server, as `pagination="server"` already did. Before, the toolbar's search, the status filter and a header sort worked only on the rows already loaded, so a match on an unloaded page never showed.

  - **What happens now:** each change restarts from the first page with the server's count, and search waits for a pause in typing.
  - **Search box:** it shows only when the list has `searchFields`, since the server needs to know which columns to match.
  - **`useResourceTable`'s `total`:** in cursor mode it's the server's count of matches.

  Cursor lists sort on the server only. Column headers aren't client-sortable there, since a header sort would reorder just the loaded rows, in an order the next page disagrees with. A URL sort on a computed column is ignored. A new search, sort or filter keeps the loaded rows on screen until it lands (core: `useInfiniteResource({ keepPreviousData })`). A shared link starts from its search and sort in one request.

- 5503a00: `<ResourceView view={...} />`: a list screen from a `genesis-core/resource-view` view, in one line. It maps the view onto ResourcePage, so paging, search, the peek, the form, delete and slots are ResourcePage's, and every ResourcePage prop still works as an escape hatch.

  **Screen settings:**
  - `layout` (`page`, `embedded` or `compact`);
  - `columns` (a preset);
  - `preset` (a tab: columns plus a server filter);
  - `filter` (server equality filters);
  - `mode`.

  **Behaviour:**
  - Guards only narrow: the view's rule AND the screen's `can`.
  - The form lists only writable fields, under the view's sections.

  **Also new:**
  - `useResourceView` and `useResourceViewProps` are the headless forms.
  - `DisplayRenderersProvider` replaces how a display hint draws. Links and images go through `isSafeUrl`, and calendar days are formatted from their parts.

  **Fixed:** `DateCell` showed a `YYYY-MM-DD` day as the day before for viewers west of UTC.

### Patch Changes

- bcb938c: **An edit never blanks what it didn't load.** `useResourceForm` (and so ResourcePage, ResourceView and ResourceForm) sends a field the opened record didn't carry only when the person changed it. A list that didn't load a column, or a value the server left out, can no longer be overwritten with an empty one by an unrelated edit. `updates: "all"` restores the old behaviour.

  On a create, a field's `defaultValue` now wins over the blank template ResourcePage builds.

  **ResourceView:**
  - A link named in a view's form is read-only until there's a relation picker, so no one sends a hand-typed id.
  - A screen's `filter` fills those fields on create.

- af29d35: `genesis-core/resource-view`: `defineView(contract, {...})` describes what a resource means to people (labels, display hints, column presets, tabs, form sections, guards, summary) with no React, checked once and frozen. A name the contract doesn't have throws `ViewDefinitionError` at start-up.

  `isSafeUrl` and `normalizeLinkUrl` move to core (`genesis-core/urls`, also the root), so native and the extension use the same link check; genesis-ui re-exports them. The CSV helpers move to `genesis-core/csv`, and a cell that starts with spaces and then a formula character is now neutralised too.

- 32bdd36: `genesis-core/resource-view`: a view's `summary` can carry a picture, `image: { src?, name?, alt? }`. `rowPicture(summary)` says what to draw: the image when `isSafeUrl` accepts its `src` (with initials for when it fails to load), the initials of `name` when the `src` is unsafe or missing, or `null`. `alt` defaults to empty, so the picture is decorative. `initialsOf(name)` takes whole characters, so an emoji or accented letter is never split.

  `genesis-ui`: `ResourceView` draws the summary's picture as an avatar beside the first column of the table.

- 4712a93: `genesis-ui/resource/rules` and `genesis-ui/resource` re-export the pure resource rules from `@marktiderman/genesis-core/resource`, where they now live: the same names and functions, nothing deprecated. `HeadlineNumber` extends core's, with `value` and `detail` still any React node.

  Features: resource-workspace

- Updated dependencies [4712a93]
- Updated dependencies [eb4d080]
- Updated dependencies [c098d74]
- Updated dependencies [2bf5afd]
- Updated dependencies [f8df3a4]
- Updated dependencies [f0146a4]
- Updated dependencies [35145a1]
- Updated dependencies [a93108d]
- Updated dependencies [bcb938c]
- Updated dependencies [af29d35]
- Updated dependencies [32bdd36]
- Updated dependencies [32bdd36]
- Updated dependencies [32bdd36]
  - @marktiderman/genesis-core@1.13.0

## 2.17.1

### Patch Changes

- 6543b28: Say "reuse, then extend, then invent" everywhere, and point to The Genesis Way (`docs/FRAMEWORK.md`, Part 1). The CLAUDE.md that `genesis init` writes and genesis-ui's agent skill now use the same words.
- Updated dependencies [e35cabb]
  - @marktiderman/genesis-core@1.11.0

## 2.17.0

### Minor Changes

- 2d59f5e: ResourcePage gains `variant="embedded"` for a list inside another page: a tab, a card or a side panel. In one prop it sets:

  - **A toolbar header:** the create button, plus the table/cards toggle only when there is a `renderCard`. No title, count, view settings or header options menu.
  - **No filter row,** unless the list passes `filters`, `statusFilter` or `searchFields`.
  - **`keyboardNavigation` off,** since j/k shortcuts belong to the page.

  An explicit `header`, `keyboardNavigation`, `slots.filters` or `slotProps.shell.headerOptions` still wins. `useResourceTable` applies the same keyboard default.

- 50db0d0: A message catalogue for genesis-ui's data components. Wrap the app once to reword or translate them:

  ```tsx
  <UiMessagesProvider messages={{ page: { loadMore: "Mehr laden" }, kanban: { moveTo: "Verschieben nach" } }}>
  ```

  - **What it covers:** about 120 strings, including screen-reader announcements, in ResourcePage, DataPageShell, DataTable, KanbanBoard, SortableList, ConfirmDeleteDialog, DetailPanel, DataFilters, DataBulkBar, ViewToggle and ViewSettings.
  - **How it works:** the same shape as the support and chat packages' copy. There's an English catalogue (`uiMessages`), and overrides replace any part of it, with `{name}` placeholders.
  - **Nesting:** nested providers build on the one above.
  - **Exports:** `resolveUiMessages`, `fillMessage` and `useUiMessages`.
  - **Props still win:** props that already name a piece of copy, such as `createLabel`, `emptyMessage`, `searchPlaceholder` and `confirmDelete.*`, take priority over the catalogue.
  - **No visible change:** without a provider, every string is the same as before.

### Patch Changes

- 7eb6b99: - **KanbanBoard focus:** when a move saves but the caller keeps the card where it was, the board stops waiting to put focus back. A later move of that card by someone else can no longer pull focus to it.
  - **Embedded ResourcePage:** sorting by a column header no longer brings up the filter row. Only a search or a status filter counts as filtering.
- a1ef92b: Fixes from a review of the data layer:

  - **Create:** `useResourceTable`'s `create` is undefined when `can("create")` refuses, matching ResourcePage, which hides its button. A headless layout no longer offers a create the page wouldn't.
  - **KanbanBoard focus:** after a failed move, or a card that leaves the board, KanbanBoard drops its pending refocus, so focus no longer jumps to that card's handle later.
  - **Imports:** ResourcePage no longer imports hooks it doesn't call, so no logic appears to live in the page.

- 9033d75: Follow-ups from review:

  - **ResourcePage `variant="embedded"`:** the filter row now also shows for saved views and whenever the list is already filtered (such as a `?q=` arriving from the URL), so a filtered list always shows why and how to clear it. An explicit `header="page"` keeps the full header, count and view settings included.
  - **KanbanBoard focus:** after a move that saves asynchronously, focus returns to the card once it arrives in its new column. An earlier failed move of the same card no longer cancels a later move's refocus.

- 7315f5b: AppShell: `<AppShellSubNavEnd>` content (a page's readiness chip) now renders on phones. Below `md` the tab row is hidden behind the bottom bar, and the end slot used to be hidden with it, so a disabled Publish button gave no reason. On phones the slot now moves to a compact strip under `<AppShellPageHeader>`; it is still one portal target, so the chip is never rendered twice. Desktop, an empty slot and the default `"section"` mode are unchanged.

## 2.16.0

### Minor Changes

- d3576b7: `SubNavItem.hideOnPhone`: leave a sub-navigation item out of the phone bar while keeping it in the tab row, sidebar and rail, so a page with five sections can fold a builder panel into its parent tab on phones instead of overflowing the bar.

### Patch Changes

- d44b294: Brand accents: `accessibleAccent` now checks contrast on the rounded HSL triplet it actually emits, so the rendered `--primary` always reaches 4.5:1 on white (new `strongTriplet` field). `parseColor` also accepts `hsl()`/`hsla()` and bare token triplets like `"160 84% 39%"`; anything unparseable still falls back to Genesis's primary.
- Updated dependencies [32c5146]
  - @marktiderman/genesis-core@1.10.0

## 2.15.0

### Minor Changes

- 870ddce: `BuilderLayout`: a builder's three columns, `outline` (left), `editor` (centre, the only required slot) and `preview` (right), from `@marktiderman/genesis-ui/builder-layout` (also `/layout` and the root). Responsive by container query with the forms-builder breakpoints: three columns from a 56rem container (13rem / editor / 20rem), 16rem / editor / 24.5rem from 76rem, the preview under the editor below 56rem, everything stacked below 34rem; outline and editor alone go 13rem from 34rem and 16rem from 48rem. The preview keeps its place in the tree, so swapping the editor never remounts it, and `previewHidden` hides it without unmounting. `sticky` (both, or `{ outline, preview }`) pins the side columns, `scrollSticky` gives them their own scroll, `outlineLabel` / `previewLabel` make them `nav` / `aside` landmarks, and `outlineProps` / `editorProps` / `previewProps` reach each wrapper. It owns no tabs, rail or header: those stay with the shell (`useAppShellSubNav`, `AppShellPageHeader`).
- ddfbb28: `AuthPage` and `PublicPage` layouts in `@marktiderman/genesis-ui/layout`, for the screens that have no AppShell around them.

  - `AuthPage`: the web counterpart of native `AuthScreen`. A full-height, centred card for sign-in, sign-up, reset, invite and verify: `branding` (logo, headline as the page's h1, subhead), `social`, the form as children, `footer` links, a `legal` line and an optional `aside` panel on wide screens. The card column is the `main` landmark. `slots` / `slotProps` replace or drop `branding`, `social` or `footer`, as on native.
  - `PublicPage`: a public form, QR poster or landing page. An optional brand header (logo, name, cover image, accent rule), a content column with `maxWidth` (a `Container` size), and a footer with "Powered by …" that the host can leave out. `embedded` (for iframes, e.g. from `?embed=1`) drops the header, footer, background and full-viewport height.
  - Brand theming: `brand.accent` becomes `--primary`, `--ring` and `--brand-accent*` variables on the page root, so nested Genesis components follow it. An accent under 4.5:1 on white is darkened (same hue) for text and fills: `accessibleAccent`, `contrastRatio` and `brandThemeStyle` are exported.

### Patch Changes

- Updated dependencies [fd09919]
- Updated dependencies [927b32f]
- Updated dependencies [5344767]
- Updated dependencies [c054142]
- Updated dependencies [66e1a5d]
- Updated dependencies [75965c0]
- Updated dependencies [b755b3e]
  - @marktiderman/genesis-core@1.9.0

## 2.14.0

### Minor Changes

- 14e907f: Resource workspace components: the page around one publishable thing (a form, a course, a lesson, a worksheet), moved up from genesis-forms-studio. `ResourceHeader`, `ReadinessChip`, `ResponsesToolbar`, `HeadlineNumbers`, `SummaryCard`, `FollowUpList`, `ResourceSettingsPage`, `SettingsSection`, `ShareDialog` and `Chip`, with the pure `readinessOf`, `readinessChip`, `dayLabel`, `SAVE_STATE_LABEL`, `prefilledUrl` and `embedSnippet` and their types. Import from `@marktiderman/genesis-ui/resource` (or the root); the pure rules are also at `/resource/rules`, safe on a server.

  The defaults are resource-neutral: `ShareDialog` says "Share your page" and "Anyone with the link can open it." unless given a `noun` and `description`; an empty `ReadinessChip` says "Nothing to publish yet" (`labels` renames any state); `readinessOf` treats a finding as "empty" only with `emptyCode`. `ResponsesToolbar` takes `labels` and `FollowUpList` takes `noComment`. The settings section type is `ResourceSettingsSection`, since `SettingsPageSection` already names the layout `SettingsPage`'s.

  Features: resource-workspace

### Patch Changes

- Updated dependencies [6c180f6]
  - @marktiderman/genesis-core@1.8.0

## 2.13.0

### Minor Changes

- fe8fca4: Sites and landing pages: the MVP of `@marktiderman/genesis-sites`.

  New package `@marktiderman/genesis-sites` (first version published by hand, see docs/RELEASING.md "A brand-new package"):

  - Core: zod 4 documents (`SiteDoc`, `PageDoc`, `SectionNode`, SEO, menus, redirects) in Puck's `{ root, content }` shape; `defineSection` and the section registry (one per process, frozen manifests, `sectionJsonSchema` and `sectionManifests` for the editor); `migrateNode` for props versions; SEO (meta, Open Graph and Twitter, canonical, sitemap.xml, robots.txt, JSON-LD for Organization, WebSite and BreadcrumbList, redirects on a page move); publish checks that block on the heading outline, alt text, brand colour pairs under 4.5:1 and template placeholders; the theme from the brand through design-system `themeFromBrand`; `landingPage`, `starterSite` and `onePageSite`; the `SiteStore` and `BrandSource` contracts and `createMemorySiteStore`.
  - `/sections`: 13 server-rendered sections on Genesis UI (nav, hero, features, CTA, testimonials, FAQ, pricing, logos, stats, gallery, rich text, form embed, footer), each with 2 to 4 variants and presets.
  - `/web`: `handleSiteRequest(request, { store, brand, siteId, reserved, forms })` returns a `Response`, or null for reserved and unknown paths so the host app answers. Redirects first, no hydration, an inline theme style, a Content-Security-Policy, `Cache-Control` and `Vercel-Cache-Tag: site:<id>`, preview with noindex and no-store. One script under 5 KB for the phone menu and plain HTML forms.
  - `/supabase`: `createSupabaseSiteStore`, over migration `0001_genesis_sites.sql` (the `genesis_sites` schema with RLS through the app's `can_edit` and `can_view` hooks, compare-and-swap drafts, publish, rollback, and `live_release` for anon) with its pgTAP test.
  - `/blocks`: `sitesBlock`, also declared under `genesis.blocks`, so `genesis add sites` installs the migration.

  `@marktiderman/genesis-ui`: `Band`, `BandLead` and `Display` (`@marktiderman/genesis-ui/band`), a full-bleed marketing band with surfaces and a display type scale, server-safe.

  Features: genesis-sites, sites-sections, sites-renderer, sites-store, sites-landing

## 2.12.2

### Patch Changes

- 954fb55: Use made-up neutral names in doc comments, examples and the brand schema description instead of the names of private apps. No behaviour change; the CLI invalid-name error now gives `"arcade-mobile"` as its example slug.

## 2.12.1

### Patch Changes

- e5462fb: The slot contract and the navigation resolver move to core, which has no DOM, so native patterns and shells can share them. New subpaths: `@marktiderman/genesis-core/slots` (`Slots`, `SlotOverride`, `SlotPropsFor`, `renderSlot`) and `@marktiderman/genesis-core/navigation` (`NavigationNode`, `ResolvedNavigation`, `resolveNavigation`, `isPathActive`). `@marktiderman/genesis-ui` re-exports both unchanged, so existing imports keep working.

  Features: app-shell, resource-page

- Updated dependencies [e5462fb]
  - @marktiderman/genesis-core@1.7.0

## 2.12.0

### Minor Changes

- 664a25f: AppShell: collapsible desktop sidebar and opt-in shell sub-navigation. No type in the public API narrows or widens: `NavItem.icon` stays required.

  **Collapsed rail.** Collapsed, the desktop sidebar is an icon rail: the logo mark (the app name's first letter when there's no logo), one icon per item, the active item highlighted, and the expand button at the bottom. Each item shows its name in a tooltip on hover and on keyboard focus, and a nested group opens its items in a popover. The rail stays 56px wide; `options.collapsedRailWidth: 64` gives the 64px rail of a consumer app's design. Collapsing or expanding keeps keyboard focus on the moved toggle or on the focused sidebar link, including when a route's `defaultCollapsed` collapses the sidebar.

  **Opt-in shortcut.** `options.collapseShortcut` (off by default; e.g. `"["`) toggles the sidebar. It is skipped while typing, while a listbox, combobox or menu has focus (Select typeahead), while a dialog is open, and with Ctrl/Cmd/Alt held.

  **Per-page default.** A page can ask to open collapsed: `defaultCollapsed` on `AppShell`, or the new optional `defaultCollapsed` on a `NavigationNode` (the nearest node in the resolved trail wins). The user's own toggle wins once used. With `optionsStorageKey` the choice is saved under `${key}:collapsed`. On a client-rendered page it is read during the first render, so a stored "collapsed" shows straight away. With server rendering (or a prerendered SPA shell) the server renders the default first, so the expanded sidebar shows briefly before it collapses. "Reset to defaults" in the sidebar options clears the choice. The mobile drawer is unchanged.

  What existing apps will notice, all on the collapsed desktop rail. The expanded sidebar, the toggle's markup and the phone layout are as before.

  - The toggle keeps its `aria-pressed`, `aria-label` and `title`. On the collapsed rail it sits at the foot instead of in the header.
  - Collapsed rail links no longer carry a native `title`. The tooltip above replaces it, since both would show two tooltips. Their `aria-label` is unchanged. Each rail entry is wrapped in a tooltip trigger `<span>`.
  - A disabled rail item is announced as a disabled link (`role="link"`, `aria-disabled="true"`, named), instead of a bare `<span>`.
  - A nested group on the collapsed rail is a button that opens its items in a popover, instead of a link to the group's own page (or its first child).
  - A badge shows as a dot on a collapsed rail item, and the item's accessible name includes it ("Tasks (4)").
  - The sidebar's width animation is turned off under `prefers-reduced-motion` (`motion-reduce:transition-none`).
  - `options.defaultCollapsed` is now the default whenever the user hasn't chosen, rather than only the initial state.

  **Shell sub-navigation, opt-in and non-breaking.** With no `subNav` set anywhere, AppShell renders a page's children exactly as before (the default mode, `"section"`). `options.subNav: "tabs" | "sidebar"` (or one `NavigationNode`'s `subNav`, the `subNav` prop, or the page's hook) turns it on for the current page's child items. Those are a node's `items`, or the page's own through the new `useAppShellSubNav(items, { mode })` hook, for live badge counts. The hook takes `SubNavItem`s, whose `icon` is optional (the label's first letter shows instead).

  - `"tabs"`: a row of navigation tabs across the top of the content. Badges show as chips, and the most specific matching tab is underlined in the brand colour with `aria-current="page"`. `<AppShellSubNavEnd>` fills a right-hand slot.
  - `"sidebar"`: the children nest under the active item, with a flyout on the collapsed rail.
  - Both: on phones, a page with children swaps the bottom bar to a back item to the logical parent plus the children and their badges. On that page this wins over an app-wide `mobileNavItems`. On pages without children, `mobileNavItems` applies as before, and in `"section"` and `"off"` it always wins, as before.
  - `"off"` hides the children. `SubNavTabs` is exported to draw your own.

  `<AppShellPageHeader>` renders the page's resource header (breadcrumb, title, status, actions) above the tab row. On phones it stays there too, and with no row it sits at the top of the content. Mount none and no markup is added. When a layout and its page both call `useAppShellSubNav` or mount `<AppShellPageHeader>` / `<AppShellSubNavEnd>`, the innermost one wins, and badge updates never reorder them. `useAppShellSubNav(null, { mode })` sets just the mode.

## 2.11.0

### Minor Changes

- b28e674: `ResourcePage` takes `pagination="cursor"` in `resource` mode. It loads `resourceOptions.defaultPerPage` rows (or the stored page size), and a "Load more" button appends the next page. It pages by cursor where the provider serves it and by offset otherwise. `useResourceTable` returns the same thing as `loadMore: { hasMore, loading, load }`. Offset paging stays the default.
- 30aca5c: `ResourcePage` (and `useResourceTable`) takes `live`: in `resource` mode, the list and the open record refetch when the provider reports a change, for example through Supabase Realtime. It is shorthand for `resourceOptions.live`, which wins.

### Patch Changes

- Updated dependencies [b28e674]
- Updated dependencies [30aca5c]
  - @marktiderman/genesis-core@1.6.0

## 2.10.1

### Patch Changes

- 5b1f464: ResourcePage and DataPageShell loading and error states:

  - **Loading:** the placeholder now matches the current view. A table shows five row-height bars and a card grid shows six cards. Before, it was always a page of eight tall cards, which overflowed a list inside a panel or tab. Screen readers hear it as a loading status.
  - **Error:** the error panel is now an alert (`role="alert"`), so screen readers announce a failed load.

## 2.10.0

### Minor Changes

- ed8083f: KanbanBoard cards can now be moved by touch and from the keyboard, not only by mouse or the "Move to…" menu. Each movable card has a drag handle:

  - On a touch screen, drag the handle to the column under your finger.
  - From the keyboard, focus the handle and press Space or Enter to pick the card up. Use ←/→ (or Home/End) to choose a column, then Space or Enter to drop it, or Escape to put it back. Alt+←/→ moves the card one column without picking it up.

  Every finished move, and every failed one, is announced in a polite live region. Focus follows the card to its new column.

  This is the same engine as SortableList: native drag and drop plus a keyboard pick-up, with no new dependency. The live-region announcer is now shared between the two. `onMoveItem(item, toColumn)` is unchanged.

- ed8083f: `useResourceTable(options)` is ResourcePage's behaviour without its markup:

  - rows from a `resource` or `data`;
  - search, sort, status filter and paging, including server paging;
  - selection;
  - the open record, with its URL state and linked-record fetch;
  - the built-in form and confirmed delete;
  - the row and keyboard handlers.

  It takes the same options as `ResourcePage` and is exported from `/data` and `/hooks` with its return type, `ResourceTableState`. `ResourcePage` is now this hook plus Genesis's markup, with no behaviour change. This is phase 4 of the data-layer plan.

### Patch Changes

- ed8083f: Release #92 review fixes (round 3):

  - `DataTable` keeps the roving tab stop on a rendered row when the focused row scrolls out of a virtualized window, so Tab still reaches the table.
  - `DataTable` ignores a sort on a column it doesn't have (no TanStack error on every render); `ResourcePage` passes only its table's columns as the header sort, while a sort on another field still orders the rows.
  - `ResourcePage`: a failed unconfirmed `onDelete` falls back to the toast when `resourceOptions.onError` itself throws, instead of an unhandled rejection.
  - `ResourcePage` with server-controlled `data`: a linked `?id=` that isn't on the current page is no longer shown as "Record not found".
  - The `pagination="client"` truncation warning and `clientRowLimit` docs say to stay at or under the provider's `maxPerPage`.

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

- Updated dependencies [ed8083f]
- Updated dependencies [ed8083f]
- Updated dependencies [ed8083f]
  - @marktiderman/genesis-core@1.5.1

## 2.9.0

### Minor Changes

- 0156f89: Follow-ups to #91 and #94 (data-table accessibility and URL state):

  - **One tab stop per table:** a clickable row's open column (the first column that isn't `editable`, or the new `openColumn` prop) is a button named by its content. The table has a single tab stop (a roving tabindex), and ↑/↓, j/k and Home/End move it. Rows themselves are no longer tab stops. `openColumn={null}` makes no cell a button.
  - **Sort announcements:** `aria-sort` is set on the primary sort column only. A secondary sort says its direction and priority in its button's name, and the priority digit is hidden from that name.
  - **Checkboxes:** the select-all and row checkboxes are labelled ("Select all rows", "Select Ada").
  - **Linked records:** with `urlState`, a linked record outside the loaded rows (another page, or outside the search) is fetched with `getOne`. One that's gone or unreadable opens a "Record not found" peek. A URL sort is used only when it names a sortable column, and `?id=` is ignored when `detail` is `"none"` or `"route"`.

- 0156f89: **Forms: unsaved-changes guard, field-level server errors, and optimistic / undoable writes.** Additive; defaults keep today's behaviour.

  - **`warnWhenUnsaved`** on `useResourceForm` and `ResourceForm` (default off). While the form is dirty, closing or reloading the tab prompts; `ResourceForm` asks before Cancel / Esc / outside click close it. `useResourceForm` returns `isDirty` and `confirmLeave()`, and `ResourceForm` reports them through `onDirtyChange`, for router blockers (SKILL.md "Unsaved changes" shows React Router and TanStack Router `useBlocker`). New core `useUnsavedChangesGuard({ when, message, confirm })`.
  - **Field-level server errors.** `DataWriteError` gains optional `fields` (field → safe message), and `DataWriteErrorOptions.fields`. `useResourceForm` sets each on its field (`setError(field, { type: "server" })`), focuses the first, and keeps a summary in `errors.root`. The Supabase provider maps `23505` unique (column from PostgREST's `details`), `23502` not-null and `23503` missing foreign key to their columns via the new `fieldErrorsFromPostgrest`; when it does, the error's message becomes a plain sentence ("Email is already in use.") instead of the database's text, which stays on `cause`.
  - **`mutationMode`** (`"pessimistic"` default | `"optimistic"` | `"undoable"`) on `useResource`'s `create` / `update` / `remove`, `useResourceForm`, `ResourceForm` and `ResourcePage`, with `undoDelayMs` (default 5000) and `onUndoable(write)`. Optimistic patches the TanStack Query list and detail caches at once and rolls back (reporting through `onError`) on failure. Undoable also offers an undo and sends after the delay, or at once with `provider.undo` when capabilities report `undo`. Waiting writes are sent when the hook unmounts or the tab closes. genesis-ui shows a sonner Undo toast and toasts background failures. New exports: `MutationMode`, `MutationModeOptions`, `UndoableWrite`, `DEFAULT_UNDO_DELAY_MS`, `pendingWriteCount`.
  - `useResourceForm`'s `onSuccess` fires at once in optimistic / undoable modes (with the submitted values over the record); `useResource`'s `onCreateSuccess` / `onUpdateSuccess` / `onDeleteSuccess` still fire after the commit.

- 0156f89: DataTable works by keyboard and screen reader:

  - A sortable header is a real button (Tab, then Enter or Space; Shift adds a secondary sort), and its cell carries `aria-sort`.
  - With `onRowClick`, rows are tab stops: Enter or Space opens one, ↑/↓ (or j/k) and Home/End move between rows, and x toggles selection when `selectable`. Keys typed into a control inside a row stay there.
  - New `keyboardNavigation` prop (default true) turns the row keys off.

  ResourcePage passes its `keyboardNavigation` through, so table view is keyboard-navigable too.

- 0156f89: DataTable runs on TanStack Table, and every existing prop keeps working:

  - **Typed sorting:** numbers, dates and booleans sort by value. Before, everything sorted as text, so "100" came before "2". Ties keep the items' order.
  - **Virtualization:** `virtualize` (or `{ height, estimateRowHeight }`) renders only the rows in view for an unpaged table (`pagination={false}`). Row keyboard movement scrolls the next row into view.
  - **Pinning:** `pinnedColumns={{ left, right }}` keeps columns in view when scrolling sideways, and the selection and actions columns pin with them. `stickyFirstColumn` is now shorthand for pinning the first column left.
  - **Reordering:** drag a header, or press Alt+←/→ on its sort button. `columnOrderKey` keeps the order per device, and the Columns menu's "Reset to defaults" restores it. `reorderableColumns={false}` turns it off.

  `@tanstack/react-table` and `@tanstack/react-virtual` are now dependencies. `react-virtual` was an optional peer before.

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

- 0156f89: `ResourcePage` takes one permission check, `can(action, item)`, with `action` being `"create"`, `"edit"` or `"delete"`. Returning false hides the New button, or that row's Edit or Delete, and the built-in edit form won't open for it. `ResourceAction` is exported.

  `canEditItem`, `canEdit` and `canDelete` are deprecated. They still work alongside `can` (a row any of them refuses stays refused) and will be removed after one minor.

- 0156f89: A list's state can live in the URL:

  - `useResourceUrlState({ searchParams, params? })` reads and writes the open record (`id`), page, sort (`field:asc`) and search (`q`) through any `SearchParamsAdapter`: the browser's, React Router's or TanStack Router's. Opening a record adds a history entry, so Back closes it. Page, sort and search replace the entry, and default values leave the URL.
  - `ResourcePage` takes `urlState` (an adapter, or `{ searchParams, params }` to rename keys):
    - A copied link reopens the same record with the same search and sort.
    - With `pagination="server"` it also restores the page.
    - A server-controlled page owns its own page, sort and search, so it uses the hook directly.
  - genesis-core: `useResource` gains `defaultPage` and `defaultSearch` for starting where a restored URL says.

### Patch Changes

- 0156f89: Release #92 review fixes:

  - `ResourcePage` (client table view): a header sort is the page's sort, so `urlState` writes it to `sort`, and a link's `sort` shows in the table header on load. `DataTable` takes an optional controlled `sort` / `onSortChange` (new `DataTableSort` type) for this.
  - `useResourceUrlState` reads `page` only as a positive safe integer; a page of hundreds of digits (`Infinity`) is ignored.
  - `DataTable`: when the open column is `editable` or has a `render`, the row's open button sits beside the cell content (shown when focused, still the row's one tab stop) instead of wrapping it, so a rendered link or input is never nested in a button. The open button handles only its own keys, so typing j/k/x/Home/End/arrows in a cell editor is never swallowed.

- 0156f89: - Supabase provider: a per-resource `searchFields` sets the columns a search covers. `[]` makes `capabilities(resource).search` false, so a UI hides the search box.
  - ResourcePage: a caller's unconfirmed `onDelete` that rejects is reported to `resourceOptions.onError` or shown as a toast, instead of becoming an unhandled rejection.
- 0156f89: DataTable follow-ups from the #105 review:

  - A virtualized table tells screen readers the full row count and each row's position (`aria-rowcount`, `aria-rowindex`).
  - Blank values sort last in both directions.
  - Remembered column visibility, width and order no longer throw when storage is unavailable (Safari private mode, a full quota).
  - A stored column order is used only when it's a list of column keys.

- 0156f89: ResourcePage: column `width`, `minWidth` and `defaultVisible` now work when the page fetches its own rows (`resource=`), not only with `data`. `gen-exports.mjs` keeps the `./router/react-router` and `./router/tanstack-router` subpaths on regeneration and gains a `--check` mode.
- 0156f89: Fix: every ResourcePage without a `resource` (rows passed in through `data`) shared one remembered table/cards choice, so picking cards on one list switched every other list to cards. The choice is now kept per page, under the same key as its density and page size (`viewSettingsKey`, else `resource`, else the title). `useResourcePage` gains a `viewKey` option.

  A caller's unconfirmed `onDelete` is called right away again (#104 had deferred it by a tick). A throw or a rejection is still reported.

- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
- Updated dependencies [0156f89]
  - @marktiderman/genesis-core@1.5.0

## 2.8.0

### Minor Changes

- 9453f10: `AppShell` takes a `navigation` tree (`NavigationNode<NavItem>`) and derives the global sidebar, a contextual section for the current node (with `$param` paths filled from the URL), the mobile tab bar and a back-to-parent link in a new content-header slot. `parentNavigation={{ href, label }}` sets that link directly (or `null` hides it), and `navItems` is now optional when `navigation` is given. `/layout` also re-exports `resolveNavigation`, `NavigationNode`, `ResolvedNavigation`, `LinkComponent` and `GenesisLinkProps`. `navItems` is optional now (required before): leave it out to take the global items from the tree. Wrappers that read `AppShellProps["navItems"]` should default it with `?? []`. On top-level pages, whose parent is the root, no back link is shown. Additive: existing `navItems` apps are unchanged.
- 9453f10: More ResourcePage props for app data views:

  - `getTitle` / `getSubtitle` name a record from several fields (the detail title, and the card label with `openOnCardClick`).
  - `emptyIcon` / `emptyMessage` / `emptyDescription` set the empty state. `DataPageShell` gains `emptyDescription`.

  Fix: the open detail follows the current rows by key. After an edit it shows the new values, and when its record is deleted it closes instead of showing the old copy.

- 9453f10: Props for the parts apps hand-rolled around ResourcePage and DataTable:

  - `DataTableColumn.width` takes a number (px), applied through a `<colgroup>` so the other columns share the rest. A px string (`"180px"`) does the same; other strings stay class names (`"12rem"` no longer becomes 12px). Long headers truncate, with the full text as their title.
  - `DataGrid` `onItemClick` / `getItemLabel`: each card or list row becomes one keyboard-reachable button; clicks on controls inside it are left alone.
  - `ResourcePage` `openOnCardClick` (custom cards open the detail) and `canEditItem` (no Edit/Delete for rows the user can't change). `ResourceColumnDef` passes `width`, `minWidth` and `defaultVisible` through to the table.
  - `PageHeaderOptions.showTitle: false` keeps the actions row without the title block, for a list inside a tab.
  - `AlertDialogAction` `variant="default"` for confirmations that aren't destructive; red stays the default.

- 9453f10: Rich text hardening:

  - `sanitizeRichTextDoc` takes `maxCharacters`, `maxNodes` and `onTooDeep: "throw"`. When a document breaks one of them, it throws the new `RichTextLimitError` (`reason`, `limit`, `actual`). Use these on server writes. Without them nothing changes: too-deep content is still dropped and the function never throws.
  - `RichTextEditor` no longer injects a `<style>` tag (`injectCSS: false`). Tiptap's base rules are now classes on the editable element, so a strict `style-src` CSP works.
  - The `@tiptap/*` peer range is now `^3.31.0`, the version the editor is tested against.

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

- 9453f10: Add rich text: `RichTextEditor` on `@marktiderman/genesis-ui/rich-text-editor` (Tiptap 3, Genesis toolbar, headings, bold/italic/underline, lists, safe links, quotes, optional YouTube/Vimeo/Loom embeds, placeholder, character count, keyboard shortcuts, controlled or uncontrolled, `readOnly`/`disabled`, SSR-safe) and `RichText` plus server-safe helpers on `@marktiderman/genesis-ui/rich-text` (`sanitizeRichTextDoc`, `richTextToHtml`, `richTextToPlainText`, `isSafeUrl`, `parseVideoUrl`). JSON is the canonical value; HTML is derived through an allow-list. The `@tiptap/*` packages are new optional peers, needed only by apps that import the editor. Neither subpath is re-exported from the package root.
- 9453f10: Router adapters for the navigation contract, so apps stop hand-writing them. `@marktiderman/genesis-ui/router/react-router` exports `ReactRouterLink`, `useReactRouterNavigate`, `useReactRouterSearchParams` and `useReactRouterActivePath`; `@marktiderman/genesis-ui/router/tanstack-router` exports the same four as `TanStackRouterLink` and `useTanStackRouter…`. Pass the link as `linkComponent`, the navigate fn as `onNavigate`, the search-params adapter to `useDataFilters`, and the active path as `activePath`. The TanStack link splits Genesis's `href` into `to`, `search` and `hash`, parsing the query with the router's own `parseSearch`, and both adapters leave the active state (`aria-current`) to Genesis. `react-router` (^7) and `@tanstack/react-router` (^1) are new optional peers, loaded only by their own subpath. Additive: nothing existing changes.

### Patch Changes

- 9453f10: - `sanitizeRichTextDoc` with `maxNodes` or `maxCharacters` now runs a cheap pre-check on the raw input. It refuses a payload more than 4× the node limit or 2× the character limit before sanitizing, and it doesn't walk past that point.
  - In `ResourcePage`, the peek keeps its last copy when the open row leaves the current rows (paging, sorting, search, filters). Only a confirmed delete closes it.
  - `canEditItem`'s precedence over `canEdit` and `canDelete` is now documented.
- 9453f10: SKILL.md: how to mount the data provider so it shares the app's TanStack Query cache (`DataProviderRoot`, or `GenesisProvider` with `queryClient`), and how to configure `createSupabaseProvider` for Supabase RLS instead of writing a local adapter.
- 9453f10: SortableList: a keyboard pick-up no longer stays stuck after a cancel or drop, focus stays on the row's own button (or the handle) when a move — or a rejected move's revert — puts the row elsewhere, and two moves in the same tick send one `onReorder`. Rows also disarm on `contextmenu` and window blur, and `SortableListReorder` is exported from the package root.
- Updated dependencies [9453f10]
- Updated dependencies [9453f10]
  - @marktiderman/genesis-core@1.4.0

## 2.7.0

### Minor Changes

- 4c57450: Add `SortableList` (`@marktiderman/genesis-ui/sortable-list`): a controlled list the user can rearrange by dragging a handle, from the keyboard (Space to pick up, arrows/Home/End to move, Space to drop, Escape to cancel, Alt+arrow for one step), or through `moveUp`/`moveDown`/`moveTo` in the render context for a row menu. Every move is announced in a polite live region, and a rejected `onReorder` leaves the order unchanged.

## 2.6.0

### Minor Changes

- 69d7f90: **The Data Studio looks and works like Airtable.**

  - **studio:** tables are tabs across the top, and Grid, Board and Calendar are views on the left, alongside saved views. The spreadsheet grid is the default view:
    - The field that names a row comes first.
    - Each column header has an icon for its type.
    - Choices show as colored pills (status words in their meaning's color), links as chips, and yes/no as checks.
    - Each row has a number, a checkbox for bulk actions, and an open button.
    - An **Add a record** row sits under the grid, and the footer shows the record count.
    - **Hide fields** is remembered per table.
    - The session's edits fold into one line under the workspace.
    - The default page size is now 50.
    - The old Table view (`?view=sheet` still opens the grid) is replaced by the grid.
  - **ui:** `SheetGrid` gains, all opt-in: a column `icon` and `align`, a pinned `rowHeader` column, a `footer` row, and an `empty` message. The active cell is outlined only while the grid has focus.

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

### Patch Changes

- Updated dependencies [9667f9a]
- Updated dependencies [a642bc0]
- Updated dependencies [69d7f90]
- Updated dependencies [69d7f90]
  - @marktiderman/genesis-core@1.3.0

## 2.5.0

### Minor Changes

- 8b251da: **DataTable and ResourcePage, extended for Data Studio** (DATA-STUDIO.md decision 21). Additive; a **minor**.

  - **`DataTableColumn.editable.onSave` may return a promise.** While it is pending the cell stays open in a saving state (one save, even when Enter and blur both fire); a rejection keeps the editor open with the draft and shows the error's message beneath the cell (`role="alert"`, `aria-invalid`), and leaving the cell after a failure doesn't silently retry. A `void` return closes the editor at once, exactly as before.
  - **`ResourcePage` `getKey`** — row identity for rows not keyed by `id` (composite keys). Used for React keys and bulk selection; detail `route` mode still navigates by `item.id`.
  - **`ResourceColumnDef.editable` and `.accessor`** pass straight through to `DataTable`.

### Patch Changes

- 1a9d899: Release-pipeline only, no code changes. This version is published by CI through npm Trusted Publishing, which now requires the `npm` GitHub environment (main only).
- Updated dependencies [8b251da]
- Updated dependencies [1a9d899]
  - @marktiderman/genesis-core@1.2.0

## 2.4.0

### Minor Changes

- 6ad07d1: **A stat cards row in the header, and status chips that carry counts or sit in a tab strip.**

  Purely additive — every new prop and option is optional and defaults to today's rendering, so no existing call site changes. Per `docs/FRAMEWORK.md` rule 5 and the versioning policy ("additive surface is a minor"), this is a **minor**.

  - **`PageHeader.stats` / `DataPageShell.stats`.** A `ReactNode` row rendered full width directly under the title block and above `details` (the filters, in the shell's collapsible branch). Layout-only — pass `<StatCard>`s. It renders only when the new `PageHeaderOptions.showStats` resolves true, which **defaults to `false`**, so a page that gains `stats` shows nothing new until the developer or the user turns it on. The option joins the in-header "Header options" popover as **Stat cards**, offered only when the header actually has stats, and persists under `optionsStorageKey` like the other toggles.

  - **`DataFilters.statusChips.options` accepts objects.** `Array<string | { value; label?; count? }>` — plain strings keep working and render exactly as before; an object renders its `label` (falling back to `value`) with `count` as a muted number after it. Selection toggles by `value`. Chips now also report `aria-pressed`, and carry `data-testid="status-chip-<value>"`.

  - **`DataFilters.statusChips.variant: "chips" | "tabs"`.** `"tabs"` (default `"chips"`) renders the same options as one segmented strip — `role="group"`, `aria-label="Status"`, the border-and-fill look `ViewToggle` already uses — on its own row above the search row. Selection stays multi-select; each segment reports `aria-pressed` and carries `data-testid="status-tab-<value>"`.

  New exported types from `/data`: `StatusChipOption`, `StatusChipsVariant`.

  The tarball now also ships `SKILL.md`, an agent-facing guide to the ladder, the layer contract, and which export to reach for first.

- b10c790: **`resolveNavigation`, query/hash-aware `isPathActive`, and a Tailwind v4 `@source` entry.**

  Purely additive — no existing call site changes behavior unless it opts in. Per `docs/FRAMEWORK.md` rule 5, a **minor**.

  - **`resolveNavigation(tree, pathname)`** (root barrel and `/data`, with types `NavigationNode<T>` and `ResolvedNavigation<T>`). Resolves where a pathname sits in a logical navigation tree and returns `{ current, parent, items, trail, params }`. Nodes match whole path segments only. Matches are ranked by positional specificity, as TanStack Router and React Router rank routes: at the first position where one pattern is static and the other a `$param`, the static one wins regardless of sibling order; otherwise the longer match wins. Logical ancestors are kept even when their URLs share no prefix. Params are captured from the matched node and every `trail` path (so `parent` too) is interpolated **by name**. Pure — never reads browser history.

  - **`isPathActive` matches query and hash, opt-in.** `activePath` may now carry `?search#hash`. An item whose `to` has neither compares against the path part only (as before, and now also when the location has a query). A trailing slash is ignored. An item whose `to` names a query or hash — `/admin?tab=users`, `/settings#profile` — is active only on that exact path with every named param equal (extra params ignored) and, if named, the same hash. A new optional third argument `{ end: true }` gives exact path matching. New exported type: `IsPathActiveOptions`.

  - **`@marktiderman/genesis-ui/styles.css`.** A CSS file containing `@source "./"` relative to the published `dist/`, so a Tailwind v4 app writes `@import "@marktiderman/genesis-ui/styles.css";` instead of hardcoding an `@source` path into `node_modules`. Documented in `SKILL.md` under "Wiring into an app".

### Patch Changes

- b10c790: **`AppShell`: `end` items and `aria-current` ignore an incidental query/hash.**

  `NavItem.end` and the nav-group parent's `aria-current` compared `activePath === item.to` as raw strings, so once an app passes `activePath = pathname + search + hash` (supported by `isPathActive`), an `end: true` item such as `/dashboard` went inactive on `/dashboard?page=2`, and a group parent lost `aria-current` on `/gitdata?tab=open`. Both now use `isPathActive(item.to, activePath, { end: true })`: exact on the path, query/hash-aware. `aria-current` stays exact-only, so a child route still does not mark its parent as the current page (CMT-322-008).

## 2.3.2

### Patch Changes

- **`useIsMobile` no longer mismatches on hydration.** It read `window.innerWidth`
  in its initial state, so on a phone the first client render said `true` while
  the server's HTML had rendered `false`, and every caller that branched on it
  hydrated against different markup. It now reads the viewport through
  `useSyncExternalStore` with a `false` server snapshot: hydration renders what
  the server rendered, then React re-renders with the viewport's answer. Callers
  that gated their mount to dodge the mismatch can drop the gate.

## 2.3.1

### Patch Changes

- f5f6d65: **Two eject-path bugs the 2.3.0 tarball shipped with.** The extensibility
  ladder went out as 2.3.0, but the review fixes that landed on the same branch
  afterwards did not — `@marktiderman/genesis-ui@2.3.0` on npm has the slots API
  and neither of these corrections. Both are cases where ejecting a part did
  something other than what the prop's own documentation promised.

  - **`DataPageShell`: ejecting the header no longer takes the filter row with
    it.** `header={null}` ejects the header, and the doc on `header` promises the
    filter row survives that. It only did in the standard branch, where `filters`
    renders as an independent sibling; in the collapsible branch the filter row
    reaches the DOM ONLY as the header's `details` prop, so an ejected header
    removed the filters too — with no error, which is the worst version.
    Collapsing needs a header to collapse into, so without one the standard
    branch renders the filter row on its own.

  - **`ResourcePage`: the `shell` slot is typed as replaceable, not ejectable.**
    `ResourcePageSlots` accepted `null` for `shell` like every other part, but
    the implementation reads `slots?.shell ?? DataPageShell` — `null` falls
    through to the default rather than ejecting, because there is no page
    without a shell root. The type now says so: `shell` takes a component, never
    `null`, matching what the class doc already claimed.

  No runtime behaviour changes for a caller who never ejected a part, and the
  second fix changes no runtime behaviour at all — `null` already fell through to
  the default; only the type stopped permitting it.

  **One type-level narrowing, called out because it is not visible at runtime.**
  In 2.3.0 `ResourcePageSlots` was `Slots<ResourcePageSlotMap<T>>`, so `shell`
  accepted `null` like every other part. It is now
  `Omit<Slots<…>, "shell"> & { shell?: ComponentType<…> }`. A consumer who wrote
  `slots={{ shell: null }}` compiled on 2.3.0 and will not compile on 2.3.1 —
  they should drop the key, which is what that code already did at runtime. Kept
  as a patch deliberately: the previous type described an eject the
  implementation never performed, so this is the type being corrected to match
  shipped behaviour rather than behaviour being taken away.

## 2.3.0

### Minor Changes

- **`slots`, `slotProps` and an eject button on the pattern layer.**

  The pattern components were sealed: `ResourcePage`, `DataPageShell`,
  `PageHeader`, `DataBulkBar` and `DataFilters` accepted neither `className`
  nor a rest spread, so a surface that needed one part changed had exactly two
  options — take the pattern as shipped, or rebuild it. Every surface that
  needed one small difference took the second, and the design system stopped
  being a system.

  This adds the missing rung between "the whole pattern" and "the raw
  primitives":

  - `ResourcePage` takes `slots`, `slotProps` and `className`.
    `ResourcePageSlotMap` names all seven parts it composes (`shell`,
    `filters`, `bulkBar`, `grid`, `table`, `detail`, `form`). A replacement
    receives exactly the props genesis would have passed the default, so the
    common case is wrapping the default rather than reimplementing it.
  - **`null` ejects a part** — `slots={{ bulkBar: null }}` renders the page
    without one. The shell root is the one exception: it takes a component,
    never `null`, because there is no page without it.
  - `slotProps` merges **last**, so it wins over genesis's own value. A hatch
    that silently loses to the default is not a hatch.
  - `DataPageShell` gains `className` and an ejectable `header` slot.
  - `PageHeader` gains `secondaryActions: PageHeaderAction[]`, rendered as one
    overflow menu (`data-testid="page-header-more-actions"`). This exists
    because `actions: ReactNode` let every surface spend the header's action
    budget differently, and one of them blew it.
  - `BulkAction` gains `testId`; `DataBulkBar` gains `className` and exports
    `DataBulkBarProps`.

  Additive throughout — every new prop is optional and no existing prop
  changes meaning. `packages/ui/EXTENDING.md` documents the four rungs and the
  rules that keep them true.

## 2.2.1

### Patch Changes

- **Republished with a real dependency range.** 2.1.0 and 2.2.0 both shipped
  `"@marktiderman/genesis-core": "workspace:^"` verbatim in `dependencies` and
  cannot be installed by anyone. The cause is `npm publish` run from a pnpm
  workspace: npm copies the `workspace:` protocol into the tarball as-is,
  where `pnpm publish` rewrites it to a real semver range at pack time.

  **Publish this repo with `pnpm publish`, never `npm publish`.** `pnpm pack`
  followed by reading the packed `package.json` is the check that catches it.

## 2.2.0

### Minor Changes

- **`ResourcePage`: the level-3 options reach the call site.** Forwards
  `filters` and exposes `renderTable`, surfaces loading and error state in
  server-data mode, and lets a `DataBulkBar` action be `disabled` — the case
  being an in-flight bulk mutation, where every action should be dead until it
  settles so a destructive operation cannot be double-fired on the same
  selection.

  Not installable — see 2.2.1.

## 2.1.0

### Minor Changes

- a91df74: **ResourcePage: server-controlled lists, and the level-3 options reach the call site.**

  Purely additive — every new prop is optional, no existing prop changes meaning, and no
  existing call site needs an edit. Per `docs/FRAMEWORK.md` rule 5 ("additive by default")
  and the versioning policy ("additive surface is a minor"), this is a **minor**.

  **Server-controlled mode.** Supplying any of `page`, `perPage`, `onPageChange`,
  `onPerPageChange`, `onSortChange` or `onSearchChange` tells ResourcePage that the server
  already searched, sorted and paginated `data` — so it renders those rows exactly as given
  instead of doing all three a second time. That double-work was the blocker: page 3 of 40
  was previously re-filtered and re-sorted against only its own rows, and then re-paged on
  top of that, which is why a server-paginated list could not adopt ResourcePage at all.
  Two consequences are visible and deliberate: table header sort is withdrawn in this mode
  (a header click could only reorder one page), and `DataTable`'s own pagination is switched
  off in favour of a pager driven by `page`/`perPage`/`total`/`onPageChange` — rendered only
  when `onPageChange` is supplied, so there is no dead control. Changing search or sort also
  calls `onPageChange(1)`, and "Clear all" now reaches the server rather than emptying the
  controls while the same rows stay on screen.

  **Saved views** reach `DataFilters`: `savedViews`, `onLoadView`, `onSaveView`,
  `onDeleteView`, `canSaveViews`. Pair with `useSavedViews` for per-user storage.

  **Table chrome** reaches `DataTable`: `columnVisibility`, `columnVisibilityKey`,
  `resizableColumns`, `resizeKey`, `stickyHeader`, `stickyFirstColumn`, `pageSizeOptions`.
  Omitting any of them keeps DataTable's own default, so nothing changes for existing pages.

  Together with the existing `viewSettingsKey`, this completes the three levels: the primitive
  offers the option, the instance turns it on or off, and the end user's own choice persists
  to their storage.

  `useResourcePage` gains a matching optional `controlled` flag (defaults to `false`), which
  is what actually bypasses the client-side filter/sort and makes `total` the server's count
  rather than the length of a filtered slice.

### Patch Changes

- 73f6234: `ResourcePage` requires `total` as well as `perPage` when `onPageChange` is supplied.

  `total` omitted was the second door into the room `perPage` omitted opened.
  `displayTotal` falls back to `0`, so the range span read "No records" and
  `Next` stayed disabled while `page.data` rendered rows directly below it. A
  surface that says "no records" above visible records is a lie, not a degraded
  view.

  The pager now refuses to render when either prop is missing. It shows a
  `role="alert"` message naming the missing prop or props
  (`data-testid="resource-page-pagination-error"`) and logs once per mount. Rows
  still render. Nothing that already passes both props changes.

## 2.0.1

### Patch Changes

- 7cfc703: First publish from the new public repo. No functional changes — every package's current version already matches what's published from the predecessor repo, so this bump is required before this repo's release workflow can publish anything at all (npm rejects republishing an existing version).
- Updated dependencies [7cfc703]
  - @marktiderman/genesis-core@1.1.2

## 2.0.0

### Major Changes

- 3da1131: Rebuild `Tooltip`, `Tabs` and `ScrollArea` on Radix. These were the last three
  primitives in the package still hand-rolling behavior — open/close, focus,
  keyboard, ARIA relationships, scrollbars — that `docs/FRAMEWORK.md` rule 3
  ("behavior belongs to Radix") says Genesis should not be maintaining across
  every consumer.

  **Every existing prop, export and type stays source-compatible** — no call site
  needs editing to compile. Two optional props are **added**, and one of them
  exists because a behavioral change needed an escape hatch:

  | Added                    | On           | Why                                                                                                                      |
  | ------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
  | `delayDuration?: number` | `Tooltip`    | Pointer-hover delay, default `0`. New capability the CSS version could not offer.                                        |
  | `viewportProps?`         | `ScrollArea` | Addresses the inner viewport — the element that now actually scrolls. This is the typed answer to the `ref` break below. |

  `Tabs` additionally gains `orientation`, `dir` and `activationMode` as
  pass-throughs, by virtue of being Radix's `Tabs.Root` now.

  What changes beyond that is what these three render and how they respond to a
  keyboard, a screen reader and a pointer.

  🔴 **This is a major.** `docs/README.md` fixes breaking changes at major for
  1.x+, and `docs/FRAMEWORK.md`'s migration sequence spells out the rule for
  exactly this step: "behavior change on existing API is a minor on 0.x and a
  major on 1.x+". Nothing here is source-incompatible — no call site needs
  editing to compile — but correct, working code can stop working, and the
  specific ways are listed per component below. The headline ones:
  - **`ScrollArea` no longer scrolls on the element you have a ref to.** Scroll
    moved to an inner viewport, so `ref.current.scrollTop = 0` silently does
    nothing now. Anything that scrolls a log, a chat pane or a long list to the
    bottom programmatically needs the viewport instead — pass
    `viewportProps={{ ref }}` (new, see below).
  - **`Tabs` selects on `mousedown`, not `click`.** Real pointer use is
    unaffected (mousedown precedes click), but `fireEvent.click(tab)` in a test
    no longer changes tabs. This repo's own tab tests had to change.
  - **`Tooltip`'s bubble does not exist in the DOM until it opens**, and when it
    does it opens into a portal on `document.body`. Selectors, snapshots and
    `getByRole("tooltip")` calls that assumed an always-present bubble inside the
    wrapper will fail.

  **Why `@marktiderman/genesis` (the umbrella) also bumps.** It declares
  `"@marktiderman/genesis-ui": "workspace:*"` — an exact pin at publish — and
  re-exports that surface, so it inherits this package's semver obligations even
  though its own source is untouched. Changesets would otherwise bump it a patch
  purely because a workspace dependency moved (`updateInternalDependencies:
"patch"`), and a `^0.4.x` consumer would take a `genesis-ui` major
  automatically. The umbrella is on 0.x, where this repo ships breaking at minor.
  #387 makes the same correction for the major that already merged; this entry is
  here so the guarantee does not depend on the two landing in the same release —
  changesets bumps a package once per release, from the changesets that release
  consumes, so an entry attached to a different release does not cover this one.

  **Install note:** `radix-ui` (the unified package — one range in place of the
  21 granular `@radix-ui/*` declarations) is a new **required** peer dependency,
  in line with every other Radix peer this package declares. All three components
  import it at module scope and the root barrel re-exports all three, so it is
  needed by any import of `@marktiderman/genesis-ui` and cannot honestly be
  optional.

  ***

  ### `Tooltip`

  Backed by Radix `Tooltip`. The old implementation was CSS-only: a `group`
  wrapper whose bubble was `hidden` and revealed by `group-hover:block` /
  `group-focus-within:block`. That is a surprising amount of missing behavior for
  seven lines of Tailwind — no portal (so an `overflow:hidden` ancestor clipped
  the bubble), no collision detection (so it ran off-screen near a viewport
  edge), no dismissal, no delay, and an `aria-describedby` link that had to be
  hand-wired with `useId` + `cloneElement`.

  What it gains: a portal, viewport collision handling, a configurable pointer
  delay, Escape/scroll/blur dismissal, and Radix's own trigger ↔ bubble ARIA
  association.
  - **`content` stays `ReactNode`** and the bubble stays a `<div>` with
    `whitespace-nowrap` — unchanged from the previous release, including the
    caveat that rich content does not soft wrap on its own.
  - **New `delayDuration` prop**, defaulting to `0`. Radix's own default is
    700ms; inheriting that on upgrade would read as the tooltip having broken,
    so the instant-on-hover feel of the CSS version is preserved and the delay
    is opt-in. Keyboard focus is never delayed either way.
  - **`aria-describedby` is now Radix's**, with one shim kept. Radix sets
    `aria-describedby` on the trigger while open and renders the bubble with the
    matching `id` and `role="tooltip"`, so the manual `useId` + `cloneElement`
    pass is gone. What Radix does _not_ do is compose: `Slot` merges child props
    _over_ slot props for every attribute that isn't `className`, `style` or an
    `on*` handler, so a trigger that already carried `aria-describedby="hint"`
    would have silently dropped the tooltip's id — reintroducing exactly the
    silence CMT-367-003 fixed. A small wrapper unions the two instead. The
    association is now correctly absent while the tooltip is closed, rather than
    pointing at a hidden element.
  - 🟡 **The trigger child must be a single element that forwards its ref to a
    DOM node.** Radix anchors and instruments the child directly (`asChild`), so
    a function component that swallows `ref` will not position or open properly.
    Bare text, a **fragment**, or several children get a `<span>` wrapper instead
    — a fragment needs catching explicitly, because `React.isValidElement(<>…</>)`
    is `true` and `Slot` would otherwise clone the fragment rather than the DOM
    node inside it, dropping every handler and the ref so the tooltip never opens.
    That span deliberately gets no `tabIndex`, since a text trigger was never a
    tab stop and inventing one would renumber a consumer's tab order. It is also
    therefore still unreachable by keyboard: pass a focusable element if that
    matters.
  - **Theme scope travels with the portal.** `GenesisThemeProvider` scopes
    mode-specific CSS variables under a `[data-theme="…"]` wrapper, and a portal
    lands the bubble on `document.body` — outside it, where `bg-foreground` /
    `text-background` would resolve against the light `:root` values and a dark
    app would render a light tooltip. The bubble now mirrors the nearest
    ancestor's `data-theme` onto itself, read at open time so a runtime theme
    toggle is picked up. Mirroring rather than re-parenting the portal is
    deliberate: portalling into the themed element would put the bubble back
    inside the very `overflow:hidden` container the portal exists to escape.
    Consumers without a themed ancestor get untouched markup.
  - **The new entrance animation respects `prefers-reduced-motion`.** The CSS-only
    implementation had no motion at all, so the fade/zoom/slide is new; it ships
    with `motion-reduce:animate-none motion-reduce:transition-none` rather than
    running unconditionally, per `design-opinions.md` ("premium motion on by
    default; reduced-motion respect handles accessibility").
  - 🟡 **The bubble is portalled to `document.body`.** It is no longer a sibling
    of the trigger, and no longer in the DOM at all while closed. The wrapper
    `<div>` survives with `group relative inline-flex` — it is where `className`
    and the rest of `HTMLAttributes<HTMLDivElement>` still land — but positioning
    no longer comes from it, so `side` is now Radix's `side` (subject to
    collision flipping) rather than a fixed set of absolute-position utilities.

  ### `Tabs`

  Backed by Radix `Tabs`. The old implementation was a React context and a row of
  plain `<button>`s: selection worked and nothing else did. It shipped no
  `tablist` / `tab` / `tabpanel` roles, no `aria-selected`, no
  `aria-controls`/`aria-labelledby` pairing, one tab stop per trigger, and no
  Arrow / Home / End navigation — i.e. none of the WAI-ARIA tabs pattern beyond
  the click handler.

  What it gains: the full role and ARIA wiring, a roving `tabindex` so the whole
  tablist is one tab stop, Arrow/Home/End movement with wrap-around, disabled
  triggers skipped during navigation, automatic activation on arrow, and
  Enter/Space activation. `defaultValue` stays required, and `value` /
  `onValueChange` keep working for controlled use; `orientation`, `dir` and
  `activationMode` come along as new optional pass-throughs.
  - 🟡 **Activation moved from `click` to `mousedown`** (Radix's choice, so the
    panel is already swapped by the time the button releases). Users notice
    nothing; synthetic `fireEvent.click(tab)` in tests stops selecting.
  - 🟡 **Each visible panel is now focusable (`tabIndex=0`)** per the ARIA
    pattern, and the triggers collapse into a single roving tab stop. Tab order
    changes in both directions — keyboard-driven E2E flows through a tabbed page
    will need re-recording.
  - 🟡 **Active styling is now `data-[state=active]:` variants** rather than
    classes applied from a JS boolean. Visually identical (`bg-background`,
    `text-foreground`, `shadow-sm`), but every trigger now carries the same class
    string and the attribute decides, so a test asserting
    `classList.contains("bg-background")` on the active trigger fails.
  - Radix adds `id`s, `aria-controls`, `data-state` and `data-orientation` to the
    rendered nodes. DOM snapshots of a tabbed page will churn.

  ### `ScrollArea`

  Backed by Radix `ScrollArea`. The old implementation was one `overflow-auto`
  div plus a stack of `::-webkit-scrollbar` pseudo-element rules — a WebKit-only
  vocabulary, so Firefox ignored every one of them and drew the OS scrollbar
  instead. The "design system scrollbar" was a Chrome/Safari-only promise.

  What it gains: a real scrollbar element with the same thumb in every browser,
  draggable, with the hover and transition styling the rest of the system uses,
  plus a corner element when both axes scroll. `orientation` keeps its exact
  meaning — Radix derives the viewport's `overflow-x`/`overflow-y` from which
  scrollbars are mounted, so `"vertical"` still clips horizontally and vice
  versa. `type` is exposed and defaults to `"auto"` (scrollbar present exactly
  while the content overflows, which is what `overflow-auto` did) rather than
  Radix's own `"hover"`.
  - 🔴 **Programmatic scrolling on the root ref stops working.** The root is now
    `overflow: hidden` and the scrolling element is an inner
    `[data-radix-scroll-area-viewport]`. Setting `scrollTop` / calling
    `scrollTo()` / reading `scrollHeight` on the element `ref` gives you the
    root, which never scrolls. This is silent — no error, just nothing moves.
    **New `viewportProps` prop** is the typed way through:
    `viewportProps={{ ref: viewportRef }}`, then use `viewportRef`.
  - **`onScroll` is routed to the viewport for you.** It would otherwise be the
    same failure in handler form, and a worse one, because there is no ref to
    notice: `scroll` events do not bubble, so an `onScroll` left on the root
    would never fire once and infinite-loading or scroll-position UI would break
    in silence. `onScrollCapture` goes with it. Everything else — `className`,
    `style`, `id`, `role`, `aria-*`, `data-*`, bubbling handlers — still lands on
    the root, which is the component's box and their right owner. Props that must
    address the scroller and are not auto-routed (a `tabIndex`, an `id` for
    `aria-controls`) go through `viewportProps`.
  - **`nonce` is routed to the viewport too.** Radix injects the `<style>` that
    hides the native scrollbar from `Viewport` and reads a nonce only there; on
    the root the prop was accepted (React's `HTMLAttributes` declares it) and
    inert, so under a strict `style-src 'nonce-…'` policy the rule was blocked and
    the native scrollbar appeared alongside the custom one.
  - 🟡 **Content is nested two levels deeper**, inside the viewport and then a
    `min-width:100%; display:table` wrapper Radix uses for horizontal sizing.
    Consequences worth checking: a direct-child selector (`.my-scroller > .row`)
    no longer matches, a child with `height: 100%` no longer resolves against the
    scroller, and flex children of the old container are no longer flex children
    of anything.
  - 🟡 **Scrollbar appearance changes on non-WebKit browsers** — Firefox users
    were getting the native scrollbar and now get the styled one. That is the
    point, but it is a visible change.

  ### All three
  - All three now carry `"use client"`. They were already interactive; Radix
    makes that explicit, and the build stamps the directive so a Next.js server
    component can still import them. Expect them in the client bundle.
  - Wired for the unified `radix-ui` package rather than granular
    `@radix-ui/react-*` entries — see the install note above — and marked
    external in the build so nothing gets inlined into our chunks.
  - 39 new/rewritten tests cover the behavior each one gained: tooltip opening on
    focus, dismissing on Escape, portalling out of its wrapper, and unioning the
    caller's own `aria-describedby` while open; Arrow/Home/End movement,
    wrap-around, disabled-skipping and roving `tabindex` for tabs; viewport,
    scrollbar and per-orientation overflow for scroll area.

- 847e93a: **BREAKING:** adopt Radix's unified `radix-ui` package — **21 peer dependencies become 1**.

  Marked `major`, not `minor`, because it requires consumer action to keep working.
  `genesis-ui` is on 1.x, and `docs/README.md` fixes breaking changes at major for 1.x+.
  A consumer holding `^1.3.0` under pnpm or Yarn Classic — neither auto-installs missing
  peers — would otherwise resolve this release with only the old `@radix-ui/react-*`
  packages present, and every migrated component would fail to resolve `radix-ui` at
  runtime. A major keeps existing ranges from selecting it silently.

  `genesis-ui` declared 21 separate `@radix-ui/react-*` peers, every one of them
  genuinely imported. Radix now publishes `radix-ui`, a single package
  re-exporting all 34 public primitives as namespaces, so consumers install and
  version-manage one entry instead of twenty-one — and version skew across
  independently-drifting ranges becomes impossible.

  **Consumers must swap the 21 `@radix-ui/react-*` entries for `radix-ui@^1.6.7`.**
  That is the whole migration: no component API changes, no visual change.

  Internally each import moved from `import * as X from "@radix-ui/react-y"` to
  `import { Y as X } from "radix-ui"`, which preserves every usage site verbatim
  (`X.Root`, `X.Trigger`, …). Two files needed more than the mechanical rewrite:
  `command.tsx` imported a bare `DialogProps` type (now `Dialog.DialogProps` via
  the namespace) and `button.tsx` imported `Slot` directly (now `Slot.Root`).

  Kept as a `peerDependency` rather than a dependency on purpose: a consumer that
  also installs Radix directly must resolve to a single copy, or Radix's context
  providers end up duplicated across two React trees.

  Tree-shaking is sound — `radix-ui` declares `sideEffects: false` and exposes a
  `./*` subpath, so unimported namespaces drop out of a consumer bundle. The
  honest trade is that it depends on all 55 Radix packages, so a misconfigured
  bundler pulls more than it uses, and per-primitive version pinning is no longer
  possible.

  Step 2 of the migration sequence in `docs/FRAMEWORK.md`. It is what makes
  adopting the remaining Radix primitives (`tooltip`, `tabs`, `scroll-area`,
  `toolbar`, `visually-hidden`, `accessible-icon`) cost nothing at the dependency
  layer.

### Minor Changes

- 4d02f31: Add three primitives closing common gaps in consumer apps (a consumer app's master-plan item 26, U10-U12):
  - `UserAvatar` — canonical user-identity avatar. Wraps `Avatar`/`AvatarImage`/`AvatarFallback` and computes initials from a `name` prop (falls back to initials automatically on a missing or failed image load). `size` is `"sm" | "default" | "lg"`, matching the scale already used by `Button`/`Toggle`/`Spinner`. The root carries `role="img"` + `aria-label={name}` so the person's full name is the accessible name on both the image and the initials path, and initials are read as Unicode graphemes so non-BMP names (`𐐀 Smith`, `😊 Jones`) and combining marks survive intact.
  - `SettingsRow` and `ToggleRow` — row layout for settings/preferences lists: label + description on one side, a control on the other. `SettingsRow` takes arbitrary trailing `children` plus a `descriptionId` so a consumer-supplied control can reference the description through `aria-describedby`; its label text renders as a real `<label for>` only when `htmlFor` is supplied, and as a plain `<span>` otherwise, so rows whose control names itself (a Button) or has none (a Badge) never emit a `<label>` associated with nothing. `ToggleRow` is `SettingsRow` pre-wired with `Switch`, generating both the `id`/`htmlFor` and the `aria-describedby` pairing (via `useId`) so the label _and_ the description are announced when the control is focused; its `testID` lands on the Switch — the node automation has to click — with `rowTestID` for the row wrapper. Each ships at its own subpath (`@marktiderman/genesis-ui/settings-row`, `@marktiderman/genesis-ui/toggle-row`).
  - `PageLoading` — full-page or in-section loading state: a centered `Spinner` with an optional message, as the loading-state counterpart to `EmptyState`. `variant` is `"page" | "section"`.

  All three are additive, token-only (no new colors), accept a `testID` prop consistent with the rest of the package, and ship with a `<Name>Props` type and a Storybook story in `apps/sample`. No new dependencies — everything composes existing `genesis-ui` primitives (`Avatar`, `Switch`, `Label`, `FormDescription`, `Spinner`). The accessibility and selector behaviour is pinned by unit tests in `packages/ui/src/components/ui/__tests__/`.

- 86a6515: `DetailPanel` gains a `layout` prop (`"inline" | "dialog" | "sheet"`) that swaps the rendering shell around its existing header/content while keeping the same prop surface. Default is `"sheet"`, matching today's fixed right-anchored slide-in panel — existing `<DetailPanel>` consumers that don't pass `layout` are unaffected.
  - `"sheet"` (default): now composed from the shared `Sheet` primitive instead of a hand-rolled fixed panel. Same slide-in-from-right look, plus a real backdrop/focus-trap/Escape-to-close at all breakpoints (previously the backdrop was mobile-only).
  - `"dialog"`: composes the shared `Dialog` primitive for a centered modal presentation.
  - `"inline"`: new — a plain in-flow panel with no overlay/backdrop/fixed positioning, for master-detail / split-pane layouts.

  `ResourcePage`'s `detail="modal"` now renders through `<DetailPanel layout="dialog">` instead of its own bespoke `Dialog` block, so `detail="panel"` and `detail="modal"` share one implementation. Two small, intentional visual side effects of that consolidation: Edit/Delete move from a footer button row to the same header icon buttons `detail="panel"` already uses, and `detailWidth` now takes effect for `detail="modal"` (previously silently ignored there). As a bonus, the "no `renderDetail`/no `detailFields`" auto-render-all-fields fallback that `detail="panel"` already had now also applies to `detail="modal"` (previously that combination rendered nothing in modal mode).

  `SheetContent` (`packages/ui/src/components/ui/sheet.tsx`) gains an optional `showCloseButton` prop (default `true`), mirroring `DialogContent`'s existing prop of the same name, so composing consumers like `DetailPanel` can suppress the built-in close affordance and provide their own.

- 1b79c34: Split `genesis-ui`'s components into the layers `docs/FRAMEWORK.md` names: `patterns/` and
  `layout/` become real folders alongside `ui/` (primitives) and `data/` (data-bound).

  **No component changed. No public export name changed.** This is a source reorganisation plus
  new export subpaths, so it is additive.

  **New subpaths.** `@marktiderman/genesis-ui/patterns` and `@marktiderman/genesis-ui/layout`,
  mirrored on the umbrella as `@marktiderman/genesis/ui/patterns` and
  `@marktiderman/genesis/ui/layout`. The umbrella half is not optional: the deprecation below
  tells consumers to move to `/layout`, and without it an umbrella consumer following that
  advice gets `ERR_PACKAGE_PATH_NOT_EXPORTED`, with no migration target short of taking a direct
  `genesis-ui` dependency — and would lose `AppShell`/`PageHeader` outright when the alias is
  removed at the next major.

  Note on the package root: `EmptyState`, `FormField`, `PageLoading`, `SettingsRow`,
  `ToggleRow`, `UserAvatar` and `StatusBadge` are exported from the root and stay that way.
  `AppShell`, `PageHeader`, `ViewToggle` and `ViewSettings` are **not** root exports — they were
  not before this change either — so the layer subpaths (or the deprecated `/data` alias) are
  the only way to reach them.

  | Moved                                                                                             | From               | To                     |
  | ------------------------------------------------------------------------------------------------- | ------------------ | ---------------------- |
  | `AppShell`, `PageHeader`                                                                          | `components/data/` | `components/layout/`   |
  | `ViewToggle`, `ViewSettings`                                                                      | `components/data/` | `components/patterns/` |
  | `EmptyState`, `FormField`, `PageLoading`, `SettingsRow`, `StatusBadge`, `ToggleRow`, `UserAvatar` | `components/ui/`   | `components/patterns/` |

  **One deprecation, no break.** `AppShell` and `PageHeader` keep working from
  `@marktiderman/genesis-ui/data` for one window per FRAMEWORK.md rule 5. Both now carry
  `@deprecated` + `@stability Deprecated` with a migration note pointing at `/layout`, and both
  leave `/data` in the next major. The six per-component subpaths (`/empty-state`,
  `/form-field`, `/page-loading`, `/settings-row`, `/toggle-row`, `/user-avatar`) keep their
  exact public names and simply resolve to the new location — nothing to migrate there.

  Those two aliases are exported as local bindings rather than `export { X } from "../layout/X"`,
  and that is load-bearing rather than stylistic: TypeScript does **not** attach a JSDoc
  `@deprecated` written above an `export ... from` statement to the symbol a consumer imports,
  so the re-export form shows no tag and no migration note on hover — the deprecation is
  invisible exactly where it has to be read. Only a local binding carries it into the emitted
  `.d.ts`. A test asserts this against the real build output through the TypeScript language
  service, so it cannot silently regress.

  **Accessibility, on the two components that changed layer.** `ViewToggle` now reports the
  active view with `aria-pressed` (previously conveyed by a colour variant alone) and gives each
  icon-only button an `aria-label`; `ViewSettings` labels its icon-only trigger and associates
  both Selects with their visible labels via `aria-labelledby` (a `<label>` cannot address the
  `<button>` Radix renders). No API change, no visual change.

  **Build integrity.** `packages/ui/scripts/check-exports-resolve.mjs` now runs after every
  `genesis-ui` build and fails it when an `exports` target does not resolve under `dist/` — the
  one class of breakage invisible to the build, the typecheck and the entire test suite, which
  surfaces only for consumers at runtime after install. `scripts/gen-exports.mjs` learned about
  the new layer folders in the same pass; before that, regenerating the export map would have
  silently deleted `./patterns`, `./layout` and all six relocated per-component subpaths.

  **Why it matters.** Rule 2 says dependencies only run downward: primitives to patterns to
  layouts to data-bound. Until each component sat in the folder its layer names, that rule could
  only be enforced from memory. Step 4 of the migration sequence makes the import-boundary script
  fail the build on a violation, and this split is what gives that script something to read.

  Two classification calls, both now recorded in `docs/FRAMEWORK.md`:
  - `StatusBadge` **moves to `patterns/`**. An earlier revision of this change kept it in `ui/`
    and edited `docs/FRAMEWORK.md` to match, arguing that it composes no primitive so the
    Patterns admission test does not admit it. That reasoning read only the layers table's
    **Leans on** column and skipped **Banned from it**, which bans domain words from primitives.
    `status-badge.tsx` is typed as `"onTrack" | "atRisk" | "offTrack" | "done" | "blocked" |
"inProgress"` — the contract's most emphasized test says in as many words that a primitive
    knowing `onTrack`/`atRisk` is a pattern. The public name and the `./status-badge` subpath
    are unchanged; only the folder and the `dist/` path move.
  - `ViewToggle`/`ViewSettings` **were not on the doc's list but had to move**. `PageHeader`
    imports both, so leaving them in `data/` would have made the Layout tier depend on the
    data-bound tier — the precise violation this split exists to prevent. (`ViewSettings`
    composes three primitives; `ViewToggle` composes one, so rule 2 rather than the admission
    test is what forces it.)

  **Deferred, deliberately:** `DatePicker` composes `Button`, `Calendar` and `Popover` — the
  only remaining file in `ui/` that imports 2+ sibling primitives, so the Patterns admission
  test arguably admits it too. Unlike `StatusBadge` it violates no _ban_, and step 4's
  import-boundary gate does not fail on same-layer imports, so nothing forces the call. It is
  left for a follow-up rather than batched into a change whose value is being provably
  behaviour-neutral.

  Step 3 of the migration sequence in `docs/FRAMEWORK.md`.

- 3eaf582: Add the layout tier — `Stack`, `Grid`, `Split`, `Section`, `Container` — under a new `components/layout/` folder, exported from the package root and from a new `@marktiderman/genesis-ui/layout` subpath. This is step 7 of the migration sequence in `docs/FRAMEWORK.md` and closes its known gap #4 ("No layout primitives… so every consumer re-derives page scaffolding in app code").

  **Minor, not major or patch:** the surface is purely additive. Five new components, one new export subpath, one new folder. No existing export changes shape, no existing component changes what it renders, and nothing is deprecated — a consumer who upgrades and imports nothing new sees an identical build. Per the versioning policy in `standards/upgrade-process.md`, additive surface is a minor.
  - **`Stack`** — one-dimensional flow. `direction` (`"row" | "column"`, default `"column"`), `gap`, `align` (`start | center | end | stretch`), `justify` (`start | center | end | between | around`), `wrap`. Replaces the `flex flex-col gap-4` / `flex items-center gap-2` strings every app retypes per file. `align`/`justify` are deliberately left undefaulted so a bare `<Stack>` emits no alignment utilities at all — defaulting them would put flexbox's own initial values into the DOM on every instance and beat a consumer's classes at equal specificity. The two unions are exactly native's `FlexAlign` / `FlexJustify`: web flexbox also has `baseline` and `space-evenly`, but native's Yoga vocabulary has neither, so offering them would break the cross-surface promise below. Since the props emit nothing when unset, `className="items-baseline"` reaches them with no class to fight.
  - **`Grid`** — two-dimensional flow for card and tile collections. `cols` (`1`–`6`), `gap`, `align`. `cols` is the count at the _widest_ breakpoint and emits a responsive ramp (`cols={3}` → `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`), so a card grid reflows without the consumer writing a breakpoint — and, more to the point, so two pages in the same app can't ramp at two different widths. `cols={6}` bottoms out at two columns rather than one, because a six-up is a row of small tiles and stacking those one-per-screen produces a page nobody scrolls to the end of.
  - **`Split`** — master-detail. `start`, `end` (both required), `ratio` (`"1/3" | "1/2" | "2/3"`, default `"1/3"`), `at` (`"sm" | "md" | "lg" | "xl"`, default `"md"`), `gap`. Below `at` it is a plain flex column — master first, detail after, which is the right reading order on a phone; at `at` and up it becomes a twelve-column grid and the panes take complementary spans. `flex-direction` is inert once `display: grid` applies, so the two modes never fight. Both panes carry `min-w-0` so an overflowing table or a long unbroken string can't blow out its track.
  - **`Section`** — a titled region: `title` (required), `description`, `actions`, `level` (`2 | 3 | 4`, default `2`), `headingClassName`. Renders a real `<section>` named by its own heading through `aria-labelledby` — the detail that actually turns it into a navigable landmark, since an unnamed `<section>` is announced as nothing at all. `level` drives both the semantic tag and the type scale, so the document outline and the visual hierarchy can't drift apart by accident. The header row collapses to a column below `sm` so a long title and an action button never fight over one line.
  - **`Container`** — the page gutter. `size` (`"sm" | "md" | "lg" | "full" | "prose"`, default `"lg"`) and `gutter` (default `true`). Five named widths, deliberately — a short list is what stops two pages ending up 4px apart for no reason. `gutter` is a real prop rather than a `className` override because the padding is responsive: passing `px-0` would cancel only the base step and leave `sm:px-6` / `lg:px-8` standing, so the escape hatch that looks like it should work silently doesn't. The three padding steps are the design system's own `spacing.page` token (1rem / 1.5rem / 2rem) expressed as utilities.

  **One layout vocabulary across web and native.** `Stack`, `Grid` and `Split` share a `gap` scale exported as `spaceScale` / `SpaceToken` / `GAP_CLASSES`, and its step names _and pixel values_ are exactly `@marktiderman/genesis-ui-native`'s existing `spaceScale` (`none` 0 · `xs` 4 · `sm` 8 · `md` 12 · `lg` 16 · `xl` 24 · `2xl` 32 · `3xl` 48). `gap="lg"` is 16px on both surfaces, and `align`/`justify` accept exactly native's `FlexAlign`/`FlexJustify`. Inventing a second, subtly-different web scale would have been the "one concept, two divergent implementations" failure `docs/FRAMEWORK.md` exists to prevent — and it would have surfaced as a design spec that produces two different pages depending on which package rendered it.

  The parity tests **import the native definitions directly** (`spaceScale`, `spacingClass`, `alignClasses`, `justifyClasses` from `packages/ui-native/src/components/layout/`) rather than comparing against a second hard-coded web-side copy. That distinction is the whole value: a copy cannot observe the other surface, so native could rename, re-value or drop a token with both suites green while `gap` silently diverged. Verified by mutating the native scale (`lg` 16px → 20px) and the native `FlexJustify` union and watching the web suite fail, then reverting. The import is test-only — both native modules are import-free token tables, test files are excluded from the tsup entries, and `genesis-ui` gains no dependency on `genesis-ui-native` at build or runtime.

  Note one intentional shape difference between the surfaces: native splits this into `Stack` (column) + `Inline` (row); on web the two are one component with a `direction` prop, which is the established web idiom. The `gap` / `align` / `justify` vocabulary is identical either way.

  **Layer discipline.** These sit in the Layouts tier, whose admission test is "does it position things without knowing what they are?" — so none of the five imports `@marktiderman/genesis-core`, references a resource, or fetches anything, and none of them imports a pattern or a data-bound component. They are also directive-free: no `"use client"`, so the whole `/layout` subpath stays importable from a React Server Component.

  Token-based Tailwind classes only (no raw hex, no arbitrary values), CVA for every variant, `forwardRef` + `displayName` + an exported `<Name>Props` on each, `testID` → `data-testid` per the package convention, a `data-slot` on every rendered node, and `className` merged through `cn()` throughout. 30 unit tests in `packages/ui/src/components/layout/__tests__/` pin the rendered structure and the emitted classes, including `Split`'s stacking — which lives entirely in responsive prefixes that jsdom never evaluates, so the assertions check that the prefixed classes are present and correctly paired with the requested breakpoint, and that the unprefixed grid classes are absent (an unprefixed `grid` would defeat the stacking entirely).

  `Section`'s `description` renders in a `<div>`, not a `<p>`. The prop is a `ReactNode`, so it can legitimately carry a list or a component with a block root — and a paragraph may not contain those. The browser reparents them out of the `<p>`, changing the DOM shape and hydration-mismatching for SSR consumers. Same call, same reason, as widening `Tooltip`'s bubble from `<span>` to `<div>`.

  **`@marktiderman/genesis`** (umbrella) gains matching `./ui/layout` and `./ui/patterns` subpaths, mirroring how `./ui/data` and `./ui/hooks` already re-export the granular package's layer barrels. Without them an umbrella consumer could not reach a layer barrel at all — they would have to install `genesis-ui` directly or pull the much wider `/ui` barrel — and the deprecation notice on `/data`'s `AppShell`/`PageHeader` re-export would have pointed umbrella consumers at a subpath that did not exist. Both are verified by importing the built artifact through Node's own `exports` resolution, not by reading `package.json`: a missing tsup entry fails no build, typecheck or test — the subpath simply 404s at runtime.

  No new dependencies, and no change to any existing component.

- e1e5b94: Add the page templates — `DetailPage`, `FormPage`, `DashboardPage`, `SettingsPage` in `components/layout/`, plus the data-bound `ResourceDetailPage` in `components/data/`. This is step 8, the last, of the migration sequence in `docs/FRAMEWORK.md`, and the step its central claim rests on: _"a new app is shell + templates + a resource config. Not dozens of hand-assembled pages."_

  **Minor, not major or patch:** the surface is purely additive. Five new components, four new export subpaths. Nothing existing changes shape, renders differently, or is deprecated — a consumer who upgrades and imports nothing new gets a byte-identical build of everything they already had. Per the versioning policy in `standards/upgrade-process.md`, additive surface is a minor.

  ## Which layer each template landed in, and why

  `docs/FRAMEWORK.md` lists all four under its **Layout tier** heading, but the layers table one section earlier gives the admission test that actually decides: _"Data-bound — does it need a resource contract to be useful?"_, and the prose next to the list says so outright — _"anything requiring a resource contract is data-bound and lives in that layer, not this one. `ResourcePage` is the existing example."_ Where a heading and an admission test disagree, the test wins; that is how `StatusBadge` was filed in step 3, and the resulting move is what the "Target structure" section records. Each of the four was put through the test on its own:

  | Template             | Needs a resource contract?                                         | Layer     |
  | -------------------- | ------------------------------------------------------------------ | --------- |
  | `DetailPage`         | No — it positions a header, a content region and a metadata column | `layout/` |
  | `FormPage`           | No — it positions a header, fields, a summary and an action bar    | `layout/` |
  | `DashboardPage`      | No — tiles and regions arrive as props                             | `layout/` |
  | `SettingsPage`       | No — rows and their persistence are the app's                      | `layout/` |
  | `ResourceDetailPage` | **Yes** — it fetches a record by id through `DataProvider`         | `data/`   |

  Only `DetailPage` was split into halves, and only because only it had two separable jobs. A detail _route_ really does need a resource contract — that is the hand-written page a resource config should be deleting — so the binding half ships as `ResourceDetailPage` in `data/`, and the structure half stays data-free in `layout/`. The pairing is the one `AppShell` (layout) and `ResourcePage` (data-bound) already have, and it means an app with its own fetching gets the page shape without inheriting the provider.

  The other three were deliberately **not** split, for reasons specific to each:
  - **`FormPage`** — its data-bound twin already exists. `ResourceForm` answers "bind a form to a resource" and has since before this step, including a `layout="page"` mode. Adding a `ResourceFormPage` would be a second answer to a question that already has one, which is the failure rule 1 ("one home per concept") exists to prevent — the same failure the root/`data` `EmptyState` convergence had to undo. `FormPage` renders a real `<form>` and forwards `onSubmit`, which is what keeps it usable for a **hand-written** form rather than only for `ResourceForm`'s.
  - **`DashboardPage`** — a data-bound dashboard needs an aggregate/metric contract, and `genesis-core` ships none. `useResource` and `useOne` return rows, not sums over rows. Building the template first is precisely what "Why templates need the contract first" warns against, so the honest move is to ship the layout and leave the binding until there is something to bind to.
  - **`SettingsPage`** — settings persistence is not a resource contract. Genesis's answer for the storing half is `useStorage`, which `docs/FRAMEWORK.md`'s own layering treats as a platform utility rather than a data surface, and the caller wires it up outside the component.

  No `AuthPage`, per the same document: auth is out of scope, and a template that knows how you authenticate would contradict that.

  ## What each one is
  - **`DetailPage`** — one record's full view. `title` (required), `subtitle`, `breadcrumb`, `actions`, `sidebar`, `sidebarAt` (default `"lg"`). `Split` at `ratio="2/3"` is the backbone: eight of twelve tracks for content, four for metadata, stacking content-first below the breakpoint so a phone shows the record before its provenance. With no `sidebar` there is no `Split` at all — an empty four-track column eats a third of the width and shows nothing.
  - **`FormPage`** — a titled form. `title` (required), `description`, `errors`, `actions`. Renders a real `<form>` and spreads every form attribute, so a plain `type="submit"` button in `actions` submits it with no `form=` wiring at the call site. `errors` renders inside a destructive `Alert`, so the validation summary announces itself via `role="alert"` instead of being a paragraph a screen reader walks past. The action bar is `sticky bottom-0` against `AppShell`'s scrolling `<main>`, and renders only when `actions` is set — an empty sticky strip is a border floating over the content.
  - **`DashboardPage`** — a stat row over a free-form region. `title` (required), `subtitle`, `actions`, `stats`, `statColumns` (default `4`, reusing `Grid`'s `cols` scale). The two regions are separate on purpose: stats are a fixed-shape row that must reflow as a unit, everything below stacks. Folding both into one `children` is how the stat row ends up hand-gridded per page at a different breakpoint each time — the drift `Grid` exists to stop.
  - **`SettingsPage`** — a sectioned settings surface with a nav rail. `title` (required), `description`, `actions`, `sections`, `navAt` (default `"md"`). Sections are a prop rather than children because the rail needs their titles and ids; declaring each once makes "the rail says Notifications and the heading says Alerts" unrepresentable. Each renders through `Section`, so it is a real `<section>` named by its own heading via `aria-labelledby` — the thing that makes the rail's visual promise ("jump to Notifications") true for a screen-reader user too. **The rail appears only when there is more than one section**, which is a consequence of the content rather than a prop nobody remembers to set.
  - **`ResourceDetailPage`** — `DetailPage` with `useOne` bound to it. `resource`, `id`, `titleField`, `subtitleField`, `select`, `breadcrumb`, plus `actions` / `sidebar` / `children` as render props over the loaded record. It owns the three non-record states, because a per-app `isLoading &&` is exactly the hand-written code a template exists to remove: loading (or an id that hasn't resolved) → `PageLoading`; absent → `EmptyState` saying so; any other failure → `EmptyState` carrying the provider's message verbatim, because an error state that hides what went wrong is the one nobody can act on. A nullish `id` is the loading state, not the not-found state — nothing was asked, so nothing is missing.

    Two details that are not obvious and both cost a real defect to find:

    **Absence arrives as an error, not as empty data.** Every provider Genesis ships signals "no such row" by throwing — `createMockProvider` throws `[MockProvider] Record not found: …`, the switchboard provider throws `no "<resource>" row with id …`, and the Supabase provider's `.single()` surfaces PostgREST's `PGRST116`. So a `!data` check alone would leave the not-found state unreachable in production while a deleted record showed a generic failure carrying a raw database string. The component classifies those three shapes as not-found (verified against each provider's `getOne`, cited in the source) and keeps `!data` for a custom adapter that resolves empty instead. The tests drive the _real_ `createMockProvider` for this, not a stub — a stub that resolves empty is precisely what would make an unreachable branch look covered.

    **`enabled` is presence, not truthiness.** `useOne` defaults to `enabled: !!id` and `Identifier` is `string | number`, so a record with primary key `0` would never be fetched and a page that exists would report itself missing without the provider ever being asked. `ResourceDetailPage` passes `enabled: id != null`.

  ## Layer discipline, mechanically checked

  `packages/ui/src/components/layout/` imports nothing from `data/` and reaches no data package, directly or transitively — `scripts/check-layer-boundaries.mjs` (step 4) reports clean. Everything the templates lean on is at or below their own tier: `Split` / `Grid` / `Section` from `layout/`, `EmptyState` / `PageLoading` from `patterns/`, `Alert` from `ui/`.

  **The templates do not compose `PageHeader`.** Step 3 has moved it into `layout/`, so composing it is legal now — it was tried, built and measured, and it does not fit:
  1. **`PageHeader.title` and `.subtitle` are `string`.** All four templates would narrow their title from `ReactNode`, and a record heading is the one place a `StatusBadge` beside the name is routine.
  2. **Cost, measured on the emitted bundle.** `@marktiderman/genesis-ui/detail-page`'s closure goes from **5.8 KB / 5 chunks to 34.4 KB / 14**, and picks up a runtime dependency on **`radix-ui`** (Popover, Collapsible, Switch, and Select via `ViewSettings`) — for a header that renders a title, a line under it and a slot, and mounts none of that. Per-component subpaths exist so a consumer does not pay for what they did not import.
  3. **`PageHeader` has no slot above the title** (no breadcrumb / back link) and hard-codes `data-testid="page-title"` on its `<h1>`.

  Explicitly _not_ a reason, having checked rather than assumed: RSC. `PageHeader` is `"use client"`, but the emitted `detail-page.js` is **not** stamped with the directive when it imports it — a server module importing a client module is the ordinary boundary. The upstream change that would make folding correct is widening `title`/`subtitle` to `ReactNode` and lifting the list chrome out of `PageHeader`; that is a `PageHeader` change, not a page-template one.

  What the four render instead is ~10 lines of header markup each — markup, not a new exported component — so there is still exactly one _exported_ answer to "give me a configurable page header".

  The layout templates are also directive-free — no `"use client"` — so the whole `/layout` subpath stays importable from a React Server Component. `ResourceDetailPage` carries the directive, as every data-bound component must.

  **Width is deliberately not an opinion in any of them.** `Container` already answers "how wide is this page and what are its gutters", so the templates wrap rather than duplicate it — and, practically, `AppShell`'s `<main>` already applies the page padding, so a template that also gutters would double it.

  ## Packaging

  Four per-component subpaths — `./dashboard-page`, `./detail-page`, `./form-page`, `./settings-page` — in alphabetical position in `exports`, **each with a matching `tsup.config.ts` entry**. That pairing is load-bearing and easy to get wrong: a subpath with no entry type-checks, builds and tests completely green, then 404s for the consumer at runtime because nothing was ever emitted at the path it points to. `scripts/check-exports-resolve.mjs` now runs after every build and turns exactly that omission into a build failure — it reports all 71 subpaths resolving, and each of the four was additionally imported for real out of `dist/`. The tsup entries are listed one by one rather than globbed as `layout/*.tsx`, because a glob would be _wider_ than the `exports` map: it would emit `stack.js`, `AppShell.js` and the rest at paths no `exports` entry declares, which Node answers with `ERR_PACKAGE_PATH_NOT_EXPORTED`. `ResourceDetailPage` ships from the existing `./data` barrel, like every other data-bound component; all four templates are also on the package root and on `./layout`.

  Token-based Tailwind only (no raw hex, no arbitrary values), `forwardRef` + `displayName` + an exported `<Name>Props` on each layout template, `testID` → `data-testid`, a `data-slot` on every region, and `className` merged through `cn()` throughout. 37 unit tests across `layout/__tests__/page-templates.test.tsx` and `data/__tests__/resource-detail-page.test.tsx` pin the assembly — which regions exist, in what DOM order, and which primitive backs each — including the two behaviours nothing else in the toolchain can see: `DetailPage`'s sidebar collapse, which lives entirely in responsive prefixes happy-dom never evaluates (so the assertions check the prefixed classes are present, paired with the requested breakpoint, and that the unprefixed grid classes are absent), and `FormPage`'s sticky action bar.

  **`ResourceForm` is not a `FormPage` child.** It renders its own `<form>`, and `FormPage` renders one too; nesting them is invalid HTML — the browser drops the inner element, SSR and hydration disagree about the tree, and one submit fires both handlers. The two are alternatives, and the docs say so.

  No new dependencies, and no change to any existing component. Ships alongside a `@marktiderman/genesis-core` patch (`useOne`'s cache key), which `ResourceDetailPage`'s `select` prop depends on for correctness — see that changeset.

  **The export-map generator now knows the layout tier.** `packages/ui/scripts/gen-exports.mjs` resolved each per-component subpath to `components/ui/` or `components/patterns/` and nothing else, because until this change no layout component had one — step 7 shipped its five primitives with the `/layout` barrel alone. These four templates are the first, so without the fix the next regeneration of the map would have deleted all four: a breaking `exports` arriving as a pure-deletion diff that reads like a no-op, which is exactly the failure #384 wrote that script to close, reopening one tier up. `check-exports-resolve.mjs` cannot catch it — it verifies that _declared_ subpaths resolve, so once the declarations are gone there is nothing left to fail; run against the truncated map it reports `OK … (67 subpaths)` and exits 0 while the consumer's import is `MODULE_NOT_FOUND`. The two gates gate opposite directions.

  Fixed with a `LAYOUT_SUBPATH_COMPONENTS` list mirroring the existing `PATTERN_SUBPATH_COMPONENTS`, because holding a per-component subpath is a public API fact rather than a consequence of a folder: the four templates have one, and step 7's `Stack`/`Grid`/`Split`/`Section`/`Container` deliberately do not (that is step 7's surface to change, not step 8's), nor do `AppShell`/`PageHeader`, which came from `components/data/` and never had one to keep. The both-folders collision guard now covers all three tiers by reporting whichever folder already claimed a name, instead of naming a hard-coded pair that silently stops applying when a tier is added.

  **Cross-surface vocabulary.** `@marktiderman/genesis-ui-native` already ships a `SettingsPage`, and it exports a `SettingsPageSection` type of the same name with a different shape: `rows: SettingsPageRow[]` plus a `footnote`, because a native settings screen is a sectioned list of drill-in rows and a jump rail has nowhere to live on a phone. That structural difference is real and stays — it is the same platform-idiom accommodation `Stack` documents against native's `Stack`/`Inline` split. What does not get to differ is the vocabulary for the fields the two share, so the web section's heading is `title`, native's word, rather than `label`, which is what it was called until this was noticed. `id` means the same thing on both. The divergence is documented on the type itself, the way `Stack`'s is, so a consumer of both surfaces reads it where they will hit it. No parity test is added, unlike `spaceScale`'s: a field-name drift here is a compile error at the call site, whereas a spacing-scale drift silently renders the wrong pixels — which is why that one needed a test and this one does not.

- beaa503: Add four new Radix-backed primitives — `Toolbar`, `VisuallyHidden`,
  `AccessibleIcon` and `PasswordToggleField` — using the unified `radix-ui`
  package. This is step 6 of the migration sequence in `docs/FRAMEWORK.md`.

  **Why `minor`, not `major` or `patch`.** Every export here is new. No existing
  component's props, rendering or behaviour changed, and the peer contract is
  untouched (see below), so nothing a consumer has today can break — that rules
  out a major. But four new components is public API surface, not a fix, which
  rules out a patch. Per the versioning policy: additive surface is a minor.

  **Why now, and why these four.** They are effectively free. `radix-ui@1.6.7`
  re-exports all 34 primitives from one package, so adopting a primitive it
  already ships adds nothing to the install graph — no new `@radix-ui/*` entry,
  no new version range to keep in step. That is the whole reason this step is
  cheap: the usual cost of leaning harder on Radix (a consumer install list that
  grows with every primitive) does not apply.

  **This release adds no peer dependency.** `radix-ui: ^1.6.7` is already a
  required peer as of the previous release, which took it on as a **major** with
  its own migration note (21 granular `@radix-ui/*` peers collapsed to 1). The
  peer block here is byte-identical to that release's; the only dependency-shaped
  change is that `radix-ui` is now also enumerated in the tsup `external` list
  alongside the other 15 peers already there. That entry changes no emitted byte
  — tsup externalizes `peerDependencies` by default — it just makes the list a
  complete statement rather than a partial one.
  - **`Toolbar`** (`Toolbar`, `ToolbarButton`, `ToolbarLink`, `ToolbarSeparator`,
    `ToolbarToggleGroup`, `ToolbarToggleItem`, `toolbarVariants`) — a group of
    controls that behaves as **one tab stop**: Tab moves past the whole cluster,
    Arrow/Home/End move between the items inside it.

    Filed under `ui/` as a primitive, not under a layout folder, and that is a
    deliberate reading of the framework's own test. A layout "positions things
    without knowing what they are"; this one knows its children are focusable
    controls and manages their focus. A `Toolbar` _layout_ that only handled
    spacing would be a separate, behaviour-free composition.

    `orientation` is forwarded to both Radix (which uses it to choose Left/Right
    vs Up/Down) and the CVA class (which uses it to choose the flex direction),
    so the keyboard axis and the visual axis cannot disagree. `ToolbarButton`
    reuses `buttonVariants` and `ToolbarToggleItem` reuses `toggleVariants`,
    defaulting to `ghost`/`sm` — a toolbar is a dense strip of controls, not a
    page's primary action — rather than declaring a second button look.

  - **`VisuallyHidden`** — text clipped out of the layout but kept in the
    accessibility tree. The label an icon-only control needs, the `DialogTitle` a
    dialog must have even when the design shows none, live-region status text.

    Radix rather than Tailwind's `sr-only` because Radix applies the clip
    rectangle as **inline styles**, so there is no stylesheet for a consumer's
    purge configuration or a competing utility to lose. When `sr-only` gets
    defeated the failure is silent: the text simply becomes visible.

  - **`AccessibleIcon`** — the correct pattern for an icon-only control: hides the
    glyph from assistive tech (`aria-hidden` + `focusable="false"`) and appends a
    visually-hidden label, so the control gets a real accessible name. Done by
    hand this is three easily-forgotten steps, and getting one wrong yields a
    button announced as "button" with no name — which looks entirely fine on
    screen. It renders no host element of its own (it clones the child), so it
    takes no `ref` and no `className`; that is documented in the file.
  - **`PasswordToggleField`** (`PasswordToggleField`, `…Input`, `…Toggle`,
    `…Slot`, `…Icon`) — a password field with a show/hide control that preserves
    caret position, derives the toggle's accessible name from the current state,
    and re-masks the field when the form is submitted or reset. That last part is
    the one nobody writes by hand, and it is why this wraps Radix instead of
    `useState` + `type={shown ? "text" : "password"}`.

    Note the root renders a `relative` wrapper `div`. Radix's own root is a
    context provider with no DOM node, and the toggle is positioned `absolute`,
    so without that wrapper the button resolves against whatever positioned
    ancestor the consuming page happens to have — landing nowhere near the field.

    🟡 **Shipped as `@stability Experimental` — the only such component in this
    package.** Radix exports it as `unstable_PasswordToggleField` and documents
    the API as subject to change; the underlying
    `@radix-ui/react-password-toggle-field` is still on `0.1.11`. `FRAMEWORK.md`
    says explicitly: adopt it behind that stability marker, or wait, but do not
    ship it as Stable. So its props may change in a **minor** release of this
    package, unlike everything else here. Pin `@marktiderman/genesis-ui` if that
    is unacceptable, or compose `Input` + `Button` yourself. Our wrapper does not
    use the `unstable_` prefix in its own export name — the JSDoc tag, the
    showcase badge and this note carry the signal instead.

  `Experimental` is a new value in the `@stability` vocabulary, which previously
  ran `Stable | Beta | Deprecated`. Three places had to learn it, and the two
  generators are the ones that would have failed quietly:
  - `scripts/gen-component-reference.mjs` — an unrecognised value failed its
    regex and rendered as _untagged_, which the legend defines as "treat as
    Beta". That understates the risk.
  - `apps/sample/scripts/generate-primitive-docs.ts` — an unrecognised value fell
    through to `stable`, so the showcase would have advertised a volatile API as
    the supported one. The same failure the `Deprecated` bucket was added to fix.
  - `standards/upgrade-process.md` — the canonical policy that _defines_ the
    values. It now documents what `Experimental` means for production use, why it
    is narrower than `Beta` (upstream owns the timing, not us), and how something
    graduates out of it: to `Beta` once the vendor stabilises the API, then up
    the normal ladder. A value the tooling renders but the standard does not
    define is not a policy, it is a string.

  One documentation correction worth stating plainly, because an earlier draft of
  this work had it backwards. `VisuallyHidden`'s robustness argument — inline
  styles cannot be lost by a consumer's build — has an exact inverse: a
  `className` cannot override the clipping _deliberately_ either. The component
  therefore does **not** support a class-driven focus reveal, and it is the wrong
  primitive for a skip link, which needs state rather than a class. The override
  channel is the `style` prop, which Radix spreads last. Both halves are now
  stated in the JSDoc and pinned by tests.

  Each primitive ships behavioural tests (roving tabindex and focus movement for
  `Toolbar`; a11y-tree presence, clip-not-hide, and the className-loses /
  style-wins pair for `VisuallyHidden`; accessible-name derivation for
  `AccessibleIcon`; type flipping, `aria-controls`, state-dependent label,
  re-mask-on-submit and the containing-block guarantee for
  `PasswordToggleField`) and a per-component subpath export, so
  `@marktiderman/genesis-ui/toolbar` resolves to just that component.

- 2e0dcb3: `ResourcePage` gains three additive props so consumers can adopt it without losing custom cards or list keyboard navigation:
  - `renderCard(item, index, actions)` — override the default card/list-item renderer for grid and list views while ResourcePage keeps handling data-fetching, filtering, and layout. Receives the new `ResourceCardActions<T>` (also exported): the resource's `update`/`remove`/`refetch` plus a row-bound `open()` that activates the row, opening the configured detail panel/modal/route. Row activation is not applied automatically to a custom card — wrapping it would double-fire against cards that bring their own click handling and would hijack clicks on nested controls — so call `actions.open()` from wherever your card should activate.
  - `gridCols` — Tailwind grid-column classes passed straight through to the underlying `DataGrid`'s own `gridCols` prop.
  - `keyboardNavigation` (default `true`) — wires the existing (previously unconsumed) `useKeyboardNavigation` hook: j/k (or Arrow Up/Down) move a focus cursor a row at a time, Arrow Left/Right move a card within the row, Enter opens the focused item, Backspace (⌫) closes an open detail view, and x toggles the focused item's selection when `bulkActions` are configured. Set to `false` to opt out.

  `ResourcePage`'s built-in default card and list row are now real activatable rows — `role="button"`, a tab stop, Enter/Space activation, a focus-visible ring, and `data-testid="resource-card"` / `data-testid="resource-list-row"`. Previously they carried only an `onClick`, so a keyboard-only user could reach them with neither Tab nor (before this release) a list cursor.

  Because keyboard navigation is on by default, it is scoped so it cannot disrupt existing `ResourcePage` consumers or the surrounding app:
  - Active only in grid and list views — table view manages its own independent sort/pagination.
  - Cursor keys suspend while a detail panel/modal or the built-in form is open, so they cannot drive the list behind the overlay; ⌫ stays live there so it can dismiss it. Escape is never consumed, so Radix's own dismiss on `DetailPanel`'s dialog/sheet shells still works.
  - Backspace is intercepted only while there is an open detail to close, so the key stays available to the browser and the app everywhere else — and even then it is left alone for text-entry surfaces and for composite widgets that use it themselves (listbox, menu, tree, grid, combobox, spinbutton, slider, `canvas`, or anything under `[data-keyboard-nav="off"]`).
  - A key that would do nothing is never swallowed: Arrow Up/Down fall through to the browser's page scrolling on an empty list, and at either end of a full one.
  - Modified chords (Ctrl/Meta/Alt) are never captured, so app shortcuts such as Cmd+K keep working.
  - The cursor stops at the last item actually rendered by `DataGrid`'s infinite-scroll batching rather than walking into unrendered rows.

  `useKeyboardNavigation` gains two options: `onBack` (fired on Backspace, and the switch that decides whether Backspace is intercepted at all) and `overlayOpen` (suspends cursor/activation keys while keeping the dismissal keys live). It now also ignores modified chords, contenteditable surfaces, and focused controls or anything inside a `dialog`/`menu`/`listbox`, so Enter on a focused button activates that button instead of re-opening the list's focused row.

  Its `columns` option now drives the _vertical_ stride, so Arrow Down/Up (and j/k) move a whole row in a multi-column grid instead of one cell to the right, while Arrow Left/Right move one cell. `columns` is now optional: left unset, the hook measures the live column count from the container's resolved `grid-template-columns` on each keypress — the only value that stays correct across a responsive ramp such as `sm:grid-cols-2 lg:grid-cols-3`. A non-grid container measures as one column, so list stepping is unchanged.

  `DataGrid`'s list view now also gets the `focusedIndex`/`keyboardContainerRef`-driven focus ring and `data-nav-item` scroll targeting that its grid view already had.

- 1766706: Add progress/health status tokens and a `StatusBadge` component.

  **`@marktiderman/genesis-design-system`** — extended the `status` color
  tokens (`tokens/dtcg/colors.json` source, mirrored in `src/tokens/colors.ts`
  and regenerated into `src/tokens/native.ts`) with five new OKR-style
  progress tokens, each resolving to an existing `semantic` color (no new
  hues): `onTrack` / `done` → `semantic.success`, `atRisk` → `semantic.warning`,
  `offTrack` → `semantic.error` (joining the existing `blocked`, same color),
  `inProgress` → `semantic.info`.

  **`@marktiderman/genesis-ui`** — added `StatusBadge`, a CVA-based component
  (structural sibling of `Badge`) whose `status` variant keys are exactly this
  new token vocabulary (`onTrack` / `atRisk` / `offTrack` / `done` / `blocked`
  / `inProgress`), type-checked against
  `@marktiderman/genesis-design-system`'s `status` tokens via a `Pick<>` +
  `satisfies` guard so the two packages can't silently drift. Where `Badge`
  answers "what color is this badge", `StatusBadge` answers "what does this
  business status look like as a badge" — it owns the status → semantic-token
  mapping so consumers pass a status name instead of hand-rolling their own
  status-to-color lookup. Colors are token-only (`bg-success` / `bg-warning`
  / `bg-destructive` / `bg-info`, the same semantic Tailwind families `Badge`
  already uses) — no raw hex in the component. `@marktiderman/genesis-design-system`
  is now a peer dependency of `@marktiderman/genesis-ui`.

  Motivating consumer: a consumer app's master-plan item 25 (U9)
  replaces its local, raw-Tailwind-class `status-colors.ts` with this
  token-backed `StatusBadge`.

- bb33975: Widen `Tooltip`'s `content` to `ReactNode`, add `asChild` to `Button`, and converge the two `EmptyState` implementations onto one canonical component. Every prop and type in this release stays source-compatible; **`EmptyState` changes what it renders** — see its entry below before upgrading.
  - **`Tooltip`** — `content` was typed as `string`; it now accepts `ReactNode` so tooltips can carry icons, formatted text, or multiple lines, not just plain strings. `TooltipProps` is now exported from the package root. (`content` previously collided with the RDFa `content?: string` attribute `HTMLAttributes` already declares; `TooltipProps` now `Omit`s that before redeclaring it with the wider type — every existing string-content usage still satisfies the new type.)

    Two fixes ride along. The bubble now also carries `group-focus-within:block`, not just `group-hover:block` — previously a keyboard user who tabbed to the trigger never saw the tooltip at all. And the bubble is a `<div>` rather than a `<span>`, since phrasing content cannot legally contain the block elements a `ReactNode` `content` invites. Both are covered by new tests. Note the bubble keeps `whitespace-nowrap`, so rich content does not soft wrap on its own — pass an explicit `<br />` or a `whitespace-normal` node.

  - **`Button`** — adds the standard shadcn/Radix `asChild` pattern via `@radix-ui/react-slot`: render `Slot` instead of `<button>` so consumers can compose Button's classes onto an anchor, router `Link`, or other element without an extra wrapper node. The spinner and `startIcon`/`endIcon` chrome are not injected in this mode (Radix `Slot` takes exactly one child).

    **Install note:** `@radix-ui/react-slot` is a new **required** peer dependency, in line with every other Radix peer this package declares (none are optional). `button.tsx` imports `Slot` at module scope and the root barrel re-exports `Button`, so it is needed by any import of `@marktiderman/genesis-ui` — it cannot honestly be marked optional. It is already an internal dependency of every other `@radix-ui/*` package, so hoisted installs will have it; a strict/isolated `node_modules` layout needs it added explicitly.

    Two details worth knowing when using `asChild`:
    - **`disabled` gets ARIA semantics, not the attribute.** `disabled` is button-only — anchors and router links ignore it, don't match `:disabled`, and stay fully clickable. So in `asChild` mode Button emits `aria-disabled`, blocks click/Enter/Space activation, and applies the disabled styling directly, instead of forwarding a `disabled` attribute that would do nothing. `loading` is treated the same way (inert, but no spinner injected). Known limitation: Radix `Slot` composes handlers child-first, so a handler on the child itself still runs before Button's guard — the default action is still prevented.
    - **Typing follows the rendered element.** `Button` is now overloaded: `ButtonAsChildProps` (new, also exported) types `ref` and event handlers against `HTMLElement`, since that is what `Slot` forwards them to — an anchor ref is accepted, and handlers can no longer reach button-only members like `.form` on what is really an anchor. `ButtonProps` is unchanged for the default `<button>` mode and remains an `interface` (still safe to `extend`); its `asChild` is typed `false` so the overloads discriminate, meaning `asChild` must be passed as a literal rather than a computed boolean. `CarouselPrevious`/`CarouselNext` now `Omit` `asChild` from their props — they render two children, which `Slot` cannot accept.

  - **`EmptyState`** — the root `EmptyState` (`@marktiderman/genesis-ui`) is now canonical and gains `hasFilters` / `onClearFilters` (renders a "no results match your current filters" state with a "Clear all filters" action in place of `title`/`description`/`action`) plus a deprecated `message` prop kept for source compatibility. `@marktiderman/genesis-ui/data`'s `EmptyState` is now a `@deprecated` re-export of the root component (`@stability Deprecated`, targeted for removal at the next major/2.0) instead of a separate implementation.

    🟡 **Visual change for `/data` consumers — check your empty states after upgrading.** Every prop the `/data` variant offered (`icon` / `message` / `action` / `hasFilters` / `onClearFilters`) still compiles and still means the same thing, so no call site needs editing. But the alias now renders the ROOT component, and the two never looked alike:

    |                    | `/data` before                                  | root, after                                                                               |
    | ------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
    | entrance animation | `animate-fade-in`                               | none                                                                                      |
    | container          | `py-16`                                         | `flex … py-12 px-4`                                                                       |
    | default icon       | `Search`, bare, `h-10 w-10`, muted at 30% alpha | `FileQuestion`, `h-8 w-8` at full muted, inside an `h-16 w-16 rounded-full bg-muted` chip |
    | message element    | `<p>` muted, base size                          | `<h3>` `text-lg font-semibold`                                                            |
    | default copy       | "No items found"                                | "No results found"                                                                        |
    | action offset      | `mt-4` (clear-filters `mt-2`)                   | `mt-6`                                                                                    |

    This reaches further than direct importers: `DataPageShell` passes `emptyIcon` / `emptyMessage` straight through and neither has a default, so any page that omits them picks up the new icon and copy. That is the intended outcome of converging two divergent implementations — one design system, one empty state — but it is a real appearance change, so budget a visual pass rather than treating the upgrade as a no-op.

### Patch Changes

- 9412ff4: Drop five peer dependencies `genesis-ui` declares but never imports:
  `@hookform/resolvers`, `@tanstack/react-query`, `@tanstack/react-table`,
  `react-dom` and `zod`.

  Verified by scanning every non-test source file in `packages/ui/src` for an
  import of each — none matched. Three of the five (`@tanstack/react-query`,
  `zod`, `@hookform/resolvers`) are already declared correctly by
  `@marktiderman/genesis-core`, which does import them, so a consumer using both
  packages is unaffected; a consumer using only `genesis-ui` stops being told to
  install five libraries it never loads.

  `@tanstack/react-table` is the one worth calling out separately: `table.tsx` is
  a presentational `<table>` wrapper and `DataTable` handles its own sorting and
  pagination, so nothing in the package has ever imported it. Removing the
  declaration reflects that; adopting TanStack Table in `DataTable` remains open
  as a separate decision.

  `genesis-ui` has no runtime import change — nothing in its source imported
  these, so nothing can break through this package.

  **Do not read this as "you may uninstall all five."** `genesis-ui` depends on
  `@marktiderman/genesis-core`, which imports and correctly declares
  `@tanstack/react-query`, `zod` and `@hookform/resolvers` — anything using
  `genesis-ui/data` or `genesis-ui/hooks` still needs those three, now sourced
  from core rather than double-declared here. And per the usual rule, an
  application that imports a package directly should declare it directly rather
  than rely on a transitive peer.

- Updated dependencies [1766706]
- Updated dependencies [e1e5b94]
  - @marktiderman/genesis-design-system@1.2.0
  - @marktiderman/genesis-core@1.1.1

## 1.3.0

### Minor Changes

- 2ef8730: Add Linear/Notion-style chrome options on `AppShell` and `PageHeader` (`AppShellOptions` / `PageHeaderOptions`): collapsible header details, sidebar collapse + secondary/subnav groups, mobile bottom nav, customize popovers with optional localStorage, and `scrollRoot: "window"` for React Router scroll restoration. Additive and back-compatible — existing layouts keep prior defaults.

## 1.2.0

### Minor Changes

- f4da5b4: Form primitives now carry the modern shadcn hooks consumers rely on (closes genesis#238 for Input/Textarea/Label):
  - `Input`, `Textarea`, `Label` emit a `data-slot` attribute (`input` / `textarea` / `label`) for slot-targeted styling and testing.
  - `Input` + `Textarea` add `aria-invalid:` error styling (`border-destructive` + `ring-destructive/50`), so validation state is reflected visually — inert until `aria-invalid` is set, so no change to existing usage.
  - `Textarea` adds `field-sizing-content` (auto-grow with content) while keeping its `min-h-[80px]` floor.

  Additive only — no prop/type changes; unblocks tenants (e.g. a consumer app's dashboard) collapsing their local shadcn copies onto genesis-ui. Full base-class modernization (h-9/ring-[3px]) + the RHF `Form`/`FormField` API remain a follow-up.

### Patch Changes

- 88ad204: Fix Badge `success`/`warning`/`info` status text failing WCAG AA contrast. The variants rendered same-hue text on a tinted chip (e.g. `text-success` on `bg-success/15`), measuring ~1.9–3.1:1 against the 4.5:1 AA floor. Native now uses the AA-safe darker status token (`text-success-dark` etc. → ~6.3–7.4:1); web uses the matching 700-weight ramp (`text-emerald-700`/`text-amber-700`/`text-blue-700`, with `dark:` 300 stops for the darkened chip). Chip backgrounds and all other variants are unchanged.

## 1.1.1

### Patch Changes

- 613e4bc: Repoint genesis-ui's internal data components at the genesis-core provider
  context, fixing a dual-context packaging drift.

  `genesis-ui` shipped its own private copy of the data provider context and the
  resource hooks (`use-resource`, `use-one`, `use-resource-form`, `use-wizard`).
  Because every `createContext()` call mints a distinct instance, the exported
  `<GenesisProvider>` — which comes from `@marktiderman/genesis-core` — populated
  core's context, while `ResourcePage` (resource mode), `ResourceForm`, and
  `RelationField` read genesis-ui's local, never-populated copy. The result was a
  thrown `useDataProvider must be used inside <DataProviderRoot> or
<GenesisProvider>` even when the app WAS wrapped correctly.

  The internal imports now resolve through the same `@marktiderman/genesis-core`
  specifiers the public `./hooks` and `./provider` entry points already re-export,
  and the orphaned local copies are deleted, so components and provider share one
  context instance. This is an internal repoint — the public API and dts surface
  are unchanged.

## 1.1.0

### Minor Changes

- 90446ff: Add `loading`, `startIcon`, and `endIcon` slots plus a `type="button"` default to `Button` (promoted from a consumer app's `genesis-web` mirror so the dashboard can consume `genesis-ui` directly). Additive — the existing `ButtonProps` (variant/size/ref) is unchanged.

## 1.0.0

### Major Changes

- e972635: Rename the npm scope from the old pre-public scope to `@marktiderman` across all Genesis packages: `genesis-*` → `@marktiderman/genesis-*`.

  The data-layer package additionally shortens its name to `@marktiderman/genesis-switchboard` (dropping the redundant `data-` prefix while keeping the `genesis-` family prefix consistent with the other packages).

  **Breaking change.** Consumers must update every import specifier and dependency entry (e.g. `genesis-ui` → `@marktiderman/genesis-ui`, and `genesis-data-switchboard` → `@marktiderman/genesis-switchboard`). Per npm best practice the previous pre-public-scope names will be `npm deprecate`d with a pointer to the new names once the `@marktiderman/*` packages are published. The legacy `genesis@2.0.0` umbrella package under the old scope is unaffected (separate lineage).

### Minor Changes

- 41cd84d: Make `@marktiderman/genesis-ui` router-agnostic — remove the hard dependency on React Router so the package can be consumed cleanly from Next.js (or any framework, or no router at all).

  `react-router` has been dropped from `peerDependencies`. Components that previously imported the router directly now accept an injectable navigation abstraction and default to plain browser behavior (a `<a>` element / `window.location`), so they work with no router out of the box.

  **Breaking change** for consumers relying on the built-in React Router integration. New router-agnostic contract (exported from the package root and `/data`):
  - `LinkComponent` / `GenesisLinkProps` — an injectable link component contract (`href`, `className`, `onClick`, `children`, `aria-current`). Default: `DefaultLink` (plain `<a>`).
  - `NavigateFn` / `defaultNavigate` — an injectable imperative-navigation callback. Default: full-page navigation.
  - `SearchParamsAdapter` / `useBrowserSearchParams` — a router-agnostic `useSearchParams`-shaped adapter. Default: browser History API.
  - `isPathActive` — the default active-path matcher (prefix match, `/` exact).

  Affected component/hook APIs:
  - **`AppShell`** — new props `linkComponent?: LinkComponent`, `activePath?: string`, `isActive?: (to, activePath) => boolean`. Previously relied on RR `NavLink` for links + active state; now inject your router's link and pass the current path.
  - **`StatCard`** — new prop `linkComponent?: LinkComponent` (used when `href` is set). Previously rendered an RR `Link`.
  - **`ResourcePage`** — new prop `onNavigate?: NavigateFn` (used only for `detail="route"` row clicks). Previously called RR `useNavigate`.
  - **`useDataFilters`** — new optional third arg `{ searchParams?: SearchParamsAdapter }`. Previously called RR `useSearchParams`; now defaults to the browser History API.

  **Migration (React Router consumers):**

  ```tsx
  import { Link, useLocation } from "react-router";
  import { AppShell, type LinkComponent } from "@marktiderman/genesis-ui/data";

  const RouterLink: LinkComponent = ({ href, ...props }) => (
    <Link to={href} {...props} />
  );

  <AppShell
    navItems={items}
    linkComponent={RouterLink}
    activePath={useLocation().pathname}
  />;

  // ResourcePage row-click navigation — wire onNavigate to your router, or it
  // silently falls back to a full-page reload (defaultNavigate) with no type error.
  const navigate = useNavigate();
  <ResourcePage detail="route" onNavigate={navigate} /* … */ />;
  ```

  **Migration (Next.js consumers):** pass `next/link` directly as `linkComponent` (it already accepts `href`), and set `ResourcePage`'s `onNavigate={router.push}` (from `next/navigation`'s `useRouter`) — without it, `detail="route"` row clicks fall back to a full-page reload instead of SPA navigation.

- 41cd84d: Make `@marktiderman/genesis-ui` a smooth Next.js App Router consumer — three fixes surfaced by a real RSC consumption spike:
  1. **Ship `"use client"` in the built dist.** Interactive components (anything using React hooks or Radix/`cmdk`/`vaul`/`embla`/`input-otp`/`react-day-picker`/`react-resizable-panels`/`sonner` client primitives) now carry `"use client"` at the source, and the build preserves per-file directives on the emitted chunks. Previously the dist had **no** directives, so a Next.js RSC server graph importing the barrel crashed at module-init (`Cannot read properties of undefined (reading 'displayName')`). Pure presentational primitives (Button, Card, Badge, Alert, Input, Table, Separator, Skeleton, Spinner, Tooltip, Typography, …) stay directive-free and remain server-importable. The barrel (`.`) is a neutral re-export shell — importing a server-safe primitive from it does not pull a client boundary.
  2. **Per-component subpath exports.** `@marktiderman/genesis-ui/button`, `/card`, `/dialog`, … (one subpath per primitive) now resolve to just that component instead of dragging the whole barrel + ~25 peer deps (all Radix, recharts, cmdk, vaul, …). The curated `.`, `./data`, `./hooks`, `./utils`, `./status-colors`, `./provider` subpaths are unchanged. `react-router` stays fully isolated — no primitive pulls a router dependency.
  3. **Correct `.d.ts` React-namespace aliasing.** `cva` variant props (`variant`, `size`, …) are now exposed on component prop types. Previously the bundled types referenced a bare `React` namespace while importing React as `React$1`, collapsing the `VariantProps` intersection so consumers couldn't pass `variant`/`size` in JSX (`Property 'variant' does not exist on ButtonProps`). Every source file now imports React consistently as `import * as React from "react"`, so the emitted types stay coherent.

  No API surface is removed; existing imports keep working. New: 52 per-component subpaths.

### Patch Changes

- Updated dependencies [e972635]
  - @marktiderman/genesis-core@1.0.0

## 0.2.0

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

  Ships in v0.2.0.

## 0.1.1

### Patch Changes

- 00b2743: First publish from the canonical `marktiderman/genesis` repo. Bumps the existing `@marktiderman/genesis-*` v0.1.0 packages (originally published 2026-04 from prior fork repos PRD-07 Phase A6 retires) to v0.1.1 with the canonical genesis-repo content. Consumers install with zero auth: `pnpm add @marktiderman/genesis-ui`. Each publish emits a Sigstore provenance attestation linking the tarball back to this commit + the workflow run via OIDC. Publishing infrastructure: Changesets + `changesets/action` + `.github/workflows/release.yml` using **OIDC Trusted Publishing** (no NPM_TOKEN secret; short-lived token issued at publish time via GitHub Actions identity).
- Updated dependencies [00b2743]
  - @marktiderman/genesis-core@0.1.1
