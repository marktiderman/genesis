/**
 * Switch — boolean toggle (iOS-style).
 *
 * To a screen reader it is a switch with its name and on / off state
 * ("Email digest, switch, off"), as a UISwitch in a Settings row is. The name
 * is `accessibilityLabel` (or `aria-label`); a row that holds the switch
 * (SettingsPage's rows, NativeSettingsRow) names it with its title through
 * `NativeSwitchLabel`, so a switch in a row never reads as "1, button". A row
 * that is itself the switch (NativeToggleRow) passes `owned`: the switch inside
 * is hidden from a screen reader, so the row is the one element VoiceOver stops on.
 *
 * @stability Stable
 */
import { createContext, isValidElement, useContext, type ComponentType, type ReactNode } from "react";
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
const A11ySwitch = Switch as ComponentType<
  SwitchProps & {
    accessible?: boolean;
    accessibilityLabel?: string | undefined;
    accessibilityRole?: string;
    accessibilityElementsHidden?: boolean;
    importantForAccessibility?: "auto" | "yes" | "no" | "no-hide-descendants";
  }
>;

const SwitchLabel = createContext<{ label: string | undefined; owned: boolean }>({ label: undefined, owned: false });

export interface NativeSwitchLabelProps {
  /** The name a NativeSwitch inside takes when it has none of its own: the row's title. */
  label: string | undefined;
  /**
   * The row around the switch is itself the switch for a screen reader (its role, name and state,
   * as NativeToggleRow): the switch inside is hidden, so VoiceOver stops once per row. The row must
   * flip it: an owned switch is only drawn, takes no taps and calls no handler of its own.
   */
  owned?: boolean;
  children: ReactNode;
}

/** Names any NativeSwitch inside it (a row's trailing control) with the row's title, or hides it in a row that is the switch. */
export function NativeSwitchLabel({ label, owned = false, children }: NativeSwitchLabelProps) {
  return <SwitchLabel.Provider value={{ label, owned }}>{children}</SwitchLabel.Provider>;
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
  const row = useContext(SwitchLabel);
  const on = checked ?? props.value ?? false;
  // Hidden on the native switch itself (not only a wrapper, which the renderer may flatten away).
  const hidden = row.owned ? ({ accessible: false, accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const) : null;
  return (
    // A switch its row owns is only drawn: the row takes every tap (pointerEvents) and flips it, so
    // a tap on the switch never flips it twice (once on the switch, once on the row).
    <View className={cn(disabled && "opacity-50", className)} pointerEvents={row.owned ? "none" : undefined} {...(hidden ?? {})}>
      <A11ySwitch
        disabled={disabled}
        accessibilityRole="switch"
        {...props}
        // After the spread, and the same as switchRow's: `checked` (else `value`) is the state, and
        // `onCheckedChange` (else `onValueChange`) hears the change, so the drawn switch and its row agree.
        value={checked ?? props.value}
        onValueChange={row.owned ? undefined : onCheckedChange ?? props.onValueChange}
        accessibilityLabel={accessibilityLabel ?? ariaLabel ?? row.label}
        accessibilityState={{ checked: on, disabled: !!disabled }}
        {...(hidden ?? {})}
      />
    </View>
  );
}

export { NativeSwitch };

/**
 * When a row's trailing control is a NativeSwitch, what makes the row itself the switch, as
 * NativeToggleRow: a tap on the row flips it, and a screen reader gets one element (role switch,
 * the row's name, on / off). `null` for any other control, and for an uncontrolled switch (no
 * `checked` or `value`), whose state the row can't know.
 *
 * @internal Used by SettingsPage's rows and NativeSettingsRow.
 */
export function switchRow(trailing: ReactNode): {
  onPress: () => void;
  accessibilityRole: "switch";
  accessibilityState: { checked: boolean; disabled: boolean };
  disabled: boolean;
} | null {
  if (!isValidElement<NativeSwitchProps>(trailing) || trailing.type !== NativeSwitch) return null;
  const { checked, value, disabled, onCheckedChange, onValueChange } = trailing.props;
  // An uncontrolled switch toggles itself: the row can't know its state, so it stays a row with a
  // switch in it (named by NativeSwitchLabel), not the switch.
  if (checked === undefined && value === undefined) return null;
  const on = checked ?? value ?? false;
  return {
    onPress: () => {
      if (disabled) return;
      (onCheckedChange ?? onValueChange)?.(!on);
    },
    accessibilityRole: "switch",
    accessibilityState: { checked: on, disabled: !!disabled },
    disabled: !!disabled,
  };
}
