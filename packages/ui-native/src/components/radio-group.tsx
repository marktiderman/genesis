/**
 * RadioGroup — single-selection list of radio items.
 *
 * @stability Stable
 */
import { createContext, useContext, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { cn } from "../utils";

interface RadioGroupContextValue {
  value: string;
  onValueChange: (value: string) => void;
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

function useRadioGroup() {
  const context = useContext(RadioGroupContext);
  if (!context)
    throw new Error("RadioGroup components must be used within <NativeRadioGroup>");
  return context;
}

/** The group a radio item sits in, or null outside one (NativeChoiceCard reads it). */
export function useNativeRadioGroupContext(): RadioGroupContextValue | null {
  return useContext(RadioGroupContext);
}

export interface NativeRadioGroupProps {
  className?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  children: React.ReactNode;
  testID?: string;
}

function NativeRadioGroup({
  className,
  value: controlledValue,
  defaultValue = "",
  onValueChange: controlledOnValueChange,
  children,
  ...props
}: NativeRadioGroupProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const value = controlledValue ?? uncontrolledValue;
  const onValueChange = controlledValue !== undefined
    ? (controlledOnValueChange ?? (() => {}))
    : (v: string) => { setUncontrolledValue(v); controlledOnValueChange?.(v); };

  return (
    <RadioGroupContext.Provider value={{ value, onValueChange }}>
      <View className={cn("gap-2", className)} {...props}>
        {children}
      </View>
    </RadioGroupContext.Provider>
  );
}

export interface NativeRadioGroupItemProps {
  className?: string;
  value: string;
  disabled?: boolean;
  /** The words beside the dot. The row (dot and words) is then one control, named by them. */
  label?: string;
  /** A line under the label ("3–5 days, free"), read after it. */
  description?: string;
  /** What a screen reader calls a bare dot (no `label`). */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One choice. With `label` (and an optional `description`) it draws the whole row: the dot and its
 * words are one 44pt touch target and one element to a screen reader, a radio named by the label
 * with its selected state, as an iOS list row with a checkmark is. Without one it is the bare dot.
 */
function NativeRadioGroupItem({
  className,
  value,
  disabled,
  label,
  description,
  accessibilityLabel,
  testID,
}: NativeRadioGroupItemProps) {
  const { value: selectedValue, onValueChange } = useRadioGroup();
  const isSelected = selectedValue === value;

  const dot = (
    <View
      className={cn(
        "h-5 w-5 items-center justify-center rounded-full border border-primary",
        label === undefined && disabled && "opacity-50",
        label === undefined && className
      )}
    >
      {isSelected ? (
        <View className="h-2.5 w-2.5 rounded-full bg-primary" />
      ) : null}
    </View>
  );

  if (label === undefined) {
    return (
      <Pressable
        testID={testID}
        onPress={() => onValueChange(value)}
        disabled={disabled}
        hitSlop={12}
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: isSelected, disabled: !!disabled }}
      >
        {dot}
      </Pressable>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={() => onValueChange(value)}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}, ${description}` : label}
      accessibilityState={{ checked: isSelected, disabled: !!disabled }}
      className={cn("min-h-[44px] flex-row items-center gap-3", disabled && "opacity-50", className)}
    >
      {dot}
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground">{label}</Text>
        {description ? <Text className="text-xs text-muted-foreground">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

export { NativeRadioGroup, NativeRadioGroupItem };
