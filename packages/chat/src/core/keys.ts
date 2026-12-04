/**
 * @feat:chat
 * The query keys chat's hooks read under (TanStack Query), in the core so actions (`chatActions`)
 * can name what they make stale without React. `/react` re-exports them.
 */
export const chatKeys = {
  all: ["genesis-chat"] as const,
  /** Every inbox list (each `inbox(opts)` is under it). */
  inboxAll: () => ["genesis-chat", "inbox"] as const,
  inbox: (opts?: object) => ["genesis-chat", "inbox", opts ?? {}] as const,
  unread: () => ["genesis-chat", "unread"] as const,
  conversation: (id: string) => ["genesis-chat", "conversation", id] as const,
  members: (id: string) => ["genesis-chat", "members", id] as const,
  role: (id: string) => ["genesis-chat", "role", id] as const,
  pins: (id: string) => ["genesis-chat", "pins", id] as const,
  files: (paths: string[]) => ["genesis-chat", "files", [...paths].sort()] as const,
  /** Under the conversation's key, so its `conversation` hint (set_topic broadcasts one) refreshes them. */
  topics: (id: string) => ["genesis-chat", "conversation", id, "topics"] as const,
  /** Every scheduled list (each `scheduled(conversationId)` is under it). */
  scheduledAll: () => ["genesis-chat", "scheduled"] as const,
  scheduled: (conversationId?: string | null) => ["genesis-chat", "scheduled", conversationId ?? null] as const,
  availability: (conversationId: string) => ["genesis-chat", "conversation", conversationId, "availability"] as const,
  myAvailability: () => ["genesis-chat", "my-availability"] as const,
  /** Every search's results (each `search(query, id)` is under it). */
  searchAll: () => ["genesis-chat", "search"] as const,
  /** One search's page: the limit is in the key, so a 30-result page is never reused where 100 were asked for. */
  search: (query: string, conversationId?: string | null, limit?: number) =>
    ["genesis-chat", "search", conversationId ?? null, query, limit ?? 30] as const,
  previews: (messageIds: string[]) => ["genesis-chat", "previews", [...messageIds].sort()] as const,
  /** One message's link previews (useLinkPreviews keeps one query per message). */
  preview: (messageId: string) => ["genesis-chat", "preview", messageId] as const,
};
