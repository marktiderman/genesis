import { describe, expect, it } from "@jest/globals";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderApp } from "./render-app";

describe("Layouts › Detail page", () => {
  it("reads each detail and line item as one element, and says it's paid once marked", async () => {
    await renderApp("/", null);
    await screen.findByTestId("workbench-standards");
    await act(async () => router.push("/layouts/detail-page"));
    expect(await screen.findByTestId("workbench-detail-page")).toBeOnTheScreen();
    // A label with its value, one element each, as VoiceOver reads a row.
    expect(screen.getByLabelText("Customer, Acme Ltd")).toBeOnTheScreen();
    expect(screen.getByLabelText("Owner, Alan Turing")).toBeOnTheScreen();
    expect(screen.getByTestId("workbench-detail-page-line-1")).toHaveProp("accessible", true);
    expect(screen.getByTestId("workbench-detail-page-line-1")).toHaveProp("accessibilityLabel", "Mobile prototype, quantity 2, $300.00");
    expect(screen.getByTestId("workbench-detail-page-total")).toHaveProp("accessibilityLabel", "Total, $1,250.00");
    expect(screen.getByTestId("workbench-detail-page-status")).toHaveProp("accessibilityLabel", "Status, Due soon");
    expect(screen.getByText(/due in 14 days/)).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByTestId("workbench-detail-page-mark-paid")));
    expect(await screen.findByText(/paid today/)).toBeOnTheScreen();
    expect(screen.queryByText(/due in 14 days/)).toBeNull();
    expect(screen.getByTestId("workbench-detail-page-status")).toHaveProp("accessibilityLabel", "Status, Paid");
  });
});
