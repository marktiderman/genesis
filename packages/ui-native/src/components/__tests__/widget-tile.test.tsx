import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WidgetTile } from "../widget-tile";

describe("WidgetTile", () => {
  it("a summary tile that can't be pressed speaks its detail's label on the detail", () => {
    render(<WidgetTile variant="summary" label="Answers" detail="↑ 5%" detailLabel="up 5%" testID="t" />);
    expect(screen.getByText("↑ 5%").getAttribute("aria-label")).toBe("up 5%");
  });

  it("without a detailLabel the detail reads as it is drawn", () => {
    render(<WidgetTile variant="summary" label="Answers" detail="24 responses" testID="t" />);
    expect(screen.getByText("24 responses").getAttribute("aria-label")).toBeNull();
  });
});
