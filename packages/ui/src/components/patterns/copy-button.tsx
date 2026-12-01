"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, type ButtonProps } from "../ui/button";
import { useUiMessages } from "../../messages";

/**
 * Props for {@link CopyButton}.
 *
 * @stability Beta
 */
export interface CopyButtonProps extends Omit<ButtonProps, "onClick" | "children" | "onCopy"> {
  /** What goes on the clipboard. */
  value: string;
  /** Default "Copy". */
  label?: string | undefined;
  /** Shown for a moment after a copy. Default "Copied". */
  copiedLabel?: string | undefined;
  /** Shown when the copy failed. Default "Couldn't copy. Select the text and copy it." */
  failedLabel?: string | undefined;
  /**
   * Replaces the clipboard write (a copy that also toasts, or copies a richer format). Throw to say
   * it failed: the button then says so instead of "Copied".
   */
  onCopy?: ((value: string) => void | Promise<void>) | undefined;
  /** Icon only: the label becomes the button's accessible name. */
  iconOnly?: boolean | undefined;
}

/**
 * A button that copies `value` and says so: "Copied" for a moment, or that it failed (never a
 * copy that silently did nothing), on the button and to screen readers. A result belongs to the
 * value it was for, so a value that changes while "Copied" shows never reads as copied.
 *
 * ```tsx
 * <CopyButton value={inviteLink} />
 * <CopyButton value={code} iconOnly label="Copy the code" variant="ghost" />
 * ```
 *
 * @stability Beta
 */
export function CopyButton({
  value,
  label,
  copiedLabel,
  failedLabel,
  onCopy,
  iconOnly = false,
  variant = "outline",
  size = iconOnly ? "icon" : "sm",
  testID = "copy-button",
  ...props
}: CopyButtonProps) {
  const m = useUiMessages();
  const [result, setResult] = useState<{ state: "done" | "failed"; value: string } | null>(null);
  const state = result && result.value === value ? result.state : "idle";
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), result.state === "failed" ? 4000 : 1600);
    return () => clearTimeout(t);
  }, [result]);
  const idle = label ?? m.copy.copy;
  const done = copiedLabel ?? m.copy.copied;
  const failed = failedLabel ?? m.copy.failed;
  const shown = state === "done" ? done : state === "failed" ? failed : idle;
  return (
    <Button
      {...props}
      type="button"
      variant={variant}
      size={size}
      testID={testID}
      data-state={state}
      aria-label={iconOnly ? shown : undefined}
      onClick={async () => {
        try {
          if (onCopy) await onCopy(value);
          else await navigator.clipboard.writeText(value);
          setResult({ state: "done", value });
        } catch {
          setResult({ state: "failed", value });
        }
      }}
    >
      {state === "done" ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {iconOnly ? null : shown}
      <span role="status" aria-live="polite" className="sr-only">
        {state === "idle" ? "" : shown}
      </span>
    </Button>
  );
}
