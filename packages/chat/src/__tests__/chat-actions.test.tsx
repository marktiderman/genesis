/**
 * @vitest-environment happy-dom
 * @feat:chat
 * Chat's verbs as genesis-core actions (`chatActions`): each runs exactly the client's call, asks
 * where the screens ask, and makes stale the keys the hooks read; the hooks run them through the
 * runner, with the screen's confirm.
 */
import { ActionRegistry, createActionRunner, type ActionEvent } from "@marktiderman/genesis-core/actions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatKeys } from "..";
import { chatActions, chatActionWords, withoutConfirm } from "../core/actions";
import type { ChatClient } from "../core/client";
import type { ChatInboxItem, ChatMessage } from "../core/types";
import { ChatProvider, defaultInboxActionLabels, inboxRowActions, useInboxActions, useMessageActions } from "../react";

afterEach(cleanup);

const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000a2";
const C = "00000000-0000-4000-8000-0000000000c1";
const M = "00000000-0000-4000-8000-0000000000e1";

const message = (over: Partial<ChatMessage> = {}) => ({ id: M, conversationId: C, senderId: ME, ...over }) as ChatMessage;

function fakeClient(over: Record<string, unknown> = {}) {
  return {
    startConversation: vi.fn(async () => C),
    send: vi.fn(async (input: { clientId: string }) => ({ id: M, clientId: input.clientId })),
    edit: vi.fn(async () => message()),
    remove: vi.fn(async () => undefined),
    react: vi.fn(async () => undefined),
    pin: vi.fn(async () => undefined),
    save: vi.fn(async () => undefined),
    report: vi.fn(async () => "report-1"),
    markRead: vi.fn(async () => 7),
    deleteConversationForMe: vi.fn(async () => undefined),
    setMySettings: vi.fn(async () => undefined),
    updateConversation: vi.fn(async () => undefined),
    addMembers: vi.fn(async () => undefined),
    removeMember: vi.fn(async () => undefined),
    setStatus: vi.fn(async () => undefined),
    setTopic: vi.fn(async () => undefined),
    schedule: vi.fn(async () => "scheduled-1"),
    cancelScheduled: vi.fn(async () => undefined),
    setAvailability: vi.fn(async () => undefined),
    broadcast: vi.fn(async () => ["m1", "m2"]),
    message: vi.fn(async () => message()),
    inbox: vi.fn(async () => []),
    unreadTotal: vi.fn(async () => 0),
    subscribeInbox: vi.fn(() => ({ unsubscribe: vi.fn() })),
    ...over,
  };
}
type Fake = ReturnType<typeof fakeClient>;
const asClient = (f: Fake) => f as unknown as ChatClient;

describe("chatActions", () => {
  it("names every verb chat.<verb>, destructive where it removes, and registers without a clash", () => {
    const actions = chatActions(asClient(fakeClient()));
    expect(Object.values(actions).map((a) => a.id)).toEqual([
      "chat.startConversation",
      "chat.send",
      "chat.edit",
      "chat.remove",
      "chat.react",
      "chat.pin",
      "chat.save",
      "chat.report",
      "chat.markRead",
      "chat.deleteForMe",
      "chat.setMySettings",
      "chat.updateConversation",
      "chat.addMembers",
      "chat.removeMember",
      "chat.setStatus",
      "chat.setTopic",
      "chat.schedule",
      "chat.cancelScheduled",
      "chat.setAvailability",
      "chat.broadcast",
    ]);
    const destructive = Object.values(actions).filter((a) => a.tone === "destructive").map((a) => a.id);
    expect(destructive).toEqual(["chat.remove", "chat.deleteForMe", "chat.removeMember", "chat.cancelScheduled"]);
    // Only where the screens ask today.
    expect(Object.values(actions).filter((a) => a.confirm).map((a) => a.id)).toEqual(["chat.remove", "chat.deleteForMe"]);
    expect(Object.isFrozen(actions.pin)).toBe(true);
    const registry = new ActionRegistry();
    registry.register(...Object.values(actions));
    expect(registry.get("chat.pin")).toBe(actions.pin);
  });

  it("runs exactly the client's call for each verb", async () => {
    const f = fakeClient();
    const a = chatActions(asClient(f));
    const runner = createActionRunner({ confirm: async () => true });
    const m = message();
    const conv = { id: C };
    await runner.run(a.startConversation, undefined, { kind: "direct", memberIds: [OTHER], options: { title: "Hi" } });
    expect(f.startConversation).toHaveBeenCalledWith("direct", [OTHER], { title: "Hi" });
    await runner.run(a.send, undefined, { conversationId: C, clientId: "c1", body: "hello" });
    expect(f.send).toHaveBeenCalledWith({ conversationId: C, clientId: "c1", body: "hello" });
    await runner.run(a.edit, m, { body: "edited", mentions: [OTHER] });
    expect(f.edit).toHaveBeenCalledWith(M, "edited", [OTHER]);
    await runner.run(a.remove, m);
    expect(f.remove).toHaveBeenCalledWith(M);
    await runner.run(a.react, m, { emoji: "👍", on: false });
    expect(f.react).toHaveBeenCalledWith(M, "👍", false);
    await runner.run(a.pin, m, { on: false });
    expect(f.pin).toHaveBeenCalledWith(M, false);
    await runner.run(a.save, m, { note: "later" });
    expect(f.save).toHaveBeenCalledWith(M, true, "later");
    const reported = await runner.run(a.report, m, { reason: "spam" });
    expect(f.report).toHaveBeenCalledWith(M, "spam");
    expect(reported).toMatchObject({ status: "done", result: "report-1" });
    await runner.run(a.markRead, conv, { seq: 9 });
    expect(f.markRead).toHaveBeenCalledWith(C, 9);
    await runner.run(a.deleteForMe, conv, { seq: 7 });
    expect(f.deleteConversationForMe).toHaveBeenCalledWith(C, 7);
    await runner.run(a.setMySettings, conv, { pinned: true });
    expect(f.setMySettings).toHaveBeenCalledWith(C, { pinned: true });
    await runner.run(a.updateConversation, conv, { title: "Team" });
    expect(f.updateConversation).toHaveBeenCalledWith(C, { title: "Team" });
    await runner.run(a.addMembers, conv, { userIds: [OTHER] });
    expect(f.addMembers).toHaveBeenCalledWith(C, [OTHER]);
    await runner.run(a.removeMember, conv, { userId: OTHER });
    expect(f.removeMember).toHaveBeenCalledWith(C, OTHER);
    await runner.run(a.setStatus, conv, { status: "solved" });
    expect(f.setStatus).toHaveBeenCalledWith(C, "solved");
    await runner.run(a.setTopic, conv, { topic: "week-1", input: { title: "Week 1" } });
    expect(f.setTopic).toHaveBeenCalledWith(C, "week-1", { title: "Week 1" });
    const sendAt = "2030-01-01T09:00:00.000Z";
    await runner.run(a.schedule, undefined, { conversationId: C, clientId: "s1", body: "later", sendAt });
    expect(f.schedule).toHaveBeenCalledWith({ conversationId: C, clientId: "s1", body: "later", sendAt });
    await runner.run(a.cancelScheduled, { id: "scheduled-1" });
    expect(f.cancelScheduled).toHaveBeenCalledWith("scheduled-1");
    await runner.run(a.setAvailability, undefined, { awayMessage: "Away" });
    expect(f.setAvailability).toHaveBeenCalledWith({ awayMessage: "Away" });
    await runner.run(a.broadcast, undefined, { conversationIds: [C], body: "all", clientId: "b1" });
    expect(f.broadcast).toHaveBeenCalledWith([C], "b1", "all", {});
  });

  it("reads a client given as a function at each run", async () => {
    let current = fakeClient();
    const a = chatActions(() => asClient(current));
    const runner = createActionRunner();
    current = fakeClient();
    await runner.run(a.pin, message());
    expect(current.pin).toHaveBeenCalledWith(M, true);
  });

  it("makes the keys the hooks read stale, never a message list", async () => {
    const a = chatActions(asClient(fakeClient()));
    const invalidate = vi.fn();
    const runner = createActionRunner({ invalidate, confirm: async () => true });
    const keysOf = async (run: () => Promise<unknown>) => {
      invalidate.mockClear();
      await run();
      return invalidate.mock.calls.map(([k]) => k);
    };
    expect(await keysOf(() => runner.run(a.pin, message()))).toEqual([chatKeys.pins(C)]);
    expect(await keysOf(() => runner.run(a.markRead, { id: C }))).toEqual([chatKeys.inboxAll(), chatKeys.unread()]);
    expect(await keysOf(() => runner.run(a.remove, message()))).toEqual([chatKeys.inboxAll(), chatKeys.members(C)]);
    expect(await keysOf(() => runner.run(a.cancelScheduled, { id: "s" }))).toEqual([chatKeys.scheduledAll()]);
    expect(await keysOf(() => runner.run(a.setTopic, { id: C }, { topic: "t" }))).toEqual([chatKeys.topics(C)]);
    expect(await keysOf(() => runner.run(a.edit, message(), { body: "x" }))).toEqual([chatKeys.inboxAll()]);
    // A message list is never refetched by an action: its pages would drop.
    for (const [key] of invalidate.mock.calls) expect((key as unknown[])[3]).not.toBe("messages");
  });

  it("asks before Delete and Delete for me, with whose message it is, and fails closed with no confirm", async () => {
    const f = fakeClient();
    const a = chatActions(asClient(f), { userId: ME });
    const confirm = vi.fn(async () => false);
    const runner = createActionRunner({ confirm });
    expect(await runner.run(a.remove, message({ senderId: OTHER }))).toEqual({ status: "cancelled" });
    expect(confirm).toHaveBeenCalledWith({ ...chatActionWords.remove, body: chatActionWords.removeTheirs }, a.remove);
    expect(f.remove).not.toHaveBeenCalled();
    await runner.run(a.remove, message());
    expect(confirm).toHaveBeenLastCalledWith(chatActionWords.remove, a.remove);
    await runner.run(a.deleteForMe, { id: C });
    expect(confirm).toHaveBeenLastCalledWith(chatActionWords.deleteForMe, a.deleteForMe);
    expect(f.deleteConversationForMe).not.toHaveBeenCalled();
    // A runner that can't ask doesn't delete.
    const silent = createActionRunner();
    expect(await silent.run(a.remove, message())).toMatchObject({ status: "failed" });
    expect(f.remove).not.toHaveBeenCalled();
    // A screen that asked itself runs it without the question.
    expect(await silent.run(withoutConfirm(a.remove), message())).toMatchObject({ status: "done" });
    expect(f.remove).toHaveBeenCalledWith(M);
    // Words of the app's own, or none.
    const own = chatActions(asClient(f), { confirm: { remove: { title: "Supprimer ?" }, deleteForMe: false } });
    expect(own.deleteForMe.confirm).toBeUndefined();
    const ask = vi.fn(async () => true);
    await createActionRunner({ confirm: ask }).run(own.remove, message({ senderId: OTHER }));
    expect(ask).toHaveBeenCalledWith({ title: "Supprimer ?" }, own.remove);
  });

  it("sends through the outbox when given one, files and all", async () => {
    const f = fakeClient();
    const outbox = { send: vi.fn(async () => "client-9") };
    const a = chatActions(asClient(f), { outbox });
    const file = { data: "file:///a.jpg", name: "a.jpg", contentType: "image/jpeg" };
    const invalidate = vi.fn();
    const result = await createActionRunner({ invalidate }).run(a.send, undefined, { conversationId: C, body: "hi", files: [file] });
    expect(result).toMatchObject({ status: "done", result: "client-9" });
    expect(outbox.send).toHaveBeenCalledWith({ conversationId: C, body: "hi" }, [file]);
    expect(f.send).not.toHaveBeenCalled();
    // The outbox refreshes the inbox once the message posts.
    expect(invalidate).not.toHaveBeenCalled();
    const direct = chatActions(asClient(f));
    expect(await createActionRunner().run(direct.send, undefined, { conversationId: C, files: [file] })).toMatchObject({ status: "failed" });
  });
});

describe("the hooks run chat's actions", () => {
  function wrap(f: Fake, onActionEvent?: (e: ActionEvent) => void) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <ChatProvider client={asClient(f)} userId={ME} {...(onActionEvent ? { onActionEvent } : {})}>
          {children}
        </ChatProvider>
      </QueryClientProvider>
    );
    return { wrapper, queryClient };
  }

  it("Delete asks through the screen's confirm, and a no deletes nothing", async () => {
    const f = fakeClient();
    const confirm = vi.fn(async () => false);
    const events: ActionEvent[] = [];
    const { wrapper } = wrap(f, (e) => events.push(e));
    const { result } = renderHook(() => useMessageActions({ confirm }), { wrapper });
    await act(() => result.current.remove(message({ senderId: OTHER })));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Delete this message?", body: chatActionWords.removeTheirs }), expect.objectContaining({ id: "chat.remove" }));
    expect(f.remove).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await act(() => result.current.remove(message()));
    expect(f.remove).toHaveBeenCalledWith(M);
    expect(events.map((e) => `${e.id}:${e.phase}`)).toEqual(["chat.remove:start", "chat.remove:success"]);
  });

  it("without a confirm, Delete runs at once (the screen asked), and a failure rejects with the client's error", async () => {
    const f = fakeClient({ pin: vi.fn(async () => Promise.reject(new Error("Not allowed"))) });
    const { wrapper } = wrap(f);
    const { result } = renderHook(() => useMessageActions(), { wrapper });
    await act(() => result.current.remove(message()));
    expect(f.remove).toHaveBeenCalledWith(M);
    await expect(result.current.pin(message(), true)).rejects.toThrow("Not allowed");
  });

  it("useInboxActions with a confirm asks for Delete for me itself, so the row doesn't ask twice", async () => {
    const f = fakeClient();
    const confirm = vi.fn(async () => true);
    const { wrapper, queryClient } = wrap(f);
    const forget = vi.spyOn(queryClient, "removeQueries");
    const { result } = renderHook(() => useInboxActions({ confirm, labels: { deleteConversationTitle: "Effacer ?" } }), { wrapper });
    expect(result.current.confirmsDelete).toBe(true);
    const rowConfirm = vi.fn(async () => true);
    const item = { conversationId: C, lastSeq: 7, unread: 0, pinned: false, muted: false, archived: false } as ChatInboxItem;
    const del = inboxRowActions(item, result.current, defaultInboxActionLabels, { confirm: rowConfirm }).find((x) => x.id === "delete")!;
    act(() => del.onPress());
    await waitFor(() => expect(f.deleteConversationForMe).toHaveBeenCalledWith(C, 7));
    expect(rowConfirm).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Effacer ?", body: defaultInboxActionLabels.deleteConversationBody }), expect.objectContaining({ id: "chat.deleteForMe" }));
    await waitFor(() => expect(forget).toHaveBeenCalledWith({ queryKey: chatKeys.conversation(C) }));
    // Without one, the row asks and the action runs without asking again (as before).
    const plain = renderHook(() => useInboxActions(), { wrapper });
    expect(plain.result.current.confirmsDelete).toBe(false);
    await act(() => plain.result.current.deleteForMe(item));
    expect(f.deleteConversationForMe).toHaveBeenCalledTimes(2);
  });
});
