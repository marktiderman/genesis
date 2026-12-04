/**
 * @feat:chat
 * @marktiderman/genesis-chat: conversations, messages, media and live updates
 * in the app's own Supabase. The core has no React; `/react` adds hooks,
 * `/web` and `/native` render on Genesis UI, `/server` works the outbox.
 */
export * from "./core/types";
export * from "./core/client";
export * from "./core/media";
export * from "./core/thread";
export * from "./core/outbox";
export * from "./core/transfer";
export * from "./core/availability";
export * from "./core/extras";
export * from "./core/inbox";
export * from "./core/keys";
// Chat's verbs as genesis-core actions (ADR 0030) are in `/actions`, so the root stays free of
// genesis-core's actions runtime for apps that don't run them.
// The in-memory client (demos, a showcase, tests): platform-neutral, so a native app reaches it here too.
export { createMemoryChatClient, type MemoryChatClient, type MemoryChatOptions, type MemoryConversationSeed } from "./web/memory-client";
