/**
 * NumberInput — numeric input with stepper buttons and numeric keypad.
 *
 * Use for quantities, scores, durations — any context where the user
 * picks a discrete number within a range. The − / + buttons are 44pt
 * touch targets; the input itself uses the platform numeric keypad.
 *
 * Pass `min`, `max`, `step` to constrain. Pass `precision` to fix the
 * decimal display (default 0). For free-form numeric entry without
 * stepper UI, use <NativeInput keyboardType="numeric" />.
 *
 * It keeps its own width (− value +, about 150pt, like a UIStepper beside
 * its value), so it sits beside a label in a row without pushing past the
 * screen; pass `stretch` to fill the width instead. To a screen reader it is
 * three elements, as the web twin is: the "Decrease …" and "Increase …"
 * buttons and, between them, the field, named by `accessibilityLabel`
 * ("Seats"), with its value, so a VoiceOver user can type a number as well as
 * step it. The field also carries increment and decrement actions (TalkBack's
 * adjust gestures).
 *
 * @stability Beta
 */
import { useCallback, useRef, useState, type ComponentType } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { canStepNumber, clampNumber, commitNumberDraft, readNumberDraft, stepNumber } from "@marktiderman/genesis-core/headless";
import { cn } from "../utils";

// React Native's TextInput takes every View accessibility prop; the package's type shim lists fewer.
const A11yTextInput = TextInput as unknown as ComponentType<
  TextInputProps & {
    accessibilityState?: { disabled?: boolean };
    accessibilityActions?: { name: string }[];
    onAccessibilityAction?: (e: { nativeEvent: { actionName: string } }) => void;
  }
>;

export interface NativeNumberInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  /** Increment per stepper press. Default 1. */
  step?: number;
  /** Decimal places shown. Default 0 (integer). */
  precision?: number;
  /**
   * The locale whose marks typed numbers use ("de-DE" reads "1.234,5"). Default: worked out from
   * the text ("1,234" is 1234, "1,5" is 1.5), genesis-core's `parseNumberInput`, as on the web.
   */
  locale?: string;
  /** Disable both stepper buttons and the input. */
  disabled?: boolean;
  /** Disable just the typed input; keep stepper. */
  readOnlyInput?: boolean;
  /** What a screen reader calls it: the field's label ("Seats"). */
  accessibilityLabel?: string;
  /**
   * The stepper buttons' names, as the web twin's. Default "Decrease <accessibilityLabel>" /
   * "Increase <accessibilityLabel>".
   */
  labels?: { decrement?: string; increment?: string };
  /** Fill the width it's given (the field grows) instead of keeping its own. Default false. */
  stretch?: boolean;
  className?: string;
  inputClassName?: string;
  testID?: string;
}

export function NativeNumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  precision = 0,
  locale,
  disabled,
  readOnlyInput,
  accessibilityLabel,
  labels = {},
  stretch = false,
  className,
  inputClassName,
  testID,
}: NativeNumberInputProps) {
  const setValue = useCallback(
    (next: number) => {
      if (Number.isNaN(next)) return;
      onChange(clampNumber(next, min, max));
    },
    [max, min, onChange]
  );

  // What's typed: the field shows it, and a number that is ready (in range, within the precision,
  // not a comma that may still become a group) is passed on as it is typed. Ending the edit (blur,
  // submit, or the keyboard dismissed: FormPage's actions dismiss it before they run) commits what's
  // typed, rounded and clamped, and shows the value again, as on the web. A ref keeps the draft so
  // the edit's several ending events commit it once.
  const [draft, setDraftState] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const setDraft = (next: string | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  const commit = () => {
    const text = draftRef.current;
    if (text === null) return;
    setDraft(null);
    const typed = commitNumberDraft(text, { min, max, precision, locale });
    if (typed !== null && typed !== value) onChange(typed);
  };

  const decBlocked = disabled || !canStepNumber(value, -1, { min, max });
  const incBlocked = disabled || !canStepNumber(value, 1, { min, max });
  const stepBy = (direction: 1 | -1) => {
    setDraft(null);
    setValue(stepNumber(value, direction, { step, min, max }));
  };
  // The actions a screen reader offers: only the directions that can still move.
  const actions = [...(incBlocked ? [] : [{ name: "increment" }]), ...(decBlocked ? [] : [{ name: "decrement" }])];

  return (
    // Not one accessible element: that would hide the field from VoiceOver (on iOS an accessible
    // view's children aren't reachable), and typing 250 is quicker than 249 steps.
    <View
      testID={testID ?? "native-number-input"}
      className={cn(
        "flex-row items-stretch overflow-hidden rounded-md border border-input bg-background",
        stretch ? "self-stretch" : "shrink-0 self-start",
        className
      )}
    >
      <Pressable
        testID={testID ? `${testID}-decrement` : "number-input-decrement"}
        accessibilityRole="button"
        accessibilityLabel={labels.decrement ?? (accessibilityLabel ? `Decrease ${accessibilityLabel}` : "Decrease")}
        disabled={decBlocked}
        onPress={() => stepBy(-1)}
        className={cn(
          "min-h-[44px] min-w-[44px] items-center justify-center px-3",
          decBlocked && "opacity-40"
        )}
      >
        <Text className="text-xl font-semibold text-foreground">−</Text>
      </Pressable>
      <A11yTextInput
        testID={testID ? `${testID}-field` : "number-input-field"}
        value={draft ?? value.toFixed(precision)}
        editable={!disabled && !readOnlyInput}
        keyboardType="numeric"
        accessibilityLabel={accessibilityLabel ?? "Numeric value"}
        accessibilityState={disabled ? { disabled: true } : undefined}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment" && !incBlocked) stepBy(1);
          else if (e.nativeEvent.actionName === "decrement" && !decBlocked) stepBy(-1);
        }}
        onChangeText={(t) => {
          setDraft(t);
          const typed = readNumberDraft(t, { min, max, precision, locale });
          if (typed.ready && typed.value !== null && typed.value !== value) onChange(typed.value);
        }}
        onBlur={commit}
        onEndEditing={commit}
        onSubmitEditing={commit}
        className={cn(
          "min-w-[64px] border-x border-input bg-background text-center text-base text-foreground",
          stretch && "flex-1",
          inputClassName
        )}
      />
      <Pressable
        testID={testID ? `${testID}-increment` : "number-input-increment"}
        accessibilityRole="button"
        accessibilityLabel={labels.increment ?? (accessibilityLabel ? `Increase ${accessibilityLabel}` : "Increase")}
        disabled={incBlocked}
        onPress={() => stepBy(1)}
        className={cn(
          "min-h-[44px] min-w-[44px] items-center justify-center px-3",
          incBlocked && "opacity-40"
        )}
      >
        <Text className="text-xl font-semibold text-foreground">+</Text>
      </Pressable>
    </View>
  );
}
