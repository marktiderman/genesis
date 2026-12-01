/**
 * ToggleGroup's semantics come from Radix: a single choice is a radio group (each item a radio
 * with aria-checked), several choices a toolbar of pressed buttons. Pinned here so a Radix bump
 * that changes them shows.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToggleGroup, ToggleGroupItem } from "../toggle-group";

describe("ToggleGroup", () => {
  it('type="single" is a radio group of radios', () => {
    render(
      <ToggleGroup type="single" defaultValue="week" aria-label="Period">
        <ToggleGroupItem value="day">Day</ToggleGroupItem>
        <ToggleGroupItem value="week">Week</ToggleGroupItem>
      </ToggleGroup>,
    );
    expect(screen.getByRole("radiogroup", { name: "Period" })).toBeTruthy();
    const week = screen.getByRole("radio", { name: "Week" });
    expect(week.getAttribute("aria-checked")).toBe("true");
    expect(week.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: "Day" }));
    expect(screen.getByRole("radio", { name: "Day" }).getAttribute("aria-checked")).toBe("true");
  });

  it('type="multiple" is a toolbar of pressed buttons', () => {
    render(
      <ToggleGroup type="multiple" aria-label="Format">
        <ToggleGroupItem value="bold">Bold</ToggleGroupItem>
      </ToggleGroup>,
    );
    expect(screen.getByRole("toolbar", { name: "Format" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("false");
  });
});
