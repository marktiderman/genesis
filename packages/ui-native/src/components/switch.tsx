/**
 * Switch — boolean toggle (iOS-style).
 *
 * To a screen reader it is a switch with its name and on / off state
 * ("Email digest, switch, off"), as a UISwitch in a Settings row is. The name
 * is `accessibilityLabel` (or `aria-label`); a row that holds the switch
 * (SettingsPage's rows, NativeSettingsRow) names it with its title through
 * `NativeSwitchLabel`, so a switch in a row never reads as "1, button".
 *
 * @stability Stable
 */
import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import { Switch, type SwitchProps, View } from "react-native";
import { cn } from "../utils";

export interface NativeSwitchProps extends SwitchProps {
  className?: string;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** What a screen reader calls it. Default the row's title, inside a settings row. */
  accessibilityLabel?: string;
  /** The same as `accessibilityLabel`, the web's spelling. */
  "aria-label"?: string;
}

// React Native's Switch takes every View accessibility prop; the package's type shim lists fewer.
const A11ySwitch = Switch as ComponentType<SwitchProps & { accessibilityLabel?: string | undefined; accessibilityRole?: string }>;

const SwitchLabel = createContext<string | undefined>(undefined);

/** Names any NativeSwitch inside it (a row's trailing control) with the row's title. */
export function NativeSwitchLabel({ label, children }: { label: string | undefined; children: ReactNode }) {
  return <SwitchLabel.Provider value={label}>{children}</SwitchLabel.Provider>;
}

function NativeSwitch({
  className,
  checked,
  onCheckedChange,
  disabled,
  accessibilityLabel,
  "aria-label": ariaLabel,
  ...props
}: NativeSwitchProps) {
  const rowLabel = useContext(SwitchLabel);
  const on = checked ?? props.value ?? false;
  return (
    <View className={cn(disabled && "opacity-50", className)}>
      <A11ySwitch
        value={checked}
        onValueChange={onCheckedChange}
        disabled={disabled}
        accessibilityRole="switch"
        {...props}
        accessibilityLabel={accessibilityLabel ?? ariaLabel ?? rowLabel}
        accessibilityState={{ checked: on, disabled: !!disabled }}
      />
    </View>
  );
}

export { NativeSwitch };
