/**
 * @feat:chat
 * Chat's verbs as actions (genesis-core's `defineAction`, ADR 0030): one definition per write the
 * client makes, with its id (`chat.<verb>`), its words, its confirmation where the screens ask, and
 * the keys its hooks read that go stale. Run them through genesis-core's runner
 * (`createActionRunner`, `useAction`), or put them in an `ActionRegistry` for a palette: the chat
 * screens run them that way too. Each `run` is the client's call and nothing else.
 *
 * Message lists aren't made stale by an action: a list is merged page by page, so a refetch would
 * drop the pages loaded before it. They update from the conversation's live hint, and the hooks
 * (`useMessageActions`) put the changed message in at once.
 */
import { defineAction, type AnyActionDefinition, type ConfirmSpec } from "@marktiderman/genesis-core/actions";
import type { ChatClient } from "./client";
import { chatKeys } from "./keys";
import { randomId } from "./media";
import type { LocalFile } from "./outbox";
import type {
  AvailabilityInput,
  ChatConversation,
  ChatMessage,
  ScheduleInput,
  SendInput,
  StartConversationOptions,
  TopicInput,
} from "./types";

/** A message an action acts on: its id, and its conversation's (so the right lists go stale). A `ChatMessage` is one. */
export interface ChatMessageRef {
  readonly id: string;
  readonly conversationId?: string;
  /** Who sent it: the delete confirmation says whether it was yours. */
  readonly senderId?: string | null;
}

/** A conversation an action acts on. */
export interface ChatConversationRef {
  readonly id: string;
}

/** A scheduled message an action acts on. A `ScheduledMessage` is one. */
export interface ChatScheduledRef {
  readonly id: string;
  readonly conversationId?: string;
}

/** `chat.send`'s input: the message, its client id (made when left out) and, through an outbox, its files. */
export type ChatSendActionInput = Omit<SendInput, "clientId"> & { clientId?: string; files?: LocalFile[] };

/** `chat.startConversation`'s input: the kind, who's in it, and the options `startConversation` takes. */
export interface ChatStartActionInput {
  kind: string;
  memberIds: string[];
  options?: StartConversationOptions;
}

/** `chat.setMySettings`'s input: your own settings for a conversation, as `setMySettings` takes them. */
export type ChatMySettingsInput = Parameters<ChatClient["setMySettings"]>[1];

/** Your report's reason. */
export type ChatReportReason = "spam" | "harassment" | "safety" | "other";

/** What `chatActions` takes besides the client. */
export interface ChatActionsOptions {
  /**
   * Sends through this outbox (`createOutbox`, `useChat().outbox`): `chat.send` queues the message
   * with its files, shown at once and retried safely, and resolves with its client id. Without one
   * it calls `client.send` and resolves with the message; files then need the outbox.
   */
  outbox?: { send(input: Omit<SendInput, "clientId"> & { clientId?: string }, files?: LocalFile[]): Promise<string> } | null;
  /** Who's signed in (or how to read it): the delete confirmation says when the message is someone else's. */
  userId?: string | (() => string | null | undefined) | null;
  /** The words of the confirmations, or `false` to run without asking (a screen that asks itself). Default English. */
  confirm?: { remove?: ConfirmSpec | false; deleteForMe?: ConfirmSpec | false };
}

/** The English words of the two confirmations, which the screens show by default. */
export const chatActionWords = Object.freeze({
  remove: Object.freeze({ title: "Delete this message?", body: "It's deleted for everyone in the conversation.", confirmLabel: "Delete" }) as ConfirmSpec,
  /** Said instead of `remove.body` when the message is someone else's. */
  removeTheirs: "It's deleted for everyone in the conversation, including the person who sent it.",
  deleteForMe: Object.freeze({
    title: "Delete this conversation?",
    body: "Its messages are removed for you and it leaves your inbox. Everyone else still sees them. A new message brings it back, with only what comes after.",
    confirmLabel: "Delete",
  }) as ConfirmSpec,
});

const RESOURCE = {
  conversations: "genesis_chat.conversations",
  messages: "genesis_chat.messages",
  members: "genesis_chat.members",
  scheduled: "genesis_chat.scheduled",
  availability: "genesis_chat.availability",
  topics: "genesis_chat.topics",
} as const;

const inboxKeys = [chatKeys.inboxAll(), chatKeys.unread()];
const byId = (t: { readonly id: string }) => t.id;

/**
 * Chat's verbs as genesis-core actions, one per write, each running exactly the client's call:
 *
 * | id | target | input |
 * | --- | --- | --- |
 * | `chat.startConversation` | none | `{ kind, memberIds, options? }` |
 * | `chat.send` | none | the message (`ChatSendActionInput`) |
 * | `chat.edit` | a message | `{ body, mentions? }` |
 * | `chat.remove` | a message (asks first) | |
 * | `chat.react` | a message | `{ emoji, on? }` |
 * | `chat.pin` | a message | `{ on? }` |
 * | `chat.save` | a message | `{ on?, note? }` |
 * | `chat.report` | a message | `{ reason, note? }` |
 * | `chat.markRead` | a conversation | `{ seq? }` |
 * | `chat.deleteForMe` | a conversation (asks first) | `{ seq? }` |
 * | `chat.setMySettings` | a conversation | your settings |
 * | `chat.updateConversation` | a conversation | `{ title?, settings? }` |
 * | `chat.addMembers` | a conversation | `{ userIds }` |
 * | `chat.removeMember` | a conversation | `{ userId? }` (you, when left out) |
 * | `chat.setStatus` | a conversation | `{ status, assigneeId? }` |
 * | `chat.setTopic` | a conversation | `{ topic, input? }` |
 * | `chat.schedule` | none | the scheduled message |
 * | `chat.cancelScheduled` | a scheduled message | |
 * | `chat.setAvailability` | none | your away message and hours |
 * | `chat.broadcast` | none | `{ conversationIds, body, clientId?, silent? }` |
 *
 * `client` may be a function, read at each run (a client made after the actions, or replaced).
 *
 * ```ts
 * const actions = chatActions(client);
 * const runner = createActionRunner({ confirm, invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }) });
 * await runner.run(actions.pin, message, { on: true });
 * registry.register(...Object.values(actions));
 * ```
 */
export function chatActions(client: ChatClient | (() => ChatClient), options: ChatActionsOptions = {}) {
  const c = typeof client === "function" ? client : () => client;
  const me = () => (typeof options.userId === "function" ? options.userId() : options.userId) ?? null;
  const outbox = options.outbox ?? null;
  const words = options.confirm ?? {};
  const removeWords = words.remove === undefined ? chatActionWords.remove : words.remove;
  const deleteForMeWords = words.deleteForMe === undefined ? chatActionWords.deleteForMe : words.deleteForMe;
  const conversationOf = (m: ChatMessageRef) => m.conversationId;

  const startConversation = defineAction<"none", unknown, ChatStartActionInput, string>({
    id: "chat.startConversation",
    target: "none",
    resource: RESOURCE.conversations,
    label: "New conversation",
    icon: "message-plus",
    run: ({ input }) => (input.options === undefined ? c().startConversation(input.kind, input.memberIds) : c().startConversation(input.kind, input.memberIds, input.options)),
    invalidates: inboxKeys,
  });

  const send = defineAction<"none", unknown, ChatSendActionInput, ChatMessage | string>({
    id: "chat.send",
    target: "none",
    resource: RESOURCE.messages,
    label: "Send",
    icon: "send",
    run: async ({ input }) => {
      const { files, ...message } = input;
      if (outbox) return outbox.send(message, files ?? []);
      if (files?.length) throw new Error("Sending files needs the outbox: pass chatActions an outbox.");
      return c().send({ ...message, clientId: message.clientId ?? randomId() });
    },
    // Through the outbox, the message is only queued here: the outbox refreshes the inbox once it posts.
    invalidates: outbox ? [] : inboxKeys,
  });

  const edit = defineAction<"one", ChatMessageRef, { body: string; mentions?: string[] }, ChatMessage>({
    id: "chat.edit",
    target: "one",
    resource: RESOURCE.messages,
    label: "Edit",
    icon: "pencil",
    run: ({ target, input }) => c().edit(target.id, input.body, input.mentions ?? []),
    // The inbox shows the latest message's words.
    invalidates: [chatKeys.inboxAll()],
    targetKey: byId,
  });

  const remove = defineAction<"one", ChatMessageRef, undefined, void>({
    id: "chat.remove",
    target: "one",
    resource: RESOURCE.messages,
    label: "Delete",
    icon: "trash",
    tone: "destructive",
    ...(removeWords
      ? {
          confirm: (m: ChatMessageRef): ConfirmSpec => {
            const mine = me();
            // Only the default words know whose it is; words the app gave are its own.
            if (words.remove !== undefined || !mine || !m.senderId || m.senderId === mine) return removeWords;
            return { ...removeWords, body: chatActionWords.removeTheirs };
          },
        }
      : {}),
    run: ({ target }) => c().remove(target.id),
    // Receipts count read places against your latest message (member_reads, chat 0008): with this
    // one deleted, another may be your latest now. The inbox shows the latest message.
    invalidates: (_r, m) => [chatKeys.inboxAll(), ...(conversationOf(m) ? [chatKeys.members(conversationOf(m)!)] : [])],
    targetKey: byId,
  });

  const react = defineAction<"one", ChatMessageRef, { emoji: string; on?: boolean }, void>({
    id: "chat.react",
    target: "one",
    resource: RESOURCE.messages,
    label: "React",
    icon: "smile-plus",
    run: ({ target, input }) => c().react(target.id, input.emoji, input.on ?? true),
    invalidates: [],
    targetKey: byId,
  });

  const pin = defineAction<"one", ChatMessageRef, { on?: boolean } | undefined, void>({
    id: "chat.pin",
    target: "one",
    resource: RESOURCE.messages,
    label: "Pin",
    icon: "pin",
    run: ({ target, input }) => c().pin(target.id, input?.on ?? true),
    invalidates: (_r, m) => (conversationOf(m) ? [chatKeys.pins(conversationOf(m)!)] : [[...chatKeys.all, "pins"]]),
    targetKey: byId,
  });

  const save = defineAction<"one", ChatMessageRef, { on?: boolean; note?: string } | undefined, void>({
    id: "chat.save",
    target: "one",
    resource: RESOURCE.messages,
    label: "Save",
    icon: "bookmark",
    run: ({ target, input }) => (input?.note === undefined ? c().save(target.id, input?.on ?? true) : c().save(target.id, input.on ?? true, input.note)),
    invalidates: [],
    targetKey: byId,
  });

  const report = defineAction<"one", ChatMessageRef, { reason: ChatReportReason; note?: string }, string>({
    id: "chat.report",
    target: "one",
    resource: RESOURCE.messages,
    label: "Report",
    icon: "flag",
    run: ({ target, input }) => (input.note === undefined ? c().report(target.id, input.reason) : c().report(target.id, input.reason, input.note)),
    invalidates: [],
    targetKey: byId,
  });

  const markRead = defineAction<"one", ChatConversationRef, { seq?: number } | undefined, number>({
    id: "chat.markRead",
    target: "one",
    resource: RESOURCE.members,
    label: "Mark read",
    icon: "mail-open",
    run: ({ target, input }) => (input?.seq === undefined ? c().markRead(target.id) : c().markRead(target.id, input.seq)),
    invalidates: inboxKeys,
    targetKey: byId,
  });

  const deleteForMe = defineAction<"one", ChatConversationRef, { seq?: number } | undefined, void>({
    id: "chat.deleteForMe",
    target: "one",
    resource: RESOURCE.members,
    label: "Delete",
    icon: "trash",
    tone: "destructive",
    ...(deleteForMeWords ? { confirm: deleteForMeWords } : {}),
    run: ({ target, input }) => (input?.seq === undefined ? c().deleteConversationForMe(target.id) : c().deleteConversationForMe(target.id, input.seq)),
    invalidates: inboxKeys,
    targetKey: byId,
  });

  const setMySettings = defineAction<"one", ChatConversationRef, ChatMySettingsInput, void>({
    id: "chat.setMySettings",
    target: "one",
    resource: RESOURCE.members,
    label: "Conversation settings",
    icon: "settings",
    run: ({ target, input }) => c().setMySettings(target.id, input),
    invalidates: inboxKeys,
    targetKey: byId,
  });

  const updateConversation = defineAction<"one", ChatConversationRef, { title?: string; settings?: Record<string, unknown> }, void>({
    id: "chat.updateConversation",
    target: "one",
    resource: RESOURCE.conversations,
    label: "Edit conversation",
    icon: "pencil",
    run: ({ target, input }) => c().updateConversation(target.id, input),
    // The conversation itself refreshes from its live hint, which leaves its message lists alone.
    invalidates: [chatKeys.inboxAll()],
    targetKey: byId,
  });

  const addMembers = defineAction<"one", ChatConversationRef, { userIds: string[] }, void>({
    id: "chat.addMembers",
    target: "one",
    resource: RESOURCE.members,
    label: "Add people",
    icon: "user-plus",
    run: ({ target, input }) => c().addMembers(target.id, input.userIds),
    invalidates: (_r, t) => [chatKeys.members(t.id), chatKeys.inboxAll()],
    targetKey: byId,
  });

  const removeMember = defineAction<"one", ChatConversationRef, { userId?: string } | undefined, void>({
    id: "chat.removeMember",
    target: "one",
    resource: RESOURCE.members,
    label: "Remove from the conversation",
    icon: "user-minus",
    tone: "destructive",
    run: ({ target, input }) => (input?.userId === undefined ? c().removeMember(target.id) : c().removeMember(target.id, input.userId)),
    invalidates: (_r, t) => [chatKeys.members(t.id), chatKeys.role(t.id), ...inboxKeys],
    targetKey: byId,
  });

  const setStatus = defineAction<"one", ChatConversationRef, { status: ChatConversation["status"]; assigneeId?: string | null }, void>({
    id: "chat.setStatus",
    target: "one",
    resource: RESOURCE.conversations,
    label: "Set status",
    icon: "circle-check",
    run: ({ target, input }) => (input.assigneeId === undefined ? c().setStatus(target.id, input.status) : c().setStatus(target.id, input.status, input.assigneeId)),
    invalidates: [chatKeys.inboxAll()],
    targetKey: byId,
  });

  const setTopic = defineAction<"one", ChatConversationRef, { topic: string; input?: TopicInput }, void>({
    id: "chat.setTopic",
    target: "one",
    resource: RESOURCE.topics,
    label: "Save topic",
    icon: "hash",
    run: ({ target, input }) => c().setTopic(target.id, input.topic, input.input ?? {}),
    invalidates: (_r, t) => [chatKeys.topics(t.id)],
    targetKey: byId,
  });

  const schedule = defineAction<"none", unknown, Omit<ScheduleInput, "clientId"> & { clientId?: string }, string>({
    id: "chat.schedule",
    target: "none",
    resource: RESOURCE.scheduled,
    label: "Schedule",
    icon: "clock",
    run: ({ input }) => c().schedule({ ...input, clientId: input.clientId ?? randomId() }),
    invalidates: [chatKeys.scheduledAll()],
  });

  const cancelScheduled = defineAction<"one", ChatScheduledRef, undefined, void>({
    id: "chat.cancelScheduled",
    target: "one",
    resource: RESOURCE.scheduled,
    label: "Cancel",
    icon: "x",
    tone: "destructive",
    run: ({ target }) => c().cancelScheduled(target.id),
    invalidates: [chatKeys.scheduledAll()],
    targetKey: byId,
  });

  const setAvailability = defineAction<"none", unknown, AvailabilityInput, void>({
    id: "chat.setAvailability",
    target: "none",
    resource: RESOURCE.availability,
    label: "Set availability",
    icon: "moon",
    run: ({ input }) => c().setAvailability(input),
    // Members' availability is under each conversation's key; `useAvailability` refreshes those too.
    invalidates: [chatKeys.myAvailability()],
  });

  const broadcast = defineAction<"none", unknown, { conversationIds: string[]; body: string; clientId?: string; silent?: boolean }, string[]>({
    id: "chat.broadcast",
    target: "none",
    resource: RESOURCE.messages,
    label: "Send to each",
    icon: "send",
    run: ({ input }) => c().broadcast(input.conversationIds, input.clientId ?? randomId(), input.body, input.silent === undefined ? {} : { silent: input.silent }),
    invalidates: inboxKeys,
  });

  return Object.freeze({
    startConversation,
    send,
    edit,
    remove,
    react,
    pin,
    save,
    report,
    markRead,
    deleteForMe,
    setMySettings,
    updateConversation,
    addMembers,
    removeMember,
    setStatus,
    setTopic,
    schedule,
    cancelScheduled,
    setAvailability,
    broadcast,
  });
}

/** What `chatActions` returns: each verb's definition, by name. `Object.values(actions)` lists them. */
export type ChatActions = ReturnType<typeof chatActions>;

/** One of chat's actions. */
export type ChatAction = ChatActions[keyof ChatActions];

/** An action with its confirmation taken out: for a screen that has already asked. Same id. */
export function withoutConfirm<A extends AnyActionDefinition>(action: A): A {
  if (!action.confirm) return action;
  const { confirm: _asked, ...rest } = action as A & { confirm?: unknown };
  return defineAction(rest as never) as unknown as A;
}
