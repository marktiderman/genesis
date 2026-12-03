/**
 * Checkbox — binary on/off control with optional label.
 *
 * With `label` (and an optional `description`) it draws the whole row: the box
 * and its words are one 44pt touch target and one element to a screen reader,
 * a checkbox named by the label with its checked state ("I agree to the terms,
 * checkbox, checked"), as an iOS list row with a checkmark is. Without one it is
 * the bare box: name it with `accessibilityLabel`.
 *
 * @stability Stable
 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { cn } from "../utils";

export interface NativeCheckboxProps {
  className?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** The words beside the box. The row (box and words) is then one control, named by them. */
  label?: string;
  /** A line under the label, read after it. */
  description?: string;
  /** What a screen reader calls a bare box (no `label`). */
  accessibilityLabel?: string;
  testID?: string;
}

function NativeCheckbox({
  className,
  checked: controlledChecked,
  defaultChecked = false,
  onCheckedChange,
  disabled,
  label,
  description,
  accessibilityLabel,
  testID,
}: NativeCheckboxProps) {
  const [uncontrolledChecked, setUncontrolledChecked] =
    useState(defaultChecked);
  const isChecked = controlledChecked ?? uncontrolledChecked;

  function handlePress() {
    const next = !isChecked;
    if (controlledChecked === undefined) {
      setUncontrolledChecked(next);
    }
    onCheckedChange?.(next);
  }

  const box = (
    <View
      className={cn(
        "h-5 w-5 items-center justify-center rounded border border-border",
        isChecked && "border-primary bg-primary",
        label === undefined && disabled && "opacity-50",
        label === undefined && className
      )}
    >
      {isChecked ? (
        <View className="h-2.5 w-2.5 rounded-sm bg-primary-foreground" />
      ) : null}
    </View>
  );

  if (label === undefined) {
    return (
      <Pressable
        testID={testID}
        onPress={handlePress}
        disabled={disabled}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: isChecked, disabled: !!disabled }}
      >
        {box}
      </Pressable>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={description ? `${label}, ${description}` : label}
      accessibilityState={{ checked: isChecked, disabled: !!disabled }}
      className={cn("min-h-[44px] flex-row items-center gap-3", disabled && "opacity-50", className)}
    >
      {box}
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground">{label}</Text>
        {description ? <Text className="text-xs text-muted-foreground">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

export { NativeCheckbox };
