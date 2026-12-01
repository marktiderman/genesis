"use client";

import * as React from "react";
import { cn } from "../../utils";
import { Input } from "./input";

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * `#abc` / `abc` / `#aabbcc` as lower-case `#aabbcc`, or null when it isn't a hex colour.
 *
 * @stability Beta
 */
export function normalizeHexColor(text: string): string | null {
  const m = HEX.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join("") : h}`;
}

/**
 * Props for {@link ColorInput}.
 *
 * @stability Beta
 */
export interface ColorInputProps extends Omit<React.ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type"> {
  /** The colour, `#rrggbb`. */
  value: string;
  /** Called with `#rrggbb` (lower case) when the swatch picks one, or the text is a hex colour. */
  onValueChange: (value: string) => void;
  /** The swatch's accessible name. Default "Pick a colour". */
  swatchLabel?: string | undefined;
  testID?: string | undefined;
}

/**
 * A colour field: the system colour picker behind a swatch, and the hex beside it to type or
 * paste. Text that isn't a hex colour is marked invalid and isn't passed on until it is; leaving
 * the field puts back the last good colour. `id`, `aria-*` and `name` go to the text field, so a
 * `<Label htmlFor>` names it.
 *
 * ```tsx
 * <Label htmlFor="accent">Accent</Label>
 * <ColorInput id="accent" value={accent} onValueChange={setAccent} />
 * ```
 *
 * @stability Beta
 */
const ColorInput = React.forwardRef<HTMLInputElement, ColorInputProps>(
  ({ value, onValueChange, swatchLabel = "Pick a colour", className, disabled, readOnly, testID, onBlur, ...props }, ref) => {
    // An unreadable `value` leaves the swatch to the browser's own default and shows the text as given.
    const good = normalizeHexColor(value);
    const [text, setText] = React.useState(good ?? value);
    // A new value from outside (the swatch, a reset) replaces what's typed; the value the typing
    // itself just passed on doesn't, so "f00" isn't rewritten under the cursor.
    React.useEffect(() => setText((typed) => (normalizeHexColor(typed) === good && good !== null ? typed : (good ?? value))), [good, value]);
    const invalid = normalizeHexColor(text) === null;
    return (
      <div data-slot="color-input" className={cn("flex items-center gap-2", className)} data-testid={testID}>
        <input
          type="color"
          value={good ?? ""}
          // A colour input has no read-only state, so a read-only field's swatch is disabled: it can't change the value.
          disabled={disabled || readOnly}
          aria-label={swatchLabel}
          onChange={(e) => onValueChange(e.target.value.toLowerCase())}
          className="h-[var(--control-height)] w-[var(--control-height)] shrink-0 cursor-pointer rounded-[var(--control-radius)] border-[length:var(--input-border-width)] border-input bg-background p-1 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:size-11"
          data-testid={testID ? `${testID}-swatch` : undefined}
        />
        <Input
          {...props}
          ref={ref}
          value={text}
          disabled={disabled}
          readOnly={readOnly}
          spellCheck={false}
          autoComplete="off"
          inputMode="text"
          // Text that isn't a hex colour is invalid; otherwise the caller's own (a form's error) stands.
          aria-invalid={invalid ? true : props["aria-invalid"]}
          onChange={(e) => {
            setText(e.target.value);
            const next = normalizeHexColor(e.target.value);
            if (next) onValueChange(next);
          }}
          onBlur={(e) => {
            // A draft the parent didn't take (invalid, or a colour it refused) goes back to the value;
            // shorthand for the same colour ("f00" for #ff0000) stays as typed.
            if (good && normalizeHexColor(text) !== good) setText(good);
            onBlur?.(e);
          }}
          className="w-28 font-mono"
          data-testid={testID ? `${testID}-text` : undefined}
        />
      </div>
    );
  },
);
ColorInput.displayName = "ColorInput";

export { ColorInput };
