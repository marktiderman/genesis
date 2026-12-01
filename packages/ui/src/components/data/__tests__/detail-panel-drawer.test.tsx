/**
 * DetailPanel as a drawer about anything: a body of its own (no record), a word above the title,
 * the header's own actions, focus on the panel (not its first action) and back to the opener.
 */
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DetailPanel } from "../DetailPanel";

function Drawer({ onAction }: { onAction: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open job
      </button>
      <DetailPanel<Record<string, unknown>>
        item={null}
        open={open}
        onClose={() => setOpen(false)}
        eyebrow="Job"
        title="Nightly export"
        subtitle="Running"
        width="xl"
        actions={
          <button type="button" onClick={onAction}>
            Cancel the job
          </button>
        }
      >
        <p>Rows: 24</p>
      </DetailPanel>
    </>
  );
}

describe("DetailPanel as a drawer", () => {
  it("renders a body of its own with no record, the eyebrow and the header's actions", () => {
    render(<Drawer onAction={() => {}} />);
    fireEvent.click(screen.getByText("Open job"));
    expect(screen.getByText("Rows: 24")).toBeTruthy();
    expect(screen.getByTestId("detail-panel-eyebrow").textContent).toBe("Job");
    expect(screen.getByText("Cancel the job")).toBeTruthy();
    expect(screen.queryByTestId("detail-panel-edit")).toBeNull();
  });

  it("opens with focus on the panel, not its first action, and gives it back to the opener", async () => {
    const onAction = vi.fn();
    render(<Drawer onAction={onAction} />);
    const opener = screen.getByText("Open job");
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("detail-panel-close"));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("gives focus back to the opener when its content focused a field as it mounted", async () => {
    function Search() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Find a job
          </button>
          <DetailPanel<Record<string, unknown>> item={null} open={open} onClose={() => setOpen(false)} title="Find">
            <input aria-label="Job name" autoFocus />
          </DetailPanel>
        </>
      );
    }
    render(<Search />);
    const opener = screen.getByText("Find a job");
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Job name")));
    fireEvent.click(screen.getByTestId("detail-panel-close"));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("still renders nothing for a record renderer without a record", () => {
    render(<DetailPanel<Record<string, unknown>> item={null} open onClose={() => {}} title="x">{(r) => <p>{String(r.id)}</p>}</DetailPanel>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
