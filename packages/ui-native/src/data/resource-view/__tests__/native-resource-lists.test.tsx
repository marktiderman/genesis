// @feat:view-filters @feat:native-components
/**
 * ADR 0017 on the phone: segments with counts and declared filters sent to the server, the
 * view-type switcher, the view's own actions with their reasons, a board whose cards move through
 * the resource's update, a calendar's agenda and month, and the inbox's markRead. Each reads the
 * same core state and hooks the web's ResourceView does.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryStorageAdapter, defineResource, GenesisProvider, type DataProvider, type FilterParam, type ListParams } from "@marktiderman/genesis-core";
import { dayIn } from "@marktiderman/genesis-core/dates";
import { createLocalSavedViewStore, defineView } from "@marktiderman/genesis-core/resource-view";
import { NativeResourceView, type NativeResourceSwipeableProps } from "..";

type Task = { id: string; title: string; status: "todo" | "done"; due_on: string | null; unread: boolean };

const tasks = defineResource<Task>()({
  name: "tasks",
  key: "id",
  labelField: "title",
  fields: [
    { name: "id", type: "string", hasDefault: true },
    { name: "title", type: "string" },
    { name: "status", type: "string", enumValues: ["todo", "done"] },
    { name: "due_on", type: "datetime", dbType: "date", optional: true },
    { name: "unread", type: "boolean" },
  ],
});

const today = dayIn("UTC");
const ROWS: Task[] = [
  { id: "a", title: "Write the plan", status: "todo", due_on: today, unread: true },
  { id: "b", title: "Ship it", status: "done", due_on: today, unread: false },
  { id: "c", title: "Tell people", status: "todo", due_on: null, unread: false },
];

const matches = (row: Task, f: FilterParam) => {
  const v = row[f.field as keyof Task] as unknown;
  if (f.operator === "eq") return v === f.value;
  if (f.operator === "in") return (f.value as unknown[]).includes(v);
  if (f.operator === "is_null") return v === null;
  if (f.operator === "gte") return v !== null && String(v) >= String(f.value);
  if (f.operator === "lt") return v !== null && String(v) < String(f.value);
  return true;
};

function provider(extra: Partial<DataProvider> = {}) {
  return {
    getList: vi.fn(async (_r: string, params: ListParams) => {
      const data = ROWS.filter((row) => (params.filters ?? []).every((f) => matches(row, f)));
      return { data, total: data.length };
    }),
    getOne: vi.fn(async (_r: string, { id }: { id: string }) => ({ data: ROWS.find((r) => r.id === id) })),
    getMany: vi.fn(async () => ({ data: [] })),
    create: vi.fn(),
    update: vi.fn(async (_r: string, { id, data }: { id: string; data: Partial<Task> }) => ({ data: { ...ROWS.find((r) => r.id === id)!, ...data } })),
    deleteOne: vi.fn(),
    ...extra,
  } as unknown as DataProvider & { getList: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
}

function wrap(p: DataProvider) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <GenesisProvider provider={p} queryClient={queryClient}>
      {children}
    </GenesisProvider>
  );
}

function TestSwipe({ actions, testID, children }: NativeResourceSwipeableProps) {
  return (
    <View testID={testID}>
      {children}
      {actions.map((action) => (
        <Pressable key={action.id} testID={`${testID}-${action.id}`} onPress={() => action.onPress()}>
          <Text>{action.reason ? `${action.label}: ${action.reason}` : action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const alert = Alert.alert as unknown as ReturnType<typeof vi.fn>;
function pressAlert(text: string) {
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  act(() => buttons.find((b) => b.text === text)?.onPress?.());
}
const lastFilters = (p: { getList: ReturnType<typeof vi.fn> }) => (p.getList.mock.calls.at(-1)![1] as ListParams).filters ?? [];

afterEach(() => alert.mockClear());

describe("segments and declared filters on the phone", () => {
  const view = defineView(tasks, {
    segments: [
      { id: "open", label: "Open", where: { status: "todo" }, count: true },
      { id: "all", label: "All" },
    ],
    filters: [{ field: "status" }],
  });

  it("opens on the first segment with its count, and switches", async () => {
    const p = provider();
    render(<NativeResourceView view={view} />, { wrapper: wrap(p) });
    await screen.findByText("Write the plan");
    expect(screen.queryByText("Ship it")).toBeNull();
    expect(lastFilters(p)).toContainEqual({ field: "status", operator: "eq", value: "todo" });
    await waitFor(() => expect(screen.getByTestId("native-resource-view-segment-open").textContent).toContain("2"));
    fireEvent.click(screen.getByTestId("native-resource-view-segment-all"));
    await screen.findByText("Ship it");
  });

  it("sends a declared filter set in the Filters sheet", async () => {
    const p = provider();
    render(<NativeResourceView view={view} defaultSegment="all" />, { wrapper: wrap(p) });
    await screen.findByText("Ship it");
    fireEvent.click(screen.getByTestId("native-resource-view-filters"));
    fireEvent.click(await screen.findByTestId("native-resource-view-filters-status-done"));
    await waitFor(() => expect(screen.queryByText("Write the plan")).toBeNull());
    expect(lastFilters(p)).toContainEqual({ field: "status", operator: "eq", value: "done" });
  });
});

describe("the view's actions on the phone", () => {
  const view = defineView(tasks, {
    actions: [{ name: "finish", label: "Finish", can: (t) => (t.status === "done" ? "It's already done." : true) }],
  });

  it("puts the view's actions on each row with their reasons, and runs an allowed one", async () => {
    const runAction = vi.fn(async () => ({ data: null }));
    render(<NativeResourceView view={view} swipeable={TestSwipe} />, { wrapper: wrap(provider({ runAction })) });
    await screen.findByText("Ship it");
    expect(screen.getByTestId("native-resource-view-row-b-swipe-finish").textContent).toContain("It's already done.");
    fireEvent.click(screen.getByTestId("native-resource-view-row-b-swipe-finish"));
    expect(runAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("native-resource-view-row-a-swipe-finish"));
    await waitFor(() => expect(runAction).toHaveBeenCalledWith("tasks", { id: "a", action: "finish" }));
  });
});

describe("the switcher, the board and the calendar on the phone", () => {
  const view = defineView(tasks, {
    types: ["list", "board", "calendar"],
    board: { field: "status" },
    calendar: { field: "due_on" },
  });

  it("switches to the board, keeps the choice in the store, and moves a card through the resource's update", async () => {
    const p = provider();
    const store = createLocalSavedViewStore({ storage: createMemoryStorageAdapter() });
    render(<NativeResourceView view={view} savedViews={store} />, { wrapper: wrap(p) });
    await screen.findByText("Write the plan");
    fireEvent.click(screen.getByText("Board"));
    const todo = await screen.findByTestId("native-resource-view-board-column-todo");
    await within(todo).findByText("Write the plan");
    expect(store.forViewer!(null).readCurrent!("tasks")).toEqual({ type: "board" });
    fireEvent.contextMenu(screen.getByTestId("native-resource-view-board-card-a"));
    fireEvent.click(await screen.findByTestId("native-resource-view-board-moves-action-done"));
    await waitFor(() => expect(p.update).toHaveBeenCalledWith("tasks", expect.objectContaining({ id: "a", data: { status: "done" } })));
    expect(alert).not.toHaveBeenCalled();
  });

  it("offers a move to every other column, however many (Android's alert holds three buttons)", async () => {
    const stages = ["new", "triage", "doing", "review", "done"] as const;
    type Card = { id: string; title: string; stage: (typeof stages)[number] };
    const cards = defineResource<Card>()({
      name: "cards",
      key: "id",
      labelField: "title",
      fields: [
        { name: "id", type: "string", hasDefault: true },
        { name: "title", type: "string" },
        { name: "stage", type: "string", enumValues: [...stages] },
      ],
    });
    const rows: Card[] = [{ id: "k", title: "Card", stage: "new" }];
    const update = vi.fn(async (_r: string, { id, data }: { id: string; data: Partial<Card> }) => ({ data: { ...rows.find((r) => r.id === id)!, ...data } }));
    const p = provider({
      getList: vi.fn(async (_r: string, params: ListParams) => {
        const data = rows.filter((row) => (params.filters ?? []).every((f) => f.operator !== "eq" || row[f.field as keyof Card] === f.value));
        return { data, total: data.length };
      }),
      update,
    } as Partial<DataProvider>);
    render(<NativeResourceView view={defineView(cards, { types: ["board"], board: { field: "stage" } })} type="board" />, { wrapper: wrap(p) });
    fireEvent.contextMenu(await screen.findByTestId("native-resource-view-board-card-k"));
    await screen.findByTestId("native-resource-view-board-moves");
    for (const to of ["triage", "doing", "review", "done"]) expect(screen.getByTestId(`native-resource-view-board-moves-action-${to}`)).toBeTruthy();
    expect(screen.queryByTestId("native-resource-view-board-moves-action-new")).toBeNull();
    fireEvent.click(screen.getByTestId("native-resource-view-board-moves-action-review"));
    await waitFor(() => expect(update).toHaveBeenCalledWith("cards", expect.objectContaining({ id: "k", data: { stage: "review" } })));
  });

  it("puts the board in a vertical scroll view with the automatic inset, so nothing sits under a translucent header", async () => {
    render(<NativeResourceView view={view} type="board" />, { wrapper: wrap(provider()) });
    const column = await screen.findByTestId("native-resource-view-board-column-todo");
    const scroll = screen.getByTestId("native-resource-view-board-scroll");
    expect(scroll.getAttribute("contentInsetAdjustmentBehavior")).toBe("automatic");
    expect(scroll.contains(column)).toBe(true);
  });

  it("draws the calendar's agenda and month from the view's calendar block", async () => {
    render(<NativeResourceView view={view} type="calendar" />, { wrapper: wrap(provider()) });
    await screen.findByTestId("native-resource-view-calendar-agenda");
    await screen.findByTestId("native-resource-view-calendar-event-a");
    expect(screen.getByTestId("native-resource-view-calendar-event-b")).toBeTruthy();
    fireEvent.click(screen.getByText("Month"));
    expect((await screen.findByTestId("native-resource-view-calendar-month")).getAttribute("contentInsetAdjustmentBehavior")).toBe("automatic");
    fireEvent.click(screen.getByTestId(`native-resource-view-calendar-day-${today}`));
    await screen.findByTestId("native-resource-view-calendar-event-a");
  });
});

describe("a list's rows on iOS", () => {
  it("puts the inset group's margin, corners and clipping around the row and its swipe, so a swiped row stays inside the card", async () => {
    const Swipe = ({ children, testID }: NativeResourceSwipeableProps) => <div data-testid={testID}>{children as ReactNode}</div>;
    render(<NativeResourceView view={defineView(tasks, {})} swipeable={Swipe} />, { wrapper: wrap(provider()) });
    const first = await screen.findByTestId("native-resource-view-row-a-inset");
    expect(JSON.parse(first.dataset.style!)).toMatchObject({ marginHorizontal: 16, borderTopLeftRadius: expect.any(Number), borderBottomLeftRadius: 0, overflow: "hidden" });
    // The swipe is inside the clipped cell; the cell's contents carry no inset of their own.
    expect(first.querySelector('[data-testid$="-swipe"]')).toBeTruthy();
    expect(JSON.parse(screen.getByTestId("native-resource-view-row-a-cell").dataset.style!).marginHorizontal).toBeUndefined();
    expect(JSON.parse(screen.getByTestId("native-resource-view-row-c-inset").dataset.style!)).toMatchObject({ borderTopLeftRadius: 0, borderBottomLeftRadius: expect.any(Number) });
  });
});

describe("the inbox on the phone", () => {
  it("needs the view's inbox block", () => {
    const plain = defineView(tasks, {});
    expect(() => render(<NativeResourceView view={plain} type="inbox" />, { wrapper: wrap(provider()) })).toThrow(/inbox block/);
  });

  it("runs the view's markRead on opening an unread row", async () => {
    const runAction = vi.fn(async () => ({ data: null }));
    const inbox = defineView(tasks, { inbox: { unread: "unread" }, actions: [{ name: "markRead", label: "Mark read" }] });
    render(<NativeResourceView view={inbox} type="inbox" onRowPress={vi.fn()} />, { wrapper: wrap(provider({ runAction })) });
    fireEvent.click(await screen.findByText("Write the plan"));
    await waitFor(() => expect(runAction).toHaveBeenCalledWith("tasks", { id: "a", action: "markRead" }));
    fireEvent.click(screen.getByText("Ship it"));
    expect(runAction).toHaveBeenCalledTimes(1);
  });

  it("doesn't run markRead when the provider serves no actions for the resource", async () => {
    // @feat:declared-data-access
    const runAction = vi.fn(async () => ({ data: null }));
    const capabilities = vi.fn(async () => ({ search: true, sort: true, filterOperators: [], bulkWrites: false, versionedWrites: false, compositeKeys: false, actions: false }));
    const inbox = defineView(tasks, { inbox: { unread: "unread" }, actions: [{ name: "markRead", label: "Mark read" }] });
    render(<NativeResourceView view={inbox} type="inbox" onRowPress={vi.fn()} />, { wrapper: wrap(provider({ runAction, capabilities: capabilities as DataProvider["capabilities"] })) });
    await waitFor(() => expect(capabilities).toHaveBeenCalled());
    await act(async () => undefined);
    fireEvent.click(await screen.findByText("Write the plan"));
    await act(async () => undefined);
    expect(runAction).not.toHaveBeenCalled();
  });

  // A row pressed before the capabilities answer opens without being marked read: a press is one
  // tap, with no open row to come back to, so the next press after the answer marks it.
  it("runs markRead through the provider only once its capabilities answer, at the row's version", async () => {
    // @feat:declared-data-access
    const runAction = vi.fn(async () => ({ data: null }));
    type Caps = Awaited<ReturnType<NonNullable<DataProvider["capabilities"]>>>;
    const waiting: ((c: Caps) => void)[] = [];
    const capabilities = vi.fn(() => new Promise<Caps>((resolve) => waiting.push(resolve))) as DataProvider["capabilities"];
    const answer = (c: Caps) => waiting.splice(0).forEach((resolve) => resolve(c));
    const inbox = defineView(tasks, { inbox: { unread: "unread" }, actions: [{ name: "markRead", label: "Mark read" }] });
    render(<NativeResourceView view={inbox} type="inbox" onRowPress={vi.fn()} />, { wrapper: wrap(provider({ runAction, capabilities })) });
    fireEvent.click(await screen.findByText("Write the plan"));
    await act(async () => undefined);
    expect(runAction).not.toHaveBeenCalled();
    answer({ search: true, sort: true, filterOperators: [], bulkWrites: false, versionedWrites: true, compositeKeys: false, actions: true, version: { field: "title", kind: "timestamp" } });
    // Once the answer has rendered, opening the row runs markRead at the row's version.
    await waitFor(() => {
      fireEvent.click(screen.getByText("Write the plan"));
      expect(runAction).toHaveBeenCalledWith("tasks", { id: "a", action: "markRead", expectedVersion: "Write the plan" });
    });
  });
});

describe("review fixes on the phone", () => {
  it("fetches nothing while the screen holds enabled off, in every type, segment counts included", async () => {
    const inbox = defineView(tasks, { inbox: { unread: "unread" }, calendar: { field: "due_on" }, board: { field: "status" }, segments: [{ id: "open", label: "Open", where: { status: "todo" }, count: true }] });
    for (const type of ["list", "inbox", "calendar", "board"] as const) {
      const p = provider();
      const { unmount } = render(<NativeResourceView view={inbox} type={type} enabled={false} />, { wrapper: wrap(p) });
      await act(async () => undefined);
      expect(p.getList, type).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("says a calendar read failed, with a retry, instead of an empty calendar", async () => {
    const view = defineView(tasks, { calendar: { field: "due_on" } });
    const p = provider({ getList: vi.fn(async () => Promise.reject(new Error("The server is down."))) } as never);
    render(<NativeResourceView view={view} type="calendar" />, { wrapper: wrap(p) });
    expect(await screen.findByTestId("native-resource-view-calendar-error")).toBeTruthy();
    expect(screen.queryByText("Nothing on this day")).toBeNull();
    fireEvent.click(screen.getByTestId("native-resource-view-calendar-retry"));
    await waitFor(() => expect(p.getList.mock.calls.length).toBeGreaterThan(1));
  });

  it("places the calendar on the screen's scopeTimeZone, the clock its cells use", async () => {
    type Session = { id: string; title: string; starts_at: string };
    const sessions = defineResource<Session>()({
      name: "sessions",
      key: "id",
      labelField: "title",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "starts_at", type: "datetime", dbType: "timestamptz" },
      ],
    });
    const view = defineView(sessions, { fields: { starts_at: { timeZone: "scope" } }, calendar: { field: "starts_at" } });
    const p = provider();
    render(<NativeResourceView view={view} type="calendar" scopeTimeZone="Pacific/Kiritimati" />, { wrapper: wrap(p) });
    await waitFor(() => expect(p.getList).toHaveBeenCalled());
    const gte = (p.getList.mock.calls[0]![1] as ListParams).filters!.find((f) => f.operator === "gte") as { value: unknown };
    // The window starts at a Kiritimati midnight (UTC+14): 10:00 UTC the day before.
    expect(String(gte.value)).toMatch(/T10:00:00\.000Z$/);
  });

  it("reads the peeked record in the list's scope, as the web's table and inbox do", async () => {
    const view = defineView(tasks, { segments: [{ id: "open", label: "Open", where: { status: "todo" } }] });
    const p = provider();
    render(<NativeResourceView view={view} />, { wrapper: wrap(p) });
    fireEvent.click(await screen.findByText("Write the plan"));
    await waitFor(() => expect(p.getOne).toHaveBeenCalled());
    expect(vi.mocked(p.getOne).mock.calls[0]![1]).toMatchObject({ id: "a", scope: [{ field: "status", operator: "eq", value: "todo" }] });
  });
});

