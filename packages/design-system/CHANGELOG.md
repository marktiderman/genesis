# @marktiderman/genesis-design-system

## 1.15.0

### Minor Changes

- eb2c149: An app brand's CSS now carries its opt-in variables. `appBrandVariables` (and so `appBrandCss` and `renderAppStylesCss`) adds what `brandExtraVariables` writes for the brand: `--brand-accent-<name>` for each of its `accents`, `--brand-gradient-primary` for `gradients.primary`, `--brand-signal` and the display type, scoped to the brand like its roles. Before, an app on an app brand got none of them, so `TierBadge` tones and `Button variant="gradient"` found no variables; an app that wrote them itself can delete that.

  A brand's `dark` block takes `accents`: a dark stop for an accent by its light name (`dark: { accents: { gold: "#f5c542" } }`), written under `.dark`; an accent it leaves out keeps its light colour, and a name the light `accents` lacks is a validation error. `tailwindFromBrand` and the native theme's `accents` stay light-only.

  `brandExtraVariables`, `brandRoleVariables` and `brandGradientCss` are also exported from `@marktiderman/genesis-design-system/app-styles`, which loads no React, so a server component can call them (the package root loads the theme provider's context).

- f608598: Component gaps a consumer app hit:

  - `CardAction`: what acts on a card (a link, a menu, a picker) beside its title. In `CardHeader` the header becomes a grid with the action on the right, level with the title. `CardHeader` spaces its rows with `gap` instead of `space-y` (the same 6px).
  - `CardTitle` takes `size="sm"` (1.125rem) for a card that is a section inside a page. The default stays 1.5rem, now the `card-title-size` component token, so an app style can set it; a `className` size still wins.
  - `Tabs` takes `defaultValue` as optional, as Radix does, so it can be controlled (`value`, `onValueChange`).
  - `Chip` takes `onRemove` (and `removeLabel`): an × after the label, for a picked person, an applied filter or a tag. Not with `onSelectedChange`.
  - `relativeTime`'s compact style says a time ahead in its own words ("in 5m", new `time.inMinutesShort` and `time.inSecondsShort`) instead of "now".
  - `RelativeTime` shows `fallback` (default "—") for a missing or unreadable value instead of "null" or "Invalid Date"; takes `style="compact"`; and with `seconds` counts the last minute in seconds ("12 sec ago") on a one-second clock shared by every such time on the page. `relativeTime` takes `seconds` too, with the new words `time.secondsAgo`, `time.inSeconds` and `time.secondsShort`.
  - `ToggleGroup type="single"` is a radio group (Radix): a test pins it.
  - `AlertDialogAction` and `AlertDialogCancel` are at least 44px tall on a touch screen (`pointer-coarse:min-h-11`, as `Button`), so `ConfirmDialog`, `ConfirmDeleteDialog` and every alert dialog's buttons meet the touch-target size; they were 40px.

## 1.14.0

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

## 1.13.1

### Patch Changes

- c9541ac: Release two fixes the last release carried in source without a version bump. genesis-design-system: the light theme's `--destructive` red is now `#ca2121` (5.4:1 under white, AA as text on the page, on muted and on its own tint), and the Genesis brand's error colour and the DTCG sources follow. genesis-forms-devtools: the JSON view's scroll region is focusable (`tabIndex` 0), so it can be scrolled from the keyboard.

## 1.13.0

### Minor Changes

- dfe6adf: Features: view-inbox, record-pages

  The inbox view type: any view as a three-pane inbox. A view's `inbox` block (core: `title`, `preview`, `time`, `from`, `avatar`, `unread`, `badge`, `rail`, `doneAction`, `markRead`; `view.inboxRow(row)`, `view.inboxActions()`, `inboxProblems`) and `<ResourceView type="inbox">` (or `inbox` in a view's `types`): the segments with their counts and saved views in an `InboxViews` rail, the rows in `InboxPage` (unread in bold, preview, relative time, badge, the row's actions, checkboxes for bulk actions with Shift for a range), paged through the provider, and the open record's `RecordView` or the app's `inbox.renderReading(row, { close })`, with `inbox.renderContext` for the sidebar. Selection is the app's (`inbox.selected`, `inbox.onSelectedChange`); a key no row has shows "Not available"; narrow screens go Back; j, k, e (the view's done action) and Escape work; a declared `markRead` action runs on opening an unread row. An inbox block's `title`, `preview` and `from` take a field or a function of the row. A segment's `args` pass a function-backed source its arguments. `RecordView` takes `onEdit` and `onDelete`, and `recordPeekSlot` now forwards a list's own edit and delete to the peek (they were dropped). `InboxPage` takes `checked`, `onCheckedChange` and `checkLabel`. `NativeResourceView type="inbox"` draws the rows as InboxPage's. New part: `inbox`. genesis-support exports `ticketInbox`, `ticketSegments`, `supportQueueSource()` and `TICKET_STATUS_TONES`; genesis-chat exports `conversationInbox`.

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

## 1.12.0

### Minor Changes

- a6b65a9: Features: ui-twins
  `@marktiderman/genesis-core/headless`: the behaviour genesis-ui's controls and their genesis-ui-native twins share, written once with no React and no DOM. `clampNumber`, `snapToStep`, `stepNumber`, `canStepNumber`, `parseNumberInput` ("1,5" reads as 1.5 and "1,234" as 1234; pass `locale` to read a locale's own marks, as strictly: a group mark only between whole groups, one decimal mark; runs of spaces or apostrophes, ’ included, are a group mark checked the same way), `readNumberDraft` (whether a number being typed is ready to pass on), `commitNumberDraft` (what's typed, rounded to the precision and clamped) and `clampRange`; `matchesQuery` and `filterOptions` (every word typed, ignoring case and Latin accents); `moveItem`, `dropIndex` and `movedAnnouncement`; `parseTimeOfDay` ("2:30 pm", "14:30", "1430"), `formatTimeOfDay`, `timeToValue`, `timeOfDate`, `withTimeOfDay` and `timeSlots`; `chartSeriesColor`, `chartTokenOf`, `defaultChartToken`, `chartDomain` (a stack's positive and negative values apart), `chartPosition` and `chartSummary` (what a screen reader hears for a chart); `OTP_PATTERN_DIGITS`, `stripOtpSeparators`, `sanitizeOtp` (the pattern tested against the whole code, as input-otp does), `otpSlots` and `otpComplete`; `fieldArrayLimits`, `fieldArrayAddLabel`, `wizardStepFields`, `wizardProgressLabel`, `formatFileSize`, `fileProblem` and `fieldAccept`; `formatTrend`, `STATUS_BADGE_TONES`, `statusBadgeLabel`, `stepState`, `NOTIFICATION_DAY_BUCKETS`, `notificationDayBucket`, `groupNotificationsByDay` (Upcoming, Today, Yesterday and Earlier, counted on a given `now` and `timeZone`) and `customViewStatus`; `carouselIndex` and `carouselOffset`; and a month grid's days (`monthWeeks`, `dayOfDate`, `dateOfDay`, `dayInRange`, `pickRangeDay`, `weekdayDays`; weeks start on Monday by default, as genesis-core's dates do).

  A repeating group's field takes `arrayItemLabel`, its one item's name for the add button ("Add Person").

  `@marktiderman/genesis-core/workspaces` adds `WORKSPACE_SWITCHER_SEARCH_THRESHOLD`, `DEFAULT_WORKSPACE_KIND_LABELS`, `hasWorkspaceBadge` and `workspaceBadgeLabel` (genesis-ui's WorkspaceSwitcher re-exports the first two, unchanged), and `filterWorkspaces` matches through `matchesQuery`, with the same results.

  `@marktiderman/genesis-design-system/tokens` exports `nativeThemeLight` and `nativeThemeDark`, each scheme's colours as hex, for what a class can't reach on a phone (a chart's SVG strokes).

## 1.11.0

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

## 1.10.0

### Minor Changes

- 6996d4a: A new theme role, `primary-text`: the primary as text or an icon on the page, readable for every brand.

  `primary` is a fill colour, and a light brand primary (a gold `#FFC402` on white is 1.6:1) made every link, active tab, stat and icon coloured with `text-primary` unreadable. `--primary-text` (the `text-primary-text` class on web and in the NativeWind preset) is now declared in both modes for every brand: the primary where it reads at 4.5:1 on that mode's background, otherwise the primary's hue darkened (light mode) or lightened (dark mode) until it does. The gold above becomes `#947100` (4.54:1) on white. Genesis's own indigo already reads, so nothing changes for the default theme.

  - **design-system:** `brandRoleVariables`, `themeFromBrand`, the NativeWind preset, `themes/genesis.css`, the Tailwind v4 bridge and the design-system colour engine all emit `--primary-text`. A brand can pick the exact shade with the new optional `primaryText` and `dark.primaryText` fields. `brandContrastProblems` checks primary text on the page at 4.5:1.
  - **ui, ui-native, chat, forms, sites, support:** components that coloured text or icons with `text-primary` now use `text-primary-text`. Fills (`bg-primary`), borders and rings are unchanged. `brandThemeStyle` and the sites theme set `--primary-text` too.

  `themes/genesis.css` declares `--primary-text: var(--primary)`, so an app that sets only `--primary` in its own CSS looks exactly as before. If that primary is light, set `--primary-text` beside it (or take the role variables from `brandRoleVariables` / `themeFromBrand`) and drop any app-side "readable primary" token. Use `text-primary-text` in your own screens wherever you colour text with the primary.

### Patch Changes

- 4261fb1: `primary-text` follow-ups.

  - **design-system:** in light mode, `--primary-text` now also reaches 4.5:1 on the muted fill (message bubbles, muted rows), as muted text does. A gold `#FFC402` on white now gives `#8a6a00` (5.07:1 on white, 4.6:1 on the muted fill). `primaryText` and `dark.primaryText` must be `#rgb` / `#rrggbb` (schema and `validateBrand`), and a brand's own `primaryText` now wins over a design system's accent text in `themeFromBrand`. `generateLightTheme` / `generateDarkTheme` pick a readable `--primary-text` instead of copying the primary. The DTCG themes (and `nativeThemeLight` / `nativeThemeDark`) gain `primary-text`.
  - **ui:** `brandThemeStyle(brand, { mode: "dark" })` and `workspaceThemeStyle(workspace, { mode: "dark" })` lighten `--primary-text` until it reads on the dark background, for a root that renders dark (an inline style can't follow `.dark`). EmptyState's action link underlines on hover instead of fading below 4.5:1.
  - **ui-native:** the TabBar "More" sheet's active row uses `text-accent-foreground` on its accent fill.

  If you override `--primary` on a nested element (a scoped theme), set `--primary-text` beside it: the `:root` fallback `var(--primary)` is resolved at the root.

## 1.9.0

### Minor Changes

- fcf81d4: Opt-in brand roles, backward compatible: `CanonicalBrand` gains optional `dark` (dark-mode roles that `brandRoleVariables`, `resolveTokens` and sites themes resolve from), `signal`, `accents` (`--brand-accent-<name>`, `theme.accents`), `gradients.primary` (`--brand-gradient-primary`, `theme.buttonGradient`) and `typography.display` (`--font-display`, `--font-weight-display`, `--font-numeric-display`, `theme.display`). New `brandExtraVariables`, `brandGradientCss` and `useOptionalTheme`. `Button` / `NativeButton` gain `variant="gradient"` (falls back to the primary), and new `TierBadge` / `NativeTierBadge` take a tone from `accents`. A brand that sets none of these renders exactly as before.
- d1af498: Muted text reads at AA on the muted fill as well as the page. The Genesis light `--muted-foreground` (`mutedForeground` on native) is zinc 600 (`#52525b`, 7.0:1 on `--muted`) in place of zinc 500 (`#71717a`, 4.40:1 on `--muted`, under AA for an unselected segment's label). A brand's muted text is now the first neutral from 500 down that reads at 4.5:1 on both its page and its muted fill, and `brandContrastProblems` checks muted text on the muted fill. Dark mode is unchanged.

## 1.8.0

### Minor Changes

- dc3b617: Motion tokens, defined once for web and native. genesis-design-system adds `resolveMotion(level, { reducedMotion })` with the shared durations, easings and springs (also at `@marktiderman/genesis-design-system/tokens/motion`), and its design systems now emit their `--ds-dur-*` and `--ds-ease-*` variables from it (the same values, plus `--ds-dur-fast`, `--ds-dur-base` and `--ds-ease-decelerate`). genesis-ui-native adds `useMotion({ level })` and `animateMotion()` (JS thread; under Reduce Motion it returns the final value), plus the worklet-safe `motionSpring()` and `motionTiming(motion, duration, Easing)`, which build Reanimated configs (under Reduce Motion, zero durations and stiff, critically damped springs); Drawer, Toast and Skeleton read their durations from them, unchanged. A new doctor rule, `motion-uses-tokens`, warns on new code that writes a non-zero duration or spring as a number literal in an animation config (Reanimated, React Native `Animated`, and Reanimated layout animations).

  Features: motion-kit

## 1.7.0

### Minor Changes

- 5ad4e61: A WCAG contrast check for brands. `validateBrand` returns `warnings` for every theme role pair the brand changes that falls under its minimum (4.5:1 for text, 3:1 for fills, the focus ring and status marks; text on a fill only where genesis-ui draws `*-foreground` on it, so the Genesis brand reports none) and for every `extensions` color against the text drawn on it: a scale's new optional `foreground` stop, or else the brand's text and surface colors. `ok` stays true for them, so an existing brand keeps building; only body text under 1.5:1 on its page is an error. `brandContrastProblems(brand)` returns the same findings as data. `BrandValidationResult.warnings` is optional: the `./schema/brand` entry's `validateBrand` stays the light shape check and adds contrast only when passed `{ contrast: brandContrastProblems }`. `createGenesisNativewindPreset({ brand })` also makes the brand's extension colors classes, under the kebab-case names `tailwindFromBrand` gives them on web (`bg-game-mode-solo`).
- 5ad4e61: Every radius step now scales from the brand's `--radius`, so `0` is square everywhere. `rounded-sm`, `md`, `xl` (and `xs`, bare `rounded`, `2xl`, `3xl`) are multiples of `--radius` in the Tailwind v4 bridge, the v3 preset and the NativeWind preset, instead of `--radius` minus or plus a few px: `rounded-xl` at `--radius: 0` was 4px, and `rounded-sm` went negative on a small radius. `brandRoleVariables` (and so `themeFromBrand` and `createGenesisNativewindPreset({ brand })`) sets `--radius` from the brand's `radius.lg`, else `radius.DEFAULT`; a design system's `corners` set it so `rounded-xl` still lands on the set's `md`, and `square` is now `0px` instead of a negative calc.

  What you'll see change:

  - The `crisp` corners lose their square small corners: `rounded-sm` and `rounded-xs` are now small multiples of the radius instead of clamping to 0.
  - A brand's own radius now takes effect: a brand that sets `radius.lg` or `radius.DEFAULT` gets every `rounded-*` step from it, where before the role classes stayed at the Genesis radius.
  - On native, corners move by about 0.5px, since each step is a multiple of `--radius` rather than `--radius` plus or minus a fixed amount.

## 1.6.1

### Patch Changes

- b51031f: `brandRoleVariables` picks muted text that reads: the brand's neutral 500 when it reaches 4.5:1 on the background, else the first darker neutral that does, else the text color. A warm neutral 500 below 4.5:1 no longer becomes `--muted-foreground`. The docs say plainly that dark mode is the Genesis dark theme, since a brand declares no dark colors.

## 1.6.0

### Minor Changes

- c2ba64f: Design systems and an OKLCH colour engine. `defineDesignSystem` defines versioned look rules (`crisp@1`): a fluid type ramp (a `clamp()` per step), weights, tracking and case per font class, section density, corners, border and shadows, surfaces, image treatment, and CSS-only motion levels (none, calm, lively, bold). A brand names one with the new optional `CanonicalBrand.designSystem` (`{ id, density?, corners?, motion? }`), and `themeFromBrand(brand, { designSystem })` adds its `--ds-*` tokens to the variables, plus, for a design system with `surfaces`, colour roles from `palette()`: brand-tinted neutrals on a warm, cool, pure or night ground, the accent as a fill and as solved text, and every text pair solved to pass WCAG AA in light and dark. The output's new `designSystem` field carries the palette and the contrast pairs. Ships `classic@1` (no tokens: today's look, the default), `crisp@1` and `soft@1`, with `registerDesignSystem` / `getDesignSystem` for more. Brand lengths may now be fluid: `LENGTH_REGEX` (and the JSON Schema) accept `clamp(<rem>, <rem> + <n>vw, <rem>)` and nothing else, with min not above max; native reads the minimum. The font list (`FONT_CHOICES`, `SELF_HOSTED_FONTS`, with each font's class) moves here from genesis-sites, at the new `/fonts` entry; `/design-systems` is also a new entry. The package has a README.
- 9551c52: The brand passed to `GenesisNativeApp` now reaches NativeWind's role classes. Before, `bg-primary` and the other role classes read the Genesis variables the preset declares, so an app's own brand stayed Genesis purple on screen.

  - design-system: `brandRoleVariables(brand)` returns the theme role variables (`--primary`, `--background`, `--border`, …, light and dark) worked out from a brand, after its native `platformOverrides` (`{ platform: "web" }` for the web ones). `themeFromBrand(brand).variables` now includes them beside the `--color-*` scales. `createGenesisNativewindPreset({ brand })` (`presets/nativewind`) declares a brand's role variables instead of the Genesis ones; `genesisNativewindPreset` is unchanged.
  - native: `GenesisNativeApp` can set the brand's role variables on a view around the app (NativeWind's `vars()`), opt-in with `brandVariables`. `nativewind` is now a peer dependency, as it already was for ui-native.

### Patch Changes

- d48d7e9: Brand role variables no longer read a color's `light` / `dark` keys as light and dark mode. Those keys are emphasis tints, so an app whose text tint was a light taupe got taupe body text on a white tint (under 4.5:1).

  - design-system: `brandRoleVariables` takes a brand's colors from its `DEFAULT`s, as `tailwindFromBrand` emits them for web. Dark mode keeps the Genesis dark theme, with the brand's accent as the primary only where it reaches 4.5:1 on the dark background.
  - native: `GenesisNativeApp` no longer sets role variables over the app's own by default. Opt in with `brandVariables`: `true` sets `brandRoleVariables(brand)`, and an object (one map, or `{ light, dark }`) sets the app's own. For your brand's classes, use `createGenesisNativewindPreset({ brand })` or your brand package's variables in `tailwind.config`.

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

## 1.5.1

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

## 1.5.0

### Minor Changes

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

- 0fd477c: Fixes from running the native starter on an iOS simulator.

  **PKCE uses S256 on React Native.** Hermes has no `crypto.subtle`, so supabase-js sent the PKCE challenge as `plain` (the verifier itself), and with no `crypto` at all made the verifier with `Math.random`. `createGenesisSupabase` takes `crypto` (`import * as ExpoCrypto from "expo-crypto"`), which installs `crypto.getRandomValues` and a SHA-256-only `crypto.subtle.digest` on `globalThis` from it, never replacing real WebCrypto. A PKCE client made with neither, on any platform, throws in development and logs an error in a release build. With the polyfill in place, `auth.getClaims()` always has the server check the token (`getUser`), because the polyfill can hash but can't verify a signature; supabase-js would otherwise try to verify asymmetric tokens locally and throw. `installWebCrypto`, `hasPkceCrypto`, `assertPkceCrypto` and `isDigestOnlyPolyfill` are on `/native`.

  **The keyboard moves the form.** `GenesisNativeApp` takes `keyboardProvider` (react-native-keyboard-controller's `KeyboardProvider`) and mounts it once around the app. `keyboardScroll`'s `KeyboardAwareScrollView` did nothing without it. It is read once, so an inline wrapper can't remount the app. In development, `keyboardScroll` without `keyboardProvider` logs an error. The ui-native `KeyboardScrollProvider` docs say it needs `KeyboardProvider` above it.

  **Genesis components are styled under NativeWind v4.** New `presets/nativewind` (`genesisNativewindPreset`): the Tailwind v3 preset plus the theme's role colors (`bg-primary`, `border-input`, `text-foreground`, `text-destructive`…, as `hsl(var(--…))`) and their variables, light on `:root` and dark under `prefers-color-scheme: dark`, with the same values as `themes/genesis.css`. With `presets/tailwind` alone, none of those classes were generated and `--radius` was never declared, so inputs had black square borders and primary buttons had no fill. The CLI's scaffolder writes the new preset into an Expo app's Tailwind config.

## 1.4.1

### Patch Changes

- 954fb55: Use made-up neutral names in doc comments, examples and the brand schema description instead of the names of private apps. No behaviour change; the CLI invalid-name error now gives `"arcade-mobile"` as its example slug.
- a38a00f: Fixes found by building the native starter (`apps/genesis-rn-starter`, Expo SDK 58 / React Native 0.88) on the packages.

  - `@marktiderman/genesis-ui-native`: `AppleButtonModuleLike`'s button now types `style` as a `ViewStyle`, so the real `expo-apple-authentication` module can be passed to `appleProvider` and `AppleSignInButton` under strict TypeScript (with `unknown` it was refused). `ScreenContainer` compiles against React Native 0.88, which dropped `translucent` and `backgroundColor` from `StatusBar`'s props (Android is always edge to edge there); they are still passed for earlier versions. `NativeTextarea`'s `rows` is documented (the generated docs showed React Native's Android-only `rows` description for it).
  - `@marktiderman/genesis-design-system`: `./presets/*` and `./providers/native` gain a `default` export condition, so a CommonJS loader (NativeWind's Tailwind v3 config loader, Metro) resolves them; before, `tailwind.config` importing `presets/tailwind` failed with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
  - `@marktiderman/genesis-cli`: the doctor's `store-readiness` rule counts export compliance and the privacy manifest as set when the Expo config lists this package's own config plugin, which sets them (unless its `exportCompliance` / `privacyManifest` option is `false`, and the manifest only when a dependency needs one). Apps on `withGenesis()` no longer get those two warnings. In a dynamic config, only `withGenesis(` or the package's name outside an `import` / `require` counts as listing the plugin.
  - `@marktiderman/genesis-supabase`: the README had merge-conflict markers between the Account section and "Choices, and why"; both sections are kept.

  Features: native-starter

## 1.4.0

### Minor Changes

- 27975e4: The default Genesis brand primary is indigo-600 (`#4f46e5`, `243 75% 59%`; 6.3:1 on white) instead of emerald, which was the same colour as `success`, so a primary button read as a success state. `--primary`, `--ring`, `--sidebar-primary`, the native `GENESIS_PRIMARY`, the brand preset's accent (dark: indigo-400) and the theme roles' default tint all follow. Apps with their own brand are unaffected; apps on the default brand change colour.

  Features: design-tokens, theme-roles

- d7b0389: The native `GenesisThemeProvider` takes `syncNativeAppearance`: on the root provider it passes an in-app light or dark choice to `Appearance.setColorScheme`, so iOS system colors and native controls follow it, not only Genesis tokens; "system" and unmounting hand it back to the OS ("unspecified", or "auto" on React Native 0.87+). The react-native-keyboard-controller peer range starts at 1.11 (KeyboardAwareScrollView). `KeyboardScrollProvider` lets an app supply react-native-keyboard-controller's `KeyboardAwareScrollView` once; `AuthScreen` and `SettingsSubPage` use it, and fall back to `KeyboardAvoidingView` without it. `NotificationsPage` memoizes its date grouping. The genesis-supabase README explains the Keychain storage choice, the URL polyfill and where to call `refreshWhileActive`.

  Features: design-tokens, native-layouts, supabase-kit

- bd07203: Theme roles: twelve colors named for what they are for (`background`, `groupedBackground`, `surface`, `label`, `secondaryLabel`, `tertiaryLabel`, `separator`, `fill`, `tint`, `destructive`, `success`, `warning`), resolved per platform. `resolveThemeRoles({ target, scheme, platformColor, tint })` in the design system gives the theme's CSS variables on web, iOS system colors through `PlatformColor` on iOS, and the Genesis token for the current scheme on Android, so Android dark mode follows the system. A brand sets `tint`. The design system has no React Native import; ui-native adds `useThemeRoles({ tint })`, which reads the platform and color scheme itself.

  Features: theme-roles

### Patch Changes

- a154019: Theme roles, from review: off iOS, `destructive` is a text-safe red in both schemes (the dark token was a background red at about 2:1); dark-mode `surface` is raised above `groupedBackground` the way iOS grouped lists are (they were inverted); the default `tint` comes from the Genesis brand preset instead of a literal. `resolveThemeRoles({ androidDynamic })` and `useThemeRoles({ materialYou })` use Material You dynamic colors on Android 12+.

  Features: theme-roles

## 1.3.1

### Patch Changes

- 1a9d899: Release-pipeline only, no code changes. This version is published by CI through npm Trusted Publishing, which now requires the `npm` GitHub environment (main only).

## 1.3.0

### Minor Changes

- b286a50: `themes/genesis.css` now declares `--font-sans` and `--font-mono` alongside `--font-display`, in both `:root` and `.dark`, generated from `tokens/dtcg/typography.json` (previously only `--font-display` shipped, from a hardcoded literal). `--font-sans` defaults to Inter.

  New `themes/genesis-tailwind4.css`: the Tailwind v4 `@theme inline` bridge that apps were hand-writing. It maps every Genesis color variable to `--color-*` (`--color-sidebar` → `--sidebar-background`), the radius scale, and `--font-sans` / `--font-display` / `--font-mono`, and declares `@custom-variant dark (&:is(.dark *))`. It is generated from the same variable list as `genesis.css`, so the two can't drift. Import it after `genesis.css`:

  ```css
  @import "tailwindcss";
  @import "@marktiderman/genesis-design-system/themes/genesis.css";
  @import "@marktiderman/genesis-design-system/themes/genesis-tailwind4.css";
  ```

  `presets/tailwind` is unchanged; its doc comment now says it is a Tailwind v3-shaped preset rather than "Tailwind v4 compatible".

  **Upgrade note — app fonts.** If your app sets its own `--font-sans` (or `--font-mono`) only inside `@theme` / `@theme inline`, it will silently switch to Inter after this upgrade. Tailwind 4 puts `@theme` values in `@layer theme`, and `genesis.css`'s unlayered `:root` beats any layered declaration. Move app font overrides to an unlayered `:root` after the imports:

  ```css
  :root {
    --font-sans: "Your Font", ui-sans-serif, system-ui, sans-serif;
  }
  ```

  The same applies to any other Genesis variable you override. If you hand-wrote the `@theme inline` bridge, you can delete it and import `genesis-tailwind4.css` instead.

## 1.2.1

### Patch Changes

- 7cfc703: First publish from the new public repo. No functional changes — every package's current version already matches what's published from the predecessor repo, so this bump is required before this repo's release workflow can publish anything at all (npm rejects republishing an existing version).

## 1.2.0

### Minor Changes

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

## 1.1.1

### Patch Changes

- 128981d: Reconcile the `genesisBrand` brand green with its DTCG token source and add a drift guard (CMT-240-048).

  The published `genesisBrand` preset hardcodes a hex ramp, while the theme that actually renders is generated from the DTCG tokens under `tokens/dtcg/*.json`. The brand green had silently drifted: the preset (and the DTCG `brands/genesis.json` hex) shipped emerald-600 (`#059669`) while the rendered `--primary` and the documented brand color are emerald-500 (`160 84% 39%` ≈ `#10b981`) — a documented conflation ("`160 84% 39%` = `#059669`", which is false). This makes the DTCG tokens the source of truth and locks the relationship with a test that fails on any future drift (`src/presets/__tests__/brand-genesis-drift.test.ts`).

  Value changes (all toward the documented canonical emerald-500 `#10b981`):
  - **DTCG source** `tokens/dtcg/brands/genesis.json` → `brand.primary` `#059669` → `#10b981` (now internally consistent with its own `primary-hsl` `160/84/39`).
  - **Preset** `src/presets/brand-genesis.ts` → `genesisBrand.accent.DEFAULT`, `genesisBrand.accent.light`, `genesisBrand.status.success.DEFAULT`, and `genesisColors.primary` `#059669` → `#10b981`. `accent.dark` (`#34d399`) is unchanged; the neutral ramp is unchanged (already matches the DTCG source).
  - **Legacy native provider default** `src/providers/native.ts` → `GENESIS_PRIMARY` `#059669` → `#10b981`. A React Native consumer that imports the legacy `./providers/native` provider and omits the `primary` prop now defaults to the same emerald-500 as the rest of the token surface instead of the stale emerald-600 (CMT-266-001).

  This changes rendered output for consumers of the `genesisBrand` preset (accent + success surfaces move from emerald-600 to emerald-500). The generated native/CSS tokens already reflect emerald-500 for the rendered `--primary`.

## 1.1.0

### Minor Changes

- 1e56f68: Add `genesisBrand` — the canonical full `CanonicalBrand` for the Genesis OOTB brand — as the single source of truth for the brand palette. Genesis's own `apps/sample` and `apps/sample-native` now import it instead of inlining the hex ramp, so the design system owns the palette and app code stays token-gate clean (WS-F / audit R1.6).

### Patch Changes

- 38d08d3: Design-system self-consumption (dogfooding) cleanups.
  - **design-system:** the React Native theme (`nativeThemeLight` / `nativeThemeDark`) is now generated from the canonical DTCG themes (`tokens/dtcg/themes/{light,dark}.json`) via a Style-Dictionary target, instead of a hand-rolled palette hardcoded in `providers/native.ts`. Behavior-preserving — the resolved light/dark surface colors are byte-identical to the previous literals. The `brand-genesis` neutral ramp drift (stops `300` and `900`) is corrected to match the canonical DTCG source, so there is one palette.
  - **ui-native:** `Input`, `Textarea`, and the nav-bar search field now default `placeholderTextColor` to the design-system `nativeColors.neutral[400]` token instead of a hardcoded hex (input/textarea unchanged visually; the nav-bar moves off an off-palette gray onto the zinc scale).

## 1.0.0

### Major Changes

- e972635: Rename the npm scope from the old pre-public scope to `@marktiderman` across all Genesis packages: `genesis-*` → `@marktiderman/genesis-*`.

  The data-layer package additionally shortens its name to `@marktiderman/genesis-switchboard` (dropping the redundant `data-` prefix while keeping the `genesis-` family prefix consistent with the other packages).

  **Breaking change.** Consumers must update every import specifier and dependency entry (e.g. `genesis-ui` → `@marktiderman/genesis-ui`, and `genesis-data-switchboard` → `@marktiderman/genesis-switchboard`). Per npm best practice the previous pre-public-scope names will be `npm deprecate`d with a pointer to the new names once the `@marktiderman/*` packages are published. The legacy `genesis@2.0.0` umbrella package under the old scope is unaffected (separate lineage).

## 0.2.2

### Patch Changes

- 0f73e78: fix: loosen `BrandExtensions` index signature from `Record<string, ColorScale>` to `Record<string, unknown>` so consumer-defined nested-ColorScale extensions (e.g. Acme's `flowTemplate: Record<string, ColorScale>`) declaration-merge correctly.

  No runtime behavior change; types only. Factories already cast each extension entry to `ColorScale` at the call site (`from-brand.ts:393`, `from-brand.ts:607`), and the runtime `validateBrand` helper still requires each extension value to be a `ColorScale`.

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

  Ships in v0.2.2.

## 0.2.1

### Patch Changes

- Loosen `BrandExtensions` index signature from
  `Record<string, ColorScale>` to `Record<string, unknown>` so consumer
  brand packages that declaration-merge nested-`ColorScale` extensions
  (e.g. Acme's `flowTemplate: Record<string, ColorScale>`) compile
  without type-assertions at every call site.

  Consumers that augment `BrandExtensions` with their exact extension
  shape — single `ColorScale` for flat scales like `rank`, nested map
  for grouped scales — get full type safety. Consumers that don't get
  `unknown` for extension keys and must narrow before use; same safety
  floor, more flexible ceiling.

  No runtime change: `tailwindFromBrand()` and `themeFromBrand()` already
  cast each extension entry to `ColorScale` at the call site
  (`from-brand.ts:393`, `from-brand.ts:607`). The runtime `validateBrand`
  helper still requires each extension VALUE to be a `ColorScale` — the
  fallback index sig is purely a TypeScript-level relaxation.

  **Install:**

  ```sh
  pnpm add @marktiderman/genesis-design-system@0.2.1
  ```

## 0.2.0

### Minor Changes

- 5020d70: feat(design-system): A4.0 cross-platform factory spike — `tailwindFromBrand()`, `themeFromBrand()`, `debugBrandPreset()` ship in `@marktiderman/genesis-design-system` and the canonical schema gains optional cross-platform fields (typography, spacing, radius, shadow, gradient, platformOverrides). Color-only brands keep working — every new field is optional. Verdict: GO single-config WITH ESCAPE HATCH per `docs/prds/PRD-07-genesis-consumption-architecture/research/a4-0-cross-platform-factory-spike.md` Section 7. Unblocks A7.1 and A4.1 (each consumer app's own `@<consumer>/brand`).
- 210aa8f: BREAKING (allowed pre-1.0): brand presets removed from design-system; canonical schema gained `extensions` slot for consumer-specific scales; `rank` moved to extensions.

  PRD-07 Phase A2 / A2.7 / A2.9 / A2.10 — G-PR-2.

  **Removed (4 brand presets and their DTCG token JSONs):**
  - `src/presets/brand-acme.ts` + `tokens/dtcg/brands/acme.json`
  - two consumer-app presets: `src/presets/brand-<app>.ts` + `tokens/dtcg/brands/<app>.json`
  - `src/presets/brand-team-tiderman.ts` + `tokens/dtcg/brands/team-tiderman.json`
  - Re-exports of `acmeTheme/Colors`, `teamTidermanTheme/Colors` from `src/index.ts`
  - The 4 corresponding `dist/themes/<brand>.css` outputs (only `genesis.css` ships now)

  **Removed (provider surface):**
  - `Brand` union narrowed from five brand names → `"genesis"`. Consumer apps that need a non-genesis primary now pass an explicit `primary` prop to `<GenesisThemeProvider>` sourced from their own `@<consumer>/brand` package.

  **Added (canonical schema — A2.9):**
  - `src/schema/brand.ts` exports `ColorScale`, `CanonicalBrand`, `BrandExtensions` (open-ended interface for consumer declaration merging), `isColorScale`, and `validateBrand`.
  - `extensions?: BrandExtensions & Record<string, ColorScale>` slot on `CanonicalBrand` — consumer-domain color scales (rank, gameMode, flowTemplate) live here.
  - TypeScript declaration-merging pattern documented in the module doc-comment + standards/design-opinions.md.
  - Naming convention: camelCase keys, prefixed only on collision (`appPriority` etc), brand-genesis declares zero extensions.

  **Added (validation tooling — A2.9):**
  - `schema/brand.schema.json` — JSON-Schema 2020-12 entry for `CanonicalBrand`.
  - `scripts/validate.mjs` — Ajv-backed validator usable in CI: `node packages/design-system/scripts/validate.mjs <brand.json>`.
  - `__fixtures__/brand-canonical.json` + `__fixtures__/brand-with-extensions.json` smoke-test fixtures.
  - New scripts: `pnpm typecheck`, `pnpm validate`.

  **Documented (A2.10):**
  - `standards/design-opinions.md` gained "Extensions slot — usage" section: declaration-merging snippet, naming convention, escalation threshold, validator pointer.
  - `research/simplification-audit.md` reflects `rank` moved to extensions.
  - `research/genesis-audit.md` "5 brand presets" finding flipped from CONFIRMED to RESOLVED.

  **A2.7 — `rank` from canonical schema:** No `rank` symbol existed in the v0.1.x runtime code (the policy was always to keep the schema lean). Codified in v0.2.0: documentation + audit notes explicitly call out that rank is an extension category, not a core one. Consumers ship rank colors under `extensions.rank: ColorScale`.

  **Migration path for consumers (see docs/MIGRATION.md):**

  ```ts
  // Before (v0.1.x):
  import { acmeTheme } from "@marktiderman/genesis-design-system";

  // After (v0.2.0):
  import { acmeBrand } from "@acme/brand";  // consumer's own package
  <GenesisThemeProvider primary={acmeBrand.accent.DEFAULT}>...</GenesisThemeProvider>
  ```

### Patch Changes

- 00b2743: First publish from the canonical `marktiderman/genesis` repo. Bumps the existing `@marktiderman/genesis-*` v0.1.0 packages (originally published 2026-04 from prior fork repos PRD-07 Phase A6 retires) to v0.1.1 with the canonical genesis-repo content. Consumers install with zero auth: `pnpm add @marktiderman/genesis-design-system`. Each publish emits a Sigstore provenance attestation linking the tarball back to this commit + the workflow run via OIDC. Publishing infrastructure: Changesets + `changesets/action` + `.github/workflows/release.yml` using **OIDC Trusted Publishing** (no NPM_TOKEN secret; short-lived token issued at publish time via GitHub Actions identity).
