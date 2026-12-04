// @vitest-environment happy-dom
// @feat:chat
// Chat's peer floor on genesis-ui-native predates NativeSwitchLabel. On an older genesis-ui-native the
// export is missing, and Hide Alerts' switch is still drawn, hidden from a screen reader by a wrapper.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Switch } from "react-native";

vi.mock("@marktiderman/genesis-ui-native/components", async (original) => ({
  ...(await original<object>()),
  NativeSwitchLabel: undefined,
}));

const { OwnedSwitch } = await import("../details-screen");

afterEach(cleanup);

describe("Hide Alerts on a genesis-ui-native without NativeSwitchLabel", () => {
  it("draws the switch, hidden from a screen reader, instead of failing", () => {
    render(
      <OwnedSwitch label="Hide Alerts">
        <Switch testID="drawn" value={false} />
      </OwnedSwitch>
    );
    const drawn = screen.getByTestId("drawn");
    expect(drawn).toBeTruthy();
    expect(drawn.closest("[aria-hidden='true']")).toBeTruthy();
  });
});
