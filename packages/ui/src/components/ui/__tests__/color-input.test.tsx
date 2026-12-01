import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ColorInput, normalizeHexColor } from "../color-input";

describe("normalizeHexColor", () => {
  it("reads #rgb, rgb and #rrggbb as lower-case #rrggbb, and nothing else", () => {
    expect(normalizeHexColor("#ABC")).toBe("#aabbcc");
    expect(normalizeHexColor(" d4a017 ")).toBe("#d4a017");
    expect(normalizeHexColor("#d4a01")).toBeNull();
    expect(normalizeHexColor("gold")).toBeNull();
  });
});

describe("ColorInput", () => {
  it("passes on a picked or typed colour, and holds back text that isn't one", () => {
    const onValueChange = vi.fn();
    function Demo() {
      const [value, setValue] = useState("#d4a017");
      return (
        <ColorInput
          testID="accent"
          aria-label="Accent"
          value={value}
          onValueChange={(v) => {
            onValueChange(v);
            setValue(v);
          }}
        />
      );
    }
    render(<Demo />);
    const text = screen.getByTestId("accent-text") as HTMLInputElement;
    const swatch = screen.getByTestId("accent-swatch") as HTMLInputElement;
    expect(text.value).toBe("#d4a017");
    expect(swatch.value).toBe("#d4a017");
    fireEvent.change(swatch, { target: { value: "#0D9488" } });
    expect(onValueChange).toHaveBeenLastCalledWith("#0d9488");
    expect(text.value).toBe("#0d9488");
    fireEvent.change(text, { target: { value: "#12" } });
    expect(text.getAttribute("aria-invalid")).toBe("true");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.blur(text);
    expect(text.value).toBe("#0d9488");
    fireEvent.change(text, { target: { value: "f00" } });
    expect(onValueChange).toHaveBeenLastCalledWith("#ff0000");
  });

  it("names the swatch and passes the label to the text field", () => {
    render(<ColorInput aria-label="Accent" value="#000" onValueChange={() => {}} />);
    expect(screen.getByLabelText("Pick a colour").getAttribute("type")).toBe("color");
    expect(screen.getByLabelText("Accent").tagName).toBe("INPUT");
  });
});
