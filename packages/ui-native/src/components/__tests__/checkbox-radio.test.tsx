import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NativeCheckbox } from "../checkbox";
import { NativeRadioGroup, NativeRadioGroupItem } from "../radio-group";

describe("checkbox and radio rows", () => {
  it("a labelled checkbox is one element: named, a checkbox, with its state, and the whole row toggles it", () => {
    function Terms() {
      const [on, setOn] = useState(true);
      return <NativeCheckbox label="I agree to the terms" checked={on} onCheckedChange={setOn} testID="cb" />;
    }
    render(<Terms />);
    const row = screen.getByTestId("cb");
    expect(row.getAttribute("role")).toBe("checkbox");
    expect(row.getAttribute("aria-label")).toBe("I agree to the terms");
    expect(row.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByText("I agree to the terms"));
    expect(row.getAttribute("aria-checked")).toBe("false");
  });

  it("a bare checkbox takes its name from accessibilityLabel", () => {
    render(<NativeCheckbox accessibilityLabel="Select row" testID="cb" />);
    expect(screen.getByTestId("cb").getAttribute("aria-label")).toBe("Select row");
    expect(screen.getByTestId("cb").getAttribute("aria-checked")).toBe("false");
  });

  it("a labelled radio is one element, named with its description, and selects on a tap anywhere on the row", () => {
    function Shipping() {
      const [v, setV] = useState("standard");
      return (
        <NativeRadioGroup value={v} onValueChange={setV}>
          <NativeRadioGroupItem value="standard" label="Standard" description="3–5 days, free" testID="r-standard" />
          <NativeRadioGroupItem value="express" label="Express" description="1–2 days" testID="r-express" />
        </NativeRadioGroup>
      );
    }
    render(<Shipping />);
    const express = screen.getByTestId("r-express");
    expect(express.getAttribute("role")).toBe("radio");
    expect(express.getAttribute("aria-label")).toBe("Express, 1–2 days");
    expect(express.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByText("1–2 days"));
    expect(express.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("r-standard").getAttribute("aria-checked")).toBe("false");
  });
});

describe("checkbox mark", () => {
  it("a checked box draws a checkmark, not a dot", () => {
    // No GenesisModulesProvider here: the mark needs no icon module.
    render(<NativeCheckbox label="Terms" checked testID="cb" />);
    const mark = JSON.parse(screen.getByTestId("cb-check").getAttribute("data-style") ?? "{}");
    expect(mark).toMatchObject({ borderRightWidth: 2, borderBottomWidth: 2, transform: [{ rotate: "45deg" }] });
  });
});
