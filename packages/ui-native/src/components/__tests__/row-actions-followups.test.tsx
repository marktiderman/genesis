// @feat:row-actions
// Review follow-ups on the row actions (ADR 0028): the swipe's press guard reaches a row beside its
// separator, one merge of a row's accessibility actions that says when a name is taken, a round
// button with no icon keeps its label, and the long-press menu's peek stays while the sheet closes.
import { forwardRef, useImperativeHandle, type ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Pressable, Text, View } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { GenesisModulesProvider } from "../../native-modules";
import { NativeListItem } from "../list-item";
import { NativeRowActions } from "../row-actions";
import { NativeSheetProvider } from "../sheet";
import { NativeSwipeRow, mergeAccessibilityActions } from "../swipe-row";

const make = () => [
  { id: "read", label: "Read", onPress: vi.fn(), swipe: { side: "leading" as const }, icon: "mail-open" },
  { id: "delete", label: "Delete", onPress: vi.fn(), destructive: true, confirms: true, icon: "trash", swipe: { side: "trailing" as const } },
];

const a11y = (el: HTMLElement, name: string) => act(() => void el.dispatchEvent(new CustomEvent("accessibilityaction", { detail: name })));

/** A Swipeable that draws its row and both sides, and hands its props out so a test can report the swipe's callbacks. */
function recordingSwipeable(close = vi.fn()) {
  const seen: Record<string, any>[] = [];
  const Swipeable = forwardRef<unknown, Record<string, any>>(function Swipeable(props, ref) {
    useImperativeHandle(ref, () => ({ close }));
    seen.push(props);
    return (
      <div data-testid={props.testID}>
        <div data-testid="left">{props.renderLeftActions?.(undefined, undefined)}</div>
        <div data-testid="right">{props.renderRightActions?.(undefined, undefined)}</div>
        {props.children as ReactNode}
      </div>
    );
  });
  return { Swipeable, seen, close };
}

describe("NativeSwipeRow's press guard", () => {
  it("guards a row that sits beside its separator (a View holding the press and a sibling), without a warning", () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { Swipeable, seen, close } = recordingSwipeable();
    const onPress = vi.fn();
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={make()} testID="s">
          <View testID="cell">
            <Pressable testID="row" onPress={onPress}>
              <Text>Ada</Text>
            </Pressable>
            <View testID="separator" />
          </View>
        </NativeSwipeRow>
      </GenesisModulesProvider>,
    );
    // Both children are still drawn.
    expect(screen.getByTestId("separator")).toBeTruthy();
    // Open: a tap closes the row instead of opening the record.
    act(() => seen.at(-1)!.onSwipeableOpen());
    fireEvent.click(screen.getByTestId("row"));
    expect(onPress).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    // Home again: a tap presses.
    act(() => seen.at(-1)!.onSwipeableClose());
    fireEvent.click(screen.getByTestId("row"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.some(([m]) => String(m).includes("no onPress"))).toBe(false);
  });

  it("guards a press among NativeSwipeRow's own siblings, with no missing-key warning", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { Swipeable, seen, close } = recordingSwipeable();
    const onPress = vi.fn();
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={make()} testID="s">
          <Pressable testID="row" onPress={onPress}>
            <Text>Ada</Text>
          </Pressable>
          <View testID="separator" />
        </NativeSwipeRow>
      </GenesisModulesProvider>,
    );
    expect(screen.getByTestId("separator")).toBeTruthy();
    act(() => seen.at(-1)!.onSwipeableOpen());
    fireEvent.click(screen.getByTestId("row"));
    expect(onPress).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    act(() => seen.at(-1)!.onSwipeableClose());
    fireEvent.click(screen.getByTestId("row"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(error.mock.calls.some((args) => args.map(String).join(" ").includes("unique \"key\""))).toBe(false);
  });

  it("guards only the first sibling that has a press", () => {
    const { Swipeable, seen } = recordingSwipeable();
    const first = vi.fn();
    const second = vi.fn();
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={make()} testID="s">
          <View>
            <Pressable testID="first" onPress={first} />
            <Pressable testID="second" onPress={second} />
          </View>
        </NativeSwipeRow>
      </GenesisModulesProvider>,
    );
    act(() => seen.at(-1)!.onSwipeableOpen());
    fireEvent.click(screen.getByTestId("first"));
    fireEvent.click(screen.getByTestId("second"));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("a round swipe button with no icon", () => {
  it("keeps its label when the labels are off, so its circle is never empty", () => {
    const { Swipeable } = recordingSwipeable();
    const actions = [
      { id: "archive", label: "Archive", onPress: vi.fn(), swipe: { side: "trailing" as const } },
      { id: "delete", label: "Delete", onPress: vi.fn(), icon: "trash", swipe: { side: "trailing" as const } },
    ];
    render(
      <GenesisModulesProvider modules={{ swipeable: Swipeable as never }}>
        <NativeSwipeRow actions={actions} appearance="round" roundLabels={false} testID="s">
          <Pressable testID="row" onPress={vi.fn()} />
        </NativeSwipeRow>
      </GenesisModulesProvider>,
    );
    expect(screen.getByTestId("s-action-archive-label").textContent).toBe("Archive");
    // One with an icon draws the circle alone, as Messages does.
    expect(screen.queryByTestId("s-action-delete-label")).toBeNull();
  });
});

describe("mergeAccessibilityActions", () => {
  it("puts the row's own first, each name once, and sends each action to its owner", () => {
    const own = vi.fn();
    const mine = vi.fn();
    const merged = mergeAccessibilityActions(
      { accessibilityActions: [{ name: "activate" }], onAccessibilityAction: own },
      { accessibilityActions: [{ name: "pin", label: "Pin" }], onAccessibilityAction: mine },
    )!;
    expect(merged.accessibilityActions.map((a) => a.name)).toEqual(["activate", "pin"]);
    merged.onAccessibilityAction({ nativeEvent: { actionName: "activate" } });
    merged.onAccessibilityAction({ nativeEvent: { actionName: "pin" } });
    expect(own).toHaveBeenCalledTimes(1);
    expect(mine).toHaveBeenCalledTimes(1);
    expect(mergeAccessibilityActions({}, {})).toBeUndefined();
  });

  it("warns once in development when the row's own action has a row action's name, which the row's own keeps", () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const own = vi.fn();
    const actions = make();
    const ownActions = { accessibilityActions: [{ name: "delete", label: "Remove" }], onAccessibilityAction: own } as object;
    render(
      <NativeRowActions actions={actions} title="Ada" testID="ra">
        <NativeListItem title="Ada" onPress={vi.fn()} testID="li" {...ownActions} />
      </NativeRowActions>,
    );
    const taken = () => warn.mock.calls.filter(([m]) => String(m).includes('named "delete"'));
    expect(taken()).toHaveLength(1);
    // The row's own runs; the row action of that name isn't added a second time.
    const row = screen.getByTestId("li");
    expect(row.getAttribute("data-a11y-actions")).toBe("delete,read");
    a11y(row, "delete");
    expect(own).toHaveBeenCalledTimes(1);
    expect(actions[1]!.onPress).not.toHaveBeenCalled();
    a11y(row, "read");
    expect(actions[0]!.onPress).toHaveBeenCalledTimes(1);
    // Once per name, however often a row draws.
    render(
      <NativeRowActions actions={actions} title="Ada" testID="ra2">
        <NativeListItem title="Ada" onPress={vi.fn()} testID="li2" {...ownActions} />
      </NativeRowActions>,
    );
    expect(taken()).toHaveLength(1);
  });
});

describe("the long-press menu's peek", () => {
  it("stays while the sheet slides away, so the panel doesn't shrink as it closes", () => {
    // A sheet library that keeps drawing its content until it reports the dismiss, as gorhom does while it animates out.
    let reportDismissed: () => void = () => undefined;
    const library = {
      BottomSheetModalProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
      BottomSheetModal: forwardRef<unknown, { children: ReactNode; onDismiss: () => void }>(function Modal(props, ref) {
        reportDismissed = props.onDismiss;
        useImperativeHandle(ref, () => ({ present: () => undefined, dismiss: () => undefined }), []);
        return <div data-testid="sheet-modal">{props.children}</div>;
      }),
      BottomSheetView: ({ children, testID }: { children: ReactNode; testID?: string }) => <div data-testid={testID}>{children}</div>,
      BottomSheetBackdrop: () => null,
      BottomSheetScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    };
    render(
      <NativeSheetProvider bottomSheet={library}>
        <NativeRowActions actions={make()} title="Ada" preview={() => <Text testID="peek">Latest message</Text>} testID="ra">
          <NativeListItem title="Ada" onPress={vi.fn()} testID="li" />
        </NativeRowActions>
      </NativeSheetProvider>,
    );
    fireEvent.contextMenu(screen.getByTestId("li"));
    expect(screen.getByTestId("peek")).toBeTruthy();
    // Cancel: the sheet starts closing; its title and its peek stay while it slides.
    fireEvent.click(screen.getByTestId("ra-sheet-cancel"));
    expect(screen.getByTestId("ra-sheet-title").textContent).toBe("Ada");
    expect(screen.getByTestId("peek")).toBeTruthy();
    act(() => reportDismissed());
  });
});
