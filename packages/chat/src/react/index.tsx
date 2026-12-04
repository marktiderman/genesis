/**
 * @feat:chat
 * React hooks for chat, the same on web and native: the inbox, one
 * conversation (its messages, members, your role, who is typing) kept live by
 * Realtime hints, sending through the outbox, and message actions. Server
 * state is TanStack Query's; the renderers in /web and /native only draw.
 */
import { keepPreviousData, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { defaultInboxActionLabels, type ChatInboxActionLabels, type ChatInboxActionsAsking } from "./inbox-actions";
import { createActionRunner, defineAction, type ActionEvent, type ActionResult, type ActionRunner, type AnyActionDefinition, type ConfirmSpec } from "@marktiderman/genesis-core/actions";
import { chatActions, withoutConfirm, type ChatActions } from "../core/actions";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ChatClient, ConversationChannel, MessagePage } from "../core/client";
import {
  createOutbox,
  type HostedUpload,
  type LocalFile,
  type Outbox,
  type OutboxStore,
  type QueuedMessage,
  type StorageUpload,
} from "../core/outbox";
import { sendBytes } from "../core/transfer";
import { chatKeys } from "../core/keys";
import { currentActivity, firstUnreadId, mergeThread, throttle, upsertMessages, type ThreadItem } from "../core/thread";
import { attachmentKindFor, randomId } from "../core/media";
import type {
  AvailabilityInput,
  ChatActivity,
  ChatAttachment,
  ChatAvailability,
  ChatLinkPreview,
  ChatMember,
  ChatMessage,
  ChatSearchHit,
  ChatSignal,
  ChatTopic,
  ScheduleInput,
  ScheduledMessage,
  SendInput,
  StartConversationOptions,
  TopicInput,
} from "../core/types";

export { chatKeys } from "../core/keys";
export { chatActions, chatActionWords, withoutConfirm, type ChatActions, type ChatAction, type ChatActionsOptions } from "../core/actions";

/** Refreshes every inbox list and the unread badge: after anything that changes a row. */
function refreshInbox(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: chatKeys.inboxAll() });
  void queryClient.invalidateQueries({ queryKey: chatKeys.unread() });
}

/**
 * How many times each conversation has been forgotten, per query cache. A load (a catch-up, a
 * live message, an earlier page) captures it when it starts and writes nothing if it changed, so
 * a fetch already under way when the conversation was deleted can't put its history back. Loads
 * started afterwards write as usual.
 */
const forgotten = new WeakMap<QueryClient, Map<string, number>>();
function generationOf(queryClient: QueryClient, conversationId: string): number {
  return forgotten.get(queryClient)?.get(conversationId) ?? 0;
}

/** Drops what this device holds of a conversation (its thread, pins and every search), so deleted history can't show again. */
function forgetConversation(queryClient: QueryClient, conversationId: string): void {
  let byId = forgotten.get(queryClient);
  if (!byId) forgotten.set(queryClient, (byId = new Map()));
  byId.set(conversationId, generationOf(queryClient, conversationId) + 1);
  queryClient.removeQueries({ queryKey: chatKeys.conversation(conversationId) });
  queryClient.removeQueries({ queryKey: chatKeys.pins(conversationId) });
  queryClient.removeQueries({ queryKey: chatKeys.searchAll() });
}

/** Hide Alerts from the row: until it's turned back on (a date far enough away to read as always). */
const MUTED_FOREVER = "9999-12-31T00:00:00.000Z";

/** How many messages a catch-up asks for at a time, and how many pages before it gives up and jumps to the newest. */
export const CATCH_UP_PAGE = 200;
export const CATCH_UP_MAX_PAGES = 10;

/** What a messages list holds in the query cache: the page, and whether older messages exist. */
export type MessagesData = MessagePage;

function isMessagesData(v: unknown): v is MessagesData {
  return typeof v === "object" && v !== null && Array.isArray((v as MessagesData).messages) && "hasEarlier" in v;
}

/** Adds or replaces messages in a cached list, keeping `hasEarlier`. */
function upsertInto(prev: unknown, incoming: ChatMessage[]): MessagesData | undefined {
  return isMessagesData(prev) ? { ...prev, messages: upsertMessages(prev.messages, incoming) } : undefined;
}

/** Does a messages list (`[genesis-chat, conversation, id, messages, threadRootId, topic]`) hold this message? */
export function belongsTo(key: readonly unknown[], m: ChatMessage): boolean {
  return (
    key[0] === "genesis-chat" &&
    key[1] === "conversation" &&
    key[2] === m.conversationId &&
    key[3] === "messages" &&
    (key[4] ?? null) === (m.threadRootId ?? null) &&
    (key[5] == null || key[5] === m.topic)
  );
}

/**
 * Hosted video uploads (Mux direct uploads): your server makes an upload and returns its URL
 * (`createVideoUploadHandler` in /server). A video the composer marks `hosted` is sent through
 * the outbox at once, in order, with `{ kind: "video", provider, providerId, status: "pending" }`,
 * while its bytes are PUT to that URL (see `hostedUploadFrom`). Without it, videos go to storage
 * as files.
 */
export interface ChatVideoUpload {
  create(conversationId: string): Promise<{ url: string; providerId: string; provider: "mux" }>;
}

/**
 * The outbox's `hostedUpload` from a `ChatVideoUpload`: mints the upload (or, resuming, reuses
 * the one minted before), resolves at once with its id, and PUTs the whole file to its URL in
 * the background (XMLHttpRequest where there is one, for progress). A native file URI is read
 * with `readFile`. Native apps with chunked, resumable uploads pass their own `hostedUpload`.
 */
export function hostedUploadFrom(
  videoUpload: ChatVideoUpload,
  options: { readFile?: (uri: string) => Promise<Blob | ArrayBuffer>; fetch?: typeof fetch } = {},
): HostedUpload {
  return async (conversationId, file, { signal, onProgress, resume }) => {
    const minted = resume?.url
      ? { url: resume.url, providerId: resume.providerId, provider: resume.provider }
      : await videoUpload.create(conversationId);
    const done = (async () => {
      const body =
        typeof file.data === "string"
          ? await (options.readFile ?? (() => Promise.reject(new Error("This file can't be read on this device"))))(file.data)
          : file.data;
      await sendBytes(minted.url, body, { method: "PUT", headers: { "Content-Type": file.contentType }, signal, onProgress, fetch: options.fetch });
    })();
    return { provider: minted.provider, providerId: minted.providerId, status: "pending", url: minted.url, done };
  };
}

/** What a kind's `title`, `subtitle` and `action` are told besides the attachment. */
export interface ChatCardContext {
  /** The card is on a message you sent (your own check-in reads "Sent", not "Answer"). */
  mine: boolean;
}

/** What an app attachment kind's card shows (a form, a check-in): plain data, drawn by each renderer. */
export interface ChatAttachmentKind {
  title(attachment: ChatAttachment, ctx?: ChatCardContext): string;
  subtitle?(attachment: ChatAttachment, ctx?: ChatCardContext): string | null | undefined;
  /**
   * The card's button: a link (`href`) or a handler (`onPress`). On native the button is also the
   * bubble's VoiceOver action, and a handler that returns a promise shows the card as busy until
   * it settles (and a short error if it rejects).
   */
  action?(attachment: ChatAttachment, ctx?: ChatCardContext): { label: string; href?: string; onPress?: () => void | Promise<unknown> } | null | undefined;
  /** What previews call it (the inbox's last message, "Check-in"); the title by default. */
  label?: string;
}

interface ChatContextValue {
  client: ChatClient;
  userId: string;
  outbox: Outbox;
  queue: QueuedMessage[];
  loadPeople?: (userIds: string[]) => Promise<Record<string, ChatPerson>>;
  videoUpload?: ChatVideoUpload;
  attachmentKinds?: Record<string, ChatAttachmentKind>;
  /** Retries every failed message (call it when the connection comes back: AppState, NetInfo). */
  retryAll(): Promise<void>;
  /** Forgets every unsent message, here and in the outbox store (call it on sign-out). */
  clearOutbox(): Promise<void>;
  /** Subscribe to inbox hints (one channel for the app, fanned out here). */
  onInbox(listener: (s: ChatSignal) => void): () => void;
  /** Chat's verbs as genesis-core actions (`chatActions`), sending through this outbox: what the hooks run. */
  actions: ChatActions;
  /** Told about every action a chat hook runs (start, success, error), for the app's analytics. */
  onActionEvent?: (event: ActionEvent) => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export interface ChatProviderProps {
  client: ChatClient;
  /** The signed-in user's id (auth.users). */
  userId: string;
  /** Where unsent messages wait between launches (localStorage, MMKV…). Memory by default. */
  outboxStore?: OutboxStore;
  /** Reads a native file URI for upload. */
  readFile?: (uri: string) => Promise<Blob | ArrayBuffer>;
  /**
   * Replaces the plain upload (resumable uploads on native). `signal` aborts when the message is
   * discarded or the outbox cleared; `onProgress(sent, total)` fills the pending bubble's bar.
   */
  upload?: StorageUpload;
  /**
   * Starts a hosted upload for files marked `hosted` (see HostedUpload): resolve with
   * `{ provider, providerId, status: "pending", url?, done }` once the upload id exists. Default:
   * `hostedUploadFrom(videoUpload)` when `videoUpload` is given.
   */
  hostedUpload?: HostedUpload;
  /** Makes client ids (default: a random UUID that works without crypto.randomUUID). */
  newId?: () => string;
  /** Keeps a byte file (a pasted image, a recording) across launches: write it, return a URI. */
  persistFile?: (file: LocalFile) => Promise<string>;
  /** Lets go of a sent file's preview (default: revokes `blob:` object URLs only). */
  releasePreview?: (url: string) => void;
  /** Names and avatars for user ids, fetched in batches (usePeople, usePerson). */
  loadPeople?: (userIds: string[]) => Promise<Record<string, ChatPerson>>;
  /** Hosted video uploads (Mux); videos go to storage without it. */
  videoUpload?: ChatVideoUpload;
  /** Cards for your own attachment kinds (`{ form: { title, subtitle, action } }`). */
  attachmentKinds?: Record<string, ChatAttachmentKind>;
  /**
   * Told about every chat action the hooks run (genesis-core's `ActionEvent`: `chat.send`,
   * `chat.pin`… at start, success and error), for the app's analytics. Genesis picks no vendor.
   */
  onActionEvent?: (event: ActionEvent) => void;
  children: ReactNode;
}

/** How the app shows a person. */
export interface ChatPerson {
  name: string;
  avatarUrl?: string | null;
}

/** Puts chat in reach of every hook below it. Needs a TanStack QueryClientProvider above it. */
export function ChatProvider({
  client,
  userId,
  outboxStore,
  readFile,
  upload,
  hostedUpload,
  newId,
  persistFile,
  releasePreview,
  loadPeople,
  videoUpload,
  attachmentKinds,
  onActionEvent,
  children,
}: ChatProviderProps) {
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<QueuedMessage[]>([]);
  const listeners = useRef(new Set<(s: ChatSignal) => void>());
  // The outbox lives as long as the client and user, so it reads the app's functions here at call
  // time: an inline `videoUpload.create` closing over a refreshed token keeps working.
  const live = useRef({ readFile, upload, hostedUpload, videoUpload, persistFile });
  live.current = { readFile, upload, hostedUpload, videoUpload, persistFile };

  const outbox = useMemo(
    () =>
      createOutbox({
        client,
        userId,
        store: outboxStore,
        readFile: readFile && ((uri) => (live.current.readFile ?? readFile)(uri)),
        upload: upload && ((...args) => (live.current.upload ?? upload)(...args)),
        hostedUpload:
          hostedUpload || videoUpload
            ? (...args) => {
                const now = live.current;
                const video = now.videoUpload ?? videoUpload;
                const send = now.hostedUpload ?? (video ? hostedUploadFrom(video, { readFile: now.readFile ?? readFile }) : hostedUpload!);
                return send(...args);
              }
            : undefined,
        newId,
        persistFile: persistFile && ((file) => (live.current.persistFile ?? persistFile)(file)),
        releasePreview,
        onChange: setQueue,
        onSent: (message) => {
          // Into every loaded list it belongs to (the main timeline, its thread, its topic), so
          // the bubble never disappears between the send landing and the live hint.
          queryClient.setQueriesData<MessagesData>(
            { predicate: (q) => belongsTo(q.queryKey, message) },
            (prev) => upsertInto(prev, [message]) ?? prev,
          );
          void queryClient.invalidateQueries({ queryKey: ["genesis-chat", "scheduled"] });
          refreshInbox(queryClient);
        },
      }),
    // A new person or client is a new outbox.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, userId],
  );

  useEffect(() => {
    // What a relaunch left unsent is retried once (messages waiting for a lost file stay put),
    // and again whenever the browser comes back online.
    void outbox.load().then(() => outbox.retryAll()).catch(() => undefined);
    const online = () => void outbox.retryAll().catch(() => undefined);
    const target = typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : null;
    target?.addEventListener("online", online);
    const sub = client.subscribeInbox(userId, (signal) => {
      refreshInbox(queryClient);
      for (const l of listeners.current) l(signal);
    });
    return () => {
      sub.unsubscribe();
      target?.removeEventListener("online", online);
    };
  }, [client, userId, outbox, queryClient]);

  // The actions read the client and the person at each run; the outbox is this provider's.
  const who = useRef(userId);
  who.current = userId;
  const actions = useMemo(() => chatActions(client, { outbox, userId: () => who.current }), [client, outbox]);

  const value = useMemo<ChatContextValue>(
    () => ({
      client,
      userId,
      outbox,
      actions,
      onActionEvent,
      queue,
      loadPeople,
      videoUpload,
      attachmentKinds,
      retryAll: () => outbox.retryAll(),
      clearOutbox: () => outbox.clear(),
      onInbox: (l) => {
        listeners.current.add(l);
        return () => listeners.current.delete(l);
      },
    }),
    [client, userId, outbox, actions, onActionEvent, queue, loadPeople, videoUpload, attachmentKinds],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("Chat hooks need a <ChatProvider> above them.");
  return ctx;
}

/**
 * Chat's verbs as genesis-core actions (`chatActions`), bound to this provider's client and outbox:
 * run one from a screen of your own with `useAction(useChatActions().pin)`, or list them in a
 * palette. The chat hooks run the same definitions.
 */
export function useChatActions(): ChatActions {
  return useChat().actions;
}

/**
 * Asks before an action that declares a confirmation (genesis-core's runner confirm): the web
 * passes a dialog, the phone the system alert. Answer `true` to go on.
 */
export type ChatActionConfirm = (spec: ConfirmSpec, action: AnyActionDefinition) => Promise<boolean>;

/**
 * The runner a chat hook runs its writes through (genesis-core's `createActionRunner`): it asks with
 * `confirm`, makes the action's keys stale in this query cache, and tells the provider's
 * `onActionEvent`. One per hook, so its run-once guard is the screen's.
 */
function useChatRunner(confirm?: ChatActionConfirm): ActionRunner {
  const { onActionEvent } = useChat();
  const queryClient = useQueryClient();
  const latest = useRef({ confirm, onActionEvent });
  latest.current = { confirm, onActionEvent };
  return useMemo(
    () =>
      createActionRunner({
        // Fail closed: a hook given no confirm runs only actions that don't ask (`withoutConfirm`).
        confirm: (spec, action) => {
          const ask = latest.current.confirm;
          if (!ask) return Promise.reject(new Error(`"${action.label}" asks before it runs, and this screen can't ask.`));
          return ask(spec, action);
        },
        invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }),
        onActionEvent: (event) => latest.current.onActionEvent?.(event),
      }),
    [queryClient],
  );
}

/**
 * A run's result as the hooks have always answered: the result when done, the error thrown when it
 * failed (the client's own `ChatError`), and `undefined` when the person cancelled.
 */
async function settle<T>(run: Promise<ActionResult<T>>): Promise<T | undefined> {
  const result = await run;
  if (result.status === "done") return result.result;
  if (result.status === "failed") throw result.error;
  if (result.status === "unavailable") throw new Error(result.reason ?? "That isn't available here.");
  return undefined;
}

/** Your conversations, live. `kind` narrows to one kind; `archived` shows the archived ones. */
export function useInbox(opts: { kind?: string; kinds?: string[]; excludeKinds?: string[]; archived?: boolean; limit?: number } = {}) {
  const { client } = useChat();
  const query = useQuery({ queryKey: chatKeys.inbox(opts), queryFn: () => client.inbox(opts), staleTime: 15_000 });
  return { items: query.data ?? [], isLoading: query.isLoading, error: query.error, refetch: query.refetch };
}

/** How many messages wait for you everywhere (for a badge), live. */
export function useUnreadTotal(opts: { excludeKinds?: string[] } = {}): number {
  const { client } = useChat();
  return (
    useQuery({ queryKey: [...chatKeys.unread(), opts.excludeKinds ?? []], queryFn: () => client.unreadTotal(opts), staleTime: 15_000 }).data ??
    0
  );
}

export interface UseConversationOptions {
  /** Mark messages read as they arrive while this is true (the thread is on screen). Default true. */
  markRead?: boolean;
  /** One thread's replies instead of the main timeline. */
  threadRootId?: string;
  /** One topic's messages. */
  topic?: string;
  pageSize?: number;
}

/** One conversation: its messages (with what you are still sending), members, your role, and who is typing. */
/** How long a `read` hint waits for others before the members are read again. */
const READ_REFETCH_MS = 300;

export function useConversation(conversationId: string | null | undefined, opts: UseConversationOptions = {}) {
  const { client, userId, outbox, queue, actions } = useChat();
  const queryClient = useQueryClient();
  const runner = useChatRunner();
  const id = conversationId ?? "";
  const enabled = Boolean(conversationId);
  const pageSize = opts.pageSize ?? 50;
  const messagesKey = useMemo(
    () => [...chatKeys.conversation(id), "messages", opts.threadRootId ?? null, opts.topic ?? null] as const,
    [id, opts.threadRootId, opts.topic],
  );

  const conversation = useQuery({ queryKey: chatKeys.conversation(id), queryFn: () => client.conversation(id), enabled });
  const members = useQuery({ queryKey: chatKeys.members(id), queryFn: () => client.members(id), enabled, staleTime: 60_000, refetchOnMount: "always" });
  const kindRules = useQuery({
    queryKey: ["genesis-chat", "kind", conversation.data?.kind ?? ""],
    queryFn: () => client.kind(conversation.data!.kind),
    enabled: Boolean(conversation.data?.kind),
    staleTime: 10 * 60_000,
  });
  const access = useQuery({
    queryKey: chatKeys.role(id),
    queryFn: async () => ({ role: await client.myRole(id), canPost: await client.canPost(id) }),
    enabled,
    staleTime: 60_000,
  });

  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const fetchPage = useCallback(
    () => client.messages(id, { limit: pageSize, threadRootId: opts.threadRootId, topic: opts.topic }),
    [client, id, pageSize, opts.threadRootId, opts.topic],
  );
  // Kept fresh by live hints and the catch-up on every join, so never refetched on its own.
  const messages = useQuery<MessagesData>({ queryKey: messagesKey, queryFn: fetchPage, enabled, staleTime: Infinity });
  const hasEarlier = messages.data?.hasEarlier ?? false;
  // Where "New" goes: what you had read when the conversation opened.
  const [readWhenOpened, setReadWhenOpened] = useState<number | null>(null);
  // Another conversation in the same screen (a split view, no remount) opens at its own read place:
  // forget the last one's, and read this one's members afresh (a cached copy may be from an earlier visit).
  const [openedFor, setOpenedFor] = useState(id);
  if (openedFor !== id) {
    setOpenedFor(id);
    setReadWhenOpened(null);
  }
  const { refetch: refetchMembers } = members;
  const firstId = useRef(id);
  useEffect(() => {
    if (firstId.current === id) return;
    firstId.current = id;
    if (enabled) void refetchMembers();
  }, [id, enabled, refetchMembers]);

  /**
   * Merges messages into the list. `since` is the conversation's forget generation when the load
   * began (see forgetConversation): when it has moved on, the load predates a Delete for me and
   * writes nothing.
   */
  const merge = useCallback(
    (incoming: ChatMessage[], hasEarlierNow?: boolean, since = generationOf(queryClient, id)) => {
      if (generationOf(queryClient, id) !== since) return;
      queryClient.setQueryData<MessagesData>(messagesKey, (prev) => {
        const base = prev ?? { messages: [], hasEarlier: false };
        return { messages: upsertMessages(base.messages, incoming), hasEarlier: hasEarlierNow ?? base.hasEarlier };
      });
    },
    [queryClient, messagesKey, id],
  );

  /**
   * Fetches what came after the newest message held (everything, for an empty list). Runs on
   * every join of the live channel, the first included, so messages that arrived while the
   * thread was closed, or between the first fetch and the subscription, always show. Pages
   * until a short one; after CATCH_UP_MAX_PAGES full pages (a long time away from a busy group)
   * it shows the newest page instead, with the rest behind "load earlier".
   */
  const catchUp = useCallback(async () => {
    const since = generationOf(queryClient, id);
    const current = queryClient.getQueryData<MessagesData>(messagesKey) ?? (await queryClient.ensureQueryData<MessagesData>({ queryKey: messagesKey, queryFn: fetchPage }));
    const list = current.messages;
    let after = list.length ? list[list.length - 1]!.seq : 0;
    for (let pages = 0; ; ) {
      const page = await client.messages(id, { afterSeq: after, limit: CATCH_UP_PAGE, threadRootId: opts.threadRootId, topic: opts.topic });
      if (generationOf(queryClient, id) !== since) return;
      if (page.messages.length) merge(page.messages, undefined, since);
      if (page.messages.length < CATCH_UP_PAGE) return;
      after = Math.max(after, ...page.messages.map((m) => m.seq));
      if (++pages >= CATCH_UP_MAX_PAGES) break;
    }
    const newest = await fetchPage();
    if (generationOf(queryClient, id) !== since) return;
    queryClient.setQueryData<MessagesData>(messagesKey, { messages: newest.messages, hasEarlier: true });
  }, [client, fetchPage, id, merge, messagesKey, opts.threadRootId, opts.topic, queryClient]);

  const [activity, setActivity] = useState<ChatActivity[]>([]);
  const channel = useRef<ConversationChannel | null>(null);
  // Whether the live channel is joined: null until the client first says, false when it dropped.
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled) return;
    setLive(null);
    const fetchOne = async (messageId: string) => {
      const since = generationOf(queryClient, id);
      const m = await client.message(messageId);
      if (!m) return;
      // A message of yours deleted (on another device, say): receipts' read places are counted
      // against your latest message (member_reads, chat 0008), so read the members again.
      if (m.deletedAt && m.senderId === userId) void queryClient.invalidateQueries({ queryKey: chatKeys.members(id) });
      const belongs = opts.threadRootId ? m.threadRootId === opts.threadRootId : m.threadRootId === null;
      if (belongs && (!opts.topic || m.topic === opts.topic)) merge([m], undefined, since);
      if (m.threadRootId && !opts.threadRootId) {
        const root = await client.message(m.threadRootId);
        if (root) merge([root], undefined, since);
      }
    };
    let readRefetch: ReturnType<typeof setTimeout> | null = null;
    channel.current = client.subscribeConversation(id, userId, {
      onSignal: (s) => {
        if (s.type === "message") void fetchOne(s.id);
        else if (s.type === "reaction") void fetchOne(s.messageId);
        else if (s.type === "read") {
          // Read receipts: a cue to read the members again, never the read place itself (a payload
          // is only as good as whoever sent it). Coalesced, so a burst of reads is one fetch.
          if (readRefetch === null) {
            readRefetch = setTimeout(() => {
              readRefetch = null;
              void queryClient.invalidateQueries({ queryKey: chatKeys.members(id) });
            }, READ_REFETCH_MS);
          }
        } else if (s.type === "members") {
          void queryClient.invalidateQueries({ queryKey: chatKeys.members(id) });
          void queryClient.invalidateQueries({ queryKey: chatKeys.role(id) });
        } else if (s.type === "conversation") {
          // The conversation row, its topics and availability (not its messages, kept by hints).
          void queryClient.invalidateQueries({ queryKey: chatKeys.conversation(id), exact: true });
          void queryClient.invalidateQueries({ queryKey: chatKeys.topics(id) });
          void queryClient.invalidateQueries({ queryKey: chatKeys.pins(id) });
        }
      },
      onActivity: (a) => setActivity((prev) => currentActivity([...prev, a])),
      // Every join: what was missed while the channel was down, messages and read places both.
      onJoin: () => {
        void catchUp().catch(() => undefined);
        void queryClient.invalidateQueries({ queryKey: chatKeys.members(id) });
      },
      onLive: setLive,
    });
    return () => {
      if (readRefetch) clearTimeout(readRefetch);
      channel.current?.unsubscribe();
      channel.current = null;
    };
  }, [client, enabled, id, userId, merge, catchUp, queryClient, opts.threadRootId, opts.topic]);

  // Activity fades after a few seconds without news.
  useEffect(() => {
    if (activity.length === 0) return;
    const t = setTimeout(() => setActivity((prev) => currentActivity(prev)), 2000);
    return () => clearTimeout(t);
  }, [activity]);

  const list = useMemo(() => messages.data?.messages ?? [], [messages.data]);
  const latestSeq = list.length ? list[list.length - 1]!.seq : 0;
  // Where "New" goes comes from your read place as fetched for this opening, never a cached
  // copy from an earlier visit (which would draw the line above messages already read).
  const myLastRead = members.isFetchedAfterMount ? members.data?.find((m) => m.userId === userId)?.lastReadSeq : undefined;
  useEffect(() => {
    if (readWhenOpened === null && myLastRead !== undefined) setReadWhenOpened(myLastRead);
  }, [myLastRead, readWhenOpened]);

  const markRead = useCallback(async () => {
    if (!enabled || latestSeq === 0) return;
    // chat.markRead: the inbox and the badge go stale.
    await settle(runner.run(actions.markRead, { id }, { seq: latestSeq }));
  }, [runner, actions, enabled, id, latestSeq]);

  // Your read place is one number for the whole conversation, so only the whole timeline moves
  // it: a topic (or a thread) shows a slice, and marking up to its newest message would also
  // mark unseen messages in other topics read.
  const shouldMark = opts.markRead !== false && !opts.threadRootId && !opts.topic;
  useEffect(() => {
    if (shouldMark && latestSeq > 0) void markRead().catch(() => undefined);
  }, [shouldMark, latestSeq, markRead]);

  const refetchConversation = useCallback(
    () =>
      Promise.all([
        // The conversation and what hangs off it (topics, availability), never its message lists:
        // a refetch would replace loaded history and merged live messages with one fresh page.
        queryClient.refetchQueries({ queryKey: chatKeys.conversation(id), predicate: (q) => q.queryKey[3] !== "messages" }),
        queryClient.refetchQueries({ queryKey: chatKeys.members(id) }),
        queryClient.refetchQueries({ queryKey: chatKeys.role(id) }),
        queryClient.refetchQueries({ queryKey: chatKeys.pins(id) }),
        queryClient.refetchQueries({ queryKey: ["genesis-chat", "kind"] }),
      ]).then(() => undefined),
    [queryClient, id],
  );

  const { refetch: refetchMessages } = messages;
  const { refetch: refetchConversationRow } = conversation;
  const reload = useCallback(
    () => Promise.all([refetchConversationRow(), refetchMessages()]).then(() => undefined),
    [refetchConversationRow, refetchMessages],
  );

  const loadEarlier = useCallback(async () => {
    const first = list[0];
    if (!first || loadingEarlier) return;
    setLoadingEarlier(true);
    const since = generationOf(queryClient, id);
    try {
      const page = await client.messages(id, { beforeSeq: first.seq, limit: pageSize, threadRootId: opts.threadRootId, topic: opts.topic });
      merge(page.messages, page.hasEarlier, since);
    } finally {
      setLoadingEarlier(false);
    }
  }, [client, id, list, loadingEarlier, merge, opts.threadRootId, opts.topic, pageSize, queryClient]);

  /** Loads earlier messages until the one with this seq is held (a search result, a pinned message). True when it is. */
  const loadUntil = useCallback(
    async (seq: number) => {
      const since = generationOf(queryClient, id);
      let current = queryClient.getQueryData<MessagesData>(messagesKey);
      for (let guard = 0; guard < 20 && current; guard++) {
        const first = current.messages[0];
        if (!first || first.seq <= seq || !current.hasEarlier) break;
        const page = await client.messages(id, {
          beforeSeq: first.seq,
          limit: Math.min(200, first.seq - seq + 10),
          threadRootId: opts.threadRootId,
          topic: opts.topic,
        });
        if (generationOf(queryClient, id) !== since) return false;
        merge(page.messages, page.hasEarlier, since);
        current = queryClient.getQueryData<MessagesData>(messagesKey);
      }
      return Boolean(current?.messages.some((m) => m.seq === seq));
    },
    [client, id, merge, messagesKey, opts.threadRootId, opts.topic, queryClient],
  );

  const pending = useMemo(
    () =>
      queue.filter(
        (q) =>
          q.input.conversationId === id &&
          (q.input.threadRootId ?? null) === (opts.threadRootId ?? null) &&
          (!opts.topic || q.input.topic === opts.topic),
      ).map((q) => ({ ...q, files: q.pendingFiles })),
    [queue, id, opts.threadRootId, opts.topic],
  );
  const items: ThreadItem[] = useMemo(() => mergeThread(list, pending), [list, pending]);

  const signalTyping = useMemo(() => throttle(() => channel.current?.signal("typing")), []);
  const signalRecording = useMemo(
    () => throttle(() => channel.current?.signal("recording-voice")),
    [],
  );
  const signalRecordingVideo = useMemo(() => throttle(() => channel.current?.signal("recording-video")), []);

  /**
   * Sends text and files to this conversation: `chat.send` through the outbox (shown at once,
   * retried safely). Resolves with the message's client id once it's queued.
   */
  const send = useCallback(
    async (input: Omit<SendInput, "conversationId" | "clientId">, files: LocalFile[] = []): Promise<string> =>
      // Its own client id per press, so two messages with the same words are two messages.
      String(
        await settle(
          runner.run(actions.send, undefined, {
            ...input,
            conversationId: id,
            threadRootId: input.threadRootId ?? opts.threadRootId,
            topic: input.topic ?? opts.topic,
            clientId: (input as { clientId?: string }).clientId ?? outbox.newId(),
            files,
          }),
        ),
      ),
    [runner, actions, outbox, id, opts.threadRootId, opts.topic],
  );

  return {
    conversation: conversation.data ?? null,
    members: members.data ?? [],
    role: access.data?.role ?? null,
    canPost: access.data?.canPost ?? false,
    /** Your role and posting rights are still loading: show the composer as waiting, not refused. */
    accessLoading: enabled && access.isLoading,
    /** The conversation itself is still loading (it settles to `null` when you can't see it). */
    conversationLoading: conversation.isLoading,
    /** Your role couldn't be loaded (offline): offer `refetchAccess`, don't say "can't post". */
    accessError: access.error ?? null,
    /** Retries everything this conversation loads (role, members, the conversation, topics, availability, pins), not only access. */
    refetchAccess: refetchConversation,
    /** Same as refetchAccess: every per-conversation lookup again, for a Retry after being offline. */
    refetchConversation,
    /** The kind's rules (max members, threads, who posts). */
    kind: kindRules.data ?? null,
    /** May you pin here: owners and admins, or anyone in a two-person conversation. */
    canPin:
      access.data?.role === "owner" ||
      access.data?.role === "admin" ||
      (access.data?.role === "member" && kindRules.data?.maxMembers === 2),
    /** Gives a message whose files were lost on a relaunch its files again. */
    reattach: outbox.reattach,
    items,
    messages: list,
    isLoading: messages.isLoading || conversation.isLoading,
    error: messages.error ?? conversation.error,
    hasEarlier,
    loadingEarlier,
    loadEarlier,
    loadUntil,
    /** Where to draw the "New" line, from what you had read when it opened. */
    firstUnreadId: readWhenOpened === null ? null : firstUnreadId(list, readWhenOpened, userId),
    /** Whether `firstUnreadId` is known yet (your read place as of this opening has been fetched). */
    firstUnreadKnown: readWhenOpened !== null,
    activity: currentActivity(activity),
    signalTyping,
    signalRecording,
    /** Tells the others you are recording a video (throttled). */
    signalRecordingVideo,
    markRead,
    send,
    retry: outbox.retry,
    discard: outbox.discard,
    refetch: catchUp,
    /** The conversation and its first page again, after either failed (a Retry on the thread's error row). */
    reload,
    /** The live channel: true once joined, false when it dropped (errored, timed out, closed), null until the client says. */
    live,
  };
}

export type ConversationState = ReturnType<typeof useConversation>;

/** What `useMessageActions` takes. */
export interface UseMessageActionsOptions {
  /**
   * Asks before Delete (`chat.remove`'s confirmation), as a dialog on the web or the system alert on
   * the phone. Without it Delete runs at once: for a screen that asked before calling it.
   */
  confirm?: ChatActionConfirm;
}

/**
 * Edit, delete, react, pin, save and report, refreshing what they change: chat's actions
 * (`chat.edit`, `chat.remove`, …) run through genesis-core's runner. Each returns the call's
 * promise: it rejects with the client's error, and Delete resolves without doing anything when the
 * person cancels.
 */
export function useMessageActions(options: UseMessageActionsOptions = {}) {
  const { client, actions } = useChat();
  const queryClient = useQueryClient();
  const runner = useChatRunner(options.confirm);
  const asks = Boolean(options.confirm);
  return useMemo(() => {
    // As declared when the screen gave a confirm; else without asking (the screen asked itself).
    const remove = asks ? actions.remove : withoutConfirm(actions.remove);
    // The message as it is now, into every list holding it: lists aren't refetched (pages would drop).
    const refresh = async (conversationId: string, messageId: string) => {
      const m = await client.message(messageId);
      queryClient.setQueriesData<MessagesData>({ queryKey: chatKeys.conversation(conversationId) }, (prev) =>
        m ? (upsertInto(prev, [m]) ?? prev) : prev,
      );
    };
    return {
      edit: async (m: ChatMessage, body: string, mentions: string[] = []) => {
        await settle(runner.run(actions.edit, m, { body, mentions }));
        await refresh(m.conversationId, m.id);
      },
      remove: async (m: ChatMessage) => {
        const result = await runner.run(remove, m);
        if (result.status === "cancelled") return;
        await settle(Promise.resolve(result));
        await refresh(m.conversationId, m.id);
      },
      react: async (m: ChatMessage, emoji: string, on: boolean) => {
        await settle(runner.run(actions.react, m, { emoji, on }));
        await refresh(m.conversationId, m.id);
      },
      pin: async (m: ChatMessage, on: boolean) => {
        await settle(runner.run(actions.pin, m, { on }));
      },
      save: async (m: ChatMessage, on: boolean, note?: string) => {
        await settle(runner.run(actions.save, m, { on, ...(note === undefined ? {} : { note }) }));
      },
      report: async (m: ChatMessage, reason: "spam" | "harassment" | "safety" | "other", note?: string) =>
        (await settle(runner.run(actions.report, m, { reason, ...(note === undefined ? {} : { note }) }))) as string,
    };
  }, [client, queryClient, runner, actions, asks]);
}

/** What `useInboxActions` takes. */
export interface UseInboxActionsOptions {
  /**
   * Asks before Delete for me (`chat.deleteForMe`'s confirmation), as a dialog on the web or the
   * system alert on the phone. With it, `inboxRowActions` leaves the asking to the action
   * (`confirmsDelete`); without it Delete for me runs at once, for a screen that asked first.
   */
  confirm?: ChatActionConfirm;
  /** The confirmation's words (`deleteConversationTitle`, `deleteConversationBody`, `deleteConversation`). Default English. */
  labels?: Partial<ChatInboxActionLabels>;
}

/**
 * Your own actions on one inbox row (Mark as Unread or Read, Pin, Hide Alerts, Archive, Delete for
 * me), refreshing the inbox and badge afterwards. Each takes the row's item and returns the call's
 * promise, so a failure reaches the caller to show. Delete for me reads the row's `lastSeq` (what
 * you saw) and drops the conversation's cached thread, pins and search results, so its deleted
 * history can't show again on this device when a new message brings it back.
 * `inboxRowActions(item, actions, labels, { confirm })` turns them into the row's swipe and menu.
 */
export function useInboxActions(options: UseInboxActionsOptions = {}): ChatInboxActionsAsking {
  const { actions } = useChat();
  const queryClient = useQueryClient();
  const runner = useChatRunner(options.confirm);
  const asks = Boolean(options.confirm);
  const { deleteConversationTitle: title, deleteConversationBody: body, deleteConversation: confirmLabel } = { ...defaultInboxActionLabels, ...options.labels };
  return useMemo(() => {
    const deleteForMe = asks
      ? defineAction({ ...actions.deleteForMe, confirm: { title, body, confirmLabel } })
      : withoutConfirm(actions.deleteForMe);
    // Each action makes the inbox and the badge stale, whether it worked or not.
    const run = <T,>(p: Promise<ActionResult<T>>) => settle(p);
    const at = (item: { conversationId: string }) => ({ id: item.conversationId });
    return {
      toggleUnread: (item) =>
        item.unread > 0 ? run(runner.run(actions.markRead, at(item))) : run(runner.run(actions.setMySettings, at(item), { markedUnread: true })),
      togglePinned: (item) => run(runner.run(actions.setMySettings, at(item), { pinned: !item.pinned })),
      toggleMuted: (item, until = MUTED_FOREVER) => run(runner.run(actions.setMySettings, at(item), { mutedUntil: item.muted ? null : until })),
      setArchived: (item, archived) => run(runner.run(actions.setMySettings, at(item), { archived })),
      deleteForMe: async (item) => {
        const result = await runner.run(deleteForMe, at(item), { seq: item.lastSeq });
        if (result.status === "cancelled") return undefined;
        await settle(Promise.resolve(result));
        forgetConversation(queryClient, item.conversationId);
        return undefined;
      },
      confirmsDelete: asks,
    };
  }, [actions, queryClient, runner, asks, title, body, confirmLabel]);
}

/**
 * What the read hooks return while there is nothing yet: one frozen object (and array) for every
 * caller, so a row's memo holds across renders instead of seeing a fresh `{}` each time.
 */
const NO_PEOPLE: Record<string, ChatPerson> = Object.freeze({}) as Record<string, ChatPerson>;
const NO_URLS: Record<string, string> = Object.freeze({}) as Record<string, string>;
const NO_PINS: string[] = Object.freeze([]) as unknown as string[];

/**
 * Names and avatars for these people, from the provider's `loadPeople`, fetched as one
 * batch per set of ids and cached. Unknown ids are left out.
 */
export function usePeople(userIds: (string | null | undefined)[]): Record<string, ChatPerson> {
  const { loadPeople } = useChat();
  const ids = useMemo(() => [...new Set(userIds.filter((x): x is string => Boolean(x)))].sort(), [userIds]);
  return (
    useQuery({
      queryKey: ["genesis-chat", "people", ids],
      queryFn: () => loadPeople!(ids),
      enabled: Boolean(loadPeople) && ids.length > 0,
      staleTime: 5 * 60_000,
    }).data ?? NO_PEOPLE
  );
}

/** One person's name and avatar (see usePeople). */
export function usePerson(userId: string | null | undefined): ChatPerson | null {
  const people = usePeople(useMemo(() => [userId], [userId]));
  return userId ? (people[userId] ?? null) : null;
}

/** The pinned message ids of a conversation. */
export function usePins(conversationId: string | null | undefined): string[] {
  const { client } = useChat();
  return (
    useQuery({ queryKey: chatKeys.pins(conversationId ?? ""), queryFn: () => client.pins(conversationId!), enabled: Boolean(conversationId) }).data ?? NO_PINS
  );
}

/**
 * Signed links for files (cached by the client until shortly before they expire). While a new set
 * of paths loads (a photo arrives), the links already signed stay: the photos on screen don't blank.
 */
export function useFileUrls(paths: (string | null | undefined)[]): Record<string, string> {
  const { client } = useChat();
  const list = useMemo(() => [...new Set(paths.filter((p): p is string => Boolean(p)))], [paths]);
  return (
    useQuery({
      queryKey: chatKeys.files(list),
      queryFn: () => client.fileUrls(list),
      enabled: list.length > 0,
      staleTime: 50 * 60_000,
      placeholderData: keepPreviousData,
    }).data ?? NO_URLS
  );
}

/** Starts (or finds again) a conversation, then refreshes the inbox. */
export function useStartConversation() {
  const { actions } = useChat();
  const runner = useChatRunner();
  return useCallback(
    async (kind: string, memberIds: string[], opts?: StartConversationOptions) =>
      (await settle(runner.run(actions.startConversation, undefined, { kind, memberIds, ...(opts ? { options: opts } : {}) }))) as string,
    [runner, actions],
  );
}

// ── Migration 0002: topics, scheduled send, availability, broadcast, search, previews ──

/**
 * A conversation's topics, live (set_topic's hint refreshes them), and `setTopic` for owners
 * and admins: add one (`setTopic("week-1", { title: "Week 1" })`), close or reopen it.
 */
export function useTopics(conversationId: string | null | undefined) {
  const { client, actions } = useChat();
  const runner = useChatRunner();
  const id = conversationId ?? "";
  const query = useQuery({ queryKey: chatKeys.topics(id), queryFn: () => client.topics(id), enabled: Boolean(conversationId), staleTime: 60_000 });
  const setTopic = useCallback(
    async (topic: string, input: TopicInput = {}) => {
      await settle(runner.run(actions.setTopic, { id }, { topic, input }));
    },
    [runner, actions, id],
  );
  const topics: ChatTopic[] = query.data ?? [];
  return { topics, isLoading: query.isLoading, error: query.error, setTopic, refetch: query.refetch };
}

/**
 * Your scheduled messages (in one conversation, or all), soonest first, with `schedule` and
 * `cancel` (which also removes one that failed). `schedule` uploads its files to storage first,
 * the way `send` does (the provider's `upload` hook, or a native URI read through `readFile`),
 * then schedules them with the message. A file marked `hosted` goes to storage too.
 */
export function useScheduled(conversationId?: string | null, opts: { enabled?: boolean } = {}) {
  const { client, outbox, actions } = useChat();
  const queryClient = useQueryClient();
  const runner = useChatRunner();
  const query = useQuery({
    queryKey: chatKeys.scheduled(conversationId),
    queryFn: () => client.scheduled(conversationId ?? undefined),
    enabled: opts.enabled ?? true,
    staleTime: 30_000,
  });
  const schedule = useCallback(
    async (input: Omit<ScheduleInput, "clientId"> & { clientId?: string }, files: LocalFile[] = []) => {
      const attachments = [...(input.attachments ?? [])];
      for (const f of files) {
        const path = await outbox.uploadFile(input.conversationId, f);
        attachments.push({ ...f.meta, kind: f.meta?.kind ?? attachmentKindFor(f.contentType), path, name: f.meta?.name ?? f.name, mime: f.contentType });
      }
      return (await settle(runner.run(actions.schedule, undefined, { ...input, clientId: input.clientId ?? randomId(), attachments }))) as string;
    },
    [runner, actions, outbox],
  );
  const cancel = useCallback(
    async (id: string) => {
      queryClient.setQueriesData<ScheduledMessage[]>({ queryKey: ["genesis-chat", "scheduled"] }, (prev) => (Array.isArray(prev) ? prev.filter((s) => s.id !== id) : prev));
      // chat.cancelScheduled makes every scheduled list stale, whether it worked or not.
      await settle(runner.run(actions.cancelScheduled, { id }));
    },
    [runner, actions, queryClient],
  );
  const items: ScheduledMessage[] = query.data ?? [];
  return { items, isLoading: query.isLoading, error: query.error, schedule, cancel, refetch: query.refetch };
}

/**
 * Availability: yours (`mine`, `setMine`) and, given a conversation, its members' (`members`,
 * `forUser`). Pair with `awayLine` and `isWithinWorkingHours` from the core.
 */
export function useAvailability(conversationId?: string | null) {
  const { client, userId, actions } = useChat();
  const queryClient = useQueryClient();
  const runner = useChatRunner();
  const mine = useQuery({ queryKey: chatKeys.myAvailability(), queryFn: () => client.myAvailability(), staleTime: 5 * 60_000 });
  const members = useQuery({
    queryKey: chatKeys.availability(conversationId ?? ""),
    queryFn: () => client.availabilityFor(conversationId!),
    enabled: Boolean(conversationId),
    staleTime: 5 * 60_000,
  });
  const setMine = useCallback(
    async (input: AvailabilityInput) => {
      // chat.setAvailability makes yours stale; members' are under each conversation's key.
      await settle(runner.run(actions.setAvailability, undefined, input));
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === "genesis-chat" && q.queryKey[3] === "availability" });
    },
    [runner, actions, queryClient],
  );
  const list: ChatAvailability[] = members.data ?? [];
  const forUser = useCallback((id: string) => list.find((a) => a.userId === id) ?? null, [list]);
  return {
    mine: mine.data ?? null,
    mineLoading: mine.isLoading,
    setMine,
    members: list,
    /** Everyone else's, without yours. */
    others: list.filter((a) => a.userId !== userId),
    forUser,
    isLoading: mine.isLoading || (Boolean(conversationId) && members.isLoading),
  };
}

/** Sends one message into many conversations (replies come back privately in each). */
export function useBroadcast() {
  const { actions } = useChat();
  const runner = useChatRunner();
  const [sending, setSending] = useState(false);
  const send = useCallback(
    async (conversationIds: string[], body: string, opts: { silent?: boolean; clientId?: string } = {}) => {
      setSending(true);
      try {
        return (await settle(
          runner.run(actions.broadcast, undefined, { conversationIds, body, clientId: opts.clientId ?? randomId(), ...(opts.silent === undefined ? {} : { silent: opts.silent }) }),
        )) as string[];
      } finally {
        setSending(false);
      }
    },
    [runner, actions],
  );
  return { send, sending };
}

/** The value, once it has stopped changing for `ms`. */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (ms <= 0) {
      setV(value);
      return;
    }
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return ms <= 0 ? value : v;
}

/** Search, debounced (250 ms by default), in one conversation or all of yours. Queries under two characters return nothing. */
export function useSearch(query: string, opts: { conversationId?: string | null; debounceMs?: number; limit?: number } = {}) {
  const { client } = useChat();
  const q = useDebouncedValue(query.trim(), opts.debounceMs ?? 250);
  const enabled = q.length >= 2;
  const result = useQuery({
    queryKey: chatKeys.search(q, opts.conversationId, opts.limit),
    queryFn: () => client.search(q, opts.conversationId ?? null, { limit: opts.limit }),
    enabled,
    staleTime: 30_000,
  });
  const hits: ChatSearchHit[] = enabled ? (result.data ?? []) : [];
  return {
    hits,
    /** The query the hits are for. */
    query: q,
    /** Typing, or fetching: results are on their way. */
    isSearching: query.trim() !== q || (enabled && result.isFetching),
    error: result.error,
  };
}

/** At most this many link-preview reads at once, per client. */
export const LINK_PREVIEW_CONCURRENCY = 4;
const previewGates = new WeakMap<object, <T>(task: () => Promise<T>) => Promise<T>>();

/** A gate that lets `max` tasks run at once and queues the rest. */
function gate(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T,>(task: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((r) => waiting.push(r));
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      waiting.shift()?.();
    }
  };
}

/**
 * Link previews for these messages, by message id, in link order (only those the server has
 * fetched). Pass the messages whose text has links (`extractLinks(body).length > 0`). One query
 * per message, so a new message asks only for its own, and at most LINK_PREVIEW_CONCURRENCY
 * run at once. One with none yet is asked again a few times, since the runner fills them
 * moments after it lands.
 */
export function useLinkPreviews(messageIds: (string | null | undefined)[]): Record<string, ChatLinkPreview[]> {
  const { client } = useChat();
  const list = useMemo(() => [...new Set(messageIds.filter((u): u is string => Boolean(u)))].sort(), [messageIds]);
  let run = previewGates.get(client);
  if (!run) {
    run = gate(LINK_PREVIEW_CONCURRENCY);
    previewGates.set(client, run);
  }
  const limited = run;
  const combine = useCallback(
    (results: { data?: ChatLinkPreview[] }[]) => {
      let out: Record<string, ChatLinkPreview[]> | null = null;
      results.forEach((r, i) => {
        if (r.data) (out ??= {})[list[i]!] = r.data;
      });
      return out ?? EMPTY_PREVIEWS;
    },
    [list],
  );
  return useQueries({
    queries: list.map((id) => ({
      queryKey: chatKeys.preview(id),
      queryFn: () => limited(async () => (await client.linkPreviewsFor([id]))[id] ?? []),
      staleTime: 60_000,
      refetchInterval: (q: { state: { data?: ChatLinkPreview[]; dataUpdateCount: number } }) =>
        !q.state.data?.length && q.state.dataUpdateCount < 4 ? 5_000 : false,
    })),
    combine,
  });
}
const EMPTY_PREVIEWS: Record<string, ChatLinkPreview[]> = {};

export type { ThreadItem, LocalFile, QueuedMessage };
export { defaultInboxActionLabels, inboxRowActions, type ChatConfirm, type ChatInboxActionLabels, type ChatInboxActions, type ChatInboxActionsAsking, type InboxRowActionsOptions } from "./inbox-actions";
