/**
 * The pieces an action's surfaces share: CopyButton says what happened, ConfirmDialog and
 * useConfirm ask once and stay busy while the action runs, OutcomeList says what a bulk run did
 * to each item.
 */
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, useConfirm } from "../confirm-dialog";
import { CopyButton } from "../copy-button";
import { OutcomeList, outcomeCounts, type ItemOutcome } from "../outcome-list";

afterEach(() => vi.restoreAllMocks());

function setClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("CopyButton", () => {
  it("copies the value and says Copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    render(<CopyButton value="ABC123" />);
    fireEvent.click(screen.getByTestId("copy-button"));
    await screen.findByText("Copied", { selector: "button" });
    expect(writeText).toHaveBeenCalledWith("ABC123");
    expect(screen.getByRole("status").textContent).toBe("Copied");
  });

  it("says it failed instead of pretending, and a new value isn't copied", async () => {
    setClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    const { rerender } = render(<CopyButton value="ABC123" />);
    fireEvent.click(screen.getByTestId("copy-button"));
    await waitFor(() => expect(screen.getByTestId("copy-button").getAttribute("data-state")).toBe("failed"));
    rerender(<CopyButton value="XYZ789" />);
    expect(screen.getByTestId("copy-button").getAttribute("data-state")).toBe("idle");
  });

  it("takes onCopy in place of the clipboard, and is named by its label when icon only", async () => {
    const onCopy = vi.fn();
    render(<CopyButton value="v" onCopy={onCopy} iconOnly label="Copy the code" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy the code" }));
    await waitFor(() => expect(onCopy).toHaveBeenCalledWith("v"));
    await screen.findByRole("button", { name: "Copied" });
  });
});

describe("ConfirmDialog", () => {
  it("names the action, stays busy while it runs, and closes when it resolves", async () => {
    let finish!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Remove 3 players?" description="Their accounts stay." confirmLabel="Remove 3 players" onConfirm={onConfirm} />);
    const button = screen.getByTestId("confirm-confirm");
    expect(button.textContent).toContain("Remove 3 players");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect((screen.getByTestId("confirm-cancel") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows a failure in place, still open", async () => {
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Rotate the code?" confirmLabel="Rotate" tone="default" onConfirm={() => Promise.reject(new Error("Not allowed"))} />);
    fireEvent.click(screen.getByTestId("confirm-confirm"));
    expect((await screen.findByTestId("confirm-error")).textContent).toContain("Not allowed");
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("useConfirm", () => {
  function Demo({ onConfirm, onAnswer }: { onConfirm?: () => Promise<void>; onAnswer: (ok: boolean) => void }) {
    const { confirm, dialog } = useConfirm();
    return (
      <>
        {dialog}
        <button type="button" onClick={async () => onAnswer(await confirm({ title: "Start the next term?", confirmLabel: "Start term", tone: "default", onConfirm }))}>
          ask
        </button>
      </>
    );
  }

  it("answers true once the action has run", async () => {
    const onAnswer = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Demo onConfirm={onConfirm} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByText("ask"));
    fireEvent.click(await screen.findByTestId("confirm-confirm"));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(true));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("confirm-dialog")).toBeNull());
  });

  it("answers false on Cancel, and false for an ask a second one replaced", async () => {
    const answers: boolean[] = [];
    render(<Demo onAnswer={(ok) => answers.push(ok)} />);
    fireEvent.click(screen.getByText("ask"));
    fireEvent.click(await screen.findByTestId("confirm-cancel"));
    await waitFor(() => expect(answers).toEqual([false]));
    fireEvent.click(screen.getByText("ask"));
    await screen.findByTestId("confirm-dialog");
    fireEvent.click(screen.getByText("ask", { selector: "button" }), {});
    await waitFor(() => expect(answers).toEqual([false, false]));
  });

  it("answers false when it unmounts with a question open", async () => {
    const onAnswer = vi.fn();
    const { unmount } = render(<Demo onAnswer={onAnswer} />);
    fireEvent.click(screen.getByText("ask"));
    await screen.findByTestId("confirm-dialog");
    unmount();
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(false));
  });
});

describe("OutcomeList", () => {
  const items: ItemOutcome[] = [
    { name: "Ada", ok: true },
    { name: "Grace", ok: false, committed: true, note: "still in a nested group" },
    { name: "Linus", ok: false, note: "already in Period 3" },
  ];

  it("counts done (with notes) and failed", () => {
    expect(outcomeCounts(items)).toEqual({ done: 2, withNote: 1, failed: 1 });
  });

  it("says the summary, then each item with its mark and note", () => {
    render(<OutcomeList verb="moved" items={items} />);
    expect(screen.getByTestId("outcome-list-summary").textContent).toBe("2 moved (1 with a note) · 1 could not be moved");
    expect(screen.getByLabelText("Done")).toBeTruthy();
    expect(screen.getByLabelText("Done, with something left")).toBeTruthy();
    expect(screen.getByLabelText("Not done")).toBeTruthy();
    expect(screen.getByText("already in Period 3")).toBeTruthy();
  });

  it("leaves out the parts that are zero", () => {
    function Clean() {
      const [list] = useState<ItemOutcome[]>([{ name: "Ada", ok: true }]);
      return <OutcomeList verb="removed" items={list} />;
    }
    render(<Clean />);
    expect(screen.getByTestId("outcome-list-summary").textContent).toBe("1 removed");
  });
});
