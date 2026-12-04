# @marktiderman/genesis-chat

## 0.18.0

### Minor Changes

- 4cb8110: Chat's verbs are genesis-core actions (ADR 0030), and the chat screens run them through genesis-core's runner.

  - `chatActions(client, options?)` (from the new `/actions` entry, `@marktiderman/genesis-chat/actions`, and from `/react`; not the package root, which stays free of genesis-core's actions runtime) returns one `defineAction` definition per write, each running exactly the client's call: `chat.startConversation`, `chat.send`, `chat.edit`, `chat.remove`, `chat.react`, `chat.pin`, `chat.save`, `chat.report`, `chat.markRead`, `chat.deleteForMe`, `chat.setMySettings`, `chat.updateConversation`, `chat.addMembers`, `chat.removeMember`, `chat.setStatus`, `chat.setTopic`, `chat.schedule`, `chat.cancelScheduled`, `chat.setAvailability` and `chat.broadcast`. A message or conversation is the target (`{ id }`; a `ChatMessage` is one), or none with an input. `chat.remove`, `chat.deleteForMe`, `chat.removeMember` and `chat.cancelScheduled` are destructive; `chat.remove` and `chat.deleteForMe` ask first, in the words the screens used (`chatActionWords`; `options.confirm` gives your own or `false`), and the delete question says when the message is someone else's (`options.userId`). Each makes stale the keys the hooks read (`chatKeys`, now also exported from the root, with `scheduledAll()`), never a message list, which the live hint updates. With `options.outbox`, `chat.send` queues through the outbox, files and all. `client` may be a function, read at each run. `withoutConfirm(action)` is the same action for a screen that has already asked.
  - The hooks (`useConversation`'s `send` and `markRead`, `useMessageActions`, `useInboxActions`, `useStartConversation`, `useTopics`, `useScheduled`, `useAvailability`, `useBroadcast`) run these actions through `createActionRunner` instead of calling the client: same results, same errors (the client's), same refreshes. Sending still goes through the outbox (shown at once, retried safely), each press with its own client id.
  - `ChatProvider` takes `onActionEvent` (each action's start, success and error, for the app's analytics) and its context has `actions`; `useChatActions()` returns them, for `useAction(useChatActions().pin)` on a screen of your own.
  - `useMessageActions({ confirm })` and `useInboxActions({ confirm, labels })` ask through the runner's confirm. Without one they run at once, as before, for a screen that asks itself. With one, `useInboxActions` sets `confirmsDelete`, and `inboxRowActions` leaves the question to the action instead of asking twice.
  - The web thread's Delete and the web inbox's Delete for me ask through the runner with the dialogs they had (same words and test ids); the native inbox's Delete for me asks through the runner with the system alert. The native message menu and sheet still ask before calling Delete, as they did.
  - The genesis-core peer range starts at 2.24.0 (the actions API). Only `/actions` and `/react` import `@marktiderman/genesis-core/actions`; the package root does not.
  - The package declares its verbs in `package.json` (`genesis.actions`), so `genesis doctor`'s `actions/package-verbs` recommendation (info) can point at `/actions`.

### Patch Changes

- Updated dependencies [fd2f186]
  - @marktiderman/genesis-config@0.14.0

## 0.17.0

### Minor Changes

- ce112e7: Native chat: the conversation details list you first as "You", so the members match the count under the name, and each round button (Search, Pin or Unpin, Scheduled) has its word under it. A bubble reads "1 reaction" for one, and a tapback chip reads "🎉, 2 reactions, including you" with a hint, its touch area the 44pt minimum. A pinned conversation's unread dot sits clear of its face. New optional copy keys (`reactionsOne`, `moreReactionsCountOne`, `reactionChip`, `includingYou`, `addReactionHint`, `removeReactionHint`, `searchCaption`, `scheduledCaption`) and `countText` for a `{count}` phrase with its singular.

  The long press's lifted bubble sits exactly on the original, with its tapbacks where the original's are (the same first three and "+N", each read by VoiceOver with its label, slid back on screen beside a short bubble near an edge, and with room above the bubble for them when there is no reaction bar: `ChatContextOverlay previewRise`, a new optional prop), with the reaction bar raised clear of them (`ChatContextOverlay aboveGap`, a new optional prop), and its tail no longer paints a page-colored block over the dimmed screen (`ChatBubbleShape floating`, a new optional prop). The glass menu's rows are buttons to VoiceOver on iOS, which has no menu item trait. The "You" member row shows your photo or the person glyph rather than initials, and Hide Alerts is one switch to a screen reader: the row, with the drawn switch hidden (`NativeSwitchLabel owned`, from genesis-ui-native's next minor). Chat's peer floor on genesis-ui-native stays where it is: on an older genesis-ui-native, which has no `NativeSwitchLabel`, the switch is hidden by a wrapper instead. The Scheduled caption falls back to the copy's `scheduledMessages`, not an English word. The members in the details are plain rows to VoiceOver, not dimmed buttons.

  An app that overrides `reactions`, `moreReactionsCount`, `search` or `scheduledMessages` but not its singular or caption (`reactionsOne`, `moreReactionsCountOne`, `searchCaption`, `scheduledCaption`) gets its own words for those too, not the English default beside them.
  - genesis-chat: a named group whose only member is you lists you in its members, as its "1 member" count does. A long-pressed message too tall to fit with its menu (and the tapbacks risen over it) is cut short, so the menu never runs off the bottom of the screen.

## 0.16.0

### Minor Changes

- 8a20ddf: Native chat screens:

  - **`ChatInboxScreen` takes `scope`**: `(item, { me }) => boolean`, the conversations the screen is about before any filter, such as one organization at a time. It holds for the rows, the pinned faces, the search field and Archived alike. Before, an app could scope the inbox only by wrapping each filter's predicate, and Archived skipped every filter, so it showed every archived conversation. Archived still has no filter menu and shows everything archived in scope. Without `scope`, nothing changes.
  - **`ChatSearchScreen` takes `initialQuery`**: the search field's text when the screen opens, read once (a query carried over from the inbox's search, say).
  - **`ChatSearchScreen` takes `scope`**: `(hit) => boolean`, the results it shows. A hit outside it is left out, so message search keeps to the same organization as the inbox. It filters on the device, over the newest 100 matches (the most the search returns, which the screen asks for when `scope` is set), so a search whose newest 100 matches are all outside scope shows none.
  - **`chatKeys.search(query, conversationId, limit)`** now includes the page size (30 by default), so a search asked with a larger page (a scoped `ChatSearchScreen`) never reuses a smaller one from the cache. `chatKeys.searchAll()` still covers every search.

## 0.15.0

### Minor Changes

- 60ec447: New migration `0008_genesis_chat_cleared_history.sql` (with its pgTAP test): history a member deleted for themselves (0007's Delete for me) stays out of the places that still reached it. Apply it after 0007, then upgrade the client: on a database without 0008, `members()` falls back to the members table, so an older database still works, minus the cleared-history receipt fix.

  - Read receipts: a sender never sees "Read" on a message the reader deleted unread. `member_state.cleared_read_seq` keeps where the reader had read to when they deleted, and the new `member_reads(conversation)` gives each member's read place as you may count it (stopped before what they deleted unread while your latest message is in it). `members()` reads it instead of the members table, so receipts, "Read by N" included, come from the server. The members table (under its read policy) and the `read` broadcast's `seq` still carry the raw read place; receipts read `member_reads`. An index on messages `(conversation_id, sender_id, seq)` keeps its lookup of your latest message quick. A message they deleted unread also no longer sets their read time (`last_read_at`) or sends a `read` hint (`read_passed`).
  - `push_targets` never notifies them of a message in the deleted history, even once a later message has brought the conversation back.
  - `can_read_object` lets an uploader read their own recent file only until it's in a message, so a photo of their own in deleted history can't be fetched.
  - `report_message` refuses a message in history the reporter deleted, and its snapshot (which the reporter reads) leaves out deleted messages and that history.
  - `react`, `pin_message` and `save_message` refuse adding to a message in history you deleted; taking your own reaction off, unpinning and forgetting a save still work.

## 0.14.1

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

## 0.14.0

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

- 7152f16: `useConfirmDialog`'s doc comment is one block again, so editor hovers and the component reference show its summary, with `cancelLabel` and `fallbackFocus` as parameters.

## 0.13.1

### Patch Changes

- 982cf53: - **ui-native:** `useThemeRoles().onPrimary` reads on every tint, a named colour too: `tint: "white"` now gives black text, resolved through `processColor`. Before, it fell back to the scheme's token, white on white. A fully transparent tint still takes the token.
  - **ui-native:** `InboxPage` builds a row's swipe, long press and screen-reader actions from the row after the page's `slotProps.row`, so actions given there reach all three; an `actionProps` given there is laid over the generated one, key by key, so a long press of its own keeps the row's screen-reader actions.
  - **chat:** `useConfirmDialog` gives focus back to the control that asked when its dialog closes (a second question asked while it is open keeps the first control). It takes a second, optional argument, `fallbackFocus`, for when that control is gone. `ChatInbox` passes the row whose menu asked, so Cancel goes back to that row, else the list's tab stop. Its row stays until the delete and the refetch come back, so `ChatInbox` also moves focus to the list's tab stop when that row goes, and a confirmed Delete leaves focus in the list (on the list itself once the last conversation is gone).

## 0.13.0

### Minor Changes

- 8042c10: The inbox's row actions, Messages' set, on the phone and the web (G1-315). Needs migration 0007 (Mark as Unread, Delete for me).

  - **Native, `ChatInboxScreen`:**
    - Swipe right for Mark as Unread (or Read, full swipe) and Pin.
    - Swipe left for Hide Alerts and Delete. Delete is a full swipe, asks first, and deletes for you only.
    - Archive is in the long-press menu (the system menu with `GenesisModules.menu`).
    - Messages' look: Unread blue (`tone: "info"`), Pin orange and Hide Alerts purple (`accent`), Delete red.
    - All are screen reader actions too, and one that fails shows an alert (`actionFailed`).
    - `rowActions(item, defaults)` reshapes them, and `alertConfirm(cancelLabel)` is the Alert-based confirm.
  - **Web, `ChatInbox`:** each row's More menu offers the same actions (genesis-ui's `InboxRowMenu`), and Delete asks in an AlertDialog. It takes `rowActions`, `actionLabels` and `onActionError`. `useConfirmDialog()` gives the dialog-based confirm; a question still open when it unmounts is answered no.
  - **`/react`:**
    - `inboxRowActions(item, actions, labels, { confirm, onError })` builds the set (in `/react`; `inboxRow` is in `/native`).
    - `ChatInboxActionLabels` holds the words, and `defaultInboxActionLabels` the English. The native copy includes them.
    - `ChatConfirm` is `(title, body, label) => Promise<boolean>`.
    - `useInboxActions()` runs them from the row: `toggleUnread(item)`, `togglePinned(item)`, `toggleMuted(item, until?)` (until it's turned back on by default), `setArchived(item, archived)`, and `deleteForMe(item)`, which deletes up to `item.lastSeq`.
    - Each refreshes the inbox and badge. Delete for me also drops the conversation's cached thread, pins and search results, so deleted history can't reappear on that device. A catch-up, live message or earlier page already being fetched when you delete writes nothing when it lands; loads started afterwards fill the thread as usual.
  - **`chatKeys`:** `inboxAll()` and `searchAll()` are the prefix keys every inbox and search query sits under. Every refresh of the inbox now goes through them.
  - **Peer floors:** genesis-core `>=2.21.0`, genesis-ui `>=3.3.0` and genesis-ui-native `>=3.17.0`, the releases with the row-action shape, `InboxRowMenu` and the swipe.
  - **`createMemoryChatClient`:** Archive is kept (`setMySettings(id, { archived })`, or `archived` on a seed) and reported on the row; `inbox()` leaves archived conversations out, and `inbox({ archived: true })` lists only them, as the hosted client does.

  A muted conversation shows a bell-slash and a pinned one a pin, beside the time, on the phone (`ChatInboxScreen`; `inboxRow` passes `muted` and `pinned`) and on the web (`ChatInbox`, whose marks move from the preview line to beside the time). Both read the same words to a screen reader, the new labels `alertsOff` ("Alerts off") and `pinnedMark` ("Pinned"), in `ChatInboxActionLabels` and the native copy; the web's lowercase "muted" and "pinned" are gone.

- 7631eeb: Mark as Unread and Delete for me, as Messages has them (migration 0007). `setMySettings(id, { markedUnread })` marks a conversation unread for you only: it counts as one unread in the inbox, the badges and the push badge until you read it, and your read place (what senders see as "Read") never moves back. `deleteConversationForMe(id, seq?)` takes it out of your inbox, and its history out of your thread, search and pins, up to the message you saw (`seq`), until a new message you can read brings it back with only what came after; nobody else's view or read receipts change. Both are private to you (a new `member_state` table only you read) and refresh your other devices' inbox. Apply `0007_genesis_chat_unread_and_delete_for_me.sql` after 0006.

## 0.12.0

### Minor Changes

- 7c39505: Message status on native, as a phone's Messages app shows it. Under the last message you sent, `ChatThreadScreen`
  says "Sending…", "Sent" (posted while a video's bytes still go up), "Delivered", then "Read 9:41"
  in a direct conversation (the other member's `lastReadSeq` has reached it) or "Read by 2" / "Read
  by everyone" in a group, a button that opens a sheet of who has read it. A failed send keeps its
  failure, Retry and Delete. New prop `receipts?: "show" | "hide"` (default "show"); the logic is
  exported as `lastSentReceipt` and `receiptText`, and the words are copy (`receiptSending`,
  `receiptSent`, `receiptDelivered`, `receiptRead`, `receiptReadAt`, `receiptReadBy`,
  `receiptReadByEveryone`, `receiptReadersTitle`, `receiptReadersHint`).

  - New migration `0006_genesis_chat_read_receipts.sql` (with its pgTAP test): `members.last_read_at`,
    set when a member's read place moves past someone else's message, and a `read` hint on the
    conversation's topic, so "Delivered" turns to "Read" while the thread is open. Without it the
    status still works, and "Read" has no time.
  - `ChatMember.lastReadAt` (optional) and a `read` `ChatSignal` (an exhaustive `switch` over
    `ChatSignal` needs the new case); on one, `useConversation` reads the members again (once for a
    burst), never the payload's numbers. It reads them again on every channel join too.
  - 0006 also lets clients broadcast only `activity` and presence on a conversation's topic, so only
    the database sends `read` (or `message`) hints; a hidden or deleted message doesn't count as read,
    and conversations of more than 32 members get no `read` hint (their read state updates when the
    members are next read). An observers-only or hidden message of yours shows no status.
  - **Privacy:** with 0006 every member and observer of a conversation can see when each member last
    read it (`lastReadAt`), as they already see how far. There is no opt-out of sending receipts yet;
    `receipts="hide"` only hides them on that screen. Decide before upgrading if your app's privacy
    policy says otherwise.
  - Someone typing now shows as a bubble of three dots at the bottom of the thread
    (`ChatTypingBubble`, with the typer's avatar in a group), not a line of italic text; recording a
    voice note or video keeps its words.

  Native feel (an iOS audit of the thread):

  - Bubbles take the Messages shape: tight corners where a run's bubbles meet and a tail on the last
    one (`bubbleCorners`, `bubblePosition`). Drag the thread left for every message's time
    (`TIME_REVEAL_WIDTH`, `startsTimeReveal`, `timeRevealFor`); the run's last time stays.
  - Swipe to reply runs on `GenesisModules.swipeable` (gesture-handler's `ReanimatedSwipeable`) when
    given. A message you just sent rises in with `GenesisModules.reanimated`'s `FadeInDown` (not with
    Reduce Motion). The held mic follows the finger (`micOffset`). Long press taps a medium impact
    (haptic event `"long-press"`).
  - The message actions, attach, emoji, scheduled and readers sheets fit their content. The + button
    opens `NativeContextMenu`, which opens the picker once it has gone, instead of an 800 ms wait.
  - `ChatThreadScreen` opens at the first unread when the "New" line would be off screen, shows a
    "↓ N new messages" pill when scrolled up (`countUnseenBelow`) (copy `newMessagesPill`, `newMessagesPillOne`,
    `newMessagesPillHint`), "Waiting for network…" / "Connecting…" (`waitingForNetwork`,
    `connecting`, `connectionState`, `useOnline`), and an error with Retry when nothing could be read
    (`threadErrorTitle`, `threadErrorBody`).
  - New `ChatThreadScreen` props: `active` (mounted without marking read), `header`, `accessory`
    (`ChatThreadAccessoryContext`) and `videoLimitMs`. `useChatThreadStackOptions` takes `avatar`,
    `subtitle` (the away line by default, with `conversationId`), `onPressTitle` and `titleHint`
    (`ChatThreadTitle`).
  - `useConversation` returns `reload`, `live` (the realtime channel's state, from the client's new
    `onLive` handler) and `firstUnreadKnown`. `useFileUrls`, `usePeople` and `usePins` return one
    frozen empty value instead of a fresh `{}` / `[]` each render, and `useFileUrls` keeps the links
    it has while new ones are signed (`placeholderData: keepPreviousData`). Photos are cached by
    their storage path (`cacheKey`), so a re-signed link doesn't download again.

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

## 0.11.4

### Patch Changes

- Updated dependencies [c9541ac]
  - @marktiderman/genesis-config@0.13.0

## 0.11.3

### Patch Changes

- c1b2ac0: The photo viewer's notice and buttons take their colours from `media-colors.ts` (`MEDIA_NOTICE`, `MEDIA_SCRIM`, `ON_MEDIA`) instead of literals of their own. Its buttons' backdrop is `MEDIA_SCRIM` (50% black, was 45%).
- Updated dependencies [02a51b9]
- Updated dependencies [11219ef]
- Updated dependencies [8f49de2]
- Updated dependencies [4acea0b]
- Updated dependencies [ec8a3ba]
- Updated dependencies [22bfd48]
  - @marktiderman/genesis-config@0.12.0

## 0.11.2

### Patch Changes

- 4b7af48: Depends on `@marktiderman/genesis-config` (the new name of `@marktiderman/genesis-features`)
  instead of genesis-features. No change to what the package exports. `@marktiderman/genesis/features`
  now re-exports genesis-config.
- Updated dependencies [818908b]
- Updated dependencies [4b7af48]
- Updated dependencies [f4e39b1]
- Updated dependencies [6c40ccc]
- Updated dependencies [95bab84]
- Updated dependencies [71cb0e2]
  - @marktiderman/genesis-config@0.11.0

## 0.11.1

### Patch Changes

- 13f6d59: The peer range on `@marktiderman/genesis-ui` now takes 3.x as well as 2.x (`>=2.x <4.0.0`), so this package works with genesis-ui 3 without a new major of its own.
- Updated dependencies [13f6d59]
  - @marktiderman/genesis-features@0.9.1

## 0.11.0

### Minor Changes

- dfe6adf: Features: view-inbox, record-pages

  The inbox view type: any view as a three-pane inbox. A view's `inbox` block (core: `title`, `preview`, `time`, `from`, `avatar`, `unread`, `badge`, `rail`, `doneAction`, `markRead`; `view.inboxRow(row)`, `view.inboxActions()`, `inboxProblems`) and `<ResourceView type="inbox">` (or `inbox` in a view's `types`): the segments with their counts and saved views in an `InboxViews` rail, the rows in `InboxPage` (unread in bold, preview, relative time, badge, the row's actions, checkboxes for bulk actions with Shift for a range), paged through the provider, and the open record's `RecordView` or the app's `inbox.renderReading(row, { close })`, with `inbox.renderContext` for the sidebar. Selection is the app's (`inbox.selected`, `inbox.onSelectedChange`); a key no row has shows "Not available"; narrow screens go Back; j, k, e (the view's done action) and Escape work; a declared `markRead` action runs on opening an unread row. An inbox block's `title`, `preview` and `from` take a field or a function of the row. A segment's `args` pass a function-backed source its arguments. `RecordView` takes `onEdit` and `onDelete`, and `recordPeekSlot` now forwards a list's own edit and delete to the peek (they were dropped). `InboxPage` takes `checked`, `onCheckedChange` and `checkLabel`. `NativeResourceView type="inbox"` draws the rows as InboxPage's. New part: `inbox`. genesis-support exports `ticketInbox`, `ticketSegments`, `supportQueueSource()` and `TICKET_STATUS_TONES`; genesis-chat exports `conversationInbox`.

- 0c1a3ca: Features: view-filters, view-actions, saved-views, resource-view-board, resource-view-calendar, resource-view-sheet, view-inbox
  One list for the web and the phone (ADR 0017), and the review of the lists release:

  - **Core holds the logic, each platform draws.** `useListState` (segment, declared filters, type, grouping, a saved view's search, sort and columns; the URL both ways, text filters after a pause, no storage read while rendering, filters on the viewer's clock, `snapshot` for saving) and `useSegmentCounts`. `useBoardColumns`, `useViewBoard` (with each platform's `words`), `useViewCalendarRange`, the calendar placement (`calendarWindow`, `shiftAnchor`, `placeEvents`, `eventDays`, `calendarLanes`, `eventDots`), `timeStorage`, `windowBounds`, `displayZone` and `calendarEvents` (a view's rows as events) move to core; genesis-ui re-exports them under the same names. `useResource` takes `thenSort`, a second sort under the list's own.
  - **Saved views per viewer.** `SavedViewStore.forViewer(id)`: the device store keeps each viewer's views and choices apart; lists use it. A server store scopes its rows to the viewer.
  - **Filters.** A date range on a timestamp column is the viewer's whole days (`gte` the first day's start, `lt` the day after the last); a time with no offset is on their clock (`filterParams(values, zone)`). `filterValueFor` and `applicableListState` drop a malformed stored value rather than throw; `isFilterSet` takes anything.
  - **Web.** Bulk Delete comes from ResourcePage's own delete (`bulkDelete`: the screen's `can`, the view's guard, one confirm step with the count, the recycle-bin wording), and isn't offered with `onDelete` or `rows`. The row menu's Edit and Delete go through `can` and show a refusal disabled (`ResourceRowMenuBuiltIn.refused`). A view's `groupBy` no longer groups a table on its own; a grouped list keeps `orderBy` as its second sort. While every matching row is selected, actions that take only loaded rows wait, with a reason. Totals over a server-paged list say they cover the loaded rows (`DataTable footerPartial`, `footerLabel`). Group headers keep unique keys; Shift ranges skip rows in closed groups. The inbox's reading pane offers Edit and Delete only where `can` and the view's guard allow, words its check boxes from the message catalogue, and counts only the picks still shown. `BulkTarget` says a `matching` run checks access itself.
  - **Sheet.** `type="sheet"` (`ResourceSheet`): a view's rows on SheetGrid, the view's writable fields editable on rows its guard and `can` allow, each change through the resource's update row by row, a refused or failed cell marked with its reason, and the last change undone. `SheetGridColumn.cellReadOnly(row)` makes one row's cell read-only with words.
  - **Phone.** `NativeResourceView` holds core's list state: segments as chips with counts (`NativeViewSegments`), declared filters in a sheet (`NativeViewFilterControls`), the type switcher (`NativeViewTypeSwitcher`, `switcher`, `savedViews`), the view's own actions in each row's swipe and long-press menu with their reasons (`onAction`), `type="board"` (`NativeResourceBoard`, a long press moves a card) and `type="calendar"` (`NativeResourceCalendar`, agenda and month). `type="inbox"` needs the view's inbox block and runs its `markRead` on opening an unread row.
  - **Chat.** `conversationInbox({ resolveUser, fallbackTitle })`: a direct conversation's title is the other member's name, and the preview is the latest message. An inbox block's `title`, `preview` and `from` take a function of the row.

## 0.10.2

### Patch Changes

- Updated dependencies [234414b]
  - @marktiderman/genesis-features@0.9.0

## 0.10.1

### Patch Changes

- 6996d4a: A new theme role, `primary-text`: the primary as text or an icon on the page, readable for every brand.

  `primary` is a fill colour, and a light brand primary (a gold `#FFC402` on white is 1.6:1) made every link, active tab, stat and icon coloured with `text-primary` unreadable. `--primary-text` (the `text-primary-text` class on web and in the NativeWind preset) is now declared in both modes for every brand: the primary where it reads at 4.5:1 on that mode's background, otherwise the primary's hue darkened (light mode) or lightened (dark mode) until it does. The gold above becomes `#947100` (4.54:1) on white. Genesis's own indigo already reads, so nothing changes for the default theme.

  - **design-system:** `brandRoleVariables`, `themeFromBrand`, the NativeWind preset, `themes/genesis.css`, the Tailwind v4 bridge and the design-system colour engine all emit `--primary-text`. A brand can pick the exact shade with the new optional `primaryText` and `dark.primaryText` fields. `brandContrastProblems` checks primary text on the page at 4.5:1.
  - **ui, ui-native, chat, forms, sites, support:** components that coloured text or icons with `text-primary` now use `text-primary-text`. Fills (`bg-primary`), borders and rings are unchanged. `brandThemeStyle` and the sites theme set `--primary-text` too.

  `themes/genesis.css` declares `--primary-text: var(--primary)`, so an app that sets only `--primary` in its own CSS looks exactly as before. If that primary is light, set `--primary-text` beside it (or take the role variables from `brandRoleVariables` / `themeFromBrand`) and drop any app-side "readable primary" token. Use `text-primary-text` in your own screens wherever you colour text with the primary.

## 0.10.0

### Minor Changes

- b79bf9e: On the web, images, video and voice notes from outside the app's storage now show as file links naming their host, for every app on chat's web UI: they no longer render inline. A stored file that doesn't sign has no URL. A reader's browser loads none of these until they open the link.
- b53d341: genesis-chat's web `ChatThread` and `ChatInbox` now sit on genesis-ui's `ThreadPage` and `InboxPage`, with chat's rows and composer in their slots. Their props are unchanged.

  - `ThreadMessage` takes an optional `jumpId`: the id `jumpTo` names a message by, when that isn't its `id`. Both `ThreadPage`s honour it, and web `ThreadList` takes `jumpId`, as `NativeThreadList` already does.
  - Web `InboxPage`: Home and End go to the first and last rows. Web `ThreadList` no longer chains its scroll to the page around it.
  - What a chat reader sees change on the web: the pill says "Jump to latest" whenever they've scrolled up, instead of "New messages" only when one arrived. A message of yours from another device no longer pulls them to the bottom; what they send here still does. A jump that can't load says the load failed, not that the message is gone. Inbox rows have dividers, and are one tab stop that moves with the arrow keys, instead of one stop each. `ChatInbox` shows cached rows when a refresh fails, instead of the error. A screen reader hears "Loading" while a thread's first page loads, instead of "Loading messages".
  - Test ids: `genesis-chat-scroller` is `genesis-chat-thread-page-messages`, `genesis-chat-announcer` is `genesis-chat-thread-page-messages-announcer`, `genesis-chat-new-pill` is `genesis-chat-thread-page-jump-latest`, and `genesis-chat-thread-loading` is `genesis-chat-thread-page-messages-loading`.

  Chat now needs genesis-core 2.13.0 and genesis-ui 2.32.0.

- cff9c4c: `NativeComposerBar`'s `empty` is now `hasContent`, with the opposite sense: pass `hasContent` when attachments are waiting and no text is needed (it was `empty={false}`). No alias: `empty` shipped one release ago and nothing uses it. `genesis upgrade` rewrites it (the `genesis-ui-native-3-8-composer-has-content` codemod); by hand, `empty={false}` becomes `hasContent` and `empty` becomes `hasContent={false}`. The bar's other props from that release now have tests.

  genesis-chat's native `ChatComposer` now sits on `NativeComposerBar`, with the same props and test ids, so it takes the bar's sizes (a 44pt input) and press feedback. Its schedule action on Send is named `schedule` instead of `longpress`, with a new `scheduleHoldHint` in the copy. An app that gave haptics to both Genesis and chat gets one tap on send. Chat now needs genesis-ui-native 3.8.0.

- 76294ce: `NativeButton` answers a touch through `usePressFeedback`, like every Genesis pressable: what's inside it shrinks a little while held, or dims under Reduce Motion, and the background stays still. Its `haptic` prop and each size's gap are unchanged. What's inside now sits a level down, so layout classes in `className` (`justify-*`, `items-*`, `gap-*`, `flex-row`, `flex-col`) are applied there too; other classes stay on the button.

  `sentBubbleColor(roles)` (genesis-ui-native/hooks) names the colour of a message you sent, in one place, for `ThreadPage` and genesis-chat's bubble. It's still `tint`, so nothing changes on screen.

  genesis-chat's native haptics play through `playHaptic`, and `ChatNativeProvider` uses the module the app gave Genesis when it gave chat none, so it's passed once. What plays at each moment is unchanged.

### Patch Changes

- 6ab77d0: Migration 0005 tightens attachment paths: only an attachment in storage has one. Genesis's clients are unaffected. Run `genesis migrate` to pick it up; it needs nothing from your app. It keeps any paths it clears in `genesis_chat.attachment_paths_cleared`, for the service role: they contain user ids, and account deletion doesn't touch that table, so look at it once and drop it (the migration's header says how).
- d1cb2b8: A docked panel's `render` is told whether it's in view (`{ visible }`), so it can pause what mustn't happen out of sight, as a docked conversation does with marking read.
- 29554ef: Jumping to a row in a thread, settled.

  - `useThreadJump` returns `cancel()`, which drops a jump the reader has taken over from.
  - `NativeThreadList`: the reader's touch wins. A drag during a jump cancels the tries still queued (also the second try at the newest row) and a jump still loading, so nothing snaps back.
  - `ThreadList` (web): a wheel, a touch, the scroll keys or the scrollbar drop a jump still loading. A row landing no longer takes focus from a field the reader is typing in. A jump that fails leaves the reader where they are; `NativeThreadList` still goes back to the newest, because FlatList may not have been placed yet.
  - `ThreadPage` (web): with `onJumpFailed`, the app says what happened, as on native. Without it, a screen reader hears `labels.messageGone`.
  - `NativeThreadList` and `ThreadList`: following new rows comes back on after a jump that moved nothing (a short thread).
  - A row is gone when, once `onLoadUntil` has settled or failed, no row answers to its id. What's drawn counts, not what a cache holds: a jump to a message another view has cached, but this thread doesn't draw, loads and then says it's gone. A deleted message's tombstone is a row, so it's found.
  - genesis-chat, web and native: a load that failed says so, and no longer also says the message is gone. A jump whose first page failed waits: it says the read failed and goes ahead when the rows come.
  - For the record, from the release that added `jumpId`: `<testID>-earlier-loading` on chat's list became `<testID>-list-earlier-loading`.

- Updated dependencies [5813132]
  - @marktiderman/genesis-features@0.8.2

## 0.9.0

### Minor Changes

- 1148741: ChatThreadScreen is built on genesis-ui-native's `NativeThreadList`: the same oldest-first, bottom-anchored list, now with one implementation of following the bottom, keeping its place while earlier messages load, and going to a message (`jumpTo`). What changes for a person: "Load earlier messages" says it's busy while it loads, the thread shows cached messages while it refreshes instead of a skeleton, and messages sit 12pt from the screen's edges, with a rounded highlight on the message a jump lands on.

  Test IDs under the list moved with it: `<testID>-earlier` is now `<testID>-list-earlier`, and `<testID>-loading` is now `<testID>-list-loading`. Update any end-to-end flows that tap or wait on them.

  Deprecated, to be removed in a later minor: `useJumpToMessage` and `rowIndexOf` (use NativeThreadList's `jumpTo`/`jumpId`, or `useThreadJump`), and `threadListMode`, `nearBottom` and `AT_BOTTOM_POINTS` (use genesis-ui-native's `threadListMode`, `threadNearBottom` and `THREAD_AT_BOTTOM_POINTS`).

  Needs genesis-ui-native 3.7.0 or later (for NativeThreadList's `jumpId`): chat's peer range for it now starts there.

## 0.8.0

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

- 00ac05c: Chat's photos open in the gallery's viewer, so there's one photo viewer across the app.

  - On the phone, `ChatPhotoViewer` (and `ChatMediaViewer`) is genesis-ui-native's `NativeLightbox`: pinch and double-tap zoom, pull down to close, an adjustable pager for VoiceOver and TalkBack. It keeps chat's words and its Save and Share buttons. Its props are unchanged, and each opening starts without the last one's notice. The counter reads "2 / 3" (the pager still says "Photo 2 of 3"), and some inner test IDs follow NativeLightbox's: `-pager-a11y` and `-photo-<key>`.
  - On the web, a message's photos open in genesis-ui's `Lightbox`. It stops at the first and last photo instead of wrapping around, and a photo still uploading isn't in it. The dialog's `data-testid="genesis-chat-lightbox"` is gone: find it by its `dialog` role, or the `genesis-chat-lightbox` class.
  - Deprecated, removed in a later minor: the web `Lightbox` export, and the native gesture helpers `shouldDismiss`, `pinchScale`, `panLimit`, `DISMISS_DISTANCE`, `DISMISS_VELOCITY` and `MAX_ZOOM`. Use `Lightbox` from `@marktiderman/genesis-ui`, and the `lightbox*` helpers and `LIGHTBOX_*` constants from `@marktiderman/genesis-ui-native/components`.
  - Needs genesis-ui 2.31.0 and genesis-ui-native 3.6.0, the same release, which carries the single-picture counter fix.

- 519ad06: Migration 0004: every conversation belongs to a tenant. `conversations.tenant_id` is required, and tenancy comes from the app's `private.genesis_viewer_people` hook (as genesis-supabase 0016 documents).

  - Starting a conversation needs a tenant everyone in it shares. A registered subject's tenant comes first, then the single tenant they share; `startConversation(…, { tenantId })` picks one when they share several. People who share no tenant can't start one, unless the kind is registered with `p_cross_tenant => true`: then the conversation takes the starter's tenant, so that tenant's erase or export includes it, and the kind may have no observers.
  - `add_members` adds only people of the conversation's tenant.
  - A direct conversation is one per pair per tenant.
  - `genesis_chat.register_subject(kind, type, resolver, aliases)` registers a record type with a resolver that names its tenant. `ensure_conversation` and `start_conversation` take the tenant from that resolver, or from a function named `private.genesis_chat_resolve_<type>(text)` when the type isn't registered, or from `p_tenant_id`. An alias is an older name for the same type, and calls using it reach the same conversations.
  - A kind's observer check is asked only about people of the conversation's tenant, and never about anyone who is or was a member of it. So whoever opened a ticket never reads its internal notes, even if they are staff too. A kind whose staff serve every tenant (a help desk) registers with `p_observer_tenant_gate => false` (or, registered before 0004, defines `private.genesis_chat_ungated_<kind>()` returning true), so its check is asked about anyone who isn't a member. Registering a kind again without the argument keeps its gate.

  `ChatConversation.tenantId` is new.

  Upgrading: define the hook before applying 0004. A single-tenant app returns its one tenant id, as in the README's example, and `genesis add`, `migrate` and `upgrade` warn when the hook is missing. The migration fills in the tenant of existing conversations (from the subject's resolver, then the tenant every member shares, then the starter's, then the first member's), and stops if it can't place one. The last two can pick a tenant not every member shares, so check those conversations after upgrading. Replace your copies of the 0001–0003 pgTAP tests with this release's. If you use genesis-support's chat, apply its 0006 in the same release: it's copied before chat's 0004.

### Patch Changes

- 681af42: The chat dock's open windows are shorter: at most 26rem tall, and never more than 60% of the screen's height, so the page under them stays in view. They were 32rem.
- e8b47fb: genesis-chat's native `threadListMode`, `nearBottom`, `AT_BOTTOM_POINTS` and `useJumpToMessage` are deprecated: genesis-ui-native's `threadListMode`, `threadNearBottom`, `THREAD_AT_BOTTOM_POINTS` and `useThreadJump` replace them, and ChatThreadScreen moves onto NativeThreadList next. `ChatThreadScreen` now also uses the app's `GenesisModules.keyboardAvoidingView` when chat's own `keyboardAvoidingView` isn't passed, so the module is passed once. Nothing else changes.

  Features: inbox-thread

- 00ac05c: The web thread centres a message (the first unread when it opens, or one a reply quote jumps to) by scrolling its own message list only. Before, `scrollIntoView` also scrolled the panes and page around it, as in an inbox with a list beside the thread. The jump is instant when the reader prefers reduced motion.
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

## 0.7.0

### Minor Changes

- 9ed6179: The inbox's `relativeTime` is now Genesis UI's `relativeTime` in its compact style, so there is one relative-time wording in Genesis. What it shows is unchanged ("now", "5m", the clock time today, "Yesterday", the weekday, "12 Mar"). The `@marktiderman/genesis-ui` peer range starts at 2.29.0, the release that has it.

## 0.6.1

### Patch Changes

- 122d56d: The thread's search sheet pads clear of the notch and the home indicator on a phone.

## 0.6.0

### Minor Changes

- 92d335e: Upload ports, so another upload implementation can plug in without forms or chat depending on it.

  - genesis-forms: `UploadAdapter` (and `UploadFile`), the port a form's uploads go through: `upload(file, field)` resolving to the `PhotoRef` the answer keeps, and `url?`. The signed single upload (`createUploadHandler`, `UploadRequest`, `UploadGrant`) is unchanged and stays the built-in one.
  - genesis-forms-web: `<Form uploads={adapter}>` takes any `UploadAdapter` (it wins over `onUpload` and an `UploadContext`); `UploadHost` is `UploadAdapter<File>`, and `signedUploadHost` is the built-in adapter.
  - genesis-chat: `createTusUpload({ transport })` takes any `TusTransport` (exported with `TusUploadRecord`, `TusUploadSource` and `TusSendInfo`). Without it, its own TUS client sends, as before. chat's paths, file checks and errors stay the same either way, and a transport's refusals (`failure: "forbidden" | "invalid"`) become chat's.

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
- Updated dependencies [6eb984b]
- Updated dependencies [b11005b]
- Updated dependencies [b028861]
- Updated dependencies [c0c573f]
- Updated dependencies [37972e2]
- Updated dependencies [1ed0cba]
- Updated dependencies [f9a11f2]
  - @marktiderman/genesis-features@0.8.0

## 0.5.0

### Minor Changes

- 3d249bc: New `@marktiderman/genesis-chat/ai` subpath: `chatRecapTask` and `chatDraftReplyTask`, chat's recap and reply draft as `@marktiderman/genesis-ai` tasks. They read the conversation as the caller (membership, last-read position, `genesis_chat.i_observe`, the latest 200 messages) from a conversation id alone, and send the same request `createChatAssistant` sends (a parity test holds them to it). `@marktiderman/genesis-ai` and `zod` (3.25 or 4; the tasks import `zod/v4`) are optional peers, needed only for this subpath. `createChatAssistant` is unchanged.

  genesis-ui is a peer from 2.21.0 (`>=2.21.0 <3.0.0`): chat uses nothing newer, so apps on 2.21 install it without a genesis-core 2 upgrade.

## 0.4.0

### Minor Changes

- 9a254df: The AI recap and reply-draft prompts are neutral: they speak of "a conversation" and draft for the person labelled You, in their voice, where they assumed coaching before. `createChatAssistant({ context })` (optional, a noun phrase such as "a coaching conversation" or "a support ticket") tells the model what kind of conversation it is. `recapSystem(context?)` and `draftSystem(context?)` return the system prompts.

  Behaviour change: the prompt text changed, and `context` does not restore the old wording. `draftPrompt` now ends with "Their voice: …" and "Draft the next message from You." (it said "The coach's voice: …" and "Draft the coach's next message."), so code or tests that match the old prompt strings need updating, and drafts may read slightly differently. The README notes that migration 0002 is the chat extras and its file name is historical.

  Features: chat

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

- Updated dependencies [9a254df]
- Updated dependencies [9a254df]
  - @marktiderman/genesis-features@0.7.0

## 0.3.4

### Patch Changes

- 4c5a9f4: Accept genesis-core 2 and genesis-ui-native 3 as peers, beside the versions accepted before. None of these packages used the renamed scope names (`ResourceScope.practiceId`, `timeZone: "practice"`, `practiceTimeZone`), so they work with either. Without the wider ranges, the core and ui-native majors would have forced a major release of every one of them.

## 0.3.3

### Patch Changes

- c103d2d: Errors chat survives are reported through `reportError` from `@marktiderman/genesis-core/errors` instead of the console: `ChatErrorBoundary` without `onError` (`chat:render`, before: `console.error`), and on native a card's action that failed (`chat:attachment-action`) and an `attachmentKinds` entry that threw (`chat:attachment-kind`), which were written to the console in development only. With the native observability block they reach Sentry; with no reporter they still go to the console in development.

## 0.3.2

### Patch Changes

- Updated dependencies [7cdf0fe]
  - @marktiderman/genesis-features@0.6.0

## 0.3.1

### Patch Changes

- Updated dependencies [bc5a348]
  - @marktiderman/genesis-features@0.5.0

## 0.3.0

### Minor Changes

- 2ef7db1: - Native: an `attachment` slot for the app's own attachment kinds (`ChatThreadScreen slots={{ attachment }}`, `MessageBubble attachmentSlot`), the twin of the web slot. It gets the web slot's props (`attachment`, `message`, `url`, `mine`) plus `kind`, the kind's `action` ready to call, `run(task)` with `pending` and `error` for the app's own actions (tick a task), `fallback` (the card it would have been) and `testID`. It draws every kind the package doesn't draw, registered or not; `null` hides unregistered kinds; a slot that throws shows the card. The kind's action stays the bubble's VoiceOver action. The default card's button is 44 points tall and shows busy while an `onPress` that returns a promise runs, and an error line if it rejects.
  - A kind's `action().onPress` may return a promise (the web card catches its rejection).
  - Native reply quotes, the reply bar and the jump announcement name an app kind by its `label`, as the inbox and the long-press sheet do.
  - Native voice notes show their transcript under the player ("Transcribing…" until it is ready), folded to three lines with "Show more", and the bubble reads it to VoiceOver.
  - `ChatErrorBoundary` moved to `src/react/error-boundary.tsx` (no DOM) so native shares it; `/web` still exports it.
- b8ab65a: Native attachment slot, after review:
  - A slot that threw tries again once its attachment, message, kind or slot changes (`ChatErrorBoundary resetKeys`), instead of keeping the card for the row's life.
  - A slot that returns null draws nothing for that attachment and leaves the bubble's label and VoiceOver actions; a message left with nothing to show (also one that is only an unregistered kind under `slots={{ attachment: null }}`) is not drawn or read.
  - The slot's `url` is http(s) only, else null (`slotUrl`).
  - A card action still running after 30 seconds stops being busy and reads `cardActionTimedOut`; `cardActionTimeoutMs` on `ChatThreadScreen` and `MessageBubble` changes it (0 for never).
  - A voice note's transcript folds behind "Show more" by its measured line count (an unclamped copy laid out out of sight), not its length.

### Patch Changes

- 4f231f7: `ChatSearchScreen` clears a large-title or see-through (Liquid Glass) navigation bar: its search field, hint, loading and empty states now sit in the results list (the field as its header), whose automatic content inset moves them below the bar, as `InboxPage` does. Before, the field was a plain view at the top of the screen and drew behind the navigation bar, where it couldn't be tapped.
- a85f1c7: Docs. genesis-chat: the README covers `/native` (Beta: its screens and their main props), lists migration 0003 and names the push category `messages`. genesis-native: the rich push plugin's first-build steps for the Notification Service Extension (enable Communication Notifications on `<bundle id>.NotificationService`, then `eas credentials` to make its profile). genesis-notifications: a push carries a type's `push.ids` (and, with previews shown, `push.display` and `mutableContent`), and the Notification Service Extension works with it through genesis-native.
- b3b8712: Chat pushes sent through genesis-notifications now get Reply, Mark as read and the Communication Notification:

  - Chat's Mark read action id is `mark_read`, the same as `MESSAGE_ACTIONS` (device ids take no "-"). A notification already on a phone with the old `mark-read` still marks read.
  - The docs and examples put `MESSAGE_ACTIONS` under the `messages` id, the category chat's push handler and genesis-native's notification service extension look for. Before, they said `message`, so on that path Mark read did nothing and the extension skipped the push. If your registry copied the old example, rename `actions: { message: MESSAGE_ACTIONS }` to `messages` and the type's `actions: "message"` to `"messages"`.

## 0.2.2

### Patch Changes

- Updated dependencies [d67b516]
  - @marktiderman/genesis-features@0.4.0

## 0.2.1

### Patch Changes

- 2ce9ff8: Migration 0003: `genesis_chat.search_messages` also returns `thread_root_id`, so a search hit inside a reply thread opens that thread. (Moved out of 0002, which is released as it stands.)
- 177829a: - `refetchConversation` (and so `refetchAccess`, the offline Retry) refetches the conversation, topics, availability, members, role and pins, never the message lists: a refetch had replaced loaded history and merged live messages with one fresh page.
  - The web inbox previews a message that is only an app card by its kind's `label`, else its title, as native does: both use the same previews module (`src/react/previews.ts`).
  - `ChatVideoRecorder`'s `videoUpload` says it must match the provider's (or the provider needs a `hostedUpload`).
- 4f4e0a4: - An app attachment kind's `title`, `subtitle` and `action` get `{ mine }` (`ChatCardContext`, now in `/react`) on the web too, so your own check-in can drop its button. A kind's optional `label` names it in previews (the native and web inbox, the long-press sheet); its title by default.
  - Upload answers: 408 is retried like a 5xx, 429 waits as rate limited (`GS429`) instead of blocking the conversation as a refusal.
  - Upload progress moves in whole percents, so the chat tree re-renders at most 100 times per file.
  - `ChatProvider` reads `videoUpload`, `hostedUpload`, `upload`, `readFile` and `persistFile` at call time: an inline `videoUpload.create` closing over a refreshed token keeps working.
- 28439ee: Chat on native, from a simulator check: a video pauses when the app goes to the background and when it unmounts, and `ChatThreadScreen focused={false}` (the navigator's `useIsFocused()`) pauses what the thread is playing, since a tab switch keeps it mounted (`pauseChatPlayback`). Each scheduled row's Cancel names its message. The long-press sheet's caption has room under the sheet's top edge and names an app card by its kind's title, as the inbox preview now does (`attachmentPreview`). A newly added topic's chip scrolls into view. The topic and schedule sheets fit their content. A closed topic with no messages says it is closed. App attachment kinds get `{ mine }` as a second argument (`ChatCardContext`), so the sender's card can drop its button.

  genesis-ui-native: `NativeSheet fitContent`, a sheet as tall as its content (on iOS a bottom panel over a scrim, kept above the keyboard; under `NativeSheetProvider`, the library's dynamic sizing).

- 93f7243: Native team requests for chat's core, react, web and server:

  - A hosted video joins the outbox at start: a `LocalFile` marked `hosted` goes through the outbox's `hostedUpload` (`ChatProvider hostedUpload`, or `hostedUploadFrom(videoUpload)` by default), the message is sent at once in order with the attachment pending, and the upload is saved with it, so a relaunch carries it on (`resume`) and re-sends with the same clientId. The web video recorder uses it.
  - Upload progress: `client.upload(..., { onProgress, signal })` (XMLHttpRequest to a signed upload URL where there is one), passed to the `upload` hook too, shown as `PendingMessage.files[i].progress` and a bar on web pending bubbles.
  - `fakeVideoProvider()` in `/server`: a dev-only `VideoProvider` with a mountable upload handler and `markReady`, refusing `NODE_ENV=production` unless forced.
  - `useScheduled().schedule` takes native file URIs and the provider's `upload` hook, as `send` does.
  - Search hits carry `threadRootId` (`genesis_chat.search_messages` returns `thread_root_id`; migration 0003), and the web thread opens a reply's thread.
  - A failed scheduled message can be removed: the memory client matches `cancel_scheduled`, and the web scheduled list offers Remove.

- 85a9ea5: The access Retry (`refetchAccess`, also `refetchConversation`) refetches every lookup of a conversation, so the away line and the rest recover too. Migration 0003 also broadcasts any change to a message's moderation, however it's made, so a hidden message updates live.
- 8ef3ad2: The 0002 pgTAP test checks the push badge's kind exclusion against a real recipient, a new direct message, instead of an assertion that could never fail. Copy `migrations/tests/0002_genesis_chat_coaching.test.sql` again.

## 0.2.0

### Minor Changes

- 099084a: Native chat: async video messages, link previews and app attachment cards. `ChatVideoRecorder` records in the thread on expo-camera (`modules.camera`): tap to start and tap to send, or hold and let go; flip between takes; the time against the role's limit; close to throw a take away; camera and microphone asked for when it opens. A recording goes through `ChatProvider videoUpload` (a Mux direct upload, minted when recording starts) in resumable chunks (`chunkedPut`, retried and resumed after a dropped connection), with progress and Retry above the composer (`VideoUploadTray`), then is sent through the outbox as a pending Mux attachment; without `videoUpload` it goes to storage as a file. `ChatVideoPlayer` plays HLS and files on expo-video (`modules.video`): poster and duration, tap to play, pause, mute, 1x / 1.5x / 2x, full screen, "Processing" until Mux is done, one at a time with voice notes. `ChatLinkPreviewCard` shows a link's site, title and description under its message (no preview for hidden messages; the image only with `linkPreviewImages`), opening in expo-web-browser when given (`modules.webBrowser`), else the system browser. `ChatAttachmentCard` draws `ChatProvider attachmentKinds` (a form, a check-in) with its button, or `ChatThreadScreen onOpenAttachment`. Genesis UI Native adds the icons `video`, `camera-flip`, `volume`, `volume-off`, `expand` and `stop`.
- 4f7ed6f: Native chat for migration 0002's organising features, in `@marktiderman/genesis-chat/native`, matching the web:

  - **Topics:** `ChatThreadScreen` shows a topic bar (`ChatTopicBar`: "All" and each topic as chips, a lock on closed ones) when the conversation has topics, and lists the topic chosen, with "Message #Topic" in the field. Owners and admins add, rename, close and reopen topics from its options sheet. A member sees "This topic is closed." instead of the field in a closed topic.
  - **Scheduled send:** touch and hold Send (also a VoiceOver action) to open `ChatScheduleSheet`, with tomorrow 9 AM, Monday 9 AM, or a date and time from genesis-ui-native's `NativeDatePicker` and `NativeTimePicker`. `ChatScheduledBar` ("2 scheduled messages") over the composer opens `ChatScheduledList`, where each one can be cancelled. Text only for now: a message with photos asks you to send or remove them.
  - **Availability:** the thread shows `ChatAwayLine` under the header when the other person is away or outside their hours (everyone away, in a group), re-read each minute (`useAwayLine`). `ChatAvailabilityScreen` sets your away message and its end, working hours per weekday and the time zone, on a `SettingsSubPage`.
  - **Broadcast:** `ChatBroadcastSheet` picks conversations from the inbox (filter, select all) and sends one message into each, so replies come back privately. It says how many it reached.
  - **Search:** `ChatSearchScreen` searches all conversations or one, with the matched words highlighted, a Transcript badge, and who, where and when. `ChatThreadScreen jumpTo` opens a thread at a result, loading earlier pages until it is there (`loadUntil`), then scrolls to it and highlights it.
  - **Moderation:** a hidden message tells its sender "Only you can see it"; observers see "Hidden by moderation" and "Flagged" markers.
  - Also: `ChatIconButton` (a 44-point icon button for headers), `ChatComposer onSchedule` and `placeholder`, `MessageBubble observer`, `ChatOrganiseCopy` (its strings, part of `ChatNativeCopy`), and the pure helpers behind each (`checkTopicName`, `scheduleInputFrom`, `weekFromHours`, `hoursFromWeek`, `availabilityInput`, `broadcastRows`, `moderationNote`, `rowIndexOf`).

- 8e039cd: Native chat review fixes. The thread list is upright and oldest first: FlashList in its bottom-anchored chat mode (FlashList 2 never read the `autoscrollToTopThreshold` the inverted list relied on, so a new message could land off screen), FlatList following new messages by hand, both going to the bottom when you send, and VoiceOver reading each day's heading and the "New messages" line before their messages. A bubble with media carries its hidden controls as VoiceOver actions (play or pause a voice note, change its speed, open each photo). A push reply goes through the outbox (the live one, waited on briefly, or the saved one when the chat screens aren't mounted), so an offline reply waits with Retry, and its client id comes from the notification and `data.messageId` (or the text), so two replies under one collapsed notification never collide. The voice recorder shows a notice when its stop fails or leaves no file, and ends cleanly (with a notice, nothing sent) when the app goes to the background or a call or another app takes the microphone; leaving the screen while a stop is under way lets it finish. Drafts are kept per signed-in person under a new prefix, `clearDrafts(storage, userId)` removes one person's on sign-out and `clearDrafts(storage, { except: userId })` everyone else's on sign-in (both also remove drafts saved before this), and the composer starts empty when the screen moves to another conversation. Breaking for Rung 3 callers (the package is Beta): `draftKey(userId, conversationId, threadRootId)` and `useChatComposer(conversationId, threadRootId, userId)` take the user id, and `handleChatPushResponse` can answer `"queued"`. TUS uploads read a file a chunk at a time through the new `openFile` option, and a 409 on create counts as done only when the object is really there.
- ac5e025: `@marktiderman/genesis-chat/native`: chat on genesis-ui-native, over the `/react` hooks.

  - **`ChatInboxScreen`** is built on `InboxPage`. It shows avatars, unread counts and the last message, supports pull to refresh, has an empty state that starts a conversation, and offers Mark read, Pin and Archive.
  - **`ChatThreadScreen`** is an inverted FlashList that keeps its place while earlier messages load. It has:
    - day separators and the New line;
    - grouped bubbles, with names and avatars in groups;
    - typing and recording activity;
    - Retry and Delete on a failed send;
    - a long-press sheet (react, reply, copy, pin, delete) and swipe to reply;
    - pictures in a full-screen viewer.
  - **The composer**:
    - grows with its text and keeps a draft per thread;
    - takes photos and videos from expo-image-picker, and a pasted picture;
    - plays haptics;
    - says why when the person can't post.
  - **Voice notes on expo-audio**:
    - hold to record, slide to cancel, lock for hands-free;
    - a live waveform while recording;
    - playback with scrubbing and 1x / 1.5x / 2x speed, one note playing at a time.
  - **`createTusUpload`**: resumable uploads through Supabase Storage's TUS endpoint, for `ChatProvider upload`.
  - **Push glue** for genesis-native's push block:
    - the `messages` category, with Reply and Mark read actions;
    - `handleChatPushResponse`: a reply's client id is the notification's id, so replying twice posts once;
    - `chatThreadMatch`, to suppress pushes for the open thread.

  Native modules are passed in and are optional peers.

### Patch Changes

- 9cab4b5: The push badge can leave kinds out to match the app's own badge: `createChatRunner({ badgeExcludeKinds })`, backed by `genesis_chat.push_targets(message, p_badge_exclude_kinds)` (migration 0002).
- 6a1c2f4: Fixes from the review of the phases 2–4 client:
  - Working hours are normalised when read (`normalizeHours`; only mon..sun days of `"HH:MM"` string pairs, at most four a day), the availability helpers never throw, and migration 0002 refuses anything else (`genesis_chat.valid_working_hours`, in `set_availability` and as a table check).
  - One message can't crash a thread: rows render inside `ChatErrorBoundary`, app attachment kinds are looked up by own key only (`constructor` no longer resolves) with checked results, and a throwing slot falls back to the generic card.
  - The outbox: `clear()` stops sends in flight (nothing posts or saves afterwards; uploads get an aborted `signal`); retries go in order per conversation and stop at the first that can't go; refusals are `permanent` and only retried by hand; `releasePreview` frees a preview URL once its message lands.
  - Catch-up on join pages until it has everything (10 pages at most, then the newest page with `hasEarlier`).
  - The video recorder turns off a camera that answers after it closed, handles recorder errors, keeps the preview for the outbox, and can cancel a hosted upload.
  - Broadcast and scheduled send keep one clientId per draft until it goes, and guard against a double submit.
  - Privacy: link preview images are off by default (`linkPreviewImages: "off" | "proxy" | "direct"`, `linkPreviewProxyUrl`), and the emoji picker loads only from the app's `emojibaseUrl`, never jsDelivr.
  - Link previews load one query per message, at most four at once.
  - A topic view no longer marks the conversation read; search snippets can't be faked with « »; the schedule dialog's default time is set when it opens.
- 035ec24: Migration 0002 (coaching, search and safety), with its pgTAP test: topics (named sub-threads such as a cohort's lessons, closable); scheduled send, posted as the sender when due; availability (away message and working hours) for people who share a conversation; broadcast with private replies; search over messages and voice and video transcripts; link previews (an `unfurl` effect); moderation per kind (a `moderate` effect, with hidden messages kept for observers); retention per kind and legal hold.
- 5f167f7: The inbox and the unread badge take several kinds or leave some out: `inbox({ kinds, excludeKinds })`, `unreadTotal({ excludeKinds })`, `useInbox` and `useUnreadTotal`, backed by new `p_kinds`/`p_exclude_kinds` parameters on `genesis_chat.inbox` and `unread_total` (migration 0002). Messages can now leave support tickets out of both the list and the badge.
- 43ae674: Native composer: after sliding up to lock a voice recording, the first tap on Send (or anywhere else) no longer does nothing. The mic now stays one view through the lock, so the finger that locked it keeps a live responder, and a tap that starts on the locked button stops and sends.
- 58f3003: Native: "Attach again" asks only for the files that were lost, and the composer keeps the conversation its state belongs to in state rather than a ref written during render.
- 698f176: `ChatInboxScreen` takes `kinds` and `excludeKinds`, passed to `useInbox`, so a messages inbox can leave out support tickets (`excludeKinds={["support"]}`).
- 9c63a78: Native chat polish:
  - Full emoji picker (`ChatEmojiPicker`, `ChatEmojiPickerSheet`): search, category tabs and a grid, with the person's recent emoji kept with their drafts (cleared on sign-out by `clearDrafts`). About 1,870 emoji are bundled from emojibase-data (MIT), with no network and no CDN, and written as keyboards type them, so a picked 👍 counts with the quick one. The long-press sheet has "+" beside the quick reactions, and the composer has an emoji button that types at the cursor.
  - Photo viewer (`ChatPhotoViewer`): full screen on black instead of a white page sheet, swiping through the tapped message's photos, pinch and double-tap zoom, and swipe down to close. Share and Save to Photos appear when the app passes `modules.sharing` (expo-sharing), `modules.mediaLibrary` (expo-media-library) and `modules.downloadFile`. `ChatMediaViewer` now opens the same viewer.
  - `ChatAutoRetry` / `useChatAutoRetry`: `retryAll()` runs when the app comes back to the front and, with `modules.netInfo`, when the connection comes back (messages the server refused for good, `permanent`, are left alone).
  - The thread shows `ChatAccessError` with Retry (`refetchAccess`) in place of the composer when your role couldn't be read.
  - genesis-ui-native: `NativeFullScreenModal` (full-screen media and camera content, dark by default), and the `smile` and `download` icons.
- 16c9e90: Native renderer:
  - `useChatThreadStackOptions` (and `chatThreadStackOptions`): the thread's header with an opaque bar. On iOS 26 and later a see-through bar draws its scroll edge effect over the inverted list and the whole thread renders blurred once it reaches the bar. `ChatThreadScreen` now measures its own top for the keyboard offset when none is given.
  - Voice notes draw as many bars as fit (`barsThatFit`), so the waveform never runs under the time and speed.
  - On the #241 APIs: `PendingMessage.files`, `accessLoading`, `canPin`, `reattach` ("Attach again" on a message whose files were lost), `usePeople` (`ChatPeopleScope`), and `randomId` as `createTusUpload`'s default id. `MessageActionContext.direct` is now `canPin`.
- 9b9e615: Server for chat phases 2–4: the runner works `moderate` (a `Moderator`, `openAiModerator` on omni-moderation-latest with configurable thresholds) and `unfurl` (`createLinkUnfurler`, an SSRF-hardened Open Graph fetcher; DNS rebinding needs `guardedLookup` or an egress firewall, see the README) effects, posts due scheduled messages and, with `retention: true`, purges expired ones, and reports the counts. Adds `notificationsDeliver` and the `chat.message` notification type for genesis-notifications, `createChatAssistant` (Claude recaps and reply drafts, never sent, internal notes stripped) and `createVideoUploadHandler` (Mux direct uploads behind an `authorize` check). Pushes no longer carry `collapseKey` unless the runner's `collapse` option is on.
- 0122db7: Chat on the web for migration 0002, with the core and hooks native shares. Core: `topics`, `setTopic`, `schedule`, `scheduled`, `cancelScheduled`, `availabilityFor`, `myAvailability`, `setAvailability`, `broadcast`, `search` and `linkPreviewsFor` (through `link_previews_for`, by message), `ChatMessage.moderation`, and pure helpers (`isWithinWorkingHours`, `awayLine`, `hoursSummary`, `extractLinks`, `scheduleQuickPicks`, `topicKey`). Hooks: `useTopics`, `useScheduled`, `useAvailability`, `useBroadcast`, `useSearch` (debounced), `useLinkPreviews` (by message), and `useConversation().loadUntil` and `signalRecordingVideo`. Web: a topic bar, scheduled send from the send button with a list to cancel, an away banner (every member away, in a group) and `ChatAvailabilitySettings`, `ChatBroadcast`, `ChatSearch` (in the thread and across the panel, jumping to the message), link preview cards (https images only, no HTML), moderation notices and badges, a full emoji picker (frimousse) for reactions and the composer, video recording and Mux HLS playback (`hls.js` optional), and `ChatAttachmentCard` for app kinds registered through `ChatProvider attachmentKinds`; `ChatProvider videoUpload` sends recordings through Mux direct uploads. Fixes: a message sent while the saved outbox loads is no longer lost; a thread catches up every time its live channel joins, the first time included; "Load earlier" works on a cached thread; a failed role check offers a retry (`accessError`, `refetchAccess`) instead of "can't post"; unsent messages retry once after loading and when the browser comes back online, with `useChat().retryAll()` for native; `useChat().clearOutbox()` empties the outbox on sign-out.
- 1fa5bf3: `reattach` fills only the lost file slots and keeps the files that survived a relaunch, and the saved queue keeps track of which slot was lost. The package exports its source under the `react-native` condition (as genesis-ui-native does), so Metro picks up edits without a build.
- bb716fc: Search no longer shows members a hidden message's voice or video transcript (observers find hidden messages, as they read them). The runner sends the moderator every photo of a message, in order, not the first four. The link unfurler's HTML parsing runs in linear time on a hostile page. `useConversation` returns `conversationLoading`, and the web composer waits on it, so a conversation that settles to nothing shows "can't post" instead of loading forever.
- 2641a64: The runner builds each push with `chatPushPayload`, so iOS shows chat pushes as Communication Notifications: the sender's name and photo (`resolveAvatar`, https only), the group name, `mutableContent`, the `messages` category, and the message ids. `createExpoDeliver` sends `mutableContent`, and the `chat.message` notification type renders `push: { ids, display, mutableContent }` for genesis-notifications (display values only when previews are shown).
- 08b4d96: Chat server review fixes: the video upload handler mints the Mux passthrough itself (conversation and uploader) and the webhook matches an attachment only by its upload id, checking the binding; it requires `corsOrigin`, answers preflight and takes a `rateLimit` hook. In kinds that moderate, pushes wait for the verdict and hidden messages are never pushed, counted in badges or shown in the inbox; edits are moderated; a verdict never un-hides a message or files a duplicate report; a moderator failing on its last attempt files "moderation unavailable". Link previews are read through `link_previews_for(message_id)` only, and links carrying credentials are never fetched. The unfurler refuses named hosts it can't resolve unless `allowUnresolved`, times out DNS, blocks more IPv6 forms, checks og:image hosts and can pin connections with `guardedLookup`. The assistant neutralises tags in transcripts and leaves hidden messages out. A transient error no longer drops a scheduled message.
- 6ea7a91: Typing and recording signals are dropped until a conversation's live channel has joined, so supabase-js no longer falls back to REST and warns. The "New messages" line uses your read place as fetched for this opening, never a cached one from an earlier visit.
- edfb983: iOS rich push. `@marktiderman/genesis-native/rich-push-plugin` is an Expo config plugin that adds a Notification Service Extension. The extension attaches `data.image` and `data.senderAvatar` (https only; it always shows the notification, even when a download fails), and it turns `messages` pushes into Communication Notifications: the sender's photo is shown, and Focus treats them as messages. The plugin also sets the communication entitlement, `NSUserActivityTypes` and the extension's EAS app extension entry. `richPushMessage` (in `/push` and the React-free `/push-payload`) sets `mutableContent: true`, without which iOS never runs the extension. genesis-chat adds `chatPushPayload`, which builds a message push's category, thread, `mutableContent` and data (sender, group, photo; ids only with hidden previews). It is server safe, from the new `@marktiderman/genesis-chat/push` subpath.

## 0.1.1

### Patch Changes

- d2d246b: What the native renderer needed from the core and hooks:
  - Client ids no longer need `crypto.randomUUID`: `randomId()` falls back to `getRandomValues`. `createOutbox` and `ChatProvider` take a `newId`.
  - A pending message carries its files' details (`PendingMessage.files`: name, type, kind, meta), so a pending voice note shows its duration.
  - A file held as bytes (a pasted image, a recording) survives a relaunch when the app passes `persistFile`. Without it, the message waits for the file to be attached again (`reattach`) and is never sent without it.
  - `useConversation` adds `accessLoading`, the kind's rules (`kind`) and `canPin`.
  - `useMessageActions` returns stable callbacks.
  - `ChatProvider` takes `loadPeople` for `usePeople` and `usePerson` (names and avatars, batched).
  - Push from `createExpoDeliver` uses the `messages` category, and its data carries the message `seq`.
- 4535cee: Live updates join private Realtime topics only after setting the signed-in user's token, so a page that subscribes before its session loads still gets hints (and a channel left before it joined never joins). The runner takes `linkFor(conversationId, messageId)` for where a tapped notification opens; the default stays `/messages/<id>`.
- 7765add: Review fixes:
  - A hosted video (Mux, Cloudflare) belongs to one attachment and always starts pending, so nobody can attach, delete or take the webhook for someone else's upload by copying its id.
  - The badge, push badge and inbox count unread the same way: readable messages from others on the main timeline, never internal notes.
  - Your own sent message lands in the list straight away.
  - The composer stops loading when you have no role here and says you can't post.
- a2ba16a: New package: Genesis Chat. Conversations of kinds the app registers, with members, observers and internal notes; messages with replies, threads, topics, mentions, reactions, edits and deletes; photos, files, voice notes and videos in a private bucket; read state and live hints on private Realtime topics; an outbox for push, transcripts and storage cleanup. Ships the schema migration and its pgTAP test, and a headless core (client, send outbox, thread logic, media rules).

  The `/web` renderers on Genesis UI: `ChatPanel` (inbox and thread side by side, one at a time on a phone), `ChatInbox` (avatars, previews, times, unread counts, mention, muted and pinned marks, arrow keys), `ChatThread` (sticks to the bottom with a "New messages" pill, loads earlier messages at the top without moving your place, day dividers and the "New" line, grouped bubbles, reply quotes that jump to the original, edited and deleted states, system lines, internal notes, sending and failed states with Retry and Delete, reactions, a hover bar and right-click or long-press menu, inline edit, delete confirmation, report reasons, a pinned bar, typing line, and incoming messages announced to screen readers) and `ChatComposer` (Enter sends, photos and files by picker, paste or drop with previews, a reply banner, internal notes for observers, voice notes recorded in place). Also `VoiceNote` (waveform, seek, 1×/1.5×/2×, transcript), `useVoiceRecorder`, a safe inline markdown renderer, and `createMemoryChatClient` for demos and tests. Slots: header, empty, attachment (the app's own kinds) and composerAccessory. `@marktiderman/genesis-ui`, `@marktiderman/genesis-core`, `react-dom` and `lucide-react` are optional peers, needed only by `/web`.

  The server runner (`/server`): `createChatRunner` claims and settles the outbox (push through the app's `deliver`, transcripts, storage and hosted-video removal), `chatRunnerHandler` runs it from a cron or database webhook behind a bearer secret, `createExpoDeliver` sends through Expo in batches of 100, `deepgramTranscriber` and `openAiTranscriber` turn voice notes into text, and `muxVideo` makes direct uploads, verifies Mux webhooks and keeps generated captions as transcripts.
