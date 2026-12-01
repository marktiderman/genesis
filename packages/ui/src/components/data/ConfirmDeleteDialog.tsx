"use client";

import type { ReactNode } from "react";
import { ConfirmDialog } from "../patterns/confirm-dialog";
import { useUiMessages } from "../../messages";

/**
 * Props for {@link ConfirmDeleteDialog}.
 *
 * @stability Beta
 */
export interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Runs the delete. The dialog stays open while it is pending, closes when
   * it resolves, and shows the error's message (staying open, so the user
   * can retry or cancel) when it rejects.
   */
  onConfirm: () => void | Promise<void>;
  /** Default "Delete this record?". */
  title?: string | undefined;
  /**
   * What happens to the record: `"permanent"` (default) or `"recycle"` when
   * a delete moves it to a recycle bin. Sets the default description.
   */
  kind?: "permanent" | "recycle";
  /**
   * Default by `kind`: "This can't be undone.", or "It moves to the recycle
   * bin, where it can be restored."
   */
  description?: ReactNode | undefined;
  /** Default "Delete". */
  confirmLabel?: string | undefined;
  /** Default "Cancel". */
  cancelLabel?: string | undefined;
}

/**
 * The confirm step in front of a destructive delete: `ConfirmDialog` with a delete's words
 * (the title, by `kind` the description, "Delete"), busy while it runs and the failure shown in
 * place. `ResourcePage` renders it for `allowDelete` / `confirmDelete`, as its `deleteDialog` slot.
 *
 * @stability Beta
 */
export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  kind = "permanent",
  description,
  confirmLabel,
  cancelLabel,
}: ConfirmDeleteDialogProps) {
  const m = useUiMessages();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      title={title ?? m.confirmDelete.title}
      description={description ?? (kind === "recycle" ? m.confirmDelete.recycle : m.confirmDelete.permanent)}
      confirmLabel={confirmLabel ?? m.common.delete}
      cancelLabel={cancelLabel ?? m.common.cancel}
      tone="destructive"
      testID="confirm-delete"
    />
  );
}
