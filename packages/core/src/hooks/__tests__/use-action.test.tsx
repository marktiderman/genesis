// @vitest-environment happy-dom
// @feat:view-actions
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { defineAction } from "../../actions";
import { useAction } from "../use-action";

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useAction", () => {
  const rotate = defineAction({
    id: "project.rotateKey",
    target: "one",
    resource: "projects",
    label: "New key",
    confirm: { title: "Make a new key?", confirmLabel: "New key" },
    available: (g: { id: string; archived?: boolean }) => (g.archived ? "An archived project has no key." : true),
    run: async ({ target }) => `${target.id}-NEW`,
  });

  it("asks through the screen's confirm, runs, shows pending and invalidates the resource", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const confirm = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => useAction(rotate, { confirm }), { wrapper: wrapper(client) });
    let done!: Awaited<ReturnType<typeof result.current.run>>;
    await act(async () => {
      done = await result.current.run({ id: "g1" });
    });
    expect(confirm).toHaveBeenCalledWith(rotate.confirm, rotate);
    expect(done).toEqual({ status: "done", result: "g1-NEW" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.last).toEqual(done);
  });

  it("fails closed when the action asks first and the screen passed no confirm", async () => {
    const run = vi.fn(async () => "x");
    const asks = defineAction({ id: "project.rotateKey", target: "one", label: "New key", confirm: { title: "Sure?" }, run });
    const { result } = renderHook(() => useAction(asks), { wrapper: wrapper(new QueryClient()) });
    let done!: Awaited<ReturnType<typeof result.current.run>>;
    await act(async () => {
      done = await result.current.run({ id: "g1" });
    });
    expect(done.status).toBe("failed");
    expect(run).not.toHaveBeenCalled();
  });

  it("keeps the newest run's result in last, whatever finishes first", async () => {
    const finish: Record<string, (v: string) => void> = {};
    const slow = defineAction({ id: "project.rename", target: "one", label: "Rename", run: ({ target }: { target: { id: string } }) => new Promise<string>((r) => (finish[target.id] = r)) });
    const { result } = renderHook(() => useAction(slow), { wrapper: wrapper(new QueryClient()) });
    let a!: Promise<unknown>;
    let b!: Promise<unknown>;
    act(() => {
      a = result.current.run({ id: "a" });
      b = result.current.run({ id: "b" });
    });
    await waitFor(() => expect(finish.b).toBeTypeOf("function"));
    await act(async () => {
      finish.b!("B");
      await b;
    });
    await act(async () => {
      finish.a!("A");
      await a;
    });
    expect(result.current.last).toEqual({ status: "done", result: "B" });
  });

  it("answers availability for a target", () => {
    const { result } = renderHook(() => useAction(rotate), { wrapper: wrapper(new QueryClient()) });
    expect(result.current.availability({ id: "g1", archived: true })).toEqual({ state: "disabled", reason: "An archived project has no key." });
    expect(result.current.availability({ id: "g1" })).toEqual({ state: "enabled" });
  });

  it("keeps a run of the action before out of the next action's last", async () => {
    let finishA!: (v: string) => void;
    const a = defineAction({ id: "project.first", target: "none", label: "First", run: () => new Promise<string>((r) => (finishA = r)) });
    const b = defineAction({ id: "project.second", target: "none", label: "Second", run: async () => "B" });
    const { result, rerender } = renderHook(({ action }) => useAction(action), { wrapper: wrapper(new QueryClient()), initialProps: { action: a as typeof a | typeof b } });
    let pendingA!: Promise<unknown>;
    act(() => {
      pendingA = result.current.run();
    });
    rerender({ action: b });
    await waitFor(() => expect(finishA).toBeTypeOf("function"));
    await act(async () => {
      finishA("A");
      await pendingA;
    });
    expect(result.current.last).toBeNull();
  });

  it("keeps the result of a run a child started while mounting", async () => {
    const save = defineAction({ id: "project.save", target: "none", label: "Save", run: async () => "saved" });
    const { result } = renderHook(
      () => {
        const action = useAction(save);
        const started = useRef(false);
        // A child's effect runs before this hook's own: start the run there.
        useLayoutEffect(() => {
          if (!started.current) {
            started.current = true;
            void action.run();
          }
        });
        return action;
      },
      { wrapper: wrapper(new QueryClient()) },
    );
    await waitFor(() => expect(result.current.last).toEqual({ status: "done", result: "saved" }));
  });

  it("keeps last for an action a screen builds inline on each render", async () => {
    const { result, rerender } = renderHook(() => useAction(defineAction({ id: "project.save", target: "none", label: "Save", run: async () => "saved" })), { wrapper: wrapper(new QueryClient()) });
    await act(async () => {
      await result.current.run();
    });
    rerender();
    expect(result.current.last).toEqual({ status: "done", result: "saved" });
  });

  it("keeps the result of a run the next action started in a layout effect right after the switch", async () => {
    const a = defineAction({ id: "project.first", target: "none", label: "First", run: async () => "A" });
    const b = defineAction({ id: "project.second", target: "none", label: "Second", run: async () => "B" });
    const { result, rerender } = renderHook(
      ({ action }) => {
        const hook = useAction(action);
        const startedFor = useRef<string | null>(null);
        useLayoutEffect(() => {
          if (action.id === "project.second" && startedFor.current !== action.id) {
            startedFor.current = action.id;
            void hook.run();
          }
        });
        return hook;
      },
      { wrapper: wrapper(new QueryClient()), initialProps: { action: a as typeof a | typeof b } },
    );
    rerender({ action: b });
    await waitFor(() => expect(result.current.last).toEqual({ status: "done", result: "B" }));
  });
});
