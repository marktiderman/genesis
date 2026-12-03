/**
 * Messages: an inbox of conversations (InboxPage) with unread, muted and pinned marks, avatars and
 * swipe actions that change the rows; chat's bubbles (MessageBubble, ChatTypingBubble) drawing a
 * sample group conversation from memory, with no ChatProvider and no network; and chat's Messages
 * look (the inbox, the bubbles' long press and + list, the details) on genesis-chat's in-memory
 * client, also with no network.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryChatClient, type ChatMessage } from "@marktiderman/genesis-chat";
import { ChatProvider } from "@marktiderman/genesis-chat/react";
import {
  buildThreadRows,
  ChatBubbleShape,
  ChatDetailsHero,
  ChatDetailsScreen,
  ChatGlassCircle,
  ChatInboxScreen,
  ChatMessageMenu,
  ChatNativeProvider,
  ChatPlusList,
  ChatSymbol,
  ChatTypingBubble,
  chatNativeCopy,
  MessageBubble,
  receiptText,
  useChatColors,
  type ChatDetailsContext,
  type ChatPerson,
  type ChatPlusItem,
  type ChatRect,
  type MessageActionId,
} from "@marktiderman/genesis-chat/native";
import { NativeText, NativeUserAvatar, useThemeRoles } from "@marktiderman/genesis-ui-native";
import { InboxPage, ScreenContainer, type InboxItem, type InboxSwipeAction } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";
import { SAMPLE_MESSAGES } from "../sample-data";

// --- Inbox --------------------------------------------------------------------------------------

const PREVIEWS = [
  "Can you take a look at the launch checklist before Friday?",
  "Pushed the fix for the login loop. Tests are green.",
  "Lunch on Thursday? There's a new place near the office.",
  "The numbers for Q4 are in the shared folder.",
  "Thanks! That's exactly what I needed.",
  "Reminder: design review moves to 3 PM tomorrow.",
  "I left a few comments on the onboarding draft.",
  "Can we push the sync to next week?",
  "Here's the recording from this morning's call.",
  "Sounds good, ship it.",
  "Do you have the updated contract from Acme?",
  "Happy Friday, everyone!",
];

/** Minutes ago for each thread: today, yesterday, this week and older, so every time format shows. */
const AGO_MINUTES = [
  2,
  18,
  55,
  3 * 60,
  9 * 60,
  26 * 60,
  30 * 60,
  3 * 24 * 60,
  4 * 24 * 60,
  6 * 24 * 60,
  12 * 24 * 60,
  40 * 24 * 60,
];

interface Thread {
  id: string;
  from: string;
  preview: string;
  at: Date;
  unread: number;
  pinned: boolean;
  muted: boolean;
}

function sampleThreads(): Thread[] {
  const now = Date.now();
  return SAMPLE_MESSAGES.slice(0, 12).map((m, i) => ({
    id: m.id,
    from: m.from,
    preview: PREVIEWS[i]!,
    at: new Date(now - AGO_MINUTES[i]! * 60_000),
    unread: i === 0 ? 3 : i === 1 || i === 4 || i === 7 ? 1 : 0,
    pinned: i === 2,
    muted: i === 5,
  }));
}

function Inbox() {
  const header = useMemo(() => ({ headerTitle: "Inbox", large: false }), []);
  const [threads, setThreads] = useState<Thread[]>(sampleThreads);
  const [last, setLast] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const change = useCallback(
    (id: string, update: (t: Thread) => Thread | null, said: string) => {
      setThreads((all) =>
        all.flatMap((t) => (t.id === id ? (update(t) ?? []) : [t])),
      );
      setLast(said);
    },
    [],
  );

  const items: InboxItem[] = useMemo(
    () =>
      threads.map((t) => {
        const actions: InboxSwipeAction[] = [
          t.unread
            ? {
                id: "read",
                label: "Read",
                icon: "mail-open",
                accent: "blue",
                swipe: { side: "leading", full: true },
                onPress: () =>
                  change(t.id, (x) => ({ ...x, unread: 0 }), `Read ${t.from}`),
              }
            : {
                id: "unread",
                label: "Unread",
                icon: "message-unread",
                accent: "blue",
                swipe: { side: "leading", full: true },
                onPress: () =>
                  change(
                    t.id,
                    (x) => ({ ...x, unread: 1 }),
                    `Marked ${t.from} unread`,
                  ),
              },
          {
            id: "pin",
            label: t.pinned ? "Unpin" : "Pin",
            icon: t.pinned ? "pin-off" : "pin",
            accent: "orange",
            swipe: { side: "leading" },
            onPress: () =>
              change(
                t.id,
                (x) => ({ ...x, pinned: !x.pinned }),
                `${t.pinned ? "Unpinned" : "Pinned"} ${t.from}`,
              ),
          },
          {
            id: "mute",
            label: t.muted ? "Show Alerts" : "Hide Alerts",
            icon: t.muted ? "bell" : "bell-off",
            accent: "purple",
            swipe: { side: "trailing" },
            onPress: () =>
              change(
                t.id,
                (x) => ({ ...x, muted: !x.muted }),
                `${t.muted ? "Unmuted" : "Muted"} ${t.from}`,
              ),
          },
          {
            id: "archive",
            label: "Archive",
            icon: "archive",
            tone: "neutral",
            confirms: true,
            swipe: { side: "trailing", full: true },
            onPress: () => change(t.id, () => null, `Archived ${t.from}`),
          },
        ];
        return {
          id: t.id,
          title: t.from,
          preview: t.preview,
          timestamp: t.at,
          unread: t.unread > 0,
          unreadCount: t.unread > 1 ? t.unread : undefined,
          pinned: t.pinned,
          muted: t.muted,
          avatar: <NativeUserAvatar name={t.from} />,
          onPress: () =>
            change(t.id, (x) => ({ ...x, unread: 0 }), `Opened ${t.from}`),
          swipeActions: actions,
          testID: `workbench-inbox-row-${t.id}`,
        };
      }),
    [threads, change],
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      setThreads(sampleThreads());
      setLast("Refreshed");
      setRefreshing(false);
    }, 800);
  }, []);

  return (
    // tabBar hidden, as the Messages app's inbox drill-in is.
    <ScreenContainer header={header} tabBar="hidden" testID="workbench-inbox">
      <InboxPage
        items={items}
        refreshing={refreshing}
        onRefresh={refresh}
        header={<WorkbenchTry last={last} lastTestID="workbench-inbox-last" reserve />}
        emptyTitle="Inbox zero"
        emptyBody="Everything's archived. Pull to bring the samples back."
        emptyActionLabel="Restore samples"
        onEmptyAction={() => setThreads(sampleThreads())}
        testID="workbench-inbox-page"
      />
    </ScreenContainer>
  );
}

// --- Bubbles ------------------------------------------------------------------------------------

const ME = "u-me";
const PEOPLE: Record<string, ChatPerson> = {
  [ME]: { name: "You" },
  "u-ada": { name: "Ada Lovelace" },
  "u-alan": { name: "Alan Turing" },
};
const getPerson = (id: string) => PEOPLE[id];

const SCRIPT: {
  from: string;
  body: string;
  minutesAgo: number;
  reactions?: { emoji: string; userId: string }[];
}[] = [
  {
    from: "u-ada",
    body: "Morning! Did the new build go out?",
    minutesAgo: 26 * 60,
  },
  { from: ME, body: "It did, last night around 11.", minutesAgo: 26 * 60 - 3 },
  {
    from: "u-alan",
    body: "Crash rate is down to 0.2% since then 🎉",
    minutesAgo: 26 * 60 - 5,
    reactions: [
      { emoji: "🎉", userId: "u-ada" },
      { emoji: "🎉", userId: ME },
    ],
  },
  { from: "u-ada", body: "Nice work, both of you.", minutesAgo: 42 },
  {
    from: "u-ada",
    body: "Can we look at the onboarding copy today?",
    minutesAgo: 41,
  },
  {
    from: "u-ada",
    body: "The second screen still says “Workspace” where it should say “Team”.",
    minutesAgo: 41,
  },
  { from: ME, body: "Yes, I'll fix it this afternoon.", minutesAgo: 30 },
  {
    from: ME,
    body: "Want to pair on it at 2?",
    minutesAgo: 29,
    reactions: [{ emoji: "👍", userId: "u-alan" }],
  },
  {
    from: "u-alan",
    body: "Works for me. I'll bring the latest designs.",
    minutesAgo: 12,
  },
  { from: ME, body: "Perfect, see you then.", minutesAgo: 4 },
];

function sampleMessage(
  i: number,
  line: (typeof SCRIPT)[number],
  now: number,
): ChatMessage {
  return {
    id: `m${i + 1}`,
    conversationId: "c-sample",
    seq: i + 1,
    clientId: `client-${i + 1}`,
    senderId: line.from,
    senderRole: "member",
    kind: "text",
    body: line.body,
    mentions: [],
    replyToId: null,
    threadRootId: null,
    threadCount: 0,
    threadLastAt: null,
    topic: null,
    visibility: "everyone",
    silent: false,
    meta: {},
    createdAt: new Date(now - line.minutesAgo * 60_000).toISOString(),
    editedAt: null,
    deletedAt: null,
    attachments: [],
    reactions: line.reactions ?? [],
  };
}

const NO_URLS: Record<string, string> = {};

/** The status line after a tapback, in Messages' words: "Reacted 🎉 to “…”", "Removed 🎉 from “…”". */
function reactedLine(message: ChatMessage, emoji: string, on: boolean): string {
  return on ? `Reacted ${emoji} to “${message.body}”` : `Removed ${emoji} from “${message.body}”`;
}

function Bubbles() {
  const header = useMemo(
    () => ({ headerTitle: "Message bubbles", large: false }),
    [],
  );
  const colors = useThemeRoles();
  const backdrop = String(colors.groupedBackground);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const now = Date.now();
    return SCRIPT.map((line, i) => sampleMessage(i, line, now));
  });
  const [last, setLast] = useState("");

  const rows = useMemo(
    () =>
      buildThreadRows(
        messages.map((message) => ({ type: "message" as const, message })),
        { me: ME, group: true },
      ),
    [messages],
  );
  const lastMine = useMemo(
    () => [...messages].reverse().find((m) => m.senderId === ME),
    [messages],
  );
  // Read a minute after it was sent, in the thread's own receipt words and time format.
  const receipt = useMemo(
    () =>
      lastMine
        ? receiptText(
            {
              state: "read",
              at: new Date(Date.parse(lastMine.createdAt) + 60_000).toISOString(),
            },
            chatNativeCopy,
          )
        : null,
    [lastMine],
  );

  const onToggleReaction = useCallback(
    (message: ChatMessage, emoji: string, on: boolean) => {
      setMessages((all) =>
        all.map((m) =>
          m.id !== message.id
            ? m
            : {
                ...m,
                reactions: on
                  ? [...m.reactions, { emoji, userId: ME }]
                  : m.reactions.filter(
                      (r) => !(r.emoji === emoji && r.userId === ME),
                    ),
              },
        ),
      );
      setLast(reactedLine(message, emoji, on));
    },
    [],
  );
  const onReply = useCallback(
    (message: ChatMessage) => setLast(`Replying to “${message.body}”`),
    [],
  );
  const onLongPress = useCallback(
    (message: ChatMessage) => setLast(`Long pressed “${message.body}”`),
    [],
  );

  return (
    // tabBar hidden, as a Messages conversation is. The thread's grouped background is set on the
    // content: ScreenContainer's own background class wins over `style`, and received bubbles are
    // the surface color, which only shows against the grouped background.
    <ScreenContainer
      header={header}
      scroll
      tabBar="hidden"
      testID="workbench-bubbles"
    >
      <View style={{ flexGrow: 1, backgroundColor: backdrop }}>
        <ChatNativeProvider getPerson={getPerson}>
          <WorkbenchTry last={last} lastTestID="workbench-bubbles-last" reserve />
          <View style={{ paddingHorizontal: 8, paddingBottom: 24 }}>
            {rows.map((row) => {
              if (row.type === "day") {
                return (
                  <NativeText
                    key={row.key}
                    preset="caption"
                    className="py-3 text-center font-semibold text-muted-foreground"
                  >
                    {row.label}
                  </NativeText>
                );
              }
              if (row.type !== "message") return null;
              const id =
                row.item.type === "message" ? row.item.message.id : row.key;
              return (
                <MessageBubble
                  key={row.key}
                  row={row}
                  me={ME}
                  urls={NO_URLS}
                  group
                  reducedMotion={false}
                  receipt={id === lastMine?.id ? receipt : null}
                  onToggleReaction={onToggleReaction}
                  onReply={onReply}
                  onLongPress={onLongPress}
                  backdrop={backdrop}
                  testID={`workbench-bubbles-message-${id}`}
                />
              );
            })}
            <View style={{ paddingTop: 8 }}>
              <ChatTypingBubble
                label="Ada Lovelace is typing…"
                userId="u-ada"
                group
                reducedMotion={false}
                testID="workbench-bubbles-typing"
              />
            </View>
          </View>
        </ChatNativeProvider>
      </View>
    </ScreenContainer>
  );
}

export const messagesInbox: WorkbenchScreen = {
  id: "inbox",
  title: "Inbox",
  summary: "Swipe a conversation either way; pull down to bring back what you archived.",
  section: "Messages",
  package: "genesis-ui-native",
  covers: ["InboxPage", "NativeUserAvatar"],
  screen: Inbox,
};

export const messagesBubbles: WorkbenchScreen = {
  id: "bubbles",
  title: "Message bubbles",
  summary: "Tap a reaction to add or remove yours; swipe a bubble right to reply.",
  section: "Messages",
  package: "genesis-chat",
  covers: ["MessageBubble", "ChatTypingBubble", "ChatNativeProvider"],
  screen: Bubbles,
};

// --- The Messages look, on the in-memory client -------------------------------------------------

const ADA = "u-ada";
const ALAN = "u-alan";
const GRACE = "u-grace";
const LOOK_PEOPLE: Record<string, ChatPerson> = { [ME]: { name: "Sam Sample" }, [ADA]: { name: "Ada Lovelace" }, [ALAN]: { name: "Alan Turing" }, [GRACE]: { name: "Grace Hopper" } };
const lookPerson = (id: string) => LOOK_PEOPLE[id];
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/** Four conversations: an unread direct one, a pinned group, a muted one and the conversation with yourself. */
const SAMPLE_CHAT = createMemoryChatClient({
  me: ME,
  conversations: [
    {
      id: "c-ada",
      kind: "direct",
      members: [{ userId: ME, lastReadSeq: 1 }, { userId: ADA }],
      messages: [
        { senderId: ME, body: "Did the new build go out?", createdAt: minutesAgo(90) },
        { senderId: ADA, body: "It did, last night around 11.", createdAt: minutesAgo(80), reactions: [{ emoji: "❤️", userId: ME }] },
        { senderId: ADA, body: "Crash rate is down since then.", createdAt: minutesAgo(5) },
      ],
    },
    {
      id: "c-team",
      kind: "group",
      title: "Launch team",
      pinned: true,
      members: [{ userId: ME, role: "owner" }, { userId: ADA }, { userId: ALAN, role: "admin" }, { userId: GRACE }],
      messages: [
        { senderId: ALAN, body: "Checklist is in the shared folder.", createdAt: minutesAgo(300) },
        { senderId: ME, body: "Thanks, I'll go through it today.", createdAt: minutesAgo(240) },
      ],
    },
    {
      id: "c-alan",
      kind: "direct",
      muted: true,
      members: [{ userId: ME }, { userId: ALAN }],
      messages: [{ senderId: ALAN, body: "Lunch on Thursday?", createdAt: minutesAgo(26 * 60) }],
    },
    {
      id: "c-self",
      kind: "direct",
      title: "Notes",
      members: [{ userId: ME }],
      messages: [{ senderId: ME, body: "Remember to book the room.", createdAt: minutesAgo(3 * 24 * 60) }],
    },
  ],
});

/** genesis-chat's providers over the in-memory client: the screens below read it as they would a server. */
function SampleChat({ children }: { children: ReactNode }) {
  const [queries] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const loadPeople = useCallback(async (ids: string[]) => Object.fromEntries(ids.flatMap((id) => (LOOK_PEOPLE[id] ? [[id, LOOK_PEOPLE[id]!]] : []))), []);
  return (
    <QueryClientProvider client={queries}>
      <ChatProvider client={SAMPLE_CHAT} userId={ME} loadPeople={loadPeople}>
        <ChatNativeProvider getPerson={lookPerson}>{children}</ChatNativeProvider>
      </ChatProvider>
    </QueryClientProvider>
  );
}

function ChatInbox() {
  const header = useMemo(() => ({ headerTitle: "Messages inbox", large: false }), []);
  const [last, setLast] = useState("");
  const pageProps = useMemo(
    () => ({
      header: (
        <WorkbenchTry last={last} lastTestID="workbench-chat-inbox-last" reserve />
      ),
    }),
    [last],
  );
  return (
    <ScreenContainer header={header} testID="workbench-chat-inbox">
      <SampleChat>
        <ChatInboxScreen
          nativeHeader={false}
          onOpen={(id) => setLast(`Opened ${id}`)}
          onStart={() => setLast("New message")}
          onSearchMessages={(q) => setLast(`Searched messages for “${q}”`)}
          pageProps={pageProps}
          testID="workbench-chat-inbox-list"
        />
      </SampleChat>
    </ScreenContainer>
  );
}

const LOOK_LINES: { id: string; mine: boolean; body: string; position: "single" | "first" | "middle" | "last" }[] = [
  { id: "l1", mine: false, body: "Morning! Did the new build go out?", position: "single" },
  { id: "l2", mine: true, body: "It did, last night around 11.", position: "first" },
  { id: "l3", mine: true, body: "Crash rate is down since then.", position: "last" },
  { id: "l4", mine: false, body: "Long press a bubble for the tapbacks and the menu.", position: "single" },
];

function lookMessage(line: (typeof LOOK_LINES)[number], i: number, mine: readonly string[]): ChatMessage {
  const message = sampleMessage(i, { from: line.mine ? ME : ADA, body: line.body, minutesAgo: 10 - i }, Date.now());
  return { ...message, id: line.id, reactions: mine.map((emoji) => ({ emoji, userId: ME })) };
}

/** How far a tapback rises above the bubble's corner, as MessageBubble draws it. */
const LOOK_TAPBACK_RISE = 22;

function LookBubble({ line, reactions, onLongPress }: { line: (typeof LOOK_LINES)[number]; reactions: readonly string[]; onLongPress: (message: ChatMessage, rect: ChatRect) => void }) {
  const c = useChatColors();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  const message = useMemo(() => lookMessage(line, LOOK_LINES.indexOf(line), reactions), [line, reactions]);
  const top = line.position === "middle" || line.position === "last" ? 2 : 10;
  return (
    <View style={{ alignItems: line.mine ? "flex-end" : "flex-start", marginTop: reactions.length ? Math.max(top, LOOK_TAPBACK_RISE + 4) : top, paddingHorizontal: 16 }}>
      <View ref={ref} collapsable={false} style={{ maxWidth: "75%" }}>
        <Pressable
          testID={`workbench-messages-look-bubble-${line.id}`}
          accessibilityRole="button"
          accessibilityLabel={line.body}
          delayLongPress={300}
          onLongPress={() => ref.current?.measureInWindow((x, y, width, height) => onLongPress(message, { x, y, width, height }))}
        >
          <ChatBubbleShape mine={line.mine} position={line.position} maxWidth="100%">
            <NativeText style={{ fontSize: 17, lineHeight: 22, color: line.mine ? c.roles.onSent : c.roles.onReceived }}>{line.body}</NativeText>
          </ChatBubbleShape>
        </Pressable>
        {reactions.length ? (
          // Your tapbacks on the bubble's top corner, away from the sender's side, as Messages puts them.
          <View
            pointerEvents="none"
            testID={`workbench-messages-look-bubble-${line.id}-reactions`}
            style={{ position: "absolute", top: -LOOK_TAPBACK_RISE, ...(line.mine ? { start: -12 } : { end: -12 }), flexDirection: "row", gap: 2 }}
          >
            {reactions.map((emoji) => (
              <View
                key={emoji}
                accessibilityLabel={`${emoji}, 1 reaction, including you`}
                style={{ minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: c.roles.sent, borderWidth: 2, borderColor: c.roles.pageSolid }}
              >
                <NativeText style={{ fontSize: 15 }}>{emoji}</NativeText>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const NO_REACTIONS: readonly string[] = [];

function MessagesLook() {
  const header = useMemo(() => ({ headerTitle: "Messages look", large: false }), []);
  return (
    // A scroll body: its automatic insets keep the bubbles under the header and the + above the tab bar.
    <ScreenContainer header={header} scroll testID="workbench-messages-look">
      <ChatNativeProvider getPerson={lookPerson}>
        <MessagesLookBody />
      </ChatNativeProvider>
    </ScreenContainer>
  );
}

function MessagesLookBody() {
  const c = useChatColors();
  const [last, setLast] = useState("");
  // Your tapbacks on each bubble, by its id: the menu reads them back as chosen.
  const [reactions, setReactions] = useState<Record<string, readonly string[]>>({});
  const [target, setTarget] = useState<{ message: ChatMessage; rect: ChatRect } | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const plusItems: ChatPlusItem[] = useMemo(
    () => [
      { id: "camera", label: "Camera", icon: "camera", sf: "camera.fill", color: c.accents.camera, onPress: () => setLast("Camera") },
      { id: "photos", label: "Photos", icon: "image", sf: "photo.on.rectangle", color: c.accents.photos, onPress: () => setLast("Photos") },
      { id: "audio", label: "Audio", icon: "mic", sf: "waveform", color: c.accents.audio, onPress: () => setLast("Audio") },
      { id: "video", label: "Video", icon: "video", sf: "video.fill", color: c.accents.video, onPress: () => setLast("Video") },
      { id: "send-later", label: "Send Later", icon: "clock", sf: "clock.fill", color: c.accents.schedule, onPress: () => setLast("Send Later") },
    ],
    [c],
  );
  return (
    <View style={{ flexGrow: 1, backgroundColor: c.roles.pageSolid }}>
      <WorkbenchTry last={last} lastTestID="workbench-messages-look-last" reserve />
      <View style={{ paddingTop: 8, paddingBottom: 24 }}>
        {LOOK_LINES.map((line) => (
          <LookBubble key={line.id} line={line} reactions={reactions[line.id] ?? NO_REACTIONS} onLongPress={(message, rect) => setTarget({ message, rect })} />
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 24 }}>
        <ChatGlassCircle size={40} testID="workbench-messages-look-plus" label="More" onPress={() => setPlusOpen(true)}>
          <ChatSymbol icon="plus" sf="plus" size={19} weight="medium" color={c.label} />
        </ChatGlassCircle>
      </View>
      <ChatPlusList open={plusOpen} onClose={() => setPlusOpen(false)} items={plusItems} testID="workbench-messages-look-plus-list" />
      <ChatMessageMenu
        target={target}
        context={{ me: ME, role: "member", canPost: true, pinned: false, canPin: true, canCopy: true }}
        onClose={() => setTarget(null)}
        onReact={(message, emoji, on) => {
          setReactions((all) => {
            const mine = all[message.id] ?? NO_REACTIONS;
            return { ...all, [message.id]: on ? [...mine.filter((e) => e !== emoji), emoji] : mine.filter((e) => e !== emoji) };
          });
          setLast(reactedLine(message, emoji, on));
        }}
        onAction={(message, action: MessageActionId) => setLast(`${action} “${message.body}”`)}
        testID="workbench-messages-look-menu"
      />
    </View>
  );
}

/** The details demo's status, read by its hero slot: the slot stays one component, so its status line keeps its measured height. */
const DetailsLast = createContext<{ last: string; setLast: (said: string) => void }>({ last: "", setLast: () => {} });

function DetailsHeroWithLast(props: ChatDetailsContext) {
  const { last, setLast } = useContext(DetailsLast);
  // Pin and Hide Alerts change the conversation's own row, which the hero reads: report each flip.
  const pinned = props.item?.pinned;
  const muted = props.item?.muted;
  const was = useRef<{ pinned?: boolean; muted?: boolean }>({ pinned, muted });
  useEffect(() => {
    const before = was.current;
    was.current = { pinned, muted };
    if (before.pinned !== undefined && pinned !== undefined && before.pinned !== pinned) setLast(pinned ? "Pinned" : "Unpinned");
    if (before.muted !== undefined && muted !== undefined && before.muted !== muted) setLast(muted ? "Hide Alerts on" : "Hide Alerts off");
  }, [pinned, muted, setLast]);
  return (
    <>
      <ChatDetailsHero {...props} />
      <WorkbenchTry last={last} lastTestID="workbench-chat-details-last" align="center" />
    </>
  );
}

// One slot component for the screen's life: a new one per status remounted it, so the hint's
// measured height reset to 0 and the status line under it shrank.
const DETAILS_SLOTS = { hero: DetailsHeroWithLast };

function ChatDetails() {
  const header = useMemo(() => ({ headerTitle: "Conversation details", large: false }), []);
  const [last, setLast] = useState("");
  const status = useMemo(() => ({ last, setLast }), [last]);
  return (
    <ScreenContainer header={header} testID="workbench-chat-details">
      <DetailsLast.Provider value={status}>
        <SampleChat>
          <ChatDetailsScreen
            // The status line goes in the details' own scroll view (under its hero), so it sits below the header.
            slots={DETAILS_SLOTS}
            conversationId="c-team"
            nativeHeader={false}
            onSearch={() => setLast("Search in conversation")}
            onOpenScheduled={() => setLast("Scheduled messages")}
            onArchived={() => setLast("Archived")}
            testID="workbench-chat-details-screen"
          />
        </SampleChat>
      </DetailsLast.Provider>
    </ScreenContainer>
  );
}

export const messagesChatInbox: WorkbenchScreen = {
  id: "chat-inbox",
  title: "Messages inbox",
  summary: "Swipe or long-press a conversation; type in the search field.",
  section: "Messages",
  package: "genesis-chat",
  covers: ["ChatInboxScreen", "ChatInboxRowContent", "ChatPinnedFaces", "ChatSearchField", "ChatConversationMenu", "ChatConversationPreview", "ChatFace", "ChatSymbol", "ChatTap"],
  screen: ChatInbox,
};

export const messagesLook: WorkbenchScreen = {
  id: "messages-look",
  title: "Messages look",
  summary: "Long-press a bubble to react or see its menu; tap + for attachments.",
  section: "Messages",
  package: "genesis-chat",
  covers: ["ChatBubbleShape", "ChatBubbleTail", "ChatMessageMenu", "ChatContextOverlay", "ChatGlassMenu", "ChatGlassPanel", "ChatGlassCircle", "ChatGlassList", "ChatPlusList", "ChatAccentIcon"],
  screen: MessagesLook,
};

export const messagesChatDetails: WorkbenchScreen = {
  id: "chat-details",
  title: "Conversation details",
  summary: "Pin or unpin the group, flip Hide Alerts, and look through its members.",
  section: "Messages",
  package: "genesis-chat",
  covers: ["ChatDetailsScreen", "ChatDetailsHero", "ChatDetailsActions", "ChatDetailsSettings", "ChatDetailsMembers", "ChatDetailsDanger"],
  screen: ChatDetails,
};
