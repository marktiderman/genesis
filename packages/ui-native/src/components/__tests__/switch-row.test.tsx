import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NativeSettingsRow } from "../settings-row";
import { NativeSwitch, switchRow } from "../switch";

describe("switchRow", () => {
  it("makes the row the switch only when the switch is controlled", () => {
    expect(switchRow(<NativeSwitch onCheckedChange={() => {}} />)).toBeNull();
    const onCheckedChange = vi.fn();
    const row = switchRow(<NativeSwitch checked={false} onCheckedChange={onCheckedChange} />);
    expect(row?.accessibilityState).toEqual({ checked: false, disabled: false });
    row?.onPress();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("hears the change through the same handler as the drawn switch: onCheckedChange, else onValueChange", () => {
    const onValueChange = vi.fn();
    switchRow(<NativeSwitch value onValueChange={onValueChange} />)?.onPress();
    expect(onValueChange).toHaveBeenCalledWith(false);
  });

  it("flips once for one tap, whether it lands on the row or on the switch it owns", () => {
    const onCheckedChange = vi.fn();
    render(
      <NativeSettingsRow label="Previews" testID="row">
        <NativeSwitch testID="sw" checked={false} onCheckedChange={onCheckedChange} />
      </NativeSettingsRow>,
    );
    fireEvent.click(screen.getByTestId("sw"));
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});
