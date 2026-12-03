// @feat:inbox-thread
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Alert, Platform, StyleSheet } from "react-native";
import { GenesisModulesProvider } from "../../native-modules";
import { InboxPage, formatInboxTime, getInboxPageStackOptions, type InboxItem } from "../inbox-page";

const NOW = new Date(2026, 9, 24, 15, 0);
const now = () => NOW;

function styleOf(el: Element): Record<string, unknown> {
  return StyleSheet.flatten(JSON.parse((el as HTMLElement).dataset.style ?? "null"));
}

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
  vi.mocked(Alert.alert).mockClear();
});

const items: InboxItem[] = [
  { id: "a", title: "Save button does nothing", preview: "Thanks, we're on it.", timestamp: new Date(2026, 9, 24, 9, 41), unreadCount: 2, meta: "In progress", onPress: vi.fn() },
  { id: "b", title: "Dark mode", preview: "You: please", timestamp: new Date(2026, 9, 23, 12, 0), unread: true },
  { id: "c", title: "Old one", timestamp: new Date(2026, 8, 1) },
];

describe("formatInboxTime", () => {
  it("reads as a time today, Yesterday, a weekday this week, then a date", () => {
    expect(formatInboxTime(new Date(2026, 9, 24, 9, 41), NOW)).toMatch(/9:41/);
    expect(formatInboxTime(new Date(2026, 9, 23, 9, 41), NOW)).toBe("Yesterday");
    expect(formatInboxTime(new Date(2026, 9, 20, 9, 41), NOW)).toBe(new Date(2026, 9, 20).toLocaleDateString(undefined, { weekday: "long" }));
    expect(formatInboxTime(new Date(2026, 8, 1), NOW)).not.toMatch(/2026/);
    expect(formatInboxTime(new Date(2025, 8, 1), NOW)).toMatch(/2025/);
  });
});

describe("InboxPage", () => {
  it("shows the empty state, with its action, when there are no items", () => {
    const onEmptyAction = vi.fn();
    render(<InboxPage testID="inbox" items={[]} emptyTitle="No reports" emptyBody="Send one" emptyActionLabel="Send feedback" onEmptyAction={onEmptyAction} />);
    expect(screen.getByTestId("inbox-empty").textContent).toContain("No reports");
    fireEvent.click(screen.getByTestId("inbox-empty-action"));
    expect(onEmptyAction).toHaveBeenCalled();
  });

  it("shows a spinner while the first page loads, and an error (with Try again) when the read failed", () => {
    const onRefresh = vi.fn();
    const { unmount } = render(<InboxPage testID="inbox" items={[]} loading emptyTitle="No reports" />);
    expect(screen.getByTestId("inbox-loading").getAttribute("role")).toBe("progressbar");
    expect(screen.getByTestId("inbox-loading").getAttribute("aria-label")).toBe("Loading");
    expect(screen.queryByTestId("inbox-empty")).toBeNull();
    unmount();
    render(<InboxPage testID="inbox" items={[]} error errorTitle="Couldn't load" onRefresh={onRefresh} />);
    expect(screen.getByTestId("inbox-error").textContent).toContain("Couldn't load");
    fireEvent.click(screen.getByTestId("inbox-error-action"));
    expect(onRefresh).toHaveBeenCalled();
  });

  it("lets a tap in the header (a text field's button) land while the keyboard is up", () => {
    render(<InboxPage testID="inbox" items={items} now={now} />);
    expect(screen.getByTestId("inbox-list").dataset.keyboardShouldPersistTaps).toBe("handled");
  });

  it("renders every row with its time, preview and status, newest first as given", () => {
    render(<InboxPage testID="inbox" items={items} now={now} />);
    const rows = ["a", "b", "c"].map((id) => screen.getByTestId(`inbox-row-${id}`));
    expect(rows).toHaveLength(3);
    expect(screen.getByTestId("inbox-row-b-time").textContent).toBe("Yesterday");
    expect(screen.getByTestId("inbox-row-a-meta").textContent).toBe("In progress");
  });

  it("shows unread as a count or a dot, and says it to VoiceOver", () => {
    render(<InboxPage testID="inbox" items={items} now={now} />);
    expect(screen.getByTestId("inbox-row-a-count").textContent).toBe("2");
    expect(screen.getByTestId("inbox-row-a").getAttribute("aria-label")).toMatch(/^2 unread, Save button does nothing/);
    expect(styleOf(screen.getByTestId("inbox-row-b-unread")).borderRadius).toBe(5);
    expect(screen.getByTestId("inbox-row-b").getAttribute("aria-label")).toMatch(/^Unread, Dark mode/);
    expect(styleOf(screen.getByTestId("inbox-row-c-unread")).borderRadius).toBeUndefined();
  });

  it("marks a muted row with a bell-slash and a gray count or dot, and a pinned one with a pin, and says both", () => {
    const rows: InboxItem[] = [
      { id: "m", title: "Ben", timestamp: new Date(2026, 9, 24, 9, 0), unreadCount: 1, muted: true, pinned: true },
      { id: "p", title: "Ada", timestamp: new Date(2026, 9, 24, 8, 0), unreadCount: 2 },
      { id: "d", title: "Cy", timestamp: new Date(2026, 9, 24, 7, 0), unread: true, muted: true },
    ];
    const { rerender } = render(<InboxPage testID="inbox" now={now} mutedLabel="Hushed" pinnedLabel="Kept" items={rows} />);
    expect(screen.getByTestId("inbox-row-m-muted")).toBeTruthy();
    expect(screen.getByTestId("inbox-row-m-pinned")).toBeTruthy();
    expect(screen.getByTestId("inbox-row-m").getAttribute("aria-label")).toMatch(/^1 unread, Ben, Kept, Hushed, /);
    expect(screen.queryByTestId("inbox-row-p-muted")).toBeNull();
    expect(screen.queryByTestId("inbox-row-p-pinned")).toBeNull();
    expect(screen.getByTestId("inbox-row-p").getAttribute("aria-label")).not.toMatch(/Kept|Hushed/);
    expect(screen.getByTestId("inbox-row-m-count").className).toContain("bg-muted");
    expect(screen.getByTestId("inbox-row-p-count").className).toContain("bg-primary");
    // A muted row with only a dot grays it too.
    const grayDot = styleOf(screen.getByTestId("inbox-row-d-unread")).backgroundColor;
    // The memoized rows take a changed label from the page.
    rerender(<InboxPage testID="inbox" now={now} mutedLabel="Quiet" pinnedLabel="Held" items={rows} />);
    expect(screen.getByTestId("inbox-row-m").getAttribute("aria-label")).toMatch(/^1 unread, Ben, Held, Quiet, /);
    rerender(<InboxPage testID="inbox" now={now} items={[{ ...rows[2]!, muted: false }]} />);
    expect(styleOf(screen.getByTestId("inbox-row-d-unread")).backgroundColor).not.toBe(grayDot);
  });

  it("opens a row on press", () => {
    render(<InboxPage testID="inbox" items={items} now={now} />);
    fireEvent.click(screen.getByTestId("inbox-row-a"));
    expect(items[0]!.onPress).toHaveBeenCalled();
  });

  it("offers swipe actions as accessibility actions and on long press, without a gesture library", async () => {
    const remove = vi.fn();
    const markRead = vi.fn();
    render(
      <InboxPage
        testID="inbox"
        now={now}
        items={[{ id: "x", title: "Thread", swipeActions: [{ id: "read", label: "Mark read", onPress: markRead }, { id: "delete", label: "Delete", destructive: true, onPress: remove }] }]}
      />,
    );
    const row = screen.getByTestId("inbox-row-x");
    expect(row.getAttribute("data-a11y-actions")).toBe("read,delete");
    row.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "delete" }));
    expect(remove).toHaveBeenCalledTimes(1);
    fireEvent.contextMenu(row);
    await act(async () => {});
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.getByTestId("inbox-menu-title").textContent).toBe("Thread");
    expect(screen.getByTestId("inbox-menu-action-read").textContent).toBe("Mark read");
    expect(screen.getByTestId("inbox-menu-action-delete").textContent).toBe("Delete");
    expect(screen.getByTestId("inbox-menu-cancel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("inbox-menu-action-read"));
    await waitFor(() => expect(markRead).toHaveBeenCalled());
  });

  it("builds the actions from slotProps.row when the page gives them there, for screen readers and long press", () => {
    const archive = vi.fn();
    render(
      <InboxPage
        testID="inbox"
        now={now}
        items={[{ id: "x", title: "Thread" }]}
        slotProps={{ row: { swipeActions: [{ id: "archive", label: "Archive", onPress: archive }] } }}
      />,
    );
    const row = screen.getByTestId("inbox-row-x");
    expect(row.getAttribute("data-a11y-actions")).toBe("archive");
    row.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "archive" }));
    expect(archive).toHaveBeenCalledTimes(1);
  });

  it("lays an actionProps the page gave in slotProps.row over the generated one, keeping the row's screen-reader actions", () => {
    const onLongPress = vi.fn();
    const archive = vi.fn();
    render(
      <InboxPage
        testID="inbox"
        now={now}
        items={[{ id: "x", title: "Thread", swipeActions: [{ id: "archive", label: "Archive", onPress: archive }] }]}
        slotProps={{ row: { actionProps: { onLongPress } as never } }}
      />,
    );
    const row = screen.getByTestId("inbox-row-x");
    fireEvent.contextMenu(row);
    expect(onLongPress).toHaveBeenCalled();
    expect(row.getAttribute("data-a11y-actions")).toBe("archive");
    row.dispatchEvent(new CustomEvent("accessibilityaction", { detail: "archive" }));
    expect(archive).toHaveBeenCalledTimes(1);
  });

  it("swipes through NativeSwipeRow once the app gave the module", () => {
    const Swipeable = ({ children, testID, renderRightActions }: { children?: ReactNode; testID: string; renderRightActions?: () => ReactNode }) => (
      <div data-testid={testID}>
        {renderRightActions?.()}
        {children}
      </div>
    );
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <InboxPage testID="inbox" items={[{ id: "x", title: "Thread", swipeActions: [{ id: "delete", label: "Delete", onPress: vi.fn(), destructive: true }] }]} />
      </GenesisModulesProvider>,
    );
    expect(screen.getByTestId("inbox-row-x-swipe-action-delete")).toBeTruthy();
  });

  it("wraps rows with actions in the swipeable slot, and a null slot leaves them bare", () => {
    function Swipe({ actions, children, testID }: { actions: { id: string }[]; children?: ReactNode; testID: string }) {
      return (
        <div data-testid={testID} data-actions={actions.map((a) => a.id).join(",")}>
          {children}
        </div>
      );
    }
    const withActions = [{ id: "x", title: "T", swipeActions: [{ id: "delete", label: "Delete", onPress: () => {} }] }];
    const { unmount } = render(<InboxPage testID="inbox" items={withActions} slots={{ swipeable: Swipe }} />);
    expect(screen.getByTestId("inbox-row-x-swipe").getAttribute("data-actions")).toBe("delete");
    expect(screen.getByTestId("inbox-row-x-swipe").querySelector('[data-testid="inbox-row-x"]')).toBeTruthy();
    unmount();
    render(<InboxPage testID="inbox" items={withActions} slots={{ swipeable: null }} />);
    expect(screen.queryByTestId("inbox-row-x-swipe")).toBeNull();
    expect(screen.getByTestId("inbox-row-x")).toBeTruthy();
  });

  it("on iOS, draws one inset rounded group of cells, like SettingsPage", () => {
    Platform.OS = "ios";
    render(<InboxPage testID="inbox" items={items} now={now} />);
    // The inset, corners and clipping are on the cell around the row and its swipe, so a swipe's
    // buttons stay inside the card; the row inside draws the surface.
    const first = styleOf(screen.getByTestId("inbox-row-a-inset"));
    const middle = styleOf(screen.getByTestId("inbox-row-b-inset"));
    const last = styleOf(screen.getByTestId("inbox-row-c-inset"));
    expect(first).toMatchObject({ marginHorizontal: 16, borderTopLeftRadius: 10, borderBottomLeftRadius: 0, overflow: "hidden" });
    expect(middle).toMatchObject({ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 });
    expect(last).toMatchObject({ borderTopLeftRadius: 0, borderBottomLeftRadius: 10 });
    expect(styleOf(screen.getByTestId("inbox-row-a-cell"))).toMatchObject({ backgroundColor: { semantic: ["secondarySystemGroupedBackground"] } });
    expect(styleOf(screen.getByTestId("inbox-row-a-cell")).marginHorizontal).toBeUndefined();
    expect(screen.queryByTestId("inbox-row-c-separator-line")).toBeNull();
    expect(screen.getByTestId("inbox-row-a-separator-line")).toBeTruthy();
  });

  it("on iOS, keeps a swiped row and its buttons inside the inset cell: the swipe is inside the clipped cell", () => {
    Platform.OS = "ios";
    const Swipe = ({ children, testID }: { children?: ReactNode; testID: string }) => <div data-testid={testID}>{children}</div>;
    render(<InboxPage testID="inbox" items={[{ id: "x", title: "T", swipeActions: [{ id: "pin", label: "Pin", onPress: () => {} }] }]} slots={{ swipeable: Swipe as never }} />);
    expect(screen.getByTestId("inbox-row-x-inset").querySelector('[data-testid="inbox-row-x-swipe"]')).toBeTruthy();
  });

  it("on iOS, adds no inset around a row slot of the app's own: that row draws its whole cell, as before", () => {
    Platform.OS = "ios";
    const Row = ({ testID, title }: { testID: string; title: string }) => <div data-testid={`${testID}-own`}>{title}</div>;
    render(<InboxPage testID="inbox" items={items} now={now} slots={{ row: Row as never }} />);
    expect(screen.getByTestId("inbox-row-a-own")).toBeTruthy();
    expect(screen.queryByTestId("inbox-row-a-inset")).toBeNull();
  });

  it("shows the unread dot on every unread row, a counted one too (the count stays at the end)", () => {
    render(<InboxPage testID="inbox" items={[{ id: "a", title: "A", unreadCount: 3 }, { id: "b", title: "B", unread: true }, { id: "c", title: "C" }]} now={now} />);
    const dot = (id: string) => styleOf(screen.getByTestId(`inbox-row-${id}-unread`)).backgroundColor;
    expect(dot("a")).toBeDefined();
    expect(dot("b")).toBeDefined();
    expect(dot("c")).toBeUndefined();
    expect(screen.getByTestId("inbox-row-a-count").textContent).toBe("3");
  });

  it("draws the drill-in chevron as the list items' SF Symbol, not a text character", () => {
    Platform.OS = "ios";
    render(
      <GenesisModulesProvider modules={{ symbol: (() => null) as never }}>
        <InboxPage testID="inbox" items={[{ id: "a", title: "A", onPress: () => {} }]} now={now} />
      </GenesisModulesProvider>,
    );
    expect(screen.getByTestId("inbox-row-a-chevron")).toBeTruthy();
    expect(screen.getByTestId("inbox-row-a").textContent).not.toContain("›");
  });

  it("plain: full-width clear rows on the page, no inset group, the hairlines still inset to the text", () => {
    Platform.OS = "ios";
    render(<InboxPage testID="inbox" items={items} now={now} variant="plain" />);
    expect(screen.queryByTestId("inbox-row-a-inset")).toBeNull();
    const first = styleOf(screen.getByTestId("inbox-row-a-cell"));
    expect(first.marginHorizontal).toBeUndefined();
    expect(first.borderTopLeftRadius).toBeUndefined();
    expect(first.backgroundColor).toBe("transparent");
    expect(screen.getByTestId("inbox-row-a-separator-line")).toBeTruthy();
  });

  it("takes a page background of its own, and hands the variant to a row of the app's own", () => {
    Platform.OS = "ios";
    const seen: (string | undefined)[] = [];
    const Row = (row: { variant?: string; testID: string }) => {
      seen.push(row.variant);
      return null;
    };
    render(<InboxPage testID="inbox" items={items} now={now} variant="plain" background="transparent" slots={{ row: Row }} />);
    expect((screen.getByTestId("inbox") as HTMLElement).style.backgroundColor).toBe("transparent");
    expect(seen).toContain("plain");
  });

  it("opens a rowMenu of the screen's own on long press, with no sheet in the tree", async () => {
    const RowMenu = ({ open, title, actions, testID }: { open: boolean; title?: string; actions: readonly { id: string }[]; testID: string }) =>
      open ? <div data-testid={testID}>{`${title}: ${actions.map((a) => a.id).join(",")}`}</div> : null;
    render(<InboxPage testID="inbox" now={now} slots={{ rowMenu: RowMenu }} items={[{ id: "x", title: "Thread", swipeActions: [{ id: "read", label: "Mark read", onPress: vi.fn() }] }]} />);
    const row = screen.getByTestId("inbox-row-x");
    fireEvent.contextMenu(row);
    await act(async () => {});
    expect(screen.getByTestId("inbox-row-x-menu").textContent).toBe("Thread: read");
    expect(screen.queryByTestId("inbox-menu")).toBeNull();
    expect(row.getAttribute("data-a11y-actions")).toBe("read");
  });

  it("never presses its default row when a swipe ends the touch, with or without the system menu", async () => {
    for (const withMenu of [false, true]) {
      const seen: Record<string, any>[] = [];
      function Swipeable(props: Record<string, any>) {
        seen.push(props);
        return <div data-testid={props.testID}>{props.children}</div>;
      }
      const Menu = ({ children }: { children?: ReactNode }) => <div data-testid="system-menu">{children}</div>;
      const onPress = vi.fn();
      const { unmount } = render(
        <GenesisModulesProvider modules={{ swipeable: Swipeable as never, ...(withMenu ? { menu: Menu as never } : {}) }}>
          <InboxPage testID="inbox" now={now} items={[{ id: "x", title: "Thread", onPress, swipeActions: [{ id: "read", label: "Read", swipe: { side: "leading" }, onPress: vi.fn() }] }]} />
        </GenesisModulesProvider>,
      );
      const swipe = seen.at(-1)!;
      act(() => (swipe.children as { props: { onTouchStart: () => void } }).props.onTouchStart());
      act(() => swipe.onSwipeableOpenStartDrag());
      fireEvent.click(screen.getByTestId("inbox-row-x"));
      await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
      expect(onPress).not.toHaveBeenCalled();
      // Home again, a tap opens it.
      act(() => swipe.onSwipeableClose());
      act(() => (swipe.children as { props: { onTouchStart: () => void } }).props.onTouchStart());
      fireEvent.click(screen.getByTestId("inbox-row-x"));
      await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
      expect(onPress).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("on Android, rows are full width", () => {
    Platform.OS = "android";
    render(<InboxPage testID="inbox" items={items} now={now} />);
    expect(styleOf(screen.getByTestId("inbox-row-a-cell")).marginHorizontal).toBeUndefined();
  });

  it("shows the paging spinner while more load, and the header and section title", () => {
    render(<InboxPage testID="inbox" items={items} now={now} loadingMore header={<span data-testid="filter" />} sectionTitle="Your reports" />);
    expect(screen.getByTestId("inbox-footer")).toBeTruthy();
    expect(screen.getByTestId("filter")).toBeTruthy();
    expect(screen.getByTestId("inbox-section-title").textContent).toBe("Your reports");
  });

  it("composes a large-title header by default", () => {
    expect(getInboxPageStackOptions({ headerTitle: "Help" })).toMatchObject({ title: "Help", headerLargeTitle: true });
  });

  it("puts the empty state in a scroll view that insets below a large-title header, with pull to refresh", () => {
    const onRefresh = vi.fn();
    render(<InboxPage testID="inbox" items={[]} emptyTitle="No messages" onRefresh={onRefresh} />);
    const scroll = screen.getByTestId("inbox-empty-scroll");
    expect(scroll.getAttribute("contentInsetAdjustmentBehavior")).toBe("automatic");
    expect(scroll.contains(screen.getByTestId("inbox-empty"))).toBe(true);
    fireEvent.click(screen.getByTestId("inbox-refresh"));
    expect(onRefresh).toHaveBeenCalled();
  });

  it("uses the themed refresh control (safe under the native app shell) on the list", () => {
    render(<InboxPage testID="inbox" items={items} now={now} refreshing onRefresh={() => {}} />);
    expect(screen.getByTestId("inbox-refresh").dataset.refreshing).toBe("true");
    expect(screen.getByTestId("inbox-refresh").dataset.tintColor).toBeTruthy();
  });

  it("has room for an avatar beside the unread dot or count, and starts the separator at the text", () => {
    const withAvatars: InboxItem[] = [
      { ...items[0]!, avatar: <span data-testid="avatar-a" /> },
      { ...items[1]!, avatar: <span data-testid="avatar-b" /> },
      items[2]!,
    ];
    render(<InboxPage testID="inbox" items={withAvatars} now={now} />);
    // Count and avatar together; dot and avatar together.
    expect(screen.getByTestId("inbox-row-a-count").textContent).toBe("2");
    expect(screen.getByTestId("inbox-row-a-avatar").contains(screen.getByTestId("avatar-a"))).toBe(true);
    expect(styleOf(screen.getByTestId("inbox-row-b-unread")).borderRadius).toBe(5);
    expect(screen.getByTestId("avatar-b")).toBeTruthy();
    // The avatar isn't read out twice: the row's label already names it.
    expect(screen.getByTestId("inbox-row-a-avatar").getAttribute("aria-hidden")).toBe("true");
    // 16 padding + 18 dot column + 40 avatar + 12 gap; without an avatar, 34 as before.
    expect(styleOf(screen.getByTestId("inbox-row-a-separator-inset")).width).toBe(86);
    expect(screen.queryByTestId("inbox-row-c-avatar")).toBeNull();
  });

  it("reads who an avatar shows when the title doesn't name them", () => {
    const rows: InboxItem[] = [
      { ...items[0]!, title: "Morning crew", avatar: <span />, avatarLabel: "Sam" },
      { ...items[1]!, avatarLabel: "Ignored without an avatar" },
    ];
    render(<InboxPage testID="inbox" items={rows} now={now} />);
    expect(screen.getByTestId("inbox-row-a").getAttribute("aria-label")).toMatch(/^2 unread, Sam, Morning crew/);
    expect(screen.getByTestId("inbox-row-b").getAttribute("aria-label")).not.toContain("Ignored");
  });

  it("marks a selected row (the conversation open beside the list), as the web does", () => {
    render(<InboxPage testID="inbox" items={[{ id: "s", title: "Sam", selected: true, onPress: () => {} }, { id: "t", title: "Tia", onPress: () => {} }]} />);
    expect(screen.getByTestId("inbox-row-s").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("inbox-row-t").getAttribute("aria-selected")).toBeNull();
  });
});
