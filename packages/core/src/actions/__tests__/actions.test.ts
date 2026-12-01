// @feat:view-actions
/**
 * ADR 0030: one action definition, the defaults every resource gets, a view's named actions as
 * definitions, and the one runner: availability, confirm, run once, outcome, invalidate, events.
 */
import { describe, expect, it, vi } from "vitest";

import {
  ActionDefinitionError,
  ActionRegistry,
  actionsOfView,
  availabilityOf,
  createActionRunner,
  defineAction,
  defineEvent,
  resourceActions,
  withActions,
  type ItemOutcome,
} from "..";
import { defineView } from "../../resource-view";
import { defineResource } from "../../schema/types";
import type { DataProvider } from "../../provider/types";

type Task = { id: string; title: string; status: "todo" | "done"; locked: boolean };

const tasks = defineResource<Task>()({
  name: "public.tasks",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "title", type: "string" },
    { name: "status", type: "string", enumValues: ["todo", "done"] },
    { name: "locked", type: "boolean" },
  ],
});

const view = defineView(tasks, {
  can: { delete: (t) => (t.locked ? "A locked task stays." : true) },
  actions: [
    { name: "complete", label: "Mark done", bulk: true, can: (t) => (t.status === "done" ? "It's already done." : true) },
    { name: "archive", label: "Archive", destructive: true, confirm: "Archive this task?" },
  ],
});

const row = (over: Partial<Task> = {}): Task => ({ id: "t1", title: "Write the ADR", status: "todo", locked: false, ...over });

function fakeProvider(over: Partial<DataProvider> = {}): DataProvider {
  return {
    getList: vi.fn(),
    getOne: vi.fn(),
    getMany: vi.fn(),
    create: vi.fn(async (_r: string, p: { data: unknown }) => ({ data: { id: "new", ...(p.data as object) } })),
    update: vi.fn(async (_r: string, p: { id: unknown; data: unknown }) => ({ data: { id: p.id, ...(p.data as object) } })),
    deleteOne: vi.fn(async (_r: string, p: { id: unknown }) => ({ data: { id: p.id } })),
    runAction: vi.fn(async (_r: string, p: { id: unknown }) => ({ data: { id: p.id } })),
    ...over,
  } as unknown as DataProvider;
}

describe("defineAction and defineEvent", () => {
  it("freeze a definition, default the tone, and list every problem at once", () => {
    const a = defineAction({ id: "group.rotateCode", target: "one", label: "New code", run: async () => "ABC" });
    expect(Object.isFrozen(a)).toBe(true);
    expect(a.tone).toBe("default");
    expect(() => defineAction({ id: "Rotate", target: "some" as never, label: " ", run: undefined as never })).toThrow(ActionDefinitionError);
    try {
      defineAction({ id: "Rotate", target: "some" as never, label: " ", run: undefined as never });
    } catch (e) {
      expect((e as ActionDefinitionError).problems).toHaveLength(4);
    }
    expect(() => defineAction({ id: "a.b", target: "one", label: "x", run: async () => [], outcome: () => [] })).toThrow(/outcome is for a many-target action/);
  });

  it("take a resource name with underscores, and events by the same grammar", () => {
    expect(defineAction({ id: "question_packs.create", target: "none", label: "New pack", run: async () => null }).id).toBe("question_packs.create");
    const fact = defineEvent<{ groupId: string }>({ id: "group.membersRemoved", resource: "groups" });
    expect(fact.id).toBe("group.membersRemoved");
    expect(() => defineEvent({ id: "nope" })).toThrow(ActionDefinitionError);
    expect(defineAction({ id: "group.removeMembers", target: "many", label: "Remove", emits: [fact], run: async () => [] }).emits).toEqual([fact]);
  });
});

describe("resourceActions", () => {
  it("derives create, update and delete from the view, guarded by its can", () => {
    const [create, update, remove] = resourceActions(view);
    expect([create!.id, update!.id, remove!.id]).toEqual(["tasks.create", "tasks.update", "tasks.delete"]);
    expect(create!.target).toBe("none");
    expect(remove!.tone).toBe("destructive");
    expect(availabilityOf(remove!, row({ locked: true }))).toEqual({ state: "disabled", reason: "A locked task stays." });
    expect(availabilityOf(remove!, row())).toEqual({ state: "enabled" });
    expect(remove!.confirm).toMatchObject({ confirmLabel: "Delete" });
  });

  it("is configured by verb, and false leaves one out", () => {
    const actions = resourceActions(view, { create: false, delete: { label: "Remove task", confirm: false } });
    expect(actions.map((a) => a.id)).toEqual(["tasks.update", "tasks.delete"]);
    expect(actions[1]!.label).toBe("Remove task");
    expect(actions[1]!.confirm).toBeUndefined();
  });

  it("runs through the provider's writes (the resource's full name), at the row's version", async () => {
    const provider = fakeProvider();
    const runner = createActionRunner({ provider });
    const [create, update, remove] = resourceActions(view, { versionOf: () => "7" });
    await runner.run(create!, undefined, { title: "New" });
    expect(provider.create).toHaveBeenCalledWith("public.tasks", { data: { title: "New" } });
    await runner.run(update!, row(), { title: "Renamed" });
    expect(provider.update).toHaveBeenCalledWith("public.tasks", { id: "t1", data: { title: "Renamed" }, expectedVersion: "7" });
    await runner.run(remove!, row());
    expect(provider.deleteOne).toHaveBeenCalledWith("public.tasks", { id: "t1", expectedVersion: "7" });
  });

  it("is replaced by the app's own action of the same id, which keeps its place", () => {
    const own = defineAction({ id: "tasks.delete", target: "one", label: "Move to the bin", run: async () => null });
    const extra = defineAction({ id: "tasks.duplicate", target: "one", label: "Duplicate", run: async () => null });
    const list = withActions(resourceActions(view), [own, extra]);
    expect(list.map((a) => a.label)).toEqual(["New task", "Edit task", "Move to the bin", "Duplicate"]);
  });
});

describe("actionsOfView", () => {
  it("turns a view's named actions into definitions run by the provider's runAction", async () => {
    const provider = fakeProvider();
    const actions = actionsOfView(view);
    expect(actions.map((a) => `${a.id}:${a.target}`)).toEqual(["tasks.complete:one", "tasks.completeMany:many", "tasks.archive:one"]);
    const archive = actions.find((a) => a.id === "tasks.archive")!;
    expect(archive.tone).toBe("destructive");
    expect(archive.confirm).toEqual({ title: "Archive this task?", confirmLabel: "Archive" });
    await createActionRunner({ provider }).run(archive, row());
    expect(provider.runAction).toHaveBeenCalledWith("public.tasks", { id: "t1", action: "archive" });
  });

  it("runs the bulk form per row and reports each row's outcome, skipping refused rows with the reason", async () => {
    const provider = fakeProvider({ runAction: vi.fn(async (_r: string, p: { id: unknown }) => (p.id === "t3" ? Promise.reject(new Error("Locked by someone else.")) : { data: { id: p.id } })) } as Partial<DataProvider>);
    const many = actionsOfView(view).find((a) => a.id === "tasks.completeMany")!;
    const result = await createActionRunner({ provider }).run<ItemOutcome[]>(many, [row(), row({ id: "t2", title: "Done one", status: "done" }), row({ id: "t3", title: "Third" })]);
    expect(result.status).toBe("done");
    expect(result.status === "done" && result.outcomes).toEqual([
      { name: "Write the ADR", ok: true },
      { name: "Done one", ok: false, note: "It's already done." },
      { name: "Third", ok: false, note: "Locked by someone else." },
    ]);
  });
});

describe("createActionRunner", () => {
  const rotate = defineAction({
    id: "group.rotateCode",
    target: "one",
    resource: "groups",
    label: "New code",
    tone: "destructive",
    confirm: { title: "Make a new code?", body: "The old one stops working.", confirmLabel: "New code" },
    available: (g: { id: string; archived?: boolean }) => (g.archived ? "An archived group has no code." : true),
    run: async ({ target }) => `${target.id}-NEW`,
    success: (code) => `New code: ${code}`,
  });

  it("asks, runs, invalidates the resource and reports start and success", async () => {
    const confirm = vi.fn().mockResolvedValue(true);
    const invalidate = vi.fn();
    const events: string[] = [];
    let t = 100;
    const runner = createActionRunner({ confirm, invalidate, now: () => (t += 50), onActionEvent: (e) => events.push(`${e.id}:${e.phase}:${e.targetCount}${e.durationMs ? `:${e.durationMs}` : ""}`) });
    const result = await runner.run(rotate, { id: "g1" });
    expect(confirm).toHaveBeenCalledWith(rotate.confirm, rotate);
    expect(result).toEqual({ status: "done", result: "g1-NEW", message: "New code: g1-NEW" });
    expect(invalidate).toHaveBeenCalledWith(["groups"]);
    expect(events).toEqual(["group.rotateCode:start:1", "group.rotateCode:success:1:50"]);
  });

  it("stops at a cancelled confirm and at a refused target, and runs nothing", async () => {
    const run = vi.fn(async () => "x");
    const a = defineAction({ ...rotate, run });
    const no = createActionRunner({ confirm: async () => false });
    expect(await no.run(a, { id: "g1" })).toEqual({ status: "cancelled" });
    expect(await no.run(a, { id: "g1", archived: true })).toEqual({ status: "unavailable", reason: "An archived group has no code." });
    expect(run).not.toHaveBeenCalled();
  });

  it("runs once per action and target: a second press while it runs gets the same promise", async () => {
    let finish!: (v: string) => void;
    const run = vi.fn(() => new Promise<string>((r) => (finish = r)));
    const a = defineAction({ id: "group.rotateCode", target: "one", label: "New code", run });
    const runner = createActionRunner();
    const first = runner.run(a, { id: "g1" });
    const second = runner.run(a, { id: "g1" });
    expect(second).toBe(first);
    expect(runner.isRunning(a, { id: "g1" })).toBe(true);
    const other = runner.run(a, { id: "g2" });
    expect(other).not.toBe(first);
    finish("done");
    await first;
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("turns a failure into plain words, refreshes what it touches and reports the error", async () => {
    const invalidate = vi.fn();
    const onActionEvent = vi.fn();
    const a = defineAction({ id: "group.rotateCode", target: "one", resource: "groups", label: "New code", run: async () => Promise.reject(new Error("Only an owner can do that.")) });
    const result = await createActionRunner({ invalidate, onActionEvent }).run(a, { id: "g1" });
    expect(result).toMatchObject({ status: "failed", message: "Only an owner can do that." });
    expect(invalidate).toHaveBeenCalledWith(["groups"]);
    expect(onActionEvent).toHaveBeenLastCalledWith(expect.objectContaining({ phase: "error" }));
  });

  it("won't run a many-target action on nothing", async () => {
    const a = defineAction({ id: "group.removeMembers", target: "many", label: "Remove", run: async () => [] });
    expect(await createActionRunner().run(a, [])).toEqual({ status: "unavailable", reason: "Nothing is selected." });
  });
});

describe("ActionRegistry", () => {
  it("finds actions by id and refuses a second definition under a taken id", () => {
    const registry = new ActionRegistry();
    const a = defineAction({ id: "app.signOut", target: "none", label: "Sign out", run: async () => null });
    const off = registry.register(a);
    expect(registry.get("app.signOut")).toBe(a);
    expect(() => registry.register(defineAction({ id: "app.signOut", target: "none", label: "Leave", run: async () => null }))).toThrow(ActionDefinitionError);
    off();
    expect(registry.get("app.signOut")).toBeUndefined();
  });
});
