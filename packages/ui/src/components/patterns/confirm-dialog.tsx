"use client";

import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Spinner } from "../ui/spinner";
import { useUiMessages } from "../../messages";
import { useReturnFocus } from "../return-focus";

/**
 * Props for {@link ConfirmDialog}.
 *
 * @stability Beta
 */
export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question, naming the thing: "Remove 3 members from Design?". */
  title: string;
  /** What happens, and what doesn't: "Their accounts and other teams stay." Never "Are you sure?". */
  description?: ReactNode;
  /** The button names the action: "Remove 3 members", not "OK". */
  confirmLabel: string;
  /** Default the messages' "Cancel". */
  cancelLabel?: string | undefined;
  /** `"destructive"` (the default: red) or `"default"` (the primary) for a step that can be undone. */
  tone?: "default" | "destructive" | undefined;
  /**
   * Runs the action. The dialog stays open and busy while it's pending (Escape and Cancel wait),
   * closes when it resolves, and shows the error's message in place, still open, when it rejects.
   */
  onConfirm: () => void | Promise<void>;
  /** More inside the dialog, under the description: what's affected, an option. */
  children?: ReactNode;
  /** Test ids: the dialog is `<testID>-dialog`, its buttons and error `-confirm`, `-cancel` and `-error`. Default `confirm`. */
  testID?: string | undefined;
}

/**
 * The confirm step in front of an action: an `AlertDialog` (Radix owns the focus trap, Escape and
 * focus return) with the action's words, a busy state while it runs, and a failure shown in
 * place rather than swallowed. `ConfirmDeleteDialog` is this with a delete's words;
 * {@link useConfirm} asks it as a promise.
 *
 * @stability Beta
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "destructive",
  onConfirm,
  children,
  testID = "confirm",
}: ConfirmDialogProps) {
  const m = useUiMessages();
  // It opens from the caller's own control, with no trigger, so focus goes back to that control.
  const content = useRef<HTMLDivElement | null>(null);
  const returnFocus = useReturnFocus(open, content);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Once per press: a double click must not run the action twice.
  const running = useRef(false);

  // A fresh open starts clean: the last attempt's error is not this one's.
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      running.current = false;
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      // Escape or Cancel mid-run would hide a request that is still running; hold until it settles.
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <AlertDialogContent ref={content} data-testid={`${testID}-dialog`} aria-busy={pending || undefined} onCloseAutoFocus={returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        {error ? (
          <div
            role="alert"
            data-testid={`${testID}-error`}
            className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} data-testid={`${testID}-cancel`}>
            {cancelLabel ?? m.common.cancel}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={tone}
            disabled={pending}
            data-testid={`${testID}-confirm`}
            onClick={(e) => {
              // Radix closes on Action; keep it open until the action settles so a failure has somewhere to show.
              e.preventDefault();
              void confirm();
            }}
          >
            {pending ? <Spinner size="sm" className="mr-2" /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * What {@link useConfirm}'s `confirm` takes: the dialog's words, and the action to run behind it.
 *
 * @stability Beta
 */
export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string | undefined;
  /** Default `"destructive"`. */
  tone?: "default" | "destructive" | undefined;
  /**
   * Runs while the dialog shows busy; the promise answers `true` once it resolves. When it
   * rejects the dialog stays open with the message, so the person can try again or cancel.
   * Without it the promise answers `true` as soon as the button is pressed.
   */
  onConfirm?: (() => void | Promise<void>) | undefined;
}

/** One `confirm` call: its words, its id and how to answer it. */
type Asked = ConfirmOptions & { id: number; answer: (ok: boolean) => void };

/**
 * Ask a question as a promise, outside a view (a view action carries its own `confirm`): render
 * `dialog` once, then `await confirm({...})`, which answers `true` when the action ran and `false`
 * when the person cancelled (`testID` names the dialog's parts, as ConfirmDialog's does). A second ask while one is open answers the first `false`; unmounting
 * with one open answers it `false`, so every await settles.
 *
 * ```tsx
 * const { confirm, dialog } = useConfirm();
 * const remove = async () => {
 *   if (await confirm({ title: `Remove ${name}?`, description: "Their account stays.", confirmLabel: "Remove", onConfirm: () => removeMember(id) })) toast("Removed");
 * };
 * return <>{dialog}<Button onClick={remove}>Remove</Button></>;
 * ```
 *
 * @stability Beta
 */
export function useConfirm(options: { testID?: string | undefined } = {}): { confirm: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactElement } {
  const [asked, setAsked] = useState<Asked | null>(null);
  const current = useRef<Asked | null>(null);
  const nextId = useRef(0);
  // The dialog is keyed by the request it shows, so a replacement starts with its own pending and
  // error state, and the last key is kept while it closes so the close animates.
  const shownId = useRef(0);
  if (asked) shownId.current = asked.id;
  const settle = useCallback((ok: boolean) => {
    const pending = current.current;
    current.current = null;
    setAsked(null);
    pending?.answer(ok);
  }, []);
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        current.current?.answer(false);
        nextId.current += 1;
        const next: Asked = { ...options, id: nextId.current, answer: resolve };
        current.current = next;
        setAsked(next);
      }),
    [],
  );
  useEffect(
    () => () => {
      const pending = current.current;
      current.current = null;
      pending?.answer(false);
    },
    [],
  );
  const dialog = (
    <ConfirmDialog
      key={shownId.current}
      open={asked !== null}
      onOpenChange={(open) => {
        // Bound to the request this render shows: a replaced request finishing late closes nothing.
        // Closed by a resolved action: answered yes below. Closed by Cancel or Escape: no.
        if (!open && asked && current.current === asked) settle(false);
      }}
      title={asked?.title ?? ""}
      description={asked?.description}
      confirmLabel={asked?.confirmLabel ?? ""}
      cancelLabel={asked?.cancelLabel}
      tone={asked?.tone}
      {...(options.testID ? { testID: options.testID } : {})}
      onConfirm={async () => {
        const mine = asked;
        await mine?.onConfirm?.();
        // Only this ask's answer: a later ask has replaced `current` if it came in meanwhile.
        if (mine && current.current === mine) settle(true);
      }}
    />
  );
  return { confirm, dialog };
}
