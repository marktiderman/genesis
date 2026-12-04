# @marktiderman/genesis-chat

Chat for Genesis apps, in the app's own Supabase: direct messages, groups and the app's own
kinds of conversation (a cohort, a support ticket), with photos, files, voice notes and videos,
replies, threads, reactions, read state, live updates and push.

| Entry | What it is |
|---|---|
| `@marktiderman/genesis-chat` | The headless core: types, `createChatClient`, the send outbox, thread logic, media rules. No React. |
| `/actions` | The client's verbs as genesis-core actions (`chatActions`, see Actions). Its own entry, so the root doesn't load genesis-core's actions runtime for an app that doesn't run them. No React. |
| `/react` | Hooks for web and native: `ChatProvider`, `useInbox`, `useInboxActions`, `useConversation`, `useMessageActions`, and for 0002 `useTopics`, `useScheduled`, `useAvailability`, `useBroadcast`, `useSearch`, `useLinkPreviews`. |
| `/web` | Renderers on genesis-ui: inbox, thread, composer (text, photos, voice, video, emoji, scheduled send), media, topics, search, availability, broadcast, and the chat dock. |
| `/native` | Beta: screens and parts on genesis-ui-native (inbox, thread, search, availability), voice notes, photos and video, and the push block's glue. See "On native" below. |
| `/server` | `createChatRunner`: works the outbox (push, transcripts, storage cleanup). |
| `migrations/0001_genesis_chat.sql` … `0006_genesis_chat_read_receipts.sql` | The schema, copied into your app by `genesis add chat` in order, each with its pgTAP test. 0003 makes `search_messages` return a hit's `thread_root_id`; 0004 puts every conversation in a tenant (see Tenants); 0006 records when each member read (see Message status). |

## On the web

```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createChatClient } from "@marktiderman/genesis-chat";
import { ChatProvider } from "@marktiderman/genesis-chat/react";
import { ChatPanel } from "@marktiderman/genesis-chat/web";

const chat = createChatClient(supabase);

<QueryClientProvider client={queryClient}>
  <ChatProvider client={chat} userId={user.id}>
    <ChatPanel resolveUser={(id) => ({ name: people[id]?.name ?? "Someone", avatarUrl: people[id]?.avatar })} />
  </ChatProvider>
</QueryClientProvider>
```

`resolveUser` is required: the package knows no people tables, so the app names everyone. Use
`ChatInbox` and `ChatThread` on their own for your own layout, and `ChatComposer` with
`useConversation` for your own thread. Swap parts with `slots` (`header`, `empty`, `attachment`
for your own attachment kinds, `composerAccessory`). Mount a Genesis `<Toaster />` for refusals
(a file too big, a send not allowed). Tailwind must scan the package
(`@source "../node_modules/@marktiderman/genesis-chat/dist"`). `createMemoryChatClient` runs it
all with no backend, for demos, stories and tests; it's exported from the root entry too, so the
native screens run on it as well.

### As a view's inbox

A list of conversations an app reads through the data provider (genesis_chat's `inbox` function
as a source, or a view of its own) can be a Genesis view drawn by `<ResourceView type="inbox">`
(genesis-ui): the rail of its segments, the conversations, and the open one as the reading pane.
`conversationInbox({ resolveUser })` says which column is which: the title (a direct
conversation's is the other member's name, from `resolveUser`), the latest message as the preview,
its time, and unread above 0. `renderReading` holds the thread. genesis_chat's `inbox` function
returns at most 50 conversations by default (`p_limit`, 200 at most) and pages by `p_before`, so as
a provider source it isn't paged or counted past that; read a longer list through a view of the
app's own.

<!-- docs-check: skip -->
```tsx
export const conversationsView = defineView(conversationsContract, { inbox: conversationInbox({ resolveUser }), types: ["inbox"] });

<ResourceView
  view={conversationsView}
  inbox={{
    selected: conversationId,
    onSelectedChange: setConversationId,
    renderReading: (c) => <ChatThread conversationId={String(c.conversation_id)} resolveUser={resolveUser} />,
  }}
/>;
```

## The chat dock

Conversations that stay open while people move around the app. On a wide screen there are up to
three windows bottom-right, each a full thread and composer, minimized to a bar (with its unread
count) or closed; a fourth replaces the one used longest ago, and where fewer fit side by side the
rest wait behind a "+N" menu. On a narrow screen the open ones share one side sheet with a
switcher, and closing it leaves a bubble with the unread count. "Expand" sends the conversation to
your Messages page and takes it out of the dock.

```tsx
import { AppShell } from "@marktiderman/genesis-ui/layout";
import { ChatDock, ChatDockProvider, useChatDock } from "@marktiderman/genesis-chat/web";

<ChatProvider client={chat} userId={user.id}>
  <ChatDockProvider onExpand={(item) => item.type === "conversation" && navigate(`/messages/${item.conversationId}`)} storageKey="acme-chat-dock">
    <AppShell appName="Acme" navItems={nav} dock={<ChatDock resolveUser={resolveUser} />}>
      {children}
    </AppShell>
  </ChatDockProvider>
</ChatProvider>

// Anywhere below: a "Message" button on someone's profile.
const dock = useChatDock();
<Button onClick={() => dock.open(conversationId)}>Message</Button>
```

| Part | What it is |
|---|---|
| `ChatDockProvider` | The dock's state: `max` (3), `onExpand(item)` (no expand button for conversations without it), `storageKey` (keep the open conversations across reloads, per signed-in person; they come back as bars after hydration, and ones that no longer exist are dropped). |
| `useChatDock()` | `open(conversationId, { title, minimized })`, `openPanel({ id, title, render, icon, unread, onExpand })`, `updatePanel(id, { unread, title })` (in place, for a live unread count), `close`, `closeAll`, `minimize`, `restore`, `activate` (the sheet's tab), `bringToFront` (one behind "+N"), `expand`, `items`. `useOptionalChatDock()` is null without a provider, for a button that docks when the app has a dock and navigates when it doesn't. |
| `ChatDock` | The windows, or the sheet and bubble. Render it once, in AppShell's `dock` slot (fixed bottom-right, clear of the phone's bottom bar). An open window is 22rem wide and at most 26rem tall, and never more than 60% of the screen's height, so the page stays in view. `threadProps` go to every docked thread; `labels` change its words. |
| `forgetChatDock(storageKey, userId)` | Clears what the dock kept for someone: call it on sign-out on a shared browser. |
| `chatDockReducer`, `chatDockWindowsThatFit` | The state machine and the width rule, pure, for your own dock. |

**What it keeps.** A minimized window, and a sheet tab out of view, keep their thread mounted but
hidden (ChatThread's `markRead={false}`): what someone was typing, a reply and attachments wait for
them, and nothing is marked read while it's out of sight. The window's title bar shows the thread's
own title, avatar and "typing…". Opening or restoring a window focuses its composer; Escape
minimizes the window it's pressed in (not while an input method is composing) and leaves focus on
its bar. The unread total is announced politely to screen readers.

**Your own panel.** Anything else that should live in the dock (a help desk messenger) opens with
`openPanel`: the dock draws the window and its title bar, `render()` draws the body. Opening the
same `id` again brings that window back. A panel's own `onExpand` wins over the provider's.
Panels aren't kept across reloads (they hold functions). Keep its unread count live with an effect;
an update that changes nothing changes nothing, so this settles:

```tsx
const dock = useChatDock();
useEffect(() => dock.updatePanel("help", { unread }), [dock, unread]);
```

**Toasts.** The dock sits where Genesis's `Toaster` puts toasts by default (bottom-right). With a
dock mounted, move them: `<Toaster position="top-right" />`.

## On native

`@marktiderman/genesis-chat/native` (Beta) draws chat on genesis-ui-native, over the same
`/react` hooks. Mount `ChatProvider` (from `/react`) and `ChatNativeProvider` (the native modules,
copy and people) inside `GenesisNativeApp`, then put the screens in your routes:

| Screen | What it is | Main props |
|---|---|---|
| `ChatInboxScreen` | The conversations, as Messages draws them: plain rows with faces, the unread dot, pinned faces, round row actions with a peek, the glass search field, the stack's large title with the filter menu and Compose. | `onOpen(conversationId)`, `onStart`, `onCompose`, `onBack`, `kind` / `kinds` / `excludeKinds`, `archived`, `filters`, `menuItems`, `onOpenArchived`, `onOpenScheduled`, `onSearchMessages`, `rowActions`, `slots` |
| `ChatThreadScreen` | One conversation: grouped bubbles, day lines, replies, reactions, the composer (text, photos, voice notes, video, emoji, scheduled send), topics and the away line. | `conversationId`, `threadRootId`, `jumpTo` (open at a search result), `topic` / `showTopics`, `scheduling`, `availability`, `onOpenAttachment`, `focused` (the navigator's `useIsFocused()`), `active`, `header`, `accessory`, `videoLimitMs`, `receipts` (`"show"` or `"hide"`), `keyboardVerticalOffset` |
| `ChatSearchScreen` | Search across your conversations or in one, with matches highlighted and transcripts marked. | `onOpen(hit)`, `conversationId`, `conversationTitle`, `initialQuery`, `scope` (results outside it are left out, from the newest 100 matches) |
| `ChatDetailsScreen` | A conversation's details: the large face and name, round glass buttons (Search, Pin, Scheduled), Hide Alerts, a group's members, Archive. | `conversationId`, `onSearch`, `onOpenScheduled`, `onArchived`, `slots` |
| `ChatAvailabilityScreen` | Your away message, its end, working hours and time zone. | `onSaved` |

`ChatNativeProvider` takes `modules` (expo-audio, expo-image-picker, expo-haptics, expo-clipboard,
expo-camera, expo-video, expo-web-browser and the rest are passed in, never imported), `copy`
overrides and `getPerson(userId)` for names and avatars. `useChatThreadStackOptions` gives the
thread's header options.

The parts (`ChatComposer`, `MessageBubble`, `MessageActionsSheet`, `VoiceNotePlayer`,
`ChatPhotoViewer`, `ChatEmojiPicker`, `ChatStartSheet`, `ChatBroadcastSheet`) build your own
screen. `ChatPhotoViewer` is genesis-ui-native's `NativeLightbox` with chat's words and its Save
and Share buttons, and on the web chat's photos open in genesis-ui's `Lightbox`: one photo viewer
across the app, and the logic under them (`composerReducer`, `buildThreadRows`, `useChatComposer`,
`useVoiceRecorder`) is exported too. Glue: `createTusUpload` (resumable uploads for
`ChatProvider upload`), and for genesis-native's push block the `messages` category with Reply and
Mark read (`registerChatNotificationActions`, `handleChatPushResponse`, `chatThreadMatch`, also on
`/push` alone).

### The Messages look

<!-- api: ChatInboxScreenProps, ChatThreadScreenProps, ChatComposerProps, ChatDetailsScreenProps, ChatThreadStackOptionsProps -->

The native screens draw the platform's Messages pattern (iOS 26) by default, with no app code:
sent bubbles in Messages' blue and received ones in its grey whatever the brand, tapbacks on a
bubble's corner, a centred "**Today** 9:41 AM" where a day starts or an hour has passed, the time
of every message on a drag to the left, "Delivered" or "Read" under your last message, the typing
bubble, the long press (the tapbacks over the lifted bubble, the glass menu under it, the screen
softened), the composer's glass + circle and "Message" pill with the mic and the Send arrow, and the
+ list of round colored icons. The header's title is the face over a glass pill with the name;
`ChatDetailsScreen` is what it opens.

Colors are the design system's chat roles (`resolveChatRoles`, read through `useChatColors`;
genesis-design-system is a required peer): iOS
system colors on iOS, their light and dark values elsewhere, never the brand's. Glass is
genesis-ui-native's (`GenesisModules.glass`; solid under Reduce Transparency or without it), symbols
`GenesisModules.symbol` with Genesis's icons as the fallback, haptics `GenesisModules.haptics` and
motion Genesis's tokens (still under Reduce Motion).

The inbox is genesis-ui-native's `InboxPage` in its plain variant, chat's row in its `row`
slot; `pageProps` reaches it (paging with `onEndReached`, `formatTime`, its own slots). It sets its own header through `GenesisModules.router.StackScreen`: a large title that
collapses with the list (the list is the screen's scroll view), Back on the left with `onBack`, and
on the right the filter menu and Compose as native header items. It hides the tab bar while it
shows (`useHideTabBar`, which needs the tabs layout's `TabBarVisibilityProvider`).
`nativeHeader={false}` leaves the header and the tab bar to the app.

What an app adds is configuration, each with a Messages default:

| Prop | What it does |
|---|---|
| `filters` | `(defaults) => filters`: the inbox's filter menu. The defaults are All Messages, Unread and Groups; a filter is `{ id, label, icon, sf, predicate, sort, emptyTitle }`. Archived has no menu. |
| `scope` | `(item, { me }) => boolean`: the conversations the screen is about, before any filter (one organization at a time, say). It holds for the rows, the pinned faces, the search field and Archived. Message search is `ChatSearchScreen`'s own `scope`. Keep it stable. |
| `menuItems` | `(defaults) => items`: the entries under the filters. The defaults are Archived and Scheduled Messages, with `onOpenArchived` and `onOpenScheduled`. |
| `onSearchMessages` | The search field's "Search messages for…" and its Search key. |
| `plusItems` | `(defaults) => items` on `ChatThreadScreen` and `ChatComposer`: the + list. The defaults are Camera, Photos, Audio, Video and Send Later, as the app's modules and the thread allow; an item is `{ id, label, icon, sf, color, onPress }`, `color` a chat accent (`useChatColors().accents`). |
| `slots` | Every part is a slot, as everywhere in Genesis (`renderSlot`): on the inbox `row`, `pinned`, `searchField`, `listHeader` and `empty`; on the thread `bubble`, `composer`, `messageMenu`, `plusList` and `belowHeader` (under the header, nothing by default); on the details `hero`, `actions`, `settings`, `members` and `danger`. `slotProps` feeds a default more props; `null` drops a part. |
| `titleLayout` | On `useChatThreadStackOptions`: `"stacked"` (the face over the name pill, the default) or `"inline"`. |

The conversation with yourself (direct, you its only member) shows your own face in the inbox and
"Just you" on its details.

```tsx
import { Text } from "react-native";
import { ChatInboxScreen, ChatThreadScreen, useChatColors } from "@marktiderman/genesis-chat/native";

export function InboxRoute({ open, compose, archived }: { open: (id: string) => void; compose: () => void; archived: () => void }) {
  return (
    <ChatInboxScreen
      onOpen={open}
      onStart={compose}
      onOpenArchived={archived}
      filters={(defaults) => [...defaults, { id: "mentions", label: "Mentions", icon: "message", sf: "at", predicate: (item) => item.mentioned }]}
    />
  );
}

function SamplePill({ conversationId }: { conversationId: string; testID: string }) {
  return <Text>{`Plan for ${conversationId}`}</Text>;
}

export function ThreadRoute({ id, insert }: { id: string; insert: () => void }) {
  const c = useChatColors();
  return (
    <ChatThreadScreen
      conversationId={id}
      slots={{ belowHeader: SamplePill }}
      plusItems={(defaults) => [...defaults, { id: "sample", label: "Sample tool", icon: "star", sf: "star.fill", color: c.accents.recap, onPress: insert }]}
    />
  );
}
```

The pieces are exported for a screen of an app's own: `ChatFace`, `ChatGlassPanel`,
`ChatGlassCircle`, `ChatGlassMenu`, `ChatContextOverlay`, `ChatSymbol`, `ChatBubbleShape`,
`ChatMessageMenu`, `ChatConversationPreview`, `CHAT_METRICS` and `CHAT_TYPE`, with the times
(`timeSeparatorLabel`) and the inbox's rules (`defaultInboxFilters`,
`applyInboxFilter`, `pinnedConversations`, `matchesInboxSearch`, `isSelfConversation`).
`MessageActionsSheet` stays exported; the thread no longer opens it.

### Message status and typing

Under the last message you sent, `ChatThreadScreen` says where it is, as a phone's Messages app does:

| It says | When |
|---|---|
| Sending… | It is still in the outbox, not yet posted. |
| Sent | Posted, but the outbox still holds it (a video's bytes are still going up). |
| Delivered | The server has it, and nobody else has read that far. |
| Read 9:41 | A direct conversation: the other member's `lastReadSeq` has reached it. The time is their `lastReadAt` (migration 0006): the time today, else the day. Without 0006, "Read" with no time. |
| Read by 2 / Read by everyone | A group: how many of the other members (observers aside) have read that far. It is a button that opens a sheet of who. |

A send that failed shows its failure, Retry and Delete instead, as before. `receipts="hide"` leaves
the status out (an app that doesn't show read state). The logic is `lastSentReceipt` and
`receiptText`, exported for a screen of your own, and the words are copy (`receiptSending`,
`receiptDelivered`, `receiptReadAt` and the rest).

Migration 0006 adds `members.last_read_at`, set when a member's read place moves past someone
else's message (posting your own sets nothing; a hidden or deleted message doesn't count), and
sends a `read` hint on the conversation's topic, so "Delivered" turns to "Read" while the thread
is open. The hint is only a cue: the thread reads the members again (once for a burst), never the
hint's own numbers, and only the database sends it (0006 lets clients broadcast nothing but
typing and presence on a conversation's topic). Conversations of more than 32 members get no hint:
there, "Read by N" updates when the thread next reads its members (on opening, on reconnecting).
An observers-only or hidden message shows no status.

Members already see each other's `lastReadSeq`, and with 0006 their `lastReadAt` too: every member
and observer of a conversation can see when each member last read it. There is no setting yet to
stop sending read receipts (`receipts="hide"` only hides them on the screen that passes it), so an
app with a privacy policy should decide before it takes 0006.

Someone typing shows as a bubble of three dots at the bottom of the thread (`ChatTypingBubble`),
with their avatar beside it in a group, read out as "Sam is typing…"; someone recording a voice
note or video keeps the words.

Voice notes show their transcript under the player once the server has made one ("Transcribing…"
until then), folded to three lines with "Show more"; the bubble reads the whole transcript to
VoiceOver.

### How the thread feels, and what an app adds to it

The thread follows the platform's Messages app where it can:

- **Bubbles.** Yours in the sent role, theirs in the received one (`resolveChatRoles`), every
  corner round, and the last (or only) bubble of a run has a tail on the sender's side
  (`ChatBubbleShape`; `bubbleCorners(pos, mine, false)`).
- **Times on demand.** Drag the thread left and every message's time slides in at the trailing
  edge; let go and it slides back. A time separator ("Today 10:29 AM") starts each day and each
  gap of an hour or more (`buildThreadRows(…, { separators: "time" })`). VoiceOver already reads
  each time in the bubble's label.
- **Swipe to reply** runs on react-native-gesture-handler when the app passes its
  `ReanimatedSwipeable` as `GenesisModules.swipeable` (the same module `InboxPage` swipes with),
  so the drag stays on the UI thread; without it, a PanResponder does it.
- **Sending.** With `GenesisModules.reanimated` (Reanimated 4), a message you just sent rises in
  from the composer (`FadeInDown`); not with Reduce Motion, and not a message left in the outbox
  from an earlier launch. While you hold the mic it follows your finger toward cancel and the lock.
- **Long press** taps a medium impact, softens the thread, lifts the bubble in place with the
  tapbacks above it and a glass menu of its actions below (`ChatMessageMenu`; the `messageMenu`
  slot replaces it). The + button opens the + list (`plusItems`), whose choice opens its picker
  as soon as the list has gone, with no fixed wait.
- **Where it opens.** At the first unread, with the "New" line at the top, when that line would be
  above the screen; otherwise at the newest. An unread further back than the first page opens at
  the page's oldest unread, and earlier pages load from there. A row the list can't reach (FlatList
  before it has measured that far) opens at the newest instead. Showing another conversation in
  the same `ChatThreadScreen` opens it at its own first unread. With FlashList (`GenesisModules.list`) the list is
  anchored at the bottom, so a send scrolls once. Scrolled up, a "↓ 3 new messages" pill comes up
  when others write; it goes to the newest.
- **Connection.** "Waiting for network…" while the app's NetInfo (`modules.netInfo`) says
  offline, "Connecting…" while the live channel is down; when nothing could be read, an error with
  Retry in place of "No messages yet".

For a thread of the app's own, without copying the screen:

| Prop | What it does |
|---|---|
| `active` | `false` keeps the thread mounted (a tab, a split view's other pane) without marking it read, and pauses what it plays; turning `true` marks it read. Default `true`. |
| `header` | An app's own strip above the messages (who the client is, a booking). |
| `accessory` | `(context) => ReactNode`: an app's tools over the composer. `context` has `conversationId`, `composer` (write into the draft with `composer.dispatch({ type: "text", text })`) and `canPost`. |
| `videoLimitMs` | The longest video message. Default: the role's recording limit. |

`useChatThreadStackOptions` also takes `avatar` (`{ src, name, id }` or an element), `subtitle`
(left out with `conversationId`, the away line; `null` for none) and `onPressTitle` (the title
becomes a button, `titleHint` its VoiceOver hint). The default subtitle reads the conversation
through `ChatProvider`, so mount it above the navigator, or pass `subtitle` yourself. Show the away
line there and pass `availability={false}` to the screen so it isn't said twice.

```tsx
import { Stack } from "expo-router";
import { Text } from "react-native";
import { ChatThreadScreen, useChatThreadStackOptions, type ChatThreadAccessoryContext } from "@marktiderman/genesis-chat/native";

function QuickReplies({ composer, canPost }: ChatThreadAccessoryContext) {
  if (!canPost) return null;
  return <Text onPress={() => composer.dispatch({ type: "text", text: "On my way" })}>On my way</Text>;
}

export function ThreadRoute({ id, focused, onDetails }: { id: string; focused: boolean; onDetails: () => void }) {
  const options = useChatThreadStackOptions({ headerTitle: "Sam", conversationId: id, avatar: { name: "Sam", id }, onPressTitle: onDetails });
  return (
    <>
      <Stack.Screen options={options} />
      <ChatThreadScreen
        conversationId={id}
        active={focused}
        availability={false}
        header={<Text>Acme · Plan B</Text>}
        accessory={(context) => <QuickReplies {...context} />}
        videoLimitMs={60_000}
      />
    </>
  );
}
```

For all of it, pass these in the app's Genesis modules (`GenesisNativeApp modules`), at module
scope: `list: FlashList` (from `@shopify/flash-list` v2), `swipeable: ReanimatedSwipeable` (from
`react-native-gesture-handler/ReanimatedSwipeable`, with `GestureHandlerRootView` at the root),
`reanimated` (`import * as Reanimated from "react-native-reanimated"`), `haptics`, and chat's
`netInfo` in `ChatNativeProvider modules`.

### Your own attachment kinds on native

A kind registered in `ChatProvider attachmentKinds` draws as `ChatAttachmentCard` (its title,
subtitle and one button). For more than a card, pass `ChatThreadScreen slots={{ attachment }}`
(`MessageBubble attachmentSlot` in your own screen): the native twin of the web `attachment` slot.
It draws every kind the package doesn't draw itself (anything but image, voice, video, file and
link), registered or not; `null` hides the kinds that aren't registered. Its props
(`ChatAttachmentSlotProps`):

| Prop | What it is |
|---|---|
| `attachment`, `message`, `url`, `mine` | As on the web: the attachment (`ref` holds what the sender put there), its message, its signed URL when it has a file, and whether you sent it. `url` is http(s) only (null for any other scheme), since the sender controls it. |
| `kind` | Its `attachmentKinds` entry, when registered. |
| `action` | The kind's `action`, ready to call (`{ label, run }`), or null. |
| `run(task)` | Runs an app action. A task that returns a promise makes the card `pending` until it settles; if it throws or rejects, `error` holds a short message (copy `cardActionFailed`). One still running after 30 seconds stops being busy and reads `cardActionTimedOut` (`ChatThreadScreen cardActionTimeoutMs` changes it, 0 for never). A second run while one is pending is ignored. `action.run` goes through it. |
| `pending`, `error` | That state, for drawing a busy control and the error. |
| `fallback` | The card the package would have drawn: return it for kinds the slot doesn't draw. |
| `testID` | The bubble's id for this card. |

The bubble is one VoiceOver element, so the controls inside your card are hidden from VoiceOver:
give the kind an `action` and call `action.run` from your control, and the bubble offers the same
action (named by its `label`) to VoiceOver and Switch Control. Keep tap targets at least 44 points.
A slot that throws shows the fallback card until its attachment, message, kind or slot changes,
then tries again. A slot that returns null draws nothing for that attachment, and it leaves the
bubble's label and actions; a message left with nothing to show is not drawn at all. Reply quotes, the reply bar, the long-press sheet and
the inbox's last message name the kind by its `label`. Build the kinds where the app's live data
is (a hook, memoized on it), so the title and action follow it; define the slot at module scope.

A task with a checkbox:

```tsx
import { Pressable, View } from "react-native";
import { NativeText } from "@marktiderman/genesis-ui-native/components";
import { ChatThreadScreen, type ChatAttachmentSlotProps } from "@marktiderman/genesis-chat/native";

// In the component that mounts ChatProvider, so the kind reads the tasks' live state.
const tasks = useTasks(); // your own query: { [taskId]: { done } }
const toggle = useToggleTask(); // returns a promise
const attachmentKinds = useMemo(
  () => ({
    task: {
      label: "Task",
      title: (a) => String(a.ref.title ?? "Task"),
      subtitle: (a) => (tasks[String(a.ref.taskId)]?.done ? "Done" : "To do"),
      // The checkbox's action, and the bubble's VoiceOver action.
      action: (a) => {
        const done = Boolean(tasks[String(a.ref.taskId)]?.done);
        return { label: done ? "Mark not done" : "Mark done", onPress: () => toggle(String(a.ref.taskId), !done) };
      },
    },
  }),
  [tasks, toggle],
);

function TaskCard({ attachment, action, pending, error, fallback }: ChatAttachmentSlotProps) {
  const task = useTask(String(attachment.ref.taskId ?? "")); // your own hook, before any return
  if (attachment.kind !== "task") return fallback;
  const done = Boolean(task?.done);
  return (
    <View style={{ minWidth: 220, gap: 4 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done, busy: pending }}
        disabled={pending || !action}
        onPress={action?.run}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}
      >
        <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, opacity: pending ? 0.5 : 1 }}>{done ? <NativeText>✓</NativeText> : null}</View>
        <NativeText>{String(attachment.ref.title)}</NativeText>
      </Pressable>
      {error ? <NativeText preset="caption">{error}</NativeText> : null}
    </View>
  );
}

<ChatThreadScreen conversationId={id} slots={{ attachment: TaskCard }} />
```

The same slot draws a win card or a worksheet with its progress; `run` is there for actions that
aren't the kind's button (save an answer). `useCardRuns`, `AppAttachment` and `CardError` are
exported for your own bubble.

## Kinds and rules

A kind of conversation carries its rules (`genesis_chat.register_kind`): how many members, who
posts (members or admins), who manages members (the app, or the conversation's admins), whether
threads are on, a **start check** (who may start one, with whom) and an **observer check** (who
reads without being a member, such as a support team). Both checks are functions of your own,
registered in a migration after 0001; without a start check only your server starts that kind.

```sql
create function public.chat_may_dm(member_ids uuid[], subject_type text, subject_id text, user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team t1 join public.team t2 using (org_id)
                 where t1.user_id = chat_may_dm.user_id and t2.user_id = member_ids[1])
$$;
revoke execute on function public.chat_may_dm(uuid[], text, text, uuid) from public, anon, authenticated;
select genesis_chat.register_kind('direct', 'Direct message', p_max_members => 2,
  p_start_check => 'public.chat_may_dm(uuid[], text, text, uuid)');
```

A conversation tied to one of your records (a group, a ticket) is made by your server with
`genesis_chat.ensure_conversation(kind, subject_type, subject_id, title)`, and its members set with
`genesis_chat.sync_members(conversation, user_ids, role)`.

## Tenants (migration 0004)

Every conversation belongs to a tenant (`conversations.tenant_id`, `ChatConversation.tenantId`).
Who belongs to which tenant is your app's answer, through the hook genesis-supabase's viewer
people use (0016), which you define once:

```sql
create function private.genesis_viewer_people(viewer uuid)
returns table (tenant_id uuid, person_id uuid) language sql stable set search_path = '' as $$
  select m.team_id, m.person_id from public.team_members m where m.user_id = viewer
$$;
revoke execute on function private.genesis_viewer_people(uuid) from public, anon, authenticated;
```

A single-tenant app returns its one tenant id for everyone, and each login can be its own person
record (the RN starter does this):

```sql
create function private.genesis_viewer_people(viewer uuid)
returns table (tenant_id uuid, person_id uuid) language sql stable set search_path = '' as $$
  select '00000000-0000-4000-8000-00000000a771'::uuid, viewer where viewer is not null
$$;
```

An app with personal records as well as organizations returns the personal one too; its tenant
can be the record's own id (genesis-supabase 0016). Without the hook nobody is in a tenant, so
nobody starts a conversation and nobody observes one.

- **Starting one.** Everyone in it shares the tenant: the subject's when it has one, else the one
  they share. People who share several pass `tenantId` (`startConversation(kind, ids, { tenantId })`,
  `useStartConversation`); people who share none can't start one. `add_members` adds only people
  of the conversation's tenant, and a direct conversation is one per pair per tenant.
- **Across tenants.** A kind registered with `p_cross_tenant => true` lets people with no tenant
  in common talk (a marketplace's buyer and seller, say). The conversation takes its starter's
  tenant (`tenantId` chooses among the starter's own), and its members may come from anywhere.
  The trade-off: it lives in that one tenant, so that tenant's erase or export includes it,
  everyone's messages in it too. Such a kind has no observer check (`register_kind` refuses one),
  so no tenant's staff read it.
- **Subjects.** Register the record types a kind's conversations are about, with a resolver
  that names the record's tenant (null when there's no such record):

  ```sql
  select genesis_chat.register_subject('support', 'ticket', 'private.ticket_tenant(text)',
                                       p_aliases => array['support_report']);
  ```

  `ensure_conversation` and `start_conversation` then take the tenant from it and refuse a
  record it doesn't know. An alias is an older name: calls using it reach the same conversations.
  An unregistered subject passes `p_tenant_id` to `ensure_conversation`, or ships a resolver named
  for its type, `private.genesis_chat_resolve_<subject_type>(subject_id text) returns uuid`, which
  `ensure_conversation` and 0004's backfill find by that name.
- **Observers.** A kind's observer check is asked only about people of the conversation's
  tenant, and never about anyone who is or was a member of it, so whoever opened a ticket never
  reads its internal notes, even if they're staff too. A kind whose check already decides by the
  record's own tenant registers with `p_observer_tenant_gate => false`, or, if a migration
  registered it before 0004, defines `private.genesis_chat_ungated_<kind>()` returning true
  (genesis-support does). App-wide staff your tenancy hook doesn't list then keep reading; members
  still never observe. Registering a kind again without the argument keeps its gate.

**Upgrading.** Add the hook before applying 0004 (`genesis add`, `migrate` and `upgrade` warn
when it's missing). 0004 fills in the tenant of every existing conversation: from your optional
`private.genesis_chat_conversation_tenant(conversation_id uuid)` hook; for one about a record, a
resolver named for its type, `private.genesis_chat_resolve_<subject_type>(subject_id text)
returns uuid`, when one exists (a block that owns the type ships it); then the one tenant all its
members share, then its creator's only tenant, then any one member's only tenant. If any conversation is left without a tenant, it stops and says how many.
The last two fall back to one person's tenant, which not every member may share, so that tenant's
erase or export then includes the others' messages: place those with the hook when that matters.
Apply 0004 after a block's migration that ships a subject resolver (genesis-support's 0006):
`genesis migrate` and `upgrade` order them that way from the block's `runsBefore`.
Replace your copies of the 0001–0003 pgTAP tests with this release's (they now give their own
people a tenant). If you use genesis-support's chat, apply its 0004 in the same release.

## Mark as Unread and Delete for me (migration 0007)

As Messages has them, and only for the person who does them:

```ts
// Mark as Unread: counts as one unread (inbox, badges, push badge) until they read it; their read
// place, what senders see as "Read", never moves back. `markRead` clears it.
chat.setMySettings(conversationId, { markedUnread: true }): Promise<void>

// Delete for me: the conversation leaves their inbox, and its history (with its files, link
// previews and pins) their thread and search, until a new message they can read arrives, which
// brings it back with only what came after. Pass the inbox row's `lastSeq` as `seq` (what they
// saw), so a message that came in meanwhile isn't deleted unseen. Nothing is deleted, and nobody
// else's inbox, thread or read receipts change.
chat.deleteConversationForMe(conversationId, seq?): Promise<void>
```

From React, `useInboxActions()` runs them from an inbox row: `toggleUnread(item)`,
`togglePinned(item)`, `toggleMuted(item, until?)`, `setArchived(item, archived)` and
`deleteForMe(item)` (up to the row's `lastSeq`). Each refreshes the inbox and badge, and Delete for
me drops the conversation's cached thread, pins and search results, so the deleted history can't
show again on that device when a new message brings it back.

`inboxRowActions(item, actions, labels, { confirm, onError })` turns them into the row's actions,
Messages' set: Mark as Unread (or Read) and Pin leading, Hide Alerts and Delete trailing, Archive in
the menu only; Unread blue, Pin orange, Hide Alerts indigo, Delete red. `confirm` is
`(title, body, label) => Promise<boolean>`: `alertConfirm(cancel)` on the phone, `useConfirmDialog()`
on the web. `ChatInboxScreen` swipes them and `ChatInbox` lists them in each row's More menu; both
take `rowActions(item, defaults)` to reshape them, and say so when one fails.

```ts
import { defaultInboxActionLabels, inboxRowActions, type ChatInboxActions } from "@marktiderman/genesis-chat/react";
import type { ChatInboxItem } from "@marktiderman/genesis-chat";

export function actionsFor(item: ChatInboxItem, actions: ChatInboxActions) {
  return inboxRowActions(item, actions, defaultInboxActionLabels, { confirm: async () => true });
}
```

Both are private to the person: they're kept in `genesis_chat.member_state`, which only they read,
not on `members`, which everyone in the conversation reads. Both send the person's own devices an
`inbox` hint. `markedUnread` is sent only when given, so the client keeps working on a database
before 0007.
Apply 0007 after 0006 (`genesis migrate`), and copy its pgTAP test beside the others.

Migration 0008 closes the ways back into history deleted for me:
- Read receipts: `members()` reads `member_reads`, the server's read places as you may count them.
  Someone's place stops before what they deleted unread while your latest message is in it, so
  your status line says "Delivered", never "Read", for a message they were never shown ("Read by N"
  likewise). Such a message also no longer sets their read time or sends a `read` hint.
- Pushes: none for a message in it (a late push from the outbox).
- Files: the uploader's fallback (their own recent upload) ends once the file is in a message; from
  then on everyone, the uploader too, reads it through a message they can read.
- Reports: a message in it can't be reported, and a report's snapshot leaves it out, and deleted
  messages.
- Reactions, pins and saves: adding one to a message in it is refused; taking your own reaction
  off, unpinning and forgetting a save still work.

`member_reads` is what receipts read. The members table (under its read policy) and the `read`
broadcast's `seq` still carry each member's raw read place: build receipts on `members()`, not on
those.

Apply 0008 after 0007, with its pgTAP test. Upgrade order: the database first, then the client.
On a database before 0008, `members()` falls back to the members table, so everything keeps
working except this receipt fix.

## Access

Members read a conversation; who posts follows its kind and settings (`{"who_posts": "admins"}`
makes it one-way). Observers read it and, where the kind allows, reply and leave internal notes
(`visibility: "observers"`) members never see. Files go in the private `genesis-chat` bucket under
`<conversation>/<uploader>/`, readable by whoever reads the message that carries them. anon
reaches nothing. The pgTAP test beside the migration proves each rule.

## Live updates

New and changed messages, reactions, memberships and read places (0006) are broadcast as hints (ids and read places only) to private
Realtime topics, `genesis-chat:conv:<id>` and `genesis-chat:user:<id>`; clients fetch through row
level security, and fetch what they missed every time a channel joins (`onJoin`), the first time included. Typing and recording are broadcast
by clients and never stored.

## The outbox

A message queues a `push` effect, a voice note or video a `transcribe` effect, a deleted file a
`storage.remove` effect. `createChatRunner` (from `/server`) claims and settles them; nothing is sent
from a trigger.

## Actions

Every write the client makes is also a genesis-core action ([ADR 0030](https://github.com/marktiderman/genesis/blob/main/docs/adr/0030-actions.md)):
`chatActions(client, options?)`, from `@marktiderman/genesis-chat/actions` (and `/react`), returns one `defineAction` definition per verb, each running
exactly the client's call, with its id, words and confirmation, and the keys its hooks read that go
stale. The chat hooks run them through genesis-core's runner (`createActionRunner`), so a screen of
your own, a command palette or a keyboard shortcut runs the same thing.

| Id | Target | Input |
|---|---|---|
| `chat.startConversation` | none | `{ kind, memberIds, options? }` |
| `chat.send` | none | the message, and `files` through an outbox |
| `chat.edit` | a message | `{ body, mentions? }` |
| `chat.remove` | a message (destructive, asks) | |
| `chat.react` | a message | `{ emoji, on? }` |
| `chat.pin`, `chat.save` | a message | `{ on? }` (`save` also `note?`) |
| `chat.report` | a message | `{ reason, note? }` |
| `chat.markRead` | a conversation | `{ seq? }` |
| `chat.deleteForMe` | a conversation (destructive, asks) | `{ seq? }` |
| `chat.setMySettings`, `chat.updateConversation` | a conversation | the settings |
| `chat.addMembers`, `chat.removeMember` (destructive) | a conversation | `{ userIds }`, `{ userId? }` |
| `chat.setStatus`, `chat.setTopic` | a conversation | `{ status, assigneeId? }`, `{ topic, input? }` |
| `chat.schedule`, `chat.cancelScheduled` (destructive) | none, a scheduled message | the message, nothing |
| `chat.setAvailability`, `chat.broadcast` | none | your hours, `{ conversationIds, body }` |

A target is `{ id }` (a `ChatMessage` or a `ScheduledMessage` is one; give a message its
`conversationId` so its conversation's lists go stale). Only `chat.remove` and `chat.deleteForMe`
ask first, as the screens always have, in `chatActionWords`' English; `options.confirm` gives your
own words or `false`, and with `options.userId` the delete question says when the message is
someone else's. An action never makes a message list stale (its pages would drop): the
conversation's live hint updates it, and `useMessageActions` puts the changed message in at once.
With `options.outbox`, `chat.send` queues through the outbox (shown at once, retried safely) and
resolves with the client id; without one it calls `client.send`. `client` may be a function, read
at each run.

```tsx
import { createActionRunner, ActionRegistry } from "@marktiderman/genesis-core/actions";
import { useAction } from "@marktiderman/genesis-core/hooks";
import type { ChatClient, ChatMessage } from "@marktiderman/genesis-chat";
import { chatActions } from "@marktiderman/genesis-chat/actions";
import { useChatActions } from "@marktiderman/genesis-chat/react";

declare const client: ChatClient;
declare const message: ChatMessage;

// Anywhere: run one, or list them all for a palette.
const actions = chatActions(client);
const runner = createActionRunner({ confirm: async () => window.confirm("Delete this message?") });
await runner.run(actions.pin, message, { on: true });
new ActionRegistry().register(...Object.values(actions));

// Under ChatProvider: the provider's own, sending through its outbox.
function PinButton({ m }: { m: ChatMessage }) {
  const pin = useAction(useChatActions().pin);
  return <button onClick={() => void pin.run(m, { on: true })}>Pin</button>;
}
```

`ChatProvider`'s `onActionEvent` hears every action a chat hook runs (`{ id, phase, targetCount,
durationMs? }` at start, success and error), for your analytics. `useMessageActions({ confirm })`
and `useInboxActions({ confirm, labels })` ask through the runner's confirm, as the web thread and
inbox (their dialogs) and the native inbox (the system alert) do; with a confirm, `useInboxActions`
sets `confirmsDelete` and `inboxRowActions` leaves the question to the action. Without one they run
at once, as before, for a screen that has asked already (the native message menu does);
`withoutConfirm(action)` is that form of any action.

## Topics, scheduled send, availability, broadcast, search, previews (migration 0002)

Migration 0002 is the chat extras. Its file name, `0002_genesis_chat_coaching.sql`, is historical:
it is released and applied in apps, so it keeps that name.

Everything here is in the core and `/react`, so web and native share it; `/web` draws it.

### Core client

```ts
// Topics: named sub-threads; messages join one through `topic`.
chat.topics(conversationId): Promise<ChatTopic[]>
chat.setTopic(conversationId, topic, { title?, position?, closed? }): Promise<void>   // owners and admins

// Scheduled send: a minute to a year ahead, posted as you by the runner.
chat.schedule({ conversationId, clientId, sendAt, body?, attachments?, replyToId?, topic?, mentions?, silent? }): Promise<string>
chat.scheduled(conversationId?): Promise<ScheduledMessage[]>   // waiting or failed, soonest first
chat.cancelScheduled(id): Promise<void>

// Availability: away message, until when, hours per weekday, time zone.
chat.availabilityFor(conversationId): Promise<ChatAvailability[]>
chat.myAvailability(): Promise<ChatAvailability | null>
chat.setAvailability({ awayMessage?, awayUntil?, timeZone?, hours? }): Promise<void>  // replaces all four

// Broadcast: one text message into each conversation you may post in; replies come back privately.
chat.broadcast(conversationIds, clientId, body, { silent? }): Promise<string[]>

// Search: text and transcripts, newest first; snippets mark matches with « ».
// A hit that is a reply in a thread has `threadRootId`: open that thread to show it.
chat.search(query, conversationId?, { limit? }): Promise<ChatSearchHit[]>

// Storage upload; with onProgress, bytes go to a signed upload URL through XMLHttpRequest
// (browsers, React Native) so progress is reported; elsewhere it reports once, at the end.
chat.upload(conversationId, userId, bytes, { name, contentType, onProgress?(sent, total), signal? }): Promise<string>

// Link previews the runner fetched (status ok only), by message id, through link_previews_for
// (one call per message, six at a time): only for messages you can read. The table is closed.
chat.linkPreviewsFor(messageIds): Promise<Record<string, ChatLinkPreview[]>>
```

`ChatMessage.moderation` is `"flagged" | "hidden" | null`: a hidden message reaches only its
sender and the conversation's observers. Pure helpers: `isWithinWorkingHours(hours, timeZone,
now)` (an end at or before the start runs past midnight), `isAway(a, now)`, `hoursSummary(hours)`
("Mon–Fri, 9–5"), `awaySummary(people, { now })` (a group: "Sam, Lee and 2 others are away"),
`awayLine(a, name, { now })` ("Mark replies Mon–Fri, 9–5 (Eastern)", "Away until
Monday: Back Monday", or null when they're around), `extractLinks(body)` (the database's `message_links` rule, which skips credential-looking queries),
`isHttpsUrl`, `snippetParts(snippet)`, `scheduleQuickPicks(now)`, `scheduleLabel`, `isSchedulable`,
`topicKey(title)`.

```ts
const line = awayLine(await chat.availabilityFor(id).then((a) => a[0]), "Mark");
```

### React hooks

```tsx
const { topics, setTopic } = useTopics(conversationId);          // live: set_topic's hint refreshes it
const thread = useConversation(conversationId, { topic: "week-1" }); // one topic; sends go into it
const { items, schedule, cancel } = useScheduled(conversationId);   // schedule(input, files?) uploads files first, as send does; cancel also removes a failed one
const { mine, setMine, members, others, forUser } = useAvailability(conversationId);
const { send, sending } = useBroadcast();                          // send(ids, body) -> message ids
const { hits, isSearching, query } = useSearch(text, { conversationId, debounceMs: 250 });
const previews = useLinkPreviews(messageIds);                      // Record<messageId, ChatLinkPreview[]>, in link order
```

`useConversation` also returns `signalRecordingVideo()` (throttled, like `signalRecording`), `loadUntil(seq)` (loads earlier pages until that message is here,
for a search result), `accessError` and `refetchAccess` (the role check failed: offer a retry, not
"can't post"). It catches up (messages after the newest one held) every time its live channel
joins, the first time included, and keeps `hasEarlier` in the cached page. Catch-up pages 200 at a
time until a short page; after 10 full pages it shows the newest page instead, with `hasEarlier`.
Only the whole timeline marks the conversation read: a topic or thread view doesn't (the read
place is one number per conversation, and a topic's newest message would pass unseen messages in
other topics).

`useChat()` adds `retryAll()` (call it from AppState or NetInfo on native; the web provider retries
on `online` and once after loading the saved outbox) and `clearOutbox()` (call it on sign-out).
`retryAll` goes through each conversation in order and stops at the first message that can't go on
its own: one waiting for a lost file, or one the server refused (`permanent`: 42501, 22xxx, 23xxx,
42xxx, P0001), which only a manual `retry` sends again. `clearOutbox` stops sends in flight at once:
uploads get an aborted `signal` (the `upload` prop's third argument), and nothing posts or is saved
afterwards, so a send can't go out under the next account. The outbox owns a file's `previewUrl`
once queued and lets go of it (`releasePreview`, default: revoke `blob:` URLs) when the message
lands or is discarded.

A pending message's files carry their upload progress: `PendingMessage.files[i].progress` (0 to 1),
reported by `client.upload`'s `onProgress` or by your `upload` prop calling `opts.onProgress(sent,
total)`. The web bubble draws it as a bar.

### Hosted video in the outbox

A file marked `hosted: true` goes to the hosted video provider instead of storage, through the
outbox, in its place in the order:

1. The outbox calls `hostedUpload(conversationId, file, { signal, onProgress, resume? })`, which
   mints the upload and resolves at once with `{ provider: "mux" | "cloudflare", providerId,
   status: "pending", url?, done? }`; `done` settles when the bytes are up.
2. The message is sent straight away with `{ kind: "video", provider, providerId, status:
   "pending" }`, so text written after it lands after it. The provider's webhook flips it ready.
3. The message stays in the outbox (hidden from the thread, which has the server's copy) until
   `done` settles, with the upload saved as `QueuedMessage.hosted[i]` (`provider`, `providerId`,
   `url`). After a relaunch the outbox calls `hostedUpload` again with `resume` set to that record,
   then sends the message again with the same clientId (posting nothing twice). A failed transfer
   marks it failed without holding later messages; Retry (or `retryAll`) resumes it the same way.

On the web, `ChatProvider videoUpload` gives the default `hostedUpload` (`hostedUploadFrom`: one PUT
of the whole file, with progress) and the composer's video recorder sends `hosted` files. Without
`videoUpload` (or `hostedUpload`), hosted files go to storage like any other.

**Native contract.** Pass your own `hostedUpload` to `ChatProvider` (it wins over `videoUpload`),
and send recordings through `useChat().outbox.send(input, [{ data: uri, name, contentType, hosted:
true, meta: { kind: "video", durationMs } }])` instead of uploading first:

```ts
hostedUpload={async (conversationId, file, { signal, onProgress, resume }) => {
  // Resuming (a relaunch, a retry): keep the providerId; the message may already carry it.
  const minted = resume?.url ? { url: resume.url, providerId: resume.providerId, provider: resume.provider }
                             : await videoUpload.create(conversationId);
  const done = putChunks(minted.url, file.data as string, { signal, onProgress, resume: Boolean(resume) });
  return { provider: minted.provider, providerId: minted.providerId, status: "pending", url: minted.url, done };
}}
```

Resolve as soon as the provider id exists; never wait for the bytes. On `resume`, carry the same
upload on (ask the server how much it has) and return the same `providerId`. Mint a new one only
when the old upload is gone: a message already posted keeps the old id, and its video stays
pending. Persist the file (`persistFile`) so a relaunch still has its bytes.

`ChatProvider` takes two more props:

```tsx
<ChatProvider
  client={chat}
  userId={user.id}
  // Mux direct uploads: your server makes the upload; the composer's recording goes through the
  // outbox as a hosted file, sent at once as { kind: "video", provider: "mux", providerId,
  // status: "pending" } while its bytes are PUT there. Without it, videos upload to storage.
  // Pairs with createVideoUploadHandler from /server, which mints the upload and its passthrough;
  // the client sends only the upload id (no attachment id).
  videoUpload={{
    create: (conversationId) =>
      fetch("/api/chat-video-upload", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ conversationId }),
      }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't start the upload")))),
  }}
  // Cards for your own attachment kinds (no forms dependency): a title, a subtitle, one action.
  attachmentKinds={{
    form: {
      title: (a) => String(a.ref.title ?? "Form"),
      subtitle: (a) => (a.ref.dueAt ? `Due ${a.ref.dueAt}` : null),
      action: (a) => ({ label: "Fill in", href: `/forms/${a.ref.formId}` }),
    },
  }}
>
```

A registered kind draws as `ChatAttachmentCard`; any other app kind goes to `ChatThread`'s
`attachment` slot (a generic card by default). For anything richer than a card, render the kind
yourself in that slot (on native the slot draws registered kinds too; see "Your own attachment
kinds on native"):

```tsx
<ChatThread slots={{ attachment: (props) =>
  props.attachment.kind === "check-in"
    ? <CheckInCard id={String(props.attachment.ref.checkInId)} mine={props.mine} />
    : <GenericAttachment {...props} />
}} />
```

### Web components

One message can't break a thread: each row renders inside `ChatErrorBoundary` ("This message
couldn't be shown"), an `attachment` slot that throws falls back to `GenericAttachment`, and an
`attachmentKinds` entry is used only for its own key (never `constructor` and the like) when its
`title` returns a string; a kind whose functions throw or return the wrong shapes gets the
generic card. A row that can't be drawn is reported through `reportError` from
`@marktiderman/genesis-core/errors` (source `chat:render`), unless you pass `ChatErrorBoundary`
an `onError`. On native, a card's action that fails and an `attachmentKinds` entry that throws are
reported the same way (`chat:attachment-action`, `chat:attachment-kind`): the native
observability block sends them to Sentry; without a reporter they go to the console in
development.

- **Topics**: `ChatThread` shows `ChatTopicBar` (All plus each topic, a lock on closed ones) when
  the conversation has topics (`showTopics` shows it before the first, for owners). Owners and
  admins get "New topic" and close or reopen. In a closed topic members see "This topic is closed".
- **Scheduled send**: the arrow beside Send offers tomorrow 9 AM, Monday 9 AM, or a date and time;
  "N scheduled messages" above the box opens `ChatScheduledList` with Cancel, or Remove for one that
  failed when due (`scheduling={false}` turns it off). `ChatScheduledList` also works on its own, for all conversations.
- **Availability**: `ChatAwayBanner` above the messages when the other person is away or outside
  their hours, or in a group everyone who is (two names, then "and N others"); `ChatAvailabilitySettings` for your own.
- **Broadcast**: `<ChatBroadcast resolveUser={…} kind="direct" />` picks conversations from the inbox
  and sends once, saying replies come back privately.
- **Search**: `<ChatSearch resolveUser onOpen={(hit) => …} conversationId? />`; the thread header has
  it for one conversation and jumps to the message (loading earlier pages); `ChatPanel` has it
  across all (`search={false}` hides it) and opens the conversation at the message
  (`ChatThread jumpTo={{ messageId, seq, threadRootId }}`). A hit that is a reply in a thread
  calls `onOpenThread(root, { jumpTo: { messageId, seq } })` (pass `jumpTo` to the thread's own
  `ChatThread`) and scrolls the timeline to the thread's first message.
- **Link previews**: `ChatLinkPreview` under a message with a link: plain text only, no referrer,
  and **no image by default**. An og:image lives on the linked site, so loading it in readers'
  browsers tells that site (which the sender may control) each reader's IP and when they read it.
  `ChatThread linkPreviewImages`: `"off"` (default), `"proxy"` (loads `linkPreviewProxyUrl(url)`,
  your own image proxy; no image without it), or `"direct"` (from the linked site, https only, if
  you accept that). `ChatLinkPreview` takes the same as `images` and `proxyUrl`.
- **Moderation**: the sender sees "Hidden by moderation. Only you can see it."; observers see a
  "Hidden by moderation" or "Flagged" badge.
- **Emoji**: `ChatEmojiPicker` (frimousse) behind "+" in the reaction bar and the composer's smiley,
  offered only when you pass `emojibaseUrl` (`ChatThread`, `ChatComposer`): host the
  `emojibase-data` package's `en/data.json` and `en/messages.json` there (frimousse fetches
  `${emojibaseUrl}/en/data.json`). Without it nothing is fetched and only the quick reactions show;
  frimousse's own default, jsDelivr's unpinned `emojibase-data@latest`, is never used. If you point
  it at a CDN instead, add that host to your CSP's `connect-src`.
- **Video**: the composer's camera button opens `ChatVideoRecorder` (preview, a limit by role,
  retake, send). `ChatVideoPlayer` streams Mux (`https://stream.mux.com/<playbackId>.m3u8`) with
  native HLS where the browser has it and `hls.js` (an optional peer, imported only then)
  elsewhere, with Mux's thumbnail as the poster and "Processing…" while pending.

## Server: the runner

`@marktiderman/genesis-chat/server` works the outbox with a service-role client. It runs in Node,
edge functions and Deno (fetch and Web Crypto only).

```ts
import { createClient } from "@supabase/supabase-js";
import { createChatRunner, chatRunnerHandler, createExpoDeliver, deepgramTranscriber, muxVideo } from "@marktiderman/genesis-chat/server";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const video = muxVideo({
  tokenId: process.env.MUX_TOKEN_ID!, tokenSecret: process.env.MUX_TOKEN_SECRET!, webhookSecret: process.env.MUX_WEBHOOK_SECRET!,
});
const runner = createChatRunner({
  supabase,
  // Or through genesis-notifications: notificationsDeliver({ notify, client: supabase, registry: notifications })
  deliver: createExpoDeliver({ tokensFor: myPushTokens, accessToken: process.env.EXPO_ACCESS_TOKEN }),
  transcriber: deepgramTranscriber({ apiKey: process.env.DEEPGRAM_API_KEY! }),
  video,
  resolveName: async (userId) => (await myProfile(userId))?.name,
});
export const POST = chatRunnerHandler({ runner, secret: process.env.CHAT_RUNNER_SECRET! });
```

Each `run()` claims up to 50 due effects (`batch.limit`), works up to 4 of a kind at once
(`batch.concurrency`), settles each (`complete_effect`; an error backs off 30 s × 2^attempts) and
answers `{ claimed, done, failed }`, plus `scheduled` (`{ due, posted, skipped, failed }`) unless
`scheduled: false`, and `purged` and `errors` when there are any. It
claims `push`, `transcribe`, `storage.remove` and `video.remove`, plus `moderate` with a `moderator`
and `unfurl` with an `unfurler` (or the `kinds` you pass); after the 8th attempt an effect is left
alone. Each run also posts due scheduled messages (`due_scheduled`, then `post_scheduled` each, as
their sender, with every check `send_message` makes; a refusal is recorded on the row at once, a
passing error such as a deadlock is tried again on the next run, up to five times; `scheduled:
false` turns it off) and, with
`retention: true`, removes messages past their kind's retention (up to 10 `purge_expired` calls a run,
each removing up to `retentionBatch`, default 1 000; never in a conversation on legal hold). A failed
`due_scheduled` or `purge_expired` is reported in `errors`, never thrown; a scheduled message whose
`post_scheduled` throws counts in `scheduled.failed` and is logged, not added to `errors`.

- **push**: one `deliver(notification)` per message, with every recipient and their badge. The
  title is the conversation's, or the sender's name (`resolveName`) in a direct conversation; in a
  group the body is `Name: preview`. `idempotencyKey` is `push:<message id>`, so a sender that
  dedupes never pushes a message twice; `data` always carries `messageId` and `seq` (native derives
  a reply's client id from them). There is no `collapseKey` unless you pass `collapse: true`: on iOS
  the collapse id becomes the notification's identifier, so replies from two notifications of one
  conversation would collide. Throw from `deliver` to retry. `createExpoDeliver` sends
  through Expo in requests of 100 (`threadId`, `collapseId`, `badge`, channel `messages`, category
  `messages`, the one `/native` registers Reply and Mark read under) and returns the tickets: forget `deadTokens(tickets)`. It throws only when
  nothing was sent. Note that `collapseId` replaces a conversation's earlier notification on iOS.
- **transcribe**: a 10 minute signed URL to the transcriber, then `transcript_status: ready`. With no
  transcriber the status is `off`; on the last attempt a failure sets `failed`. Hosted videos get
  their transcript from Mux's captions instead. `openAiTranscriber` (gpt-4o-mini-transcribe, files
  up to 25 MB) is the other choice.
- **storage.remove** and **video.remove**: delete the file or the hosted asset; already gone is done.

### Run it every minute (Vercel cron)

`vercel.json`: `{ "crons": [{ "path": "/api/chat-runner", "schedule": "* * * * *" }] }`, and set
`CHAT_RUNNER_SECRET` to the value of Vercel's `CRON_SECRET` (Vercel sends it as
`Authorization: Bearer <CRON_SECRET>` on a GET; the handler takes GET and POST). Minute crons need
a paid Vercel plan; on Hobby, use the webhook below or a Supabase `pg_cron` + `pg_net` call.

### Or on every effect (Supabase database webhook)

Database → Webhooks → new hook on `genesis_chat.effects`, Insert, HTTP POST to your route, header
`Authorization: Bearer <CHAT_RUNNER_SECRET>`. Pushes are queued 2 seconds ahead (a burst
collapses) and retries are backed off, so keep a schedule too (every minute or five) to pick
those up.

### Env

| Variable | For |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | the service-role client |
| `CHAT_RUNNER_SECRET` | the handler's bearer, at least 32 characters |
| `EXPO_ACCESS_TOKEN` | `createExpoDeliver`, when the Expo project has enhanced push security |
| `DEEPGRAM_API_KEY` | `deepgramTranscriber` (nova-3, language detected; `Authorization: Token`) |
| `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET` | `muxVideo` uploads and removal |
| `MUX_WEBHOOK_SECRET` | the Mux webhook's signing secret |
| `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_KEY` | only for `playbackPolicy: "signed"` (`signing` option) |
| `OPENAI_API_KEY` | `openAiModerator` (omni-moderation-latest) |
| `ANTHROPIC_API_KEY` | `createChatAssistant` on the fetch path (or pass an `@anthropic-ai/sdk` client) |

### Mux

The client asks your server for an upload (`createVideoUploadHandler`, below), puts the file to its
`url`, and sends the message with an attachment `{ kind: "video", provider: "mux", provider_id:
uploadId, status: "pending" }`. Point a Mux webhook (Settings → Webhooks) at a route that calls
`video.handleWebhook(request, { supabase })`. It checks `mux-signature` (HMAC-SHA256, 5 minutes'
tolerance) and finds the attachment only by that upload id (unique per attachment). It applies an
asset event only when the upload's passthrough, which the upload handler sets, names the
attachment's conversation (and its sender, when `authorize` named the uploader); anything else
answers 409 and changes nothing. On `video.asset.ready` it sets the attachment ready with its asset id,
playback id and duration; on `video.asset.errored` failed; on the English auto-generated caption
track's `video.asset.track.ready` it stores the caption text as the transcript. An event for an
attachment not there yet answers 404, so Mux retries it. Playback is public by default
(`https://stream.mux.com/<playback id>.m3u8`); with `playbackPolicy: "signed"` and `signing`,
`video.playbackUrl(id)` (or `muxPlaybackUrl`) returns a URL with an RS256 token.

### Push through genesis-notifications

```ts
import { defineNotifications, MESSAGE_ACTIONS } from "@marktiderman/genesis-notifications";
import { notify } from "@marktiderman/genesis-notifications/server";
import { CHAT_NOTIFICATION_CATEGORIES, CHAT_NOTIFICATION_TYPES, notificationsDeliver } from "@marktiderman/genesis-chat/server";

export const notifications = defineNotifications({
  categories: { ...CHAT_NOTIFICATION_CATEGORIES },
  actions: { messages: MESSAGE_ACTIONS },
  types: { "chat.message": { ...CHAT_NOTIFICATION_TYPES["chat.message"], actions: "messages" } },
});
const deliver = notificationsDeliver({ notify, client: supabase, registry: notifications });
```

One `notify()` per message: type `chat.message` (category `messages`, in the feed and pushed),
every recipient with their own badge, `idempotencyKey: push:<message id>`, `threadKey` the
conversation, `data` `{ url, conversationId, messageId, seq, title, body, senderId }`, and
`collapseKey` only when the runner's `collapse` is on. Preferences, quiet hours and devices are
genesis-notifications'.

### Moderation

`set_kind_options('cohort', p_moderate => true)` (a migration of yours) queues a `moderate` effect
for each new or edited text message in that kind, and holds the message's push until the verdict:
clean or flagged sends it, hidden never does (nor counts the message in a badge or shows it in the
inbox). So a runner without a moderator sends no pushes for that kind. Give the runner
`moderator: openAiModerator({ apiKey: process.env.OPENAI_API_KEY! })`: it sends the text and every
photo (signed 10 minute URLs; the text with the first, the others one request each) to
`omni-moderation-latest`. A category score at or over `hide` (default 0.9) hides the message from
members and files a report for observers; at or over `flag` (default 0.5), or flagged by OpenAI,
files the report only. `sexual/minors` hides at 0.5; `self-harm/intent` and
`self-harm/instructions` flag at 0.3 so a coach sees them. Change them with `thresholds` and
`categories`. The report names the categories and scores, never the text. A verdict never lowers
one already given (a retry can't un-hide a message), the same verdict on the same text files one
report, and a moderator still failing on the last of 8 attempts files `flagged` with the reason
"moderation unavailable", so observers see it and the push goes.

### Link previews

`unfurler: createLinkUnfurler()` works `unfurl` effects (a message's first three https links,
leaving out any whose query carries a credential such as `token=`, `sig=`, `code=` or
`X-Amz-Signature=`) and stores `ok`, `failed` or `blocked` with `save_link_preview`. Clients read
previews with `genesis_chat.link_previews_for(message_id)`, which returns them only for a message
the caller can read; the table itself is not readable, since its URLs come from private messages.
It fetches https on port 443 only, follows at most 3 redirects and checks each one, refuses private,
loopback, link-local, carrier-grade NAT and cloud metadata addresses and the IPv6 forms that carry
them (and `localhost`, `*.local`, `*.internal`, single-label names), holds og:image to the same
rules (else drops it), reads HTML only, up to 512 KiB, in 5 seconds (the DNS lookup included), and
runs nothing. It resolves the host first through `node:dns` or `Deno.resolveDns`; where neither
exists (some edge runtimes) it refuses every named host and logs once, unless you pass `resolve`,
or `allowUnresolved: true` behind an egress firewall. fetch resolves the name again; on Node, close
that rebinding gap with `dispatcher: new Agent({ connect: { lookup: guardedLookup } })` (`Agent`
from `undici`), which checks the address each connection actually uses. Elsewhere, firewall private
ranges from the runner.

### Video uploads

```ts
import { createVideoUploadHandler } from "@marktiderman/genesis-chat/server";
const handler = createVideoUploadHandler({
  video, // muxVideo(...) from above
  // Confirm the session's user may post there (e.g. a select on genesis_chat.members as that
  // user) and name them, so the upload is bound to its uploader.
  authorize: async (request, { conversationId }) => {
    const user = await userFrom(request);
    return user && (await mayPost(user, conversationId)) ? { userId: user.id } : false;
  },
  corsOrigin: ["https://app.example.com"], // required; native apps send no origin and get the first
  rateLimit: async (_request, { userId }) => underUploadCap(userId), // optional: 429 when false
});
export const POST = handler;
export const OPTIONS = handler; // CORS preflight for a web client on another origin
```

The composer POSTs `{ conversationId }` and gets `{ url, providerId, provider: "mux" }`; it PUTs
the file to `url` and sends the attachment with `provider_id: providerId`. The client chooses
nothing the webhook trusts: the server sets the upload's passthrough to the conversation and
uploader. A refusal answers 403; over the cap, 429.

### A fake video provider for development

`fakeVideoProvider` stands in for Mux locally, so the hosted path (pending, upload, ready) runs
without an account. It throws when `NODE_ENV` is `production` unless you pass `force: true`.

```ts
import { createVideoUploadHandler, fakeVideoProvider } from "@marktiderman/genesis-chat/server";
const video = fakeVideoProvider({
  supabase: serviceRoleClient,                          // writes the bucket, calls update_attachment
  uploadUrl: "http://localhost:3000/api/dev/fake-video", // where you mount video.handler
});
export const mint = createVideoUploadHandler({ video, authorize, corsOrigin: "http://localhost:3000" });
export const PUT = video.handler;      // takes the bytes, stores them, marks the attachment ready
export const OPTIONS = video.handler;
// Or by hand, as Mux's video.asset.ready webhook would:
await video.markReady(providerId, { durationMs: 4200, posterPath });
```

`createUpload` returns `uploadUrl?id=fake_<uuid>`. `handler` stores the PUT body in the genesis-chat
bucket under the upload's conversation and uploader, then calls `markReady`, waiting up to
`readyWaitMs` (10 s) for the message carrying the upload; past that it answers 202 and you can call
`markReady` later. `markReady` calls `genesis_chat.update_attachment` with status ready, playback id
`fake-<upload id>`, a fake HLS URL (`https://fake-video.invalid/...`) and the duration and poster
you give. `video.playbackUrl(playbackId)` signs a link to the stored file.

### AI recaps and reply drafts

```ts
import { createChatAssistant } from "@marktiderman/genesis-chat/server";
const assistant = createChatAssistant({ apiKey: process.env.ANTHROPIC_API_KEY!, context: "a support ticket" }); // or { anthropic: new Anthropic() }
const { text, model, labelled } = await assistant.recap({ messages, since: lastReadAt, me: userId, resolveName });
const draft = await assistant.draftReply({ messages, me: userId, voice: "warm, brief, first names", resolveName });
```

The prompts speak of "a conversation" and draft for the person labelled You, in their voice. `context`
(optional, a noun phrase such as "a coaching conversation" or "a support ticket") tells the model what
kind of conversation it is.

Default model `claude-sonnet-5-5`, low effort, with `fallbacks: "default"` (a declined request is
re-run on Anthropic's recommended model; `fallbacks: false` turns it off). Nothing is sent: show the
text as written by AI (`labelled: true`) and let the person edit and send it. Internal notes and
hidden messages are left out unless you pass `observer: true` for a staff reader: take it from
`genesis_chat.i_observe(conversation)` asked as that reader, never from the request. The transcript
goes in as data, with `<` and `>` in bodies and names replaced so nothing can close its tags, and
the prompt tells the model to ignore instructions inside it. Call it from your server only, for a
user you have checked may read the conversation. `fallbacks` is a Claude API feature: Bedrock,
Vertex AI and Foundry clients reject it, so pass `fallbacks: false` with those.

### Retention once a day

Run a second runner daily with retention on (and scheduled posting off, since the minute runner
does it). `vercel.json`: `{ "crons": [{ "path": "/api/chat-runner", "schedule": "* * * * *" },
{ "path": "/api/chat-retention", "schedule": "30 3 * * *" }] }`, and:

```ts
// app/api/chat-retention/route.ts
const retention = createChatRunner({ supabase, deliver, kinds: [], scheduled: false, retention: true });
export const GET = chatRunnerHandler({ runner: retention, secret: process.env.CHAT_RUNNER_SECRET! });
```

Set a kind's retention with `set_kind_options('support', p_retention => interval '365 days')`, and
hold a conversation with `set_legal_hold(id, true)` (service role).
