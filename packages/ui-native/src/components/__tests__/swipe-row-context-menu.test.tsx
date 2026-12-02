// @feat:inbox-thread
import { forwardRef, useImperativeHandle, useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GenesisModulesProvider } from "../../native-modules";
import { NativeContextMenu } from "../context-menu";
import { NativeSheetProvider } from "../sheet";
import { NativeSwipeRow } from "../swipe-row";

const haptics = () => ({
  impactAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
  NotificationFeedbackType: { Success: "s", Warning: "w", Error: "e" },
});

/** Draws both sides at once, as ReanimatedSwipeable has them behind the row. */
function fakeSwipeable(close: () => void) {
  return forwardRef<unknown, Record<string, any>>(function Swipeable(props, ref) {
    useImperativeHandle(ref, () => ({ close }));
    return (
      <div data-testid={props.testID} onClick={() => props.onSwipeableWillOpen?.()}>
        <div data-testid="left">{props.renderLeftActions?.()}</div>
        <div data-testid="right">{props.renderRightActions?.()}</div>
        {props.children as ReactNode}
      </div>
    );
  });
}

afterEach(() => vi.useRealTimers());

describe("NativeSwipeRow", () => {
  const actions = [
    { id: "pin", label: "Pin", onPress: vi.fn(), side: "leading" as const },
    { id: "delete", label: "Delete", onPress: vi.fn(), destructive: true },
  ];

  it("draws only the row without the module", () => {
    render(
      <NativeSwipeRow actions={actions} testID="s">
        <i data-testid="row" />
      </NativeSwipeRow>,
    );
    expect(screen.getByTestId("row")).toBeTruthy();
    expect(screen.queryByTestId("s")).toBeNull();
  });

  it("puts each action on its side, trailing by default", () => {
    const Swipeable = fakeSwipeable(vi.fn());
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={actions} testID="s">
          <i data-testid="row" />
        </NativeSwipeRow>
      </GenesisModulesProvider>,
    );
    expect(screen.getByTestId("left").contains(screen.getByTestId("s-action-pin"))).toBe(true);
    expect(screen.getByTestId("right").contains(screen.getByTestId("s-action-delete"))).toBe(true);
  });

  it("closes, then runs the action", () => {
    const close = vi.fn();
    const onPress = vi.fn();
    const Swipeable = fakeSwipeable(close);
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={[{ id: "a", label: "A", onPress }]} testID="s" />
      </GenesisModulesProvider>,
    );
    fireEvent.click(screen.getByTestId("s-action-a"));
    expect(close).toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("taps medium when a swipe opens", () => {
    const h = haptics();
    const Swipeable = fakeSwipeable(vi.fn());
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never, haptics: h as never }}>
        <NativeSwipeRow actions={actions} testID="s" />
      </GenesisModulesProvider>,
    );
    fireEvent.click(screen.getByTestId("s"));
    expect(h.impactAsync).toHaveBeenCalledWith("medium");
  });
});

describe("NativeContextMenu", () => {
  const base = { open: true, onOpenChange: vi.fn(), testID: "m" };

  it("lists its actions with a title and Cancel, and Cancel only closes", async () => {
    const onPress = vi.fn();
    const onOpenChange = vi.fn();
    render(<NativeContextMenu {...base} onOpenChange={onOpenChange} title="Thread" actions={[{ id: "a", label: "Archive", onPress }]} />);
    await act(async () => {});
    expect(screen.getByTestId("m-title").textContent).toBe("Thread");
    expect(screen.getByTestId("m-action-a").textContent).toBe("Archive");
    fireEvent.click(screen.getByTestId("m-cancel"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("scrolls many actions inside the sheet, with Cancel below them, always in reach", async () => {
    // A board of fourteen columns: thirteen "Move to" choices, more than the sheet's 90% holds.
    const actions = Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, label: `Move to Column ${i}`, onPress: vi.fn() }));
    render(<NativeContextMenu {...base} title="Card" actions={actions} preview={<span>peek</span>} />);
    await act(async () => {});
    const scroll = screen.getByTestId("m-scroll");
    for (const id of ["m-preview", "m-title", "m-action-c0", "m-action-c12"]) expect(scroll.contains(screen.getByTestId(id))).toBe(true);
    expect(scroll.contains(screen.getByTestId("m-cancel"))).toBe(false);
  });

  it("scrolls with the sheet library's own scroll view, shrinking to the sheet", async () => {
    const scrollProps: Record<string, any>[] = [];
    const library = {
      BottomSheetModal: forwardRef<unknown, Record<string, any>>(function Modal(props, ref) {
        useImperativeHandle(ref, () => ({ present: () => undefined, dismiss: () => props.onDismiss?.() }));
        return <div>{props.children}</div>;
      }),
      BottomSheetView: ({ children, testID }: { children?: ReactNode; testID?: string }) => <div data-testid={testID}>{children}</div>,
      BottomSheetScrollView: (props: Record<string, any>) => {
        scrollProps.push(props);
        return <div data-testid={props.testID}>{props.children}</div>;
      },
      BottomSheetBackdrop: () => null,
      BottomSheetModalProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
    };
    render(
      <NativeSheetProvider bottomSheet={library}>
        <NativeContextMenu {...base} actions={[{ id: "a", label: "Archive", onPress: vi.fn() }]} />
      </NativeSheetProvider>,
    );
    await act(async () => {});
    expect(screen.getByTestId("m-scroll").contains(screen.getByTestId("m-action-a"))).toBe(true);
    // It shrinks to the sheet (which stops at 90%), so it scrolls instead of pushing Cancel off the screen.
    expect(scrollProps.at(-1)?.style).toEqual(expect.arrayContaining([expect.objectContaining({ flexShrink: 1 })]));
  });

  const onPlatform = (name: string) => {
    const os = Platform.OS;
    (Platform as { OS: string }).OS = name;
    return () => void ((Platform as { OS: string }).OS = os);
  };
  const onIos = () => onPlatform("ios");

  it("runs an action after closing, and on iOS not before the sheet has gone, with a fallback if it never says", async () => {
    const restore = onIos();
    const onPress = vi.fn();
    const onOpenChange = vi.fn();
    render(<NativeContextMenu {...base} onOpenChange={onOpenChange} actions={[{ id: "a", label: "Archive", onPress }]} />);
    await act(async () => {});
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId("m-action-a"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onPress).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(700));
    expect(onPress).toHaveBeenCalledTimes(1);
    restore();
  });

  it("runs on iOS as soon as the sheet says it has gone, once", async () => {
    const restore = onIos();
    const library = {
      BottomSheetModal: forwardRef<unknown, Record<string, any>>(function Modal(props, ref) {
        useImperativeHandle(ref, () => ({ present: () => undefined, dismiss: () => props.onDismiss?.() }));
        return <div>{props.children}</div>;
      }),
      BottomSheetView: ({ children, testID }: { children?: ReactNode; testID?: string }) => <div data-testid={testID}>{children}</div>,
      BottomSheetBackdrop: () => null,
      BottomSheetModalProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
    };
    const onPress = vi.fn();
    function Menu() {
      const [open, setOpen] = useState(true);
      return <NativeContextMenu open={open} onOpenChange={setOpen} testID="m" actions={[{ id: "a", label: "Archive", onPress }]} />;
    }
    render(
      <NativeSheetProvider bottomSheet={library}>
        <Menu />
      </NativeSheetProvider>,
    );
    await act(async () => {});
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId("m-action-a"));
    expect(onPress).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(700));
    expect(onPress).toHaveBeenCalledTimes(1);
    restore();
  });

  it("runs once on a double tap, on either platform", async () => {
    const restoreAndroid = onPlatform("android");
    const onPress = vi.fn();
    render(<NativeContextMenu {...base} actions={[{ id: "a", label: "Delete", onPress, destructive: true }]} />);
    await act(async () => {});
    fireEvent.click(screen.getByTestId("m-action-a"));
    fireEvent.click(screen.getByTestId("m-action-a"));
    expect(onPress).toHaveBeenCalledTimes(1);
    restoreAndroid();
    const restore = onIos();
    cleanup();
    const onIosPress = vi.fn();
    render(<NativeContextMenu {...base} actions={[{ id: "a", label: "Delete", onPress: onIosPress, destructive: true }]} />);
    await act(async () => {});
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId("m-action-a"));
    fireEvent.click(screen.getByTestId("m-action-a"));
    act(() => vi.advanceTimersByTime(700));
    expect(onIosPress).toHaveBeenCalledTimes(1);
    restore();
  });

  it("can run again after it opens again", async () => {
    const restore = onPlatform("android");
    const onPress = vi.fn();
    const { rerender } = render(<NativeContextMenu {...base} actions={[{ id: "a", label: "Archive", onPress }]} />);
    await act(async () => {});
    fireEvent.click(screen.getByTestId("m-action-a"));
    rerender(<NativeContextMenu {...base} open={false} actions={[{ id: "a", label: "Archive", onPress }]} />);
    rerender(<NativeContextMenu {...base} open actions={[{ id: "a", label: "Archive", onPress }]} />);
    await act(async () => {});
    fireEvent.click(screen.getByTestId("m-action-a"));
    expect(onPress).toHaveBeenCalledTimes(2);
    restore();
  });

  it("taps medium once as it opens", async () => {
    const h = haptics();
    const { rerender } = render(
      <GenesisModulesProvider modules={{ haptics: h as never }}>
        <NativeContextMenu {...base} open={false} actions={[]} />
      </GenesisModulesProvider>,
    );
    expect(h.impactAsync).not.toHaveBeenCalled();
    rerender(
      <GenesisModulesProvider modules={{ haptics: h as never }}>
        <NativeContextMenu {...base} open actions={[]} />
      </GenesisModulesProvider>,
    );
    rerender(
      <GenesisModulesProvider modules={{ haptics: h as never }}>
        <NativeContextMenu {...base} open actions={[]} />
      </GenesisModulesProvider>,
    );
    await act(async () => {});
    expect(h.impactAsync).toHaveBeenCalledTimes(1);
  });
});
