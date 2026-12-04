// @feat:view-actions
/**
 * NativeResourceView on core's action runner (ADR 0030, stage c), end to end with genesis-core's
 * real hooks: the app's own actions beside the view's defaults, availability, the system alert's
 * confirm, the header's actions on nothing, a default replaced by the app's own, and the record
 * header's menu.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ActionSheetIOS, Alert, Pressable, Text, View } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineResource, GenesisProvider, type BaseRecord, type DataProvider, type Identifier } from "@marktiderman/genesis-core";
import { defineAction, type ActionEvent } from "@marktiderman/genesis-core/actions";
import { defineRecordView, defineView } from "@marktiderman/genesis-core/resource-view";
import { NativeRecordViewMenu, NativeResourceView, nativeConfirm, type NativeResourceSwipeableProps } from "../index";

type Task = { id: string; title: string; done: boolean };

const tasks = defineResource<Task>()({
  name: "tasks",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", readOnly: true },
    { name: "title", type: "string" },
    { name: "done", type: "boolean" },
  ],
});

const tasksView = defineView(tasks, {
  columns: { default: ["title", "done"] },
  form: ["title"],
  summary: (t) => ({ title: t.title }),
  actions: [{ name: "archive", label: "Archive", swipe: "leading" }],
});

function memoryProvider(seed: Task[]) {
  const rows = seed.map((r) => ({ ...r }));
  const calls = { deleted: [] as Identifier[], updated: [] as unknown[], actions: [] as unknown[] };
  const p: DataProvider = {
    async getList<T extends BaseRecord>() {
      return { data: rows.map((r) => ({ ...r })) as unknown as T[], total: rows.length, nextCursor: null };
    },
    async getOne<T extends BaseRecord>(_resource: string, { id }: { id: Identifier }) {
      return { data: { ...rows.find((r) => r.id === id)! } as unknown as T };
    },
    async getMany<T extends BaseRecord>() {
      return { data: [] as T[] };
    },
    async create<T extends BaseRecord>(_resource: string, { data }: { data: Partial<T> }) {
      const row = { id: `t${rows.length + 1}`, title: "", done: false, ...(data as object) } as Task;
      rows.push(row);
      return { data: row as unknown as T };
    },
    async update<T extends BaseRecord>(_resource: string, { id, data }: { id: Identifier; data: Partial<T> }) {
      calls.updated.push({ id, data });
      const row = rows.find((r) => r.id === id)!;
      Object.assign(row, data);
      return { data: { ...row } as unknown as T };
    },
    async deleteOne(_resource: string, { id }: { id: Identifier }) {
      calls.deleted.push(id);
      const at = rows.findIndex((r) => r.id === id);
      if (at >= 0) rows.splice(at, 1);
      return { data: { id } };
    },
    async runAction(_resource: string, args: { id: Identifier; action: string }) {
      calls.actions.push(args);
      return { data: null };
    },
  };
  return { p, rows, calls };
}

const SEED: Task[] = [
  { id: "t1", title: "Write the plan", done: false },
  { id: "t2", title: "Ship it", done: true },
];

function wrap(p: DataProvider) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <GenesisProvider provider={p} queryClient={queryClient}>
      {children}
    </GenesisProvider>
  );
}

/** A swipe slot that draws its actions as buttons. */
function TestSwipe({ actions, testID, children }: NativeResourceSwipeableProps) {
  return (
    <View testID={testID}>
      {children}
      {actions.map((action) => (
        <Pressable key={action.id} testID={`${testID}-${action.id}`} onPress={() => action.onPress()}>
          <Text>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const alert = Alert.alert as unknown as ReturnType<typeof vi.fn>;
type AlertButton = { text: string; style?: string; onPress?: () => void };
function pressAlert(text: string) {
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  act(() => buttons.find((b) => b.text === text)?.onPress?.());
}

beforeEach(() => {
  alert.mockClear();
});

describe("nativeConfirm", () => {
  it("answers true for the action's button, false for Cancel or a dismissal, red for a destructive action", async () => {
    const yes = nativeConfirm({ title: "Remove?", body: "It stays in the bin.", confirmLabel: "Remove" }, { label: "Remove", tone: "destructive" }, { cancelLabel: "Keep" });
    const [title, body, buttons] = alert.mock.calls.at(-1)! as [string, string, AlertButton[]];
    expect([title, body]).toEqual(["Remove?", "It stays in the bin."]);
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ["Keep", "cancel"],
      ["Remove", "destructive"],
    ]);
    buttons[1]!.onPress!();
    await expect(yes).resolves.toBe(true);

    const no = nativeConfirm({ title: "Archive?" }, { label: "Archive", tone: "default" });
    const cancel = (alert.mock.calls.at(-1)![2] as AlertButton[])[0]!;
    expect(cancel.text).toBe("Cancel");
    expect((alert.mock.calls.at(-1)![2] as AlertButton[])[1]!.text).toBe("Archive");
    cancel.onPress!();
    await expect(no).resolves.toBe(false);

    const dismissed = nativeConfirm({ title: "Archive?" });
    (alert.mock.calls.at(-1)![3] as { onDismiss: () => void }).onDismiss();
    await expect(dismissed).resolves.toBe(false);
  });
});

describe("NativeResourceView actions (ADR 0030)", () => {
  it("offers the app's own one-row action on each row, after asking, through the runner", async () => {
    const { p } = memoryProvider(SEED);
    const run = vi.fn(async () => "ok");
    const events: ActionEvent[] = [];
    const complete = defineAction({
      id: "tasks.complete",
      target: "one",
      resource: "tasks",
      label: "Complete",
      available: (t: Task) => (t.done ? "It's already done." : true),
      confirm: (t: Task) => ({ title: `Complete “${t.title}”?`, confirmLabel: "Complete" }),
      run,
    });
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} actions={[complete]} onActionEvent={(e) => events.push(e)} />, { wrapper: wrap(p) });

    // Refused for a done task: pressing says why, and nothing runs.
    fireEvent.click(await screen.findByTestId("native-resource-view-row-t2-swipe-tasks.complete"));
    expect(alert).toHaveBeenLastCalledWith("Complete", "It's already done.");

    fireEvent.click(screen.getByTestId("native-resource-view-row-t1-swipe-tasks.complete"));
    await waitFor(() => expect(alert.mock.calls.at(-1)?.[0]).toBe("Complete “Write the plan”?"));
    expect(run).not.toHaveBeenCalled();
    pressAlert("Complete");
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect((run.mock.calls[0] as unknown as [{ target: Task }])[0].target.id).toBe("t1");
    await waitFor(() => expect(events.map((e) => [e.id, e.phase])).toEqual([["tasks.complete", "start"], ["tasks.complete", "success"]]));
  });

  it("reads a refused action's reason to screen readers, and leaves a hidden one out", async () => {
    const { p } = memoryProvider(SEED);
    const reopen = defineAction({ id: "tasks.reopen", target: "one", label: "Reopen", available: (t: Task) => (t.done ? true : { hidden: true }), run: async () => undefined });
    const flag = defineAction({ id: "tasks.flag", target: "one", label: "Flag", available: () => "Flags are off.", run: async () => undefined });
    render(<NativeResourceView view={tasksView} actions={[reopen, flag]} />, { wrapper: wrap(p) });
    const open = await screen.findByTestId("native-resource-view-row-t1");
    expect(screen.queryByTestId("native-resource-view-row-t1-swipe-tasks.reopen")).toBeNull();
    // Flag is offered refused: pressing it (as a screen reader does) says why.
    act(() => {
      open.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "tasks.flag" }));
    });
    expect(alert).toHaveBeenLastCalledWith("Flag", "Flags are off.");
    act(() => {
      open.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "tasks.reopen" }));
    });
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it("runs the view's own action through the provider, and the app's own of its id in its place", async () => {
    const { p, calls } = memoryProvider(SEED);
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByTestId("native-resource-view-row-t1-swipe-archive"));
    await waitFor(() => expect(calls.actions).toEqual([{ id: "t1", action: "archive" }]));

    const own = vi.fn(async () => undefined);
    const archive = defineAction({ id: "tasks.archive", target: "one", label: "Put away", run: own });
    const second = memoryProvider(SEED);
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} actions={[archive]} testID="own" />, { wrapper: wrap(second.p) });
    const button = await screen.findByTestId("own-row-t1-swipe-archive");
    expect(button.textContent).toBe("Put away");
    fireEvent.click(button);
    await waitFor(() => expect(own).toHaveBeenCalledTimes(1));
    expect(second.calls.actions).toEqual([]);
  });

  it("replaces the default delete's executor with the app's own, keeping the confirm the app gives", async () => {
    const { p, calls } = memoryProvider(SEED);
    const softDelete = vi.fn(async () => undefined);
    const del = defineAction({ id: "tasks.delete", target: "one", label: "Remove", tone: "destructive", confirm: { title: "Remove it?", confirmLabel: "Remove" }, run: softDelete });
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} actions={[del]} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByTestId("native-resource-view-row-t1-swipe-delete"));
    await waitFor(() => expect(alert.mock.calls.at(-1)?.[0]).toBe("Remove it?"));
    pressAlert("Remove");
    await waitFor(() => expect(softDelete).toHaveBeenCalledTimes(1));
    expect(calls.deleted).toEqual([]);
  });

  it("saves the edit sheet through the update action: the app's own of its id runs with the changes", async () => {
    const { p, calls } = memoryProvider(SEED);
    const update = vi.fn(async () => undefined);
    const own = defineAction({ id: "tasks.update", target: "one", label: "Change", run: update });
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} actions={[own]} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByTestId("native-resource-view-row-t1-swipe-edit"));
    const field = await screen.findByTestId("native-resource-view-form-field-title");
    // The sheet opens over the row read by id.
    await waitFor(() => expect(field.querySelector("input")!.value).toBe("Write the plan"));
    fireEvent.change(field.querySelector("input")!, { target: { value: "Write the plan today" } });
    fireEvent.click(screen.getByTestId("native-resource-view-form-save"));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const args = (update.mock.calls[0] as unknown as [{ target: Task; input: unknown }])[0];
    expect(args.target.id).toBe("t1");
    expect(args.input).toEqual({ title: "Write the plan today" });
    expect(calls.updated).toEqual([]);
  });

  it("puts an action on nothing in the header, refused ones explaining", async () => {
    const { p } = memoryProvider(SEED);
    const run = vi.fn(async () => undefined);
    const clear = defineAction({ id: "tasks.clearDone", target: "none", resource: "tasks", label: "Clear done", run });
    const exportAll = defineAction({ id: "tasks.export", target: "none", label: "Export", available: () => "Exports are off.", run: async () => undefined });
    render(<NativeResourceView view={tasksView} actions={[clear, exportAll]} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByTestId("native-resource-view-action-tasks.export"));
    expect(alert).toHaveBeenLastCalledWith("Export", "Exports are off.");
    fireEvent.click(screen.getByTestId("native-resource-view-action-tasks.clearDone"));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it("says a failed action in an alert", async () => {
    const { p } = memoryProvider(SEED);
    const fail = defineAction({ id: "tasks.fail", target: "one", label: "Fail", run: async () => Promise.reject(new Error("The server said no.")) });
    render(<NativeResourceView view={tasksView} swipeable={TestSwipe} actions={[fail]} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByTestId("native-resource-view-row-t1-swipe-tasks.fail"));
    await waitFor(() => expect(alert).toHaveBeenLastCalledWith("Fail", "The server said no."));
  });
});

describe("NativeRecordViewMenu actions (ADR 0030)", () => {
  it("adds the app's own actions to the header menu and runs them on the record", async () => {
    const sheet = vi.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    const { p } = memoryProvider(SEED);
    const page = defineRecordView(tasksView, { header: { actions: ["archive"] }, sections: [{ id: "a", label: "A" }] });
    const run = vi.fn(async () => undefined);
    const duplicate = defineAction({ id: "tasks.duplicate", target: "one", label: "Duplicate", run });
    const hidden = defineAction({ id: "tasks.hidden", target: "one", label: "Hidden", available: () => ({ hidden: true }), run: async () => undefined });
    render(<NativeRecordViewMenu view={page} row={SEED[0]!} actions={[duplicate, hidden]} />, { wrapper: wrap(p) });
    await waitFor(() => expect(screen.getByTestId("native-resource-workspace-menu")).toBeTruthy());
    fireEvent.click(screen.getByTestId("native-resource-workspace-menu"));
    const [options, pick] = sheet.mock.calls.at(-1)!;
    expect(options.options).toEqual(["Archive", "Duplicate", "Cancel"]);
    pick(1);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect((run.mock.calls[0] as unknown as [{ target: Task }])[0].target.id).toBe("t1");
    sheet.mockRestore();
  });
});
