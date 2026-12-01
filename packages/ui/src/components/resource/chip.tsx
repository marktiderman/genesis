import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Badge } from "../ui/badge";
import { StatusBadge } from "../patterns/status-badge";
import { cn, touchTarget } from "../../utils";
import type { ChipTone } from "@marktiderman/genesis-core/resource";

export interface ChipProps {
  tone: ChipTone;
  icon?: ReactNode | undefined;
  children: ReactNode;
  className?: string | undefined;
  testID?: string | undefined;
  /**
   * On or off, as `NativeChip` in a `NativeChipGroup`: with `onSelectedChange` the chip is a
   * toggle button (`aria-pressed`, Enter and Space), drawn with a ring while on.
   */
  selected?: boolean | undefined;
  /** Makes the chip pressable: called with the new state when it is pressed. */
  onSelectedChange?: ((selected: boolean) => void) | undefined;
  /** A pressable chip that can't be pressed now. */
  disabled?: boolean | undefined;
  /**
   * Removable: an × after the label that calls this (a picked person, an applied filter, a tag).
   * Not with `onSelectedChange`: a chip is either a toggle or removable, never a button in a button.
   */
  onRemove?: (() => void) | undefined;
  /** The × button's name for screen readers. Default "Remove <label>" when the label is text, else "Remove". */
  removeLabel?: string | undefined;
}

/**
 * A small status chip in one of the resource workspace's tones (tinted, AA-safe Genesis badges).
 * With `onSelectedChange` it is a filter chip that toggles `selected`; with `onRemove`, a
 * removable chip with an × after its label.
 */
export function Chip({ tone, icon, children, className, testID, selected, onSelectedChange, disabled, onRemove, removeLabel }: ChipProps) {
  const pressable = onSelectedChange != null;
  const removable = onRemove != null && !pressable;
  const inner = (
    <>
      {icon ? <span className="mr-1 inline-flex [&_svg]:size-3" aria-hidden>{icon}</span> : null}
      {children}
      {removable ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? (typeof children === "string" || typeof children === "number" ? `Remove ${children}` : "Remove")}
          className="-mr-1 ml-1 inline-flex size-4 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-[length:var(--focus-ring-width)] focus-visible:ring-ring"
          data-testid={testID ? `${testID}-remove` : undefined}
        >
          <X className="size-3" aria-hidden />
        </button>
      ) : null}
    </>
  );
  const classes = cn(
    "font-normal",
    selected && "font-medium ring-2 ring-primary ring-offset-1 ring-offset-background",
    pressable && "cursor-pointer",
    pressable && disabled && "cursor-not-allowed opacity-50",
    !pressable && className,
  );
  const testId = pressable ? undefined : testID;
  // Badge's destructive variant is a solid fill; the tinted red is StatusBadge's.
  const chip =
    tone === "danger" ? (
      <StatusBadge status="offTrack" className={classes} data-testid={testId}>
        {inner}
      </StatusBadge>
    ) : (
      <Badge variant={tone} className={classes} data-testid={testId}>
        {inner}
      </Badge>
    );
  if (!pressable) return chip;
  return (
    <button
      type="button"
      aria-pressed={Boolean(selected)}
      disabled={disabled}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        touchTarget,
        "inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
      data-testid={testID}
    >
      {chip}
    </button>
  );
}
