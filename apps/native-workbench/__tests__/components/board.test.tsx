import { dirname } from "node:path";
import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderApp } from "./render-app";

// NativeSheet's Modal has a SafeAreaProvider of its own with no metrics to start from, so in Jest
// (where the native side never reports insets) it draws nothing. Here every SafeAreaProvider starts
// from a phone's metrics, as the library's own Jest mock does. The UI package may resolve its own
// copy of the library, so both are replaced before the app loads.
function startSafeAreaWithMetrics(name: string) {
  jest.doMock(name, () => {
    const { createElement } = jest.requireActual<typeof import("react")>("react");
    const actual = jest.requireActual<{ SafeAreaProvider: (props: object) => unknown }>(name);
    const initialMetrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
    return { ...actual, SafeAreaProvider: (props: object) => createElement(actual.SafeAreaProvider as never, { initialMetrics, ...props }) };
  });
}
startSafeAreaWithMetrics("react-native-safe-area-context");
startSafeAreaWithMetrics(require.resolve("react-native-safe-area-context", { paths: [dirname(require.resolve("@marktiderman/genesis-ui-native/package.json"))] }));

const MOVES = "workbench-board-view-board-moves";

describe("the board screen", () => {
  it("offers a card's moves in a sheet, every other column with Cancel under them, and moves it", async () => {
    await renderApp("/", null);
    await screen.findByTestId("workbench-standards");
    await act(async () => router.push("/components/board"));
    expect(await screen.findByTestId("workbench-board")).toBeOnTheScreen();
    const card = await screen.findByTestId("workbench-board-view-board-card-1");
    fireEvent(card, "longPress");
    expect(await screen.findByTestId(`${MOVES}-action-backlog`)).toBeOnTheScreen();
    // Fifteen moves (not the card's own column), in the sheet's scroll view, Cancel outside it.
    const scroll = screen.getByTestId(`${MOVES}-scroll`);
    expect(screen.queryByTestId(`${MOVES}-action-idea`)).toBeNull();
    for (const to of ["backlog", "doing", "done", "archived"]) expect(scroll).toContainElement(screen.getByTestId(`${MOVES}-action-${to}`));
    expect(scroll).not.toContainElement(screen.getByTestId(`${MOVES}-cancel`));
    fireEvent.press(screen.getByTestId(`${MOVES}-action-archived`));
    // On iOS the move runs once the sheet has gone (or after its fallback, 600 ms), then saves.
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    expect(await screen.findByText("Moved Launch checklist to Archived")).toBeOnTheScreen();
  });
});
