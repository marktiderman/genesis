/**
 * Chat, end to end with no backend: genesis-chat's Messages inbox, then a conversation
 * (ChatThreadScreen) with the real composer, on the in-memory client. What you send lands, the
 * other side reads it, types, and answers a moment later; reactions, swipe to reply, the long-press
 * menu and the + sheet (photos, camera, voice and video notes) all work against it.
 *
 * One route, two screens: `/messages/chat` is the inbox, and opening a conversation pushes the
 * same route again with `?c=<id>`, so the thread gets the stack's own header, Back and swipe back.
 * Both screens share one client and one query cache, so the inbox's rows follow the thread.
 */
import { useCallback, useMemo, type ReactNode } from "react";
import { router, Stack, useIsFocused, useLocalSearchParams, type Href } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import NetInfo from "@react-native-community/netinfo";
import * as Audio from "expo-audio";
import * as Camera from "expo-camera";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Video from "expo-video";
import * as WebBrowser from "expo-web-browser";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import {
  createMemoryChatClient,
  type ChatActivity,
  type ChatClient,
  type ChatMember,
  type ChatMessage,
  type ConversationHandlers,
  type MemoryConversationSeed,
} from "@marktiderman/genesis-chat";
import { ChatProvider, type ChatProviderProps } from "@marktiderman/genesis-chat/react";
import {
  ChatInboxScreen,
  ChatNativeProvider,
  ChatThreadScreen,
  useChatThreadStackOptions,
  type ChatNativeModules,
  type ChatPerson,
} from "@marktiderman/genesis-chat/native";
import { useHideTabBar } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

// --- People and conversations -------------------------------------------------------------------

const ME = "u-me";
const ADA = "u-ada";
const ALAN = "u-alan";
const GRACE = "u-grace";
const JORDAN = "u-jordan";

const PEOPLE: Record<string, ChatPerson> = {
  [ME]: { name: "Sam Sample" },
  [ADA]: { name: "Ada Lovelace" },
  [ALAN]: { name: "Alan Turing" },
  [GRACE]: { name: "Grace Hopper" },
  [JORDAN]: { name: "Jordan at Acme" },
};
const getPerson = (id: string) => PEOPLE[id];
const loadPeople = async (ids: string[]) => Object.fromEntries(ids.flatMap((id) => (PEOPLE[id] ? [[id, PEOPLE[id]!]] : [])));

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const SEEDS: MemoryConversationSeed[] = [
  {
    id: "c-ada",
    kind: "direct",
    members: [{ userId: ME, lastReadSeq: 4 }, { userId: ADA, lastReadSeq: 4 }],
    messages: [
      { id: "ada-1", senderId: ADA, body: "Morning! Did the new build go out?", createdAt: ago(26 * 60) },
      { id: "ada-2", senderId: ME, body: "It did, last night around 11.", createdAt: ago(26 * 60 - 2) },
      { id: "ada-3", senderId: ADA, body: "Crash rate is down since then 🎉", createdAt: ago(26 * 60 - 4), reactions: [{ emoji: "❤️", userId: ME }] },
      { id: "ada-4", senderId: ME, body: "Best news all week.", createdAt: ago(26 * 60 - 5) },
      { id: "ada-5", senderId: ADA, body: "Can we look at the onboarding copy today?", createdAt: ago(9) },
      { id: "ada-6", senderId: ADA, body: "The second screen still says “Workspace” where it should say “Team”.", createdAt: ago(8), replyToId: "ada-5" },
    ],
  },
  {
    id: "c-launch",
    kind: "group",
    title: "Launch team",
    pinned: true,
    members: [
      { userId: ME, role: "owner", lastReadSeq: 3 },
      { userId: ADA, lastReadSeq: 4 },
      { userId: ALAN, role: "admin", lastReadSeq: 4 },
      { userId: GRACE, lastReadSeq: 3 },
    ],
    messages: [
      { senderId: ALAN, body: "Checklist is in the shared folder.", createdAt: ago(300) },
      { senderId: GRACE, body: "I'll take the release notes.", createdAt: ago(290), reactions: [{ emoji: "👍", userId: ALAN }, { emoji: "👍", userId: ME }] },
      { senderId: ME, body: "Thanks both. I'll go through the checklist today.", createdAt: ago(240) },
      { senderId: ADA, body: "Store screenshots are done, have a look when you can.", createdAt: ago(35) },
    ],
  },
  {
    id: "c-alan",
    kind: "direct",
    members: [{ userId: ME, lastReadSeq: 2 }, { userId: ALAN, lastReadSeq: 2 }],
    messages: [
      { senderId: ALAN, body: "Lunch on Thursday? There's a new place near the office.", createdAt: ago(28 * 60) },
      { senderId: ME, body: "I'm in. 12:30?", createdAt: ago(27 * 60) },
    ],
  },
  {
    id: "c-jordan",
    kind: "direct",
    members: [{ userId: ME, lastReadSeq: 1 }, { userId: JORDAN, lastReadSeq: 1 }],
    messages: [
      { senderId: ME, body: "Do you have the updated contract?", createdAt: ago(4 * 24 * 60) },
      { senderId: JORDAN, body: "Sending it over this afternoon.", createdAt: ago(4 * 24 * 60 - 30) },
    ],
  },
];

/** The title each conversation's header shows: its own, else the other person's name. */
function titleOf(conversationId: string): string {
  const seed = SEEDS.find((s) => s.id === conversationId);
  if (!seed) return "Conversation";
  if (seed.title) return seed.title;
  const other = seed.members.find((m) => m.userId !== ME)?.userId;
  return (other && PEOPLE[other]?.name) || "Conversation";
}

// --- The other side -----------------------------------------------------------------------------

const REPLIES: Record<string, readonly string[]> = {
  "c-ada": ["Perfect, thank you!", "Ha, yes. Agreed 😄", "On it. I'll send you the new copy in a bit.", "Sounds good to me.", "Can you send me the link?", "Love it 🙌"],
  "c-launch": ["Nice, thanks for the update.", "👍 Works for me.", "Let's go over it in standup tomorrow.", "Ship it 🚀", "I'll add it to the checklist.", "Good catch."],
  "c-alan": ["See you then!", "Great, I'll book a table.", "Haha, fair enough.", "Sure thing.", "Let me check and get back to you."],
  "c-jordan": ["Thanks, received.", "I'll pass that on to the team.", "Got it, I'll follow up tomorrow.", "Sounds good."],
};
const ATTACHMENT_REPLIES: Record<string, string> = {
  image: "Love this photo 😍",
  video: "Ha, great video!",
  voice: "Got your voice note, listening now 🎧",
};

/** How long the other side "reads" before it starts typing, and how long it types, in ms. */
const READ_AFTER_MS = 700;
const TYPE_AFTER_READ_MS = 500;
/** How long `currentActivity` keeps a typing signal (genesis-chat core/thread.ts, its default). */
const ACTIVITY_STALE_MS = 6000;

/**
 * Picked photos and recordings, by the path they were "uploaded" to: the memory client's upload
 * wants bytes, and a file on the phone draws and plays from where it is.
 */
const localFiles: Record<string, string> = {};

/**
 * The in-memory client, plus the other side: after you send, someone reads it ("Read"), types,
 * and replies. Wraps four methods (and reads picked files where they are); everything else is the memory client's own.
 */
function createTourClient(): ChatClient {
  const memory = createMemoryChatClient({ me: ME, conversations: SEEDS });
  // Open conversation channels, to tell them about reads and typing the memory client has no call for.
  const handlers = new Map<string, Set<ConversationHandlers>>();
  // Read places the other side has reached since the seed: by conversation, then person.
  const reads = new Map<string, Map<string, { seq: number; at: string }>>();
  const nextReply = new Map<string, number>();
  const pending = new Map<string, ReturnType<typeof setTimeout>[]>();

  const each = (conversationId: string, fn: (h: ConversationHandlers) => void) => {
    for (const h of handlers.get(conversationId) ?? []) fn(h);
  };

  const readBy = (conversationId: string, userIds: string[], seq: number) => {
    const at = new Date().toISOString();
    const byUser = reads.get(conversationId) ?? new Map();
    reads.set(conversationId, byUser);
    for (const userId of userIds) {
      byUser.set(userId, { seq, at });
      each(conversationId, (h) => h.onSignal({ type: "read", conversationId, userId, seq, at }));
    }
  };

  // Typing that ends when the reply lands: the activity is dated so it goes stale at that moment,
  // since a message from someone doesn't clear their typing (it only fades, after 6 s).
  const typing = (conversationId: string, userId: string, forMs: number) => {
    const activity: ChatActivity = { userId, activity: "typing", at: Date.now() - ACTIVITY_STALE_MS + forMs + 30 };
    each(conversationId, (h) => h.onActivity?.(activity));
  };

  const replyTo = (sent: ChatMessage) => {
    const conversationId = sent.conversationId;
    const seed = SEEDS.find((s) => s.id === conversationId);
    const others = (seed?.members ?? []).map((m) => m.userId).filter((id) => id !== ME);
    if (!others.length) return;
    const n = nextReply.get(conversationId) ?? 0;
    nextReply.set(conversationId, n + 1);
    const from = others[n % others.length]!;
    const kind = sent.attachments[0]?.kind;
    const lines = REPLIES[conversationId] ?? REPLIES["c-alan"]!;
    const body = (kind && ATTACHMENT_REPLIES[kind]) ?? lines[n % lines.length]!;
    const typeMs = Math.min(2600, 1100 + body.length * 25);
    // A burst of sends gets one answer, after the last.
    for (const t of pending.get(conversationId) ?? []) clearTimeout(t);
    pending.set(conversationId, [
      setTimeout(() => readBy(conversationId, others, sent.seq), READ_AFTER_MS),
      setTimeout(() => typing(conversationId, from, typeMs), READ_AFTER_MS + TYPE_AFTER_READ_MS),
      setTimeout(() => {
        const reply = memory.receive(conversationId, from, body);
        // Whoever answers has read up to their own answer.
        readBy(conversationId, [from], reply.seq);
      }, READ_AFTER_MS + TYPE_AFTER_READ_MS + typeMs),
    ]);
  };

  return {
    ...memory,
    async send(input) {
      const sent = await memory.send(input);
      replyTo(sent);
      return sent;
    },
    async members(conversationId) {
      const byUser = reads.get(conversationId);
      return (await memory.members(conversationId)).map((m): ChatMember => {
        const read = byUser?.get(m.userId);
        return read && read.seq > m.lastReadSeq ? { ...m, lastReadSeq: read.seq, lastReadAt: read.at } : m;
      });
    },
    subscribeConversation(conversationId, me, h) {
      const set = handlers.get(conversationId) ?? new Set();
      handlers.set(conversationId, set);
      set.add(h);
      const channel = memory.subscribeConversation(conversationId, me, h);
      return {
        signal: (activity) => channel.signal(activity),
        unsubscribe: () => {
          set.delete(h);
          channel.unsubscribe();
        },
      };
    },
    async fileUrls(paths) {
      const out = await memory.fileUrls(paths);
      for (const p of paths) if (localFiles[p]) out[p] = localFiles[p]!;
      return out;
    },
  };
}

const TOUR_CHAT = createTourClient();

let fileCounter = 0;
/** Files the composer sends: a URI on the phone is kept where it is; bytes go to the memory client. */
const upload: NonNullable<ChatProviderProps["upload"]> = async (conversationId, file, opts) => {
  if (typeof file.data !== "string") {
    return TOUR_CHAT.upload(conversationId, ME, file.data, { name: file.name, contentType: file.contentType, onProgress: opts?.onProgress, signal: opts?.signal });
  }
  const path = `${conversationId}/${ME}/${++fileCounter}-${file.name}`;
  localFiles[path] = file.data;
  opts?.onProgress?.(1, 1);
  return path;
};

// Genesis describes each module by what it calls, so the packages' own (wider) types are cast once here.
const MODULES: ChatNativeModules = {
  audio: Audio as unknown as ChatNativeModules["audio"],
  imagePicker: {
    launchImageLibraryAsync: ImagePicker.launchImageLibraryAsync,
    launchCameraAsync: ImagePicker.launchCameraAsync,
  } as unknown as ChatNativeModules["imagePicker"],
  haptics: Haptics as unknown as ChatNativeModules["haptics"],
  clipboard: Clipboard as unknown as ChatNativeModules["clipboard"],
  keyboardAvoidingView: KeyboardAvoidingView as unknown as ChatNativeModules["keyboardAvoidingView"],
  netInfo: NetInfo as unknown as ChatNativeModules["netInfo"],
  camera: Camera as unknown as ChatNativeModules["camera"],
  video: Video as unknown as ChatNativeModules["video"],
  webBrowser: WebBrowser as unknown as ChatNativeModules["webBrowser"],
};

// One cache for the inbox and every thread pushed over it, so a row follows what happens in its thread.
const QUERIES = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function TourChat({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={QUERIES}>
      <ChatProvider client={TOUR_CHAT} userId={ME} loadPeople={loadPeople} upload={upload}>
        <ChatNativeProvider getPerson={getPerson} modules={MODULES}>
          {children}
        </ChatNativeProvider>
      </ChatProvider>
    </QueryClientProvider>
  );
}

// --- Screens ------------------------------------------------------------------------------------

function ChatTour() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  return <TourChat>{c ? <Thread conversationId={String(c)} /> : <Inbox />}</TourChat>;
}

function Inbox() {
  const pageProps = useMemo(() => ({ header: <WorkbenchTry /> }), []);
  const open = useCallback((id: string) => router.push({ pathname: "/messages/[id]", params: { id: "chat", c: id } } as unknown as Href), []);
  return <ChatInboxScreen onOpen={open} onBack={() => router.back()} pageProps={pageProps} testID="workbench-chat-list" />;
}

function Thread({ conversationId }: { conversationId: string }) {
  useHideTabBar();
  const focused = useIsFocused();
  const title = titleOf(conversationId);
  const options = useChatThreadStackOptions({ headerTitle: title, avatar: { name: title, id: conversationId }, subtitle: null });
  return (
    <>
      <Stack.Screen options={options} />
      <ChatThreadScreen key={conversationId} conversationId={conversationId} focused={focused} testID="workbench-chat-thread" />
    </>
  );
}

export const messagesChatTour: WorkbenchScreen = {
  id: "chat",
  title: "Chat",
  summary: "Open a conversation, send a message, and watch the reply arrive.",
  section: "Messages",
  package: "genesis-chat",
  covers: ["ChatThreadScreen", "ChatInboxScreen", "ChatComposer", "ChatPlusList", "ChatMessageMenu", "ChatTypingBubble", "MessageBubble", "ChatThreadTitle", "useChatThreadStackOptions", "ChatNativeProvider"],
  screen: ChatTour,
};
