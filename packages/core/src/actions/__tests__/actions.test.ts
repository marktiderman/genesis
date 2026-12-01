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

const yes = async () => true;

describe("defineAction and defineEvent", () => {
  it("freeze a definition, default the tone, and list every problem at once", () => {
    const a = defineAction({ id: "project.rotateKey", target: "one", label: "New key", run: async () => "ABC" });
    expect(Object.isFrozen(a)).toBe(true);
    expect(a.tone).toBe("default");
    expect(() => defineAction({ id: "Rename", target: "some" as never, label: " ", run: undefined as never })).toThrow(ActionDefinitionError);
    try {
      defineAction({ id: "Rename", target: "some" as never, label: " ", run: undefined as never });
    } catch (e) {
      expect((e as ActionDefinitionError).problems).toHaveLength(4);
    }
    expect(() => defineAction({ id: "a.b", target: "one", label: "x", run: async () => [], outcome: () => [] })).toThrow(/outcome is for a many-target action/);
  });

  it("take a resource name with underscores, and events by the same grammar", () => {
    expect(defineAction({ id: "question_packs.create", target: "none", label: "New pack", run: async () => null }).id).toBe("question_packs.create");
    const fact = defineEvent<{ teamId: string }>({ id: "team.membersRemoved", resource: "teams" });
    expect(fact.id).toBe("team.membersRemoved");
    expect(() => defineEvent({ id: "nope" })).toThrow(ActionDefinitionError);
    expect(defineAction({ id: "team.removeMembers", target: "many", label: "Remove", emits: [fact], run: async () => [] }).emits).toEqual([fact]);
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
    const runner = createActionRunner({ provider, confirm: yes });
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
    await createActionRunner({ provider, confirm: yes }).run(archive, row());
    expect(provider.runAction).toHaveBeenCalledWith("public.tasks", { id: "t1", action: "archive" });
  });

  it("passes a bulk handler only the rows the view allows, and reports the refused ones as not done", async () => {
    const run = vi.fn();
    const bulkView = defineView(tasks, {
      actions: [{ name: "complete", label: "Mark done", bulk: { run }, can: (t) => (t.status === "done" ? "It's already done." : true) }],
    });
    const many = actionsOfView(bulkView).find((a) => a.id === "tasks.completeMany")!;
    const first = row();
    const done = row({ id: "t2", title: "Done one", status: "done" });
    const result = await createActionRunner({ provider: fakeProvider() }).run<ItemOutcome[]>(many, [first, done]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toEqual({ kind: "rows", rows: [first] });
    expect(result.status === "done" && result.outcomes).toEqual([
      { name: "Write the ADR", ok: true },
      { name: "Done one", ok: false, note: "It's already done." },
    ]);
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
    id: "project.rotateKey",
    target: "one",
    resource: "projects",
    label: "New key",
    tone: "destructive",
    confirm: { title: "Make a new key?", body: "The old key stops working.", confirmLabel: "New key" },
    available: (g: { id: string; archived?: boolean }) => (g.archived ? "An archived project has no key." : true),
    run: async ({ target }) => `${target.id}-NEW`,
    success: (key) => `New key: ${key}`,
  });

  it("asks, runs, invalidates the resource and reports start and success", async () => {
    const confirm = vi.fn().mockResolvedValue(true);
    const invalidate = vi.fn();
    const events: string[] = [];
    let t = 100;
    const runner = createActionRunner({ confirm, invalidate, now: () => (t += 50), onActionEvent: (e) => events.push(`${e.id}:${e.phase}:${e.targetCount}${e.durationMs ? `:${e.durationMs}` : ""}`) });
    const result = await runner.run(rotate, { id: "g1" });
    expect(confirm).toHaveBeenCalledWith(rotate.confirm, rotate);
    expect(result).toEqual({ status: "done", result: "g1-NEW", message: "New key: g1-NEW" });
    expect(invalidate).toHaveBeenCalledWith(["projects"]);
    expect(events).toEqual(["project.rotateKey:start:1", "project.rotateKey:success:1:50"]);
  });

  it("fails closed: an action that asks first doesn't run where nothing can ask", async () => {
    const run = vi.fn(async () => "x");
    const result = await createActionRunner().run(defineAction({ ...rotate, run }), { id: "g1" });
    expect(result).toMatchObject({ status: "failed" });
    expect(run).not.toHaveBeenCalled();
  });

  it("never throws: a guard or confirm that throws comes back as failed, and nothing ran", async () => {
    const run = vi.fn(async () => "x");
    const guard = defineAction({ id: "project.rotateKey", target: "one", label: "New key", available: () => { throw new Error("bad target"); }, run });
    expect(await createActionRunner().run(guard, { id: "g1" })).toMatchObject({ status: "failed", message: "bad target" });
    const asks = defineAction({ id: "project.rotateKey", target: "one", label: "New key", confirm: { title: "Sure?" }, run });
    expect(await createActionRunner({ confirm: async () => { throw new Error("dialog broke"); } }).run(asks, { id: "g1" })).toMatchObject({ status: "failed", message: "dialog broke" });
    expect(run).not.toHaveBeenCalled();
  });

  it("keeps a committed write done when a step after it throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = defineAction({
      id: "projects.create",
      target: "none",
      resource: "projects",
      label: "New project",
      run: async () => ({ id: "g9" }),
      invalidates: () => { throw new Error("keys broke"); },
      success: () => { throw new Error("words broke"); },
    });
    const events: string[] = [];
    const result = await createActionRunner({
      invalidate: () => Promise.reject(new Error("cache broke")),
      onActionEvent: (e) => {
        events.push(e.phase);
        if (e.phase === "success") throw new Error("analytics broke");
      },
    }).run(a);
    expect(result).toEqual({ status: "done", result: { id: "g9" } });
    expect(events).toEqual(["start", "success"]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("never rejects: a throwing clock after a committed write, a throwing messageOf, a target JSON can't write", async () => {
    const committed = defineAction({ id: "projects.create", target: "none", label: "New project", run: async () => ({ id: "p1" }) });
    expect(await createActionRunner({ now: () => { throw new Error("clock broke"); } }).run(committed)).toEqual({ status: "done", result: { id: "p1" } });
    const failing = defineAction({ id: "projects.create", target: "none", label: "New project", run: async () => Promise.reject(new Error("refused")) });
    expect(await createActionRunner({ messageOf: () => { throw new Error("words broke"); } }).run(failing)).toMatchObject({ status: "failed", message: "refused" });
    const cyclic: Record<string, unknown> = { name: "loop" };
    cyclic.self = cyclic;
    const one = defineAction({ id: "projects.inspect", target: "one", label: "Inspect", run: async () => "ok" });
    const runner = createActionRunner();
    expect(await runner.run(one, cyclic)).toEqual({ status: "done", result: "ok" });
  });

  it("returns a promise even when a target's id getter throws", async () => {
    const hostile = {
      get id(): string {
        throw new Error("no id");
      },
    };
    const one = defineAction({ id: "projects.inspect", target: "one", label: "Inspect", run: async () => "ok" });
    const runner = createActionRunner();
    let pending!: Promise<unknown>;
    expect(() => (pending = runner.run(one, hostile))).not.toThrow();
    expect(await pending).toEqual({ status: "done", result: "ok" });
  });

  it("keeps BigInt targets apart: 1n and 2n run separately", async () => {
    let finish!: () => void;
    const run = vi.fn(() => new Promise<string>((resolve) => (finish = () => resolve("ok"))));
    const one = defineAction({ id: "projects.inspect", target: "one", label: "Inspect", run });
    const runner = createActionRunner();
    const a = runner.run(one, 1n);
    const b = runner.run(one, 2n);
    expect(b).not.toBe(a);
    expect(run).toHaveBeenCalledTimes(2);
    expect(runner.run(one, 1n)).toBe(a);
    finish();
  });

  it("keeps an action done when its outcome callback throws after the write", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const many = defineAction({ id: "team.removeMembers", target: "many", label: "Remove", run: async () => ["a"], outcome: () => { throw new Error("outcome broke"); } });
    const result = await createActionRunner().run(many, [{ id: "m1" }]);
    expect(result).toEqual({ status: "done", result: ["a"] });
    error.mockRestore();
  });

  it("stops at a cancelled confirm and at a refused target, and runs nothing", async () => {
    const run = vi.fn(async () => "x");
    const a = defineAction({ ...rotate, run });
    const no = createActionRunner({ confirm: async () => false });
    expect(await no.run(a, { id: "g1" })).toEqual({ status: "cancelled" });
    expect(await no.run(a, { id: "g1", archived: true })).toEqual({ status: "unavailable", reason: "An archived project has no key." });
    expect(run).not.toHaveBeenCalled();
  });

  it("runs once per action and target: a second press while it runs gets the same promise", async () => {
    let finish!: (v: string) => void;
    const run = vi.fn(() => new Promise<string>((r) => (finish = r)));
    const a = defineAction({ id: "project.rotateKey", target: "one", label: "New key", run });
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
    const a = defineAction({ id: "project.rotateKey", target: "one", resource: "projects", label: "New key", run: async () => Promise.reject(new Error("Only an owner can do that.")) });
    const result = await createActionRunner({ invalidate, onActionEvent }).run(a, { id: "g1" });
    expect(result).toMatchObject({ status: "failed", message: "Only an owner can do that." });
    expect(invalidate).toHaveBeenCalledWith(["projects"]);
    expect(onActionEvent).toHaveBeenLastCalledWith(expect.objectContaining({ phase: "error" }));
  });

  it("won't run a many-target action on nothing", async () => {
    const a = defineAction({ id: "team.removeMembers", target: "many", label: "Remove", run: async () => [] });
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

  it("refuses two definitions with one id in the same call", () => {
    const registry = new ActionRegistry();
    const a = defineAction({ id: "app.signOut", target: "none", label: "Sign out", run: async () => null });
    const b = defineAction({ id: "app.signOut", target: "none", label: "Leave", run: async () => null });
    expect(() => registry.register(a, b)).toThrow(ActionDefinitionError);
    expect(registry.get("app.signOut")).toBeUndefined();
  });
});
