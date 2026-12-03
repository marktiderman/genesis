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
      </>,
    );
    const banner = screen.getByTestId("b-dismiss");
    expect(banner.getAttribute("aria-label")).toBe("Dismiss You're offline");
    expect(banner.className).toContain("h-11 w-11");
    expect(screen.getByTestId("a-dismiss").getAttribute("aria-label")).toBe("Dismiss Saved");
    expect(screen.getByTestId("c-dismiss").getAttribute("aria-label")).toBe("Hide tip");
    fireEvent.click(banner);
    expect(onDismiss).toHaveBeenCalled();
  });
});
