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
  viewActionId,
  withActions,
  type ItemOutcome,
} from "..";
import { defineView } from "../../resource-view";
import { defineResource } from "../../schema/types";
import type { DataProvider } from "../../provider/types";
import { setErrorReporter } from "../../errors";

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
/** Lets started runs reach their `run` (the runner starts each on the next tick). */
const flush = () => new Promise((r) => setTimeout(r, 0));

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
    const result = await createActionRunner({ provider: fakeProvider() }).run(many, [first, done]);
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
    const result = await createActionRunner({ provider }).run(many, [row(), row({ id: "t2", title: "Done one", status: "done" }), row({ id: "t3", title: "Third" })]);
    expect(result.status).toBe("done");
    expect(result.status === "done" && result.outcomes).toEqual([
      { name: "Write the ADR", ok: true },
      { name: "Done one", ok: false, note: "It's already done." },
      { name: "Third", ok: false, note: "Locked by someone else." },
    ]);
  });
});

describe("actionsOfView with the screen's executor (ADR 0030 stage b)", () => {
  it("runs each row action, and the bulk form per row, through `run` in place of the provider", async () => {
    const provider = fakeProvider();
    const run = vi.fn(async () => undefined);
    const actions = actionsOfView(view, { run });
    const runner = createActionRunner({ provider, confirm: yes });
    await runner.run(actions.find((a) => a.id === "tasks.archive")!, row());
    expect(run).toHaveBeenCalledWith("archive", row());
    await runner.run(actions.find((a) => a.id === "tasks.completeMany")!, [row(), row({ id: "t2" })]);
    expect(run).toHaveBeenCalledWith("complete", row({ id: "t2" }));
    expect(provider.runAction).not.toHaveBeenCalled();
  });

  it("names a view action's id as actionsOfView makes it", () => {
    expect(viewActionId(view, "complete")).toBe("tasks.complete");
    expect(viewActionId(view, "mark paid")).toBe("tasks.markPaid");
    expect(viewActionId(view, "  ")).toBeUndefined();
    expect(actionsOfView(view).map((a) => a.id)).toContain(viewActionId(view, "archive"));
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
    const error = vi.fn();
    const restore = setErrorReporter(error);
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
    expect(error).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ source: "core:actions", tags: expect.objectContaining({ action: "projects.create", after: "commit" }) }));
    restore();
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
    expect(await runner.run(one, cyclic as never)).toEqual({ status: "done", result: "ok" });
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
    expect(() => (pending = runner.run(one, hostile as never))).not.toThrow();
    expect(await pending).toEqual({ status: "done", result: "ok" });
  });

  it("keeps BigInt targets apart: 1n and 2n run separately", async () => {
    let finish!: () => void;
    const run = vi.fn(() => new Promise<string>((resolve) => (finish = () => resolve("ok"))));
    const one = defineAction({ id: "projects.inspect", target: "one", label: "Inspect", run });
    const runner = createActionRunner();
    const a = runner.run(one, 1n as never);
    const b = runner.run(one, 2n as never);
    expect(b).not.toBe(a);
    expect(runner.run(one, 1n as never)).toBe(a);
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    finish();
  });

  it("keeps an action done when its outcome callback throws after the write", async () => {
    const restore = setErrorReporter(() => {});
    const many = defineAction({ id: "team.removeMembers", target: "many", label: "Remove", run: async () => ["a"], outcome: () => { throw new Error("outcome broke"); } });
    const result = await createActionRunner().run(many, [{ id: "m1" }]);
    expect(result).toEqual({ status: "done", result: ["a"] });
    restore();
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
    const finish: ((v: string) => void)[] = [];
    const run = vi.fn(() => new Promise<string>((r) => finish.push(r)));
    const a = defineAction({ id: "project.rotateKey", target: "one", label: "New key", run });
    const runner = createActionRunner();
    const first = runner.run(a, { id: "g1" });
    const second = runner.run(a, { id: "g1" });
    expect(second).toBe(first);
    expect(runner.isRunning(a, { id: "g1" })).toBe(true);
    const other = runner.run(a, { id: "g2" });
    expect(other).not.toBe(first);
    await flush();
    for (const f of finish) f("done");
    await Promise.all([first, other]);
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

describe("after the review of #939", () => {
  it("runs once per action, target and input: other input is its own run (M1)", async () => {
    const finish: (() => void)[] = [];
    const provider = fakeProvider({
      create: vi.fn((_r: string, p: { data: unknown }) => new Promise((resolve) => finish.push(() => resolve({ data: { id: "new", ...(p.data as object) } })))),
      update: vi.fn((_r: string, p: { id: unknown; data: unknown }) => new Promise((resolve) => finish.push(() => resolve({ data: { id: p.id, ...(p.data as object) } })))),
    } as Partial<DataProvider>);
    const runner = createActionRunner({ provider });
    const [create, update] = resourceActions(view);
    // Two quick creates with different titles both write.
    const a = runner.run(create!, undefined, { title: "One" });
    const b = runner.run(create!, undefined, { title: "Two" });
    expect(b).not.toBe(a);
    // The same create pressed twice is one run, whatever order its keys come in.
    expect(runner.run(create!, undefined, { title: "One" })).toBe(a);
    // Editing field A, then field B, on one row: two writes.
    const edit1 = runner.run(update!, row(), { title: "Renamed" });
    const edit2 = runner.run(update!, row(), { status: "done" });
    expect(edit2).not.toBe(edit1);
    expect(runner.isRunning(update!, row(), { status: "done" })).toBe(true);
    await flush();
    for (const f of finish) f();
    await Promise.all([a, b, edit1, edit2]);
    expect(provider.create).toHaveBeenCalledTimes(2);
    expect(provider.update).toHaveBeenCalledTimes(2);
    expect(provider.update).toHaveBeenCalledWith("public.tasks", { id: "t1", data: { status: "done" } });
  });

  it("keys an input's object by its contents, not its key order", () => {
    let finish!: () => void;
    const act = defineAction({ id: "projects.move", target: "none", label: "Move", run: () => new Promise<string>((r) => (finish = () => r("ok"))) });
    const runner = createActionRunner();
    const p = runner.run(act, undefined, { a: 1, b: 2 } as never);
    expect(runner.run(act, undefined, { b: 2, a: 1 } as never)).toBe(p);
    void flush().then(() => finish());
  });

  it("types run and useAction by the definition (M2)", () => {
    const one = defineAction<"one", { id: string }, { name: string }, number>({ id: "projects.rename", target: "one", label: "Rename", run: async ({ input }) => input.name.length });
    const runner = createActionRunner();
    const typed: Promise<import("..").ActionResult<number>> = runner.run(one, { id: "p1" }, { name: "x" });
    void typed;
    // @ts-expect-error: a one-target action takes one item, not a list
    void runner.run(one, [{ id: "p1" }]);
    // @ts-expect-error: its input has a name
    void runner.run(one, { id: "p1" }, { title: "x" });
  });

  it("makes ids from view action names defineView accepts, and leaves out one id two would share (M4, L7)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const named = defineView(tasks, {
      actions: [
        { name: "Archive", label: "Archive" },
        { name: "mark paid", label: "Mark paid" },
        { name: "2fa", label: "Two-factor" },
        { name: "markPaid", label: "Paid again" },
        { name: "Delete", label: "Delete hard" },
      ],
    });
    const ids = actionsOfView(named).map((a) => a.id);
    expect(ids).toEqual(["tasks.archive", "tasks.markPaid", "tasks.action2fa", "tasks.delete"]);
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toMatch(/"markPaid" and "mark paid" both make the action id "tasks.markPaid"/);
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toMatch(/also a default action's/);
    warn.mockRestore();
  });

  it("names both resources when a registry refuses an id two schemas share (L7)", () => {
    const registry = new ActionRegistry();
    registry.register(defineAction({ id: "tasks.create", target: "none", resource: "public.tasks", label: "New", run: async () => null }));
    expect(() => registry.register(defineAction({ id: "tasks.create", target: "none", resource: "archive.tasks", label: "New", run: async () => null }))).toThrow(/resource public\.tasks.*resource archive\.tasks/);
  });

  it("keys a row by all of it, not its id: rows that share an id but differ run apart (L2)", () => {
    const one = defineAction({ id: "projects.inspect", target: "one", label: "Inspect", run: () => new Promise<string>(() => {}) });
    const runner = createActionRunner();
    expect(runner.run(one, { id: "1", code: "a" } as never)).not.toBe(runner.run(one, { id: "1", code: "b" } as never));
    expect(runner.run(one, { id: { a: 1 } } as never)).not.toBe(runner.run(one, { id: { a: 2 } } as never));
    const same = runner.run(one, { id: null, code: "c" } as never);
    expect(runner.run(one, { code: "c", id: null } as never)).toBe(same);
  });

  it("counts a bulk run's items that weren't done, in its result and its event (L3)", async () => {
    const onActionEvent = vi.fn();
    const provider = fakeProvider({ runAction: vi.fn(async () => Promise.reject(new Error("No."))) } as Partial<DataProvider>);
    const many = actionsOfView(view).find((a) => a.id === "tasks.completeMany")!;
    const result = await createActionRunner({ provider, onActionEvent }).run(many, [row(), row({ id: "t2" })]);
    expect(result).toMatchObject({ status: "done", failedCount: 2 });
    expect(onActionEvent).toHaveBeenLastCalledWith(expect.objectContaining({ phase: "success", failedCount: 2 }));
  });

  it("doesn't reject when invalidates answers something other than a list (L4), and refreshes a listed key after a failure (L8)", async () => {
    const invalidate = vi.fn();
    const odd = defineAction({ id: "projects.touch", target: "none", resource: "projects", label: "Touch", invalidates: () => "projects" as never, run: async () => "ok" });
    await expect(createActionRunner({ invalidate }).run(odd)).resolves.toMatchObject({ status: "done" });
    expect(invalidate).toHaveBeenCalledWith(["projects"]);
    expect(() => defineAction({ id: "projects.touch", target: "none", label: "Touch", invalidates: "projects" as never, run: async () => "ok" })).toThrow(/invalidates is a list/);
    invalidate.mockClear();
    const failing = defineAction({ id: "projects.close", target: "none", resource: "projects", label: "Close", invalidates: [["reports"]], run: async () => Promise.reject(new Error("no")) });
    await createActionRunner({ invalidate }).run(failing);
    expect(invalidate.mock.calls.map((c) => c[0])).toEqual([["reports"], ["projects"]]);
  });

  it("hides a refused action when the view says refusals: hide (L5)", () => {
    const hiding = defineView(tasks, { refusals: "hide", can: { delete: (t) => (t.locked ? "A locked task stays." : true) }, actions: [{ name: "complete", label: "Done", can: () => "No." }] });
    const remove = resourceActions(hiding).find((a) => a.id === "tasks.delete")!;
    expect(availabilityOf(remove, row({ locked: true }))).toEqual({ state: "hidden" });
    expect(availabilityOf(actionsOfView(hiding)[0]!, row())).toEqual({ state: "hidden" });
  });

  it("writes only the form's writable fields, and checks an input schema before run (L6)", async () => {
    const provider = fakeProvider();
    const [create] = resourceActions(view);
    await createActionRunner({ provider }).run(create!, undefined, { title: "New", sneaky: true } as never);
    expect(provider.create).toHaveBeenCalledWith("public.tasks", { data: { title: "New" } });
    const run = vi.fn(async ({ input }: { input: { name: string } }) => input.name);
    const schema = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (v: unknown) => (typeof (v as { name?: unknown })?.name === "string" ? { value: { name: (v as { name: string }).name.trim() } } : { issues: [{ message: "Give it a name." }] }),
      },
    };
    const named = defineAction({ id: "projects.name", target: "none", label: "Name", input: schema, run });
    expect(await createActionRunner().run(named, undefined, {} as never)).toMatchObject({ status: "failed", message: "Give it a name." });
    expect(run).not.toHaveBeenCalled();
    expect(await createActionRunner().run(named, undefined, { name: " Acme " })).toMatchObject({ status: "done", result: "Acme" });
  });
});

describe("after the second review of #939", () => {
  const pending = () => defineAction({ id: "projects.save", target: "none", label: "Save", run: () => new Promise<string>(() => {}) });

  it("keys an input by all of its contents, never by its id (M1)", () => {
    const act = pending();
    const runner = createActionRunner();
    const a = runner.run(act, undefined, { id: "t1", title: "A" } as never);
    expect(runner.run(act, undefined, { id: "t1", title: "B" } as never)).not.toBe(a);
    expect(runner.run(act, undefined, { title: "A", id: "t1" } as never)).toBe(a);
  });

  it("keys a File, Blob, Map or Set in the input by its identity, not as {} (M1)", () => {
    const act = pending();
    const runner = createActionRunner();
    for (const make of [() => new Blob(["a"]), () => new Map([["a", 1]]), () => new Set([1]), () => new File(["a"], "a.txt")]) {
      const first = make();
      const p = runner.run(act, undefined, { file: first } as never);
      expect(runner.run(act, undefined, { file: make() } as never)).not.toBe(p);
      expect(runner.run(act, undefined, { file: first } as never)).toBe(p);
    }
  });

  it("makes an id prefix of any resource name (M4)", () => {
    const mk = (name: string) =>
      defineView(defineResource<{ id: string; title: string }>()({ name, key: "id", labelField: "title", fields: [{ name: "id", type: "string", hasDefault: true }, { name: "title", type: "string" }] }), {
        actions: [{ name: "archive", label: "Archive" }],
      });
    expect(resourceActions(mk("public.UserProfiles"))[0]!.id).toBe("userProfiles.create");
    expect(actionsOfView(mk("2fa_codes"))[0]!.id).toBe("resource2fa_codes.archive");
  });

  it("keeps a scoped view's scope keys on a default create (L6)", async () => {
    type Team = { id: string; name: string; league_id: string };
    const teams = defineResource<Team>()({
      name: "public.teams",
      key: "id",
      labelField: "name",
      fields: [{ name: "id", type: "string", hasDefault: true }, { name: "name", type: "string" }, { name: "league_id", type: "string" }],
    });
    const scoped = defineView(teams, { scope: ["league_id"] });
    const provider = fakeProvider();
    const [create, update] = resourceActions(scoped);
    await createActionRunner({ provider }).run(create!, undefined, { name: "Acme", league_id: "l1" });
    expect(provider.create).toHaveBeenCalledWith("public.teams", { data: { name: "Acme", league_id: "l1" } });
    await createActionRunner({ provider }).run(update!, { id: "t1", name: "Acme", league_id: "l1" }, { name: "Acme FC", league_id: "l2" });
    expect(provider.update).toHaveBeenCalledWith("public.teams", { id: "t1", data: { name: "Acme FC" } });
  });

  it("checks the input before asking to confirm (L6)", async () => {
    const confirm = vi.fn(async () => true);
    const schema = { "~standard": { version: 1 as const, vendor: "test", validate: () => ({ issues: [{ message: "Give it a name." }] }) } };
    const named = defineAction({ id: "projects.name", target: "none", label: "Name", confirm: { title: "Sure?" }, input: schema, run: async () => "x" });
    expect(await createActionRunner({ confirm }).run(named, undefined, {} as never)).toMatchObject({ status: "failed", message: "Give it a name." });
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("after CodeRabbit's review of #947", () => {
  const pending = () => defineAction({ id: "projects.save", target: "none", label: "Save", run: () => new Promise<string>(() => {}) });

  it("keeps kinds apart in the run-once key: 1n isn't \"1n\", a Date isn't its string", () => {
    const act = pending();
    const runner = createActionRunner();
    const big = runner.run(act, undefined, { code: 1n } as never);
    expect(runner.run(act, undefined, { code: "1n" } as never)).not.toBe(big);
    const when = new Date("2026-12-01T00:00:00Z");
    const dated = runner.run(act, undefined, { at: when } as never);
    expect(runner.run(act, undefined, { at: when.toISOString() } as never)).not.toBe(dated);
    expect(runner.run(act, undefined, { at: new Date(when.getTime()) } as never)).toBe(dated);
  });

  it("keeps a selection's boundaries in the run-once key", () => {
    const many = defineAction({ id: "projects.archiveMany", target: "many", label: "Archive", run: () => new Promise<string>(() => {}) });
    const runner = createActionRunner();
    const one = runner.run(many, [{ id: "a,id:s:b" }] as never);
    expect(runner.run(many, [{ id: "a" }, { id: "b" }] as never)).not.toBe(one);
  });

  it("registers a run before the app's code sees it, so onActionEvent's start finds it running", async () => {
    const act = defineAction({ id: "projects.save", target: "none", label: "Save", run: async () => "ok" });
    let seen: boolean | undefined;
    const runner = createActionRunner({ onActionEvent: (e) => (e.phase === "start" ? (seen = runner.isRunning(act)) : undefined) });
    await runner.run(act);
    expect(seen).toBe(true);
  });

  it("reports an async onActionEvent that rejects instead of leaving it unhandled", async () => {
    const reported = vi.fn();
    const restore = setErrorReporter(reported);
    const act = defineAction({ id: "projects.save", target: "none", label: "Save", run: async () => "ok" });
    const handler = (() => Promise.reject(new Error("analytics down"))) as unknown as (e: unknown) => void;
    await expect(createActionRunner({ onActionEvent: handler }).run(act)).resolves.toMatchObject({ status: "done" });
    await flush();
    expect(reported).toHaveBeenCalledWith(expect.objectContaining({ message: "analytics down" }), { source: "core:actions", tags: { action: "projects.save", step: "onActionEvent" } });
    restore();
  });

  it("refreshes the resource for a malformed key list, and nothing for an empty one", async () => {
    const invalidate = vi.fn();
    const flat = defineAction({ id: "projects.touch", target: "none", resource: "projects", label: "Touch", invalidates: () => ["projects"] as never, run: async () => "ok" });
    await createActionRunner({ invalidate }).run(flat);
    expect(invalidate.mock.calls.map((c) => c[0])).toEqual([["projects"]]);
    invalidate.mockClear();
    const none = defineAction({ id: "projects.ping", target: "none", resource: "projects", label: "Ping", invalidates: [], run: async () => "ok" });
    await createActionRunner({ invalidate }).run(none);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("writes the selection as it was when the confirm asked", async () => {
    const run = vi.fn(async ({ target }: { target: readonly { id: string }[] }) => target.length);
    const many = defineAction({ id: "projects.archiveMany", target: "many", label: "Archive", confirm: (rows) => ({ title: `Archive ${rows.length}?` }), run });
    const rows = [{ id: "a" }];
    const confirm = vi.fn(async () => {
      rows.push({ id: "b" });
      return true;
    });
    expect(await createActionRunner({ confirm }).run(many, rows)).toMatchObject({ status: "done", result: 1 });
  });

  it("makes the provider's own keys for each write stale (DataProvider.invalidates)", async () => {
    const invalidate = vi.fn();
    const provider = fakeProvider({ invalidates: vi.fn((e: { action?: string }) => (e.action === "archive" ? [["reports"]] : [])) } as Partial<DataProvider>);
    const archive = actionsOfView(view).find((a) => a.id === "tasks.archive")!;
    await createActionRunner({ provider, invalidate, confirm: yes }).run(archive, row());
    expect(provider.invalidates).toHaveBeenCalledWith({ resource: "public.tasks", kind: "update", id: "t1", action: "archive" });
    expect(invalidate.mock.calls.map((c) => c[0])).toContainEqual(["reports"]);
  });

  it("fails the whole selection when a view's bulk.run rejects, and refreshes the resource", async () => {
    const invalidate = vi.fn();
    const bulkView = defineView(tasks, { actions: [{ name: "complete", label: "Done", bulk: { run: async () => Promise.reject(new Error("Rolled back.")) } }] });
    const many = actionsOfView(bulkView).find((a) => a.id === "tasks.completeMany")!;
    const result = await createActionRunner({ provider: fakeProvider(), invalidate }).run(many, [row(), row({ id: "t2" })]);
    expect(result).toMatchObject({ status: "failed", message: "Rolled back." });
    expect(invalidate).toHaveBeenCalledWith(["public.tasks"]);
  });

  it("gives a name with no ASCII letter or digit an id by its code points, and runs it by its own name", async () => {
    const saving = defineView(tasks, { actions: [{ name: "保存", label: "Save" }] });
    const [save] = actionsOfView(saving);
    expect(save!.id).toBe("tasks.actionU4fdd_U5b58");
    const provider = fakeProvider();
    await createActionRunner({ provider }).run(save!, row());
    expect(provider.runAction).toHaveBeenCalledWith("public.tasks", expect.objectContaining({ action: "保存" }));
  });

  it("refuses two of your own actions with one id in withActions", () => {
    const a = defineAction({ id: "tasks.export", target: "none", label: "Export", run: async () => null });
    const b = defineAction({ id: "tasks.export", target: "none", label: "Export again", run: async () => null });
    expect(() => withActions(resourceActions(view), [a, b])).toThrow(/two of your own actions have the id "tasks.export"/);
  });

  it("holds an action two callers registered until both take it back, and a take-back works once", () => {
    const registry = new ActionRegistry();
    const a = defineAction({ id: "app.signOut", target: "none", label: "Sign out", run: async () => null });
    const first = registry.register(a);
    const second = registry.register(a);
    first();
    first();
    expect(registry.get("app.signOut")).toBe(a);
    second();
    expect(registry.get("app.signOut")).toBeUndefined();
  });

  it("requires the target and input an action's run needs (types)", () => {
    const rename = defineAction<"one", { id: string }, { name: string }, string>({ id: "projects.rename", target: "one", label: "Rename", run: async ({ input }) => input.name });
    const save = defineAction({ id: "projects.save", target: "none", label: "Save", run: async () => "ok" });
    const runner = createActionRunner();
    // @ts-expect-error: rename needs a row and its input
    void runner.run(rename);
    // @ts-expect-error: and its input
    void runner.run(rename, { id: "p1" });
    void runner.run(rename, { id: "p1" }, { name: "x" });
    void runner.run(save);
  });
});

describe("after CodeRabbit's follow-up on #947", () => {
  it("keeps [] and a one-hole array apart in the run-once key", () => {
    const act = defineAction({ id: "projects.save", target: "none", label: "Save", run: () => new Promise<string>(() => {}) });
    const runner = createActionRunner();
    const empty = runner.run(act, undefined, { tags: [] } as never);
    // eslint-disable-next-line no-sparse-arrays
    expect(runner.run(act, undefined, { tags: new Array(1) } as never)).not.toBe(empty);
  });

  it("keys a default or view action's row by its declared key, even when that key isn't enumerable", async () => {
    const provider = fakeProvider({ update: vi.fn(() => new Promise(() => {})) } as Partial<DataProvider>);
    const runner = createActionRunner({ provider });
    const [, update] = resourceActions(view);
    const withKey = (id: string, title: string) => {
      const r = { title, status: "todo", locked: false } as Task;
      Object.defineProperty(r, "id", { value: id, enumerable: false });
      return r;
    };
    const a = runner.run(update!, withKey("t1", "Same"), { title: "X" });
    expect(runner.run(update!, withKey("t2", "Same"), { title: "X" })).not.toBe(a);
    // The same row read twice (a field changed between the reads) is one run.
    expect(runner.run(update!, withKey("t1", "Renamed since"), { title: "X" })).toBe(a);
  });
});

describe("after CodeRabbit's second follow-up on #947", () => {
  const pending = () => defineAction({ id: "projects.save", target: "none", label: "Save", run: () => new Promise<string>(() => {}) });

  it("keys two symbols with one description apart", () => {
    const act = pending();
    const runner = createActionRunner();
    const a = runner.run(act, undefined, { tag: Symbol("x") } as never);
    expect(runner.run(act, undefined, { tag: Symbol("x") } as never)).not.toBe(a);
  });

  it("keeps a numeric and a string declared key apart", () => {
    type Item = { n: number | string; title: string };
    const items = defineResource<Item>()({ name: "public.items", key: "n", labelField: "title", fields: [{ name: "n", type: "string" }, { name: "title", type: "string" }] });
    const provider = fakeProvider({ update: vi.fn(() => new Promise(() => {})) } as Partial<DataProvider>);
    const [, update] = resourceActions(defineView(items, {}));
    const runner = createActionRunner({ provider });
    const a = runner.run(update!, { n: 1, title: "A" }, { title: "X" });
    expect(runner.run(update!, { n: "1", title: "A" }, { title: "X" })).not.toBe(a);
    expect(runner.run(update!, { n: 1, title: "B" }, { title: "X" })).toBe(a);
  });
});
