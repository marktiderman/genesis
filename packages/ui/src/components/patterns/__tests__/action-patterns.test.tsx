/**
 * The pieces an action's surfaces share: CopyButton says what happened, ConfirmDialog and
 * useConfirm ask once and stay busy while the action runs, OutcomeList says what a bulk run did
 * to each item.
 */
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, useConfirm } from "../confirm-dialog";
import { DetailPanel } from "../../data/DetailPanel";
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
    // Named once: the status is beside the button, not part of its name.
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(screen.getByTestId("copy-button").contains(screen.getByRole("status"))).toBe(false);
  });

  it("says it failed instead of pretending, and a new value isn't copied", async () => {
    setClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    const { rerender } = render(<CopyButton value="ABC123" />);
    fireEvent.click(screen.getByTestId("copy-button"));
    await waitFor(() => expect(screen.getByTestId("copy-button").getAttribute("data-state")).toBe("failed"));
    rerender(<CopyButton value="XYZ789" />);
    expect(screen.getByTestId("copy-button").getAttribute("data-state")).toBe("idle");
  });

  it("copies once at a time: disabled while a copy runs, free again once it settles", async () => {
    let finish!: () => void;
    const onCopy = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<CopyButton value="ABC123" onCopy={onCopy} />);
    const button = screen.getByTestId("copy-button") as HTMLButtonElement;
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onCopy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button.disabled).toBe(true));
    await act(async () => finish());
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(button.getAttribute("data-state")).toBe("done");
    fireEvent.click(button);
    expect(onCopy).toHaveBeenCalledTimes(2);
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
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Remove 3 members?" description="Their accounts stay." confirmLabel="Remove 3 members" onConfirm={onConfirm} />);
    const button = screen.getByTestId("confirm-confirm");
    expect(button.textContent).toContain("Remove 3 members");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect((screen.getByTestId("confirm-cancel") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("gives focus back to the control that opened it", async () => {
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Remove a member
          </button>
          <ConfirmDialog open={open} onOpenChange={setOpen} title="Remove Ada?" confirmLabel="Remove" onConfirm={() => {}} />
        </>
      );
    }
    render(<Demo />);
    const opener = screen.getByText("Remove a member");
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(await screen.findByTestId("confirm-cancel"));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("gives focus back to a control inside the dialog it was asked from, not to the page behind it", async () => {
    function PeekThenConfirm() {
      const [peek, setPeek] = useState(false);
      const [asking, setAsking] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setPeek(true)}>
            Open the record
          </button>
          <DetailPanel<Record<string, unknown>> item={null} open={peek} onClose={() => setPeek(false)} title="Nightly export">
            <button type="button" onClick={() => setAsking(true)}>
              Delete the record
            </button>
          </DetailPanel>
          <ConfirmDialog open={asking} onOpenChange={setAsking} title="Delete it?" confirmLabel="Delete" onConfirm={() => {}} />
        </>
      );
    }
    render(<PeekThenConfirm />);
    const row = screen.getByText("Open the record");
    row.focus();
    fireEvent.click(row);
    const del = await screen.findByText("Delete the record");
    del.focus();
    fireEvent.click(del);
    fireEvent.click(await screen.findByTestId("confirm-cancel"));
    await waitFor(() => expect(document.activeElement).toBe(del));
  });

  it("useConfirm gives focus back to the control that asked", async () => {
    function Ask() {
      const { confirm, dialog } = useConfirm();
      return (
        <>
          {dialog}
          <button type="button" onClick={() => void confirm({ title: "Publish?", confirmLabel: "Publish", tone: "default" })}>
            Publish the report
          </button>
        </>
      );
    }
    render(<Ask />);
    const ask = screen.getByText("Publish the report");
    ask.focus();
    fireEvent.click(ask);
    fireEvent.click(await screen.findByTestId("confirm-cancel"));
    await waitFor(() => expect(document.activeElement).toBe(ask));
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
        <button type="button" onClick={async () => onAnswer(await confirm({ title: "Publish the report?", confirmLabel: "Publish", tone: "default", onConfirm }))}>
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

  it("keeps a replaced request's late result out of the newer one", async () => {
    let finishA!: () => void;
    let failA!: (e: Error) => void;
    const answers: Record<string, boolean> = {};
    function Two() {
      const { confirm, dialog } = useConfirm();
      return (
        <>
          {dialog}
          <button type="button" onClick={async () => (answers.a = await confirm({ title: "A?", confirmLabel: "Do A", onConfirm: () => new Promise<void>((resolve, reject) => ((finishA = resolve), (failA = reject))) }))}>
            ask A
          </button>
          <button type="button" onClick={async () => (answers.b = await confirm({ title: "B?", confirmLabel: "Do B" }))}>
            ask B
          </button>
        </>
      );
    }
    render(<Two />);
    fireEvent.click(screen.getByText("ask A"));
    fireEvent.click(await screen.findByTestId("confirm-confirm"));
    // A is running; B replaces it.
    fireEvent.click(screen.getByText("ask B"));
    await waitFor(() => expect(answers.a).toBe(false));
    expect(await screen.findByText("B?")).toBeTruthy();
    await act(async () => finishA());
    // A finishing doesn't close, answer or busy B.
    expect(screen.getByText("B?")).toBeTruthy();
    expect(answers.b).toBeUndefined();
    expect((screen.getByTestId("confirm-confirm") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("confirm-error")).toBeNull();
    void failA;
  });

  it("shows no error from a replaced request in the newer one", async () => {
    let failA!: (e: Error) => void;
    const answers: Record<string, boolean> = {};
    function Two() {
      const { confirm, dialog } = useConfirm();
      return (
        <>
          {dialog}
          <button type="button" onClick={async () => (answers.a = await confirm({ title: "A?", confirmLabel: "Do A", onConfirm: () => new Promise<void>((_resolve, reject) => (failA = reject)) }))}>
            ask A
          </button>
          <button type="button" onClick={async () => (answers.b = await confirm({ title: "B?", confirmLabel: "Do B" }))}>
            ask B
          </button>
        </>
      );
    }
    render(<Two />);
    fireEvent.click(screen.getByText("ask A"));
    fireEvent.click(await screen.findByTestId("confirm-confirm"));
    fireEvent.click(screen.getByText("ask B"));
    expect(await screen.findByText("B?")).toBeTruthy();
    await act(async () => failA(new Error("A failed")));
    expect(screen.queryByTestId("confirm-error")).toBeNull();
    expect(screen.getByText("B?")).toBeTruthy();
    expect(answers.b).toBeUndefined();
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
    { name: "Linus", ok: false, note: "already in Platform" },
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
    expect(screen.getByText("already in Platform")).toBeTruthy();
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
