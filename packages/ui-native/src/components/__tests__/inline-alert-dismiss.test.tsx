import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NativeBanner, NativeInlineAlert } from "../inline-alert";

describe("alert and banner dismiss buttons", () => {
  it("name what they dismiss, and are a 44pt target", () => {
    const onDismiss = vi.fn();
    render(
      <>
        <NativeBanner title="You're offline" onDismiss={onDismiss} testID="b" />
        <NativeInlineAlert description="Saved" onDismiss={onDismiss} testID="a" />
        <NativeInlineAlert title="Heads up" dismissLabel="Hide tip" onDismiss={onDismiss} testID="c" />
        <NativeInlineAlert title="" description="Saved" onDismiss={onDismiss} testID="d" />
      </>,
    );
    const banner = screen.getByTestId("b-dismiss");
    expect(banner.getAttribute("aria-label")).toBe("Dismiss You're offline");
    // 44pt in points: Tailwind's h-11 scales with the rem and came out 38pt on the phone.
    expect(JSON.parse(banner.getAttribute("data-style") ?? "{}")).toMatchObject({ width: 44, height: 44 });
    expect(screen.getByTestId("a-dismiss").getAttribute("aria-label")).toBe("Dismiss Saved");
    expect(screen.getByTestId("c-dismiss").getAttribute("aria-label")).toBe("Hide tip");
    // An empty title names nothing: the description does.
    expect(screen.getByTestId("d-dismiss").getAttribute("aria-label")).toBe("Dismiss Saved");
    fireEvent.click(banner);
    expect(onDismiss).toHaveBeenCalled();
  });
});
