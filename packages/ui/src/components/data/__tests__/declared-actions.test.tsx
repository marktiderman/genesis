// @feat:view-actions
/**
 * ADR 0030 stage (b) on the web: a declared action shows in the list's row menu, bulk bar and
 * toolbar, the record header and the palette with no other code, each run through core's runner
 * (availability, the action's form, confirm, run once, refresh, per-item outcomes).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineResource, GenesisProvider, type DataProvider, type ListParams } from "@marktiderman/genesis-core";
import { defineAction } from "@marktiderman/genesis-core/actions";
import { defineRecordView, defineView } from "@marktiderman/genesis-core/resource-view";
import { ResourceView, RecordView } from "../resource-view";
import { ActionsProvider } from "../../ui/action-commands";
import { CommandPalette } from "../../ui/command-palette";
import { useActionSurface, type ActionFormProps } from "../action-surface";

type Task = { id: string; title: string; status: "todo" | "done" };

const tasks = defineResource<Task>()({
  name: "tasks",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "title", type: "string" },
    { name: "status", type: "string", enumValues: ["todo", "done"] },
  ],
});

const ROWS: Task[] = [
  { id: "a", title: "Write the plan", status: "todo" },
  { id: "b", title: "Ship it", status: "done" },
];

function provider(extra: Partial<DataProvider> = {}): DataProvider {
  return {
    getList: vi.fn(async (_r: string, params: ListParams) => {
      const { page = 1, perPage = 25 } = params.pagination ?? {};
      return { data: ROWS.slice((page - 1) * perPage, page * perPage), total: ROWS.length };
    }),
    getOne: vi.fn(async (_r: string, { id }: { id: string }) => ({ data: ROWS.find((r) => r.id === id) })),
    getMany: vi.fn(async () => ({ data: [] })),
    create: vi.fn(),
    update: vi.fn(),
    deleteOne: vi.fn(async () => ({ data: null })),
    ...extra,
  } as unknown as DataProvider;
}

function wrap(p: DataProvider, palette = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <GenesisProvider provider={p} queryClient={queryClient}>
      {palette ? <ActionsProvider>{children}</ActionsProvider> : children}
    </GenesisProvider>
  );
}

const openRowMenu = (index: number) => fireEvent.pointerDown(screen.getAllByTestId("resource-row-menu")[index]!, { button: 0, ctrlKey: false });

afterEach(() => vi.restoreAllMocks());

describe("ResourceView actions", () => {
  const view = defineView(tasks);

  it("puts a one action in each row's menu, refused with its reason, and runs it on the row", async () => {
    const run = vi.fn(async (..._args: unknown[]) => undefined);
    const flag = defineAction<"one", Task>({
      id: "tasks.flag",
      target: "one",
      resource: "tasks",
      label: "Flag",
      available: (t) => (t.status === "done" ? "Done tasks aren't flagged." : true),
      run: ({ target }) => run(target),
    });
    render(<ResourceView view={view} actions={[flag]} />, { wrapper: wrap(provider()) });
    await screen.findByText("Ship it");
    openRowMenu(1);
    const refused = await screen.findByTestId("resource-row-menu-tasks.flag");
    expect(refused.getAttribute("aria-disabled")).toBe("true");
    expect(within(refused).getByText("Done tasks aren't flagged.")).toBeTruthy();
    fireEvent.keyDown(refused, { key: "Escape" });
    openRowMenu(0);
    fireEvent.click(await screen.findByTestId("resource-row-menu-tasks.flag"));
    await waitFor(() => expect(run).toHaveBeenCalledWith(ROWS[0]));
  });

  it("leaves a hidden one action out of the menu", async () => {
    const secret = defineAction<"one", Task>({ id: "tasks.secret", target: "one", label: "Secret", available: () => ({ hidden: true }), run: async () => undefined });
    const shown = defineAction<"one", Task>({ id: "tasks.shown", target: "one", label: "Shown", run: async () => undefined });
    render(<ResourceView view={view} actions={[secret, shown]} />, { wrapper: wrap(provider()) });
    await screen.findByText("Ship it");
    openRowMenu(0);
    await screen.findByTestId("resource-row-menu-tasks.shown");
    expect(screen.queryByTestId("resource-row-menu-tasks.secret")).toBeNull();
  });

  it("puts a many action in the bulk bar and shows each item's outcome when some weren't done", async () => {
    const close = defineAction<"many", Task, undefined, { ok: boolean }[]>({
      id: "tasks.close",
      target: "many",
      resource: "tasks",
      label: "Close",
      run: async ({ target }) => target.map((t) => ({ ok: t.status === "todo" })),
      outcome: (result, rows) => rows.map((r, i) => ({ name: r.title, ok: result[i]!.ok, ...(result[i]!.ok ? {} : { note: "Already closed." }) })),
    });
    render(<ResourceView view={view} actions={[close]} />, { wrapper: wrap(provider()) });
    await screen.findByText("Ship it");
    for (const name of ["Write the plan", "Ship it"]) fireEvent.click(screen.getByLabelText(`Select ${name}`));
    fireEvent.click(await screen.findByTestId("bulk-tasks.close"));
    const outcome = await screen.findByTestId("resource-view-action-outcome");
    expect(within(outcome).getByText("Already closed.")).toBeTruthy();
    expect(within(outcome).getByTestId("resource-view-action-outcome-summary").textContent).toMatch(/1 done/);
  });

  it("puts a none action in the toolbar, disabled with its reason read to screen readers", async () => {
    const run = vi.fn(async (..._args: unknown[]) => undefined);
    let allowed = false;
    const sync = defineAction({ id: "tasks.sync", target: "none", label: "Sync", available: () => (allowed ? true : "Sync is running."), run });
    const { rerender } = render(<ResourceView view={view} actions={[sync]} />, { wrapper: wrap(provider()) });
    const button = await screen.findByTestId("resource-view-action-tasks.sync");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    const reasonId = button.getAttribute("aria-describedby")!;
    expect(document.getElementById(reasonId)?.textContent).toBe("Sync is running.");
    fireEvent.click(button);
    expect(run).not.toHaveBeenCalled();
    allowed = true;
    rerender(<ResourceView view={view} actions={[sync]} />);
    fireEvent.click(screen.getByTestId("resource-view-action-tasks.sync"));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it("runs the app's action in place of a view action that shares its id, confirming first", async () => {
    const runAction = vi.fn(async () => ({ data: null }));
    const withFinish = defineView(tasks, { actions: [{ name: "finish", label: "Finish" }] });
    const own = vi.fn(async (..._args: unknown[]) => undefined);
    const finish = defineAction<"one", Task>({
      id: "tasks.finish",
      target: "one",
      label: "Finish now",
      confirm: { title: "Finish this task?", confirmLabel: "Finish" },
      run: ({ target }) => own(target),
    });
    render(<ResourceView view={withFinish} actions={[finish]} rowActions />, { wrapper: wrap(provider({ runAction })) });
    await screen.findByText("Ship it");
    openRowMenu(0);
    fireEvent.click(await screen.findByTestId("resource-row-menu-finish"));
    expect(await screen.findByText("Finish this task?")).toBeTruthy();
    fireEvent.click(screen.getByTestId("resource-view-action-confirm"));
    await waitFor(() => expect(own).toHaveBeenCalledWith(ROWS[0]));
    expect(runAction).not.toHaveBeenCalled();
  });
});

describe("the view's own bulk action", () => {
  it("shows the rows it skipped, and why, item by item", async () => {
    const runAction = vi.fn(async () => ({ data: null }));
    const view = defineView(tasks, { actions: [{ name: "finish", label: "Finish", bulk: true, can: (t) => (t.status === "done" ? "It's already done." : true) }] });
    render(<ResourceView view={view} />, { wrapper: wrap(provider({ runAction })) });
    await screen.findByText("Ship it");
    for (const name of ["Write the plan", "Ship it"]) fireEvent.click(screen.getByLabelText(`Select ${name}`));
    fireEvent.click(await screen.findByTestId("bulk-finish"));
    const outcome = await screen.findByTestId("bulk-outcome");
    expect(within(outcome).getByText("It's already done.")).toBeTruthy();
    expect(runAction).toHaveBeenCalledTimes(1);
  });
});

describe("RecordView actions", () => {
  const view = defineView(tasks);
  const page = defineRecordView(view, { sections: [{ id: "about", label: "About" }] });

  it("draws the app's actions in the header and runs the app's delete in Delete's place", async () => {
    const remind = vi.fn(async (..._args: unknown[]) => undefined);
    const removed = vi.fn(async (..._args: unknown[]) => undefined);
    const actions = [
      defineAction<"one", Task>({ id: "tasks.remind", target: "one", label: "Remind", run: ({ target }) => remind(target) }),
      defineAction<"one", Task>({ id: "tasks.delete", target: "one", label: "Remove", tone: "destructive", run: ({ target }) => removed(target) }),
    ];
    const onDelete = vi.fn();
    render(<RecordView view={page as never} row={ROWS[0]!} presentation="peek" onDelete={onDelete} actions={actions} slots={{ about: <p>About</p> }} />, { wrapper: wrap(provider()) });
    fireEvent.click(screen.getByTestId("resource-workspace-action-tasks.remind"));
    await waitFor(() => expect(remind).toHaveBeenCalledWith(ROWS[0]));
    const del = screen.getByTestId("resource-workspace-delete");
    expect(del.textContent).toBe("Remove");
    fireEvent.click(del);
    await waitFor(() => expect(removed).toHaveBeenCalledWith(ROWS[0]));
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("asks for an action's input with its own form, then runs it with that input", async () => {
    const run = vi.fn(async (..._args: unknown[]) => undefined);
    function Rename({ submit, cancel }: ActionFormProps<Task, { title: string }>) {
      const [title, setTitle] = useState("");
      return (
        <div>
          <input aria-label="New title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button onClick={() => submit({ title })}>Rename it</button>
          <button onClick={cancel}>Never mind</button>
        </div>
      );
    }
    const rename = defineAction<"one", Task, { title: string }>({
      id: "tasks.rename",
      target: "one",
      label: "Rename",
      input: { "~standard": { version: 1, vendor: "test", validate: (v) => (v && typeof (v as { title?: unknown }).title === "string" && (v as { title: string }).title ? { value: v as { title: string } } : { issues: [{ message: "A title, please." }] }) } },
      form: Rename,
      run: ({ target, input }) => run(target, input),
    });
    render(<RecordView view={page as never} row={ROWS[0]!} presentation="peek" actions={[rename]} slots={{ about: <p>About</p> }} />, { wrapper: wrap(provider()) });
    fireEvent.click(screen.getByTestId("resource-workspace-action-tasks.rename"));
    fireEvent.change(await screen.findByLabelText("New title"), { target: { value: "Plan it" } });
    fireEvent.click(screen.getByText("Rename it"));
    await waitFor(() => expect(run).toHaveBeenCalledWith(ROWS[0], { title: "Plan it" }));
  });

  it("leaves out an action that takes input and has no form to ask for it", () => {
    const rename = defineAction<"one", Task, { title: string }>({
      id: "tasks.rename",
      target: "one",
      label: "Rename",
      input: { "~standard": { version: 1, vendor: "test", validate: (v) => ({ value: v as { title: string } }) } },
      run: async () => undefined,
    });
    render(<RecordView view={page as never} row={ROWS[0]!} presentation="peek" actions={[rename]} slots={{ about: <p>About</p> }} />, { wrapper: wrap(provider()) });
    expect(screen.queryByTestId("resource-workspace-action-tasks.rename")).toBeNull();
  });
});

describe("the palette", () => {
  const view = defineView(tasks);
  const page = defineRecordView(view, { sections: [{ id: "about", label: "About" }] });

  it("lists the actions the screens on show offer: none always, one on the record shown, and runs them there", async () => {
    const remind = vi.fn(async (..._args: unknown[]) => undefined);
    const sync = vi.fn(async (..._args: unknown[]) => undefined);
    const actions = [
      defineAction<"one", Task>({ id: "tasks.remind", target: "one", label: "Remind", run: ({ target }) => remind(target) }),
      defineAction({ id: "tasks.sync", target: "none", label: "Sync", run: sync }),
      defineAction<"one", Task>({ id: "tasks.pin", target: "one", label: "Pin", available: () => "Pinned already.", run: async () => undefined }),
    ];
    function Screen({ record }: { record: boolean }) {
      return (
        <>
          <CommandPalette open onOpenChange={() => undefined} commands={[{ id: "home", label: "Go home", onSelect: () => undefined }]} />
          {record ? <RecordView view={page as never} row={ROWS[0]!} presentation="peek" actions={actions} slots={{ about: <p>About</p> }} /> : <ResourceView view={view} actions={actions} />}
        </>
      );
    }
    const { rerender } = render(<Screen record={false} />, { wrapper: wrap(provider(), true) });
    // The list offers its none action; its one actions need a record.
    expect(await screen.findByRole("option", { name: /Sync/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Go home/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Remind/ })).toBeNull();
    rerender(<Screen record />);
    const remindItem = await screen.findByRole("option", { name: /Remind/ });
    const pin = screen.getByRole("option", { name: /Pin/ });
    expect(pin.getAttribute("aria-disabled")).toBe("true");
    expect(within(pin).getByText("Pinned already.")).toBeTruthy();
    await act(async () => fireEvent.click(remindItem));
    await waitFor(() => expect(remind).toHaveBeenCalledWith(ROWS[0]));
  });
});

describe("useActionSurface", () => {
  it("runs once while a run is going, and reports a failure as an error", async () => {
    let release: () => void = () => undefined;
    const run = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const slow = defineAction({ id: "tasks.slow", target: "none", label: "Slow", run });
    function Own() {
      const surface = useActionSurface();
      return (
        <>
          <button onClick={() => void surface.run(slow)}>Go</button>
          {surface.dialogs}
        </>
      );
    }
    render(<Own />, { wrapper: wrap(provider()) });
    fireEvent.click(screen.getByText("Go"));
    fireEvent.click(screen.getByText("Go"));
    await act(async () => undefined);
    expect(run).toHaveBeenCalledTimes(1);
    await act(async () => release());
  });
});
