/**
 * SettingsRow — a label and a description with a control at the end: the twin of genesis-ui's
 * SettingsRow. It is a NativeListItem (the phone's row), with the control in its trailing slot.
 *
 * ToggleRow — a SettingsRow with a switch: the twin of genesis-ui's ToggleRow. The whole row
 * flips the switch and is one `switch` to a screen reader (its label, description and state), as
 * the iOS Settings app's rows are.
 *
 * ResourceSettingsPage — every setting of one thing (a form, a course) as cards with icons, and a
 * row of jump links that scroll to each: the twin of genesis-ui's ResourceSettingsPage. Its
 * sections take the same `id`, `title`, `icon`, `description` and `content`.
 *
 * @stability Beta
 */
import { Children, isValidElement, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { NativeCard } from "./card";
import { flattenChildren } from "./flatten-children";
import { NativeListItem, NativeListItemDivider } from "./list-item";
import { NativeSwitch, NativeSwitchLabel, switchRow } from "./switch";
import { cn } from "../utils";

export interface NativeSettingsRowProps {
  label: string;
  description?: string;
  /** The control at the end: a NativeSwitch, a NativeSelect trigger, a NativeBadge, a NativeButton. */
  children?: ReactNode;
  /** Makes the row a button (a row that opens a sub-page). */
  onPress?: () => void;
  /** The drill-in chevron, for a row that opens a sub-page. */
  showChevron?: boolean;
  /** How many lines the description shows. Default 2; `null` wraps it whole (a value: an id, a URL, a message). */
  descriptionLines?: number | null;
  /** The description can be selected and copied. Default false. */
  selectable?: boolean;
  /**
   * What a screen reader reads for the control's value ("10 PM – 7 AM", "Team"). Default the
   * control's text. It joins the row's name, as the iOS Settings app reads a row's detail. `""`
   * reads none, and keeps the control its own element (for a control whose handlers are inside it).
   */
  value?: string;
  disabled?: boolean;
  className?: string;
  testID?: string;
}

/** The words in a control (a value, a badge): its strings and numbers, nested children included. */
export function textOfNode(node: ReactNode): string {
  const parts: string[] = [];
  const walk = (n: ReactNode) => {
    if (typeof n === "string" || typeof n === "number") parts.push(String(n));
    else if (Array.isArray(n)) n.forEach(walk);
    else if (isValidElement<{ children?: ReactNode }>(n)) Children.forEach(n.props.children, walk);
  };
  walk(node);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** The handlers that make a control interactive (a press of any kind, a change). */
const INTERACTIVE_PROPS = ["onPress", "onLongPress", "onPressIn", "onPressOut", "onCheckedChange", "onValueChange", "onChange", "onChangeText"] as const;

/**
 * Whether a control can be pressed or changed (a button, a switch, a link): a row can't swallow
 * it. A control that keeps its handlers inside (a wrapper with none on its props) isn't seen:
 * give the row `value=""` to say it has no value to read, and the row is never grouped.
 */
export function isInteractiveNode(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some(isInteractiveNode);
  if (!isValidElement<Record<string, unknown>>(node)) return false;
  const p = node.props;
  if (INTERACTIVE_PROPS.some((k) => typeof p[k] === "function") || typeof p["href"] === "string") return true;
  let inner = false;
  Children.forEach(p["children"] as ReactNode, (c) => {
    if (!inner && isInteractiveNode(c)) inner = true;
  });
  return inner;
}

/**
 * How a settings row reads to a screen reader when its control shows a value: the title,
 * subtitle and value as one name ("Quiet hours, 10 PM – 7 AM"), and, for a row that isn't a
 * button, whether to make it one element (a read-only "Version 4.2.0").
 *
 * @internal Used by NativeSettingsRow and SettingsPage's rows.
 */
export function settingsRowSpeech(title: string, subtitle: string | undefined, trailing: ReactNode, value: string | undefined, pressable: boolean): { label: string | undefined; group: boolean } {
  const spoken = value ?? (isInteractiveNode(trailing) ? "" : textOfNode(trailing));
  if (!spoken) return { label: undefined, group: false };
  return { label: [title, subtitle, spoken].filter(Boolean).join(", "), group: !pressable };
}

export function NativeSettingsRow({ label, description, children, onPress, showChevron, descriptionLines, selectable, value, disabled, className, testID = "settings-row" }: NativeSettingsRowProps) {
  // A row whose control is a NativeSwitch is the switch (one element, as NativeToggleRow).
  const asSwitch = onPress ? null : switchRow(children);
  const speech = asSwitch ? { label: undefined, group: false } : settingsRowSpeech(label, description, children, value, !!onPress);
  const row = (
    <NativeListItem
      title={label}
      subtitle={description}
      {...(descriptionLines !== undefined ? { subtitleLines: descriptionLines } : {})}
      {...(selectable ? { subtitleSelectable: true } : {})}
      // A NativeSwitch in the row is named by its label, and hidden inside a row that is the switch.
      trailing={children ? <NativeSwitchLabel label={label} owned={!!asSwitch}>{children}</NativeSwitchLabel> : undefined}
      onPress={asSwitch?.onPress ?? onPress}
      {...(asSwitch ? { accessibilityRole: asSwitch.accessibilityRole, accessibilityState: asSwitch.accessibilityState } : {})}
      showChevron={showChevron}
      disabled={disabled || asSwitch?.disabled}
      {...(speech.label ? { accessibilityLabel: speech.label } : {})}
      className={cn(disabled && !onPress && "opacity-50", className)}
      testID={testID}
    />
  );
  // A read-only row with a value is one element ("Version, 4.2.0"), not a title and a loose text.
  return speech.group ? (
    <View accessible accessibilityLabel={speech.label}>
      {row}
    </View>
  ) : (
    row
  );
}

export interface NativeToggleRowProps {
  label: string;
  description?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  /** On the switch, as on the web. */
  testID?: string;
  rowTestID?: string;
}

export function NativeToggleRow({ label, description, checked: checkedProp, defaultChecked = false, onCheckedChange, disabled, className, testID = "toggle-row-switch", rowTestID = "toggle-row" }: NativeToggleRowProps) {
  const [checkedState, setCheckedState] = useState(defaultChecked);
  const checked = checkedProp ?? checkedState;
  const set = (next: boolean) => {
    if (disabled) return;
    if (checkedProp === undefined) setCheckedState(next);
    onCheckedChange?.(next);
  };
  return (
    <NativeListItem
      title={label}
      subtitle={description}
      onPress={() => set(!checked)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      className={className}
      testID={rowTestID}
      trailing={
        // The row is the switch for a screen reader; the control itself is hidden from it.
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <NativeSwitchLabel label={label} owned>
            <NativeSwitch testID={testID} checked={checked} onCheckedChange={set} disabled={disabled} />
          </NativeSwitchLabel>
        </View>
      }
    />
  );
}

/** One section of a NativeResourceSettingsPage (the web's `ResourceSettingsSection`). */
export interface NativeResourceSettingsSection {
  id: string;
  title: string;
  icon?: ReactNode;
  description?: string;
  /** The rows (NativeSettingsRow, NativeToggleRow). Absent: a jump link only, with `onSelect`. */
  content?: ReactNode;
  onSelect?: () => void;
}

export interface NativeResourceSettingsPageProps {
  sections: readonly NativeResourceSettingsSection[];
  /** The jump links' accessible name. Default "On this page". */
  navLabel?: string;
  className?: string;
  testID?: string;
}

export function NativeResourceSettingsPage({ sections, navLabel = "On this page", className, testID = "resource-settings-page" }: NativeResourceSettingsPageProps) {
  const scroll = useRef<{ scrollTo?: (to: { x?: number; y?: number; animated?: boolean }) => void } | null>(null);
  const offsets = useRef(new Map<string, number>());
  const [active, setActive] = useState(sections[0]?.id);

  const jump = (s: NativeResourceSettingsSection) => {
    setActive(s.id);
    if (s.content === undefined) {
      s.onSelect?.();
      return;
    }
    scroll.current?.scrollTo?.({ y: offsets.current.get(s.id) ?? 0, animated: true });
  };

  return (
    <ScrollView
      ref={scroll}
      testID={testID}
      className={cn("flex-1", className)}
      contentContainerClassName="gap-4 p-4"
      contentInsetAdjustmentBehavior="automatic"
      onScroll={(e: { nativeEvent: { contentOffset: { y: number } } }) => {
        const y = e.nativeEvent.contentOffset.y + 24;
        let current = sections[0]?.id;
        for (const s of sections) if ((offsets.current.get(s.id) ?? Infinity) <= y) current = s.id;
        if (current !== active) setActive(current);
      }}
      scrollEventThrottle={64}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={navLabel} contentContainerClassName="gap-2">
        {sections.map((s) => (
          <Pressable
            key={s.id}
            testID={`${testID}-link-${s.id}`}
            accessibilityRole="link"
            accessibilityState={{ selected: active === s.id }}
            onPress={() => jump(s)}
            className={cn("min-h-[36px] flex-row items-center gap-2 rounded-md px-3", active === s.id ? "bg-muted" : "bg-transparent")}
          >
            {s.icon ? <View accessibilityElementsHidden>{s.icon}</View> : null}
            <Text className={cn("text-sm", active === s.id ? "font-medium text-foreground" : "text-muted-foreground")}>{s.title}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {sections
        .filter((s) => s.content !== undefined)
        .map((s) => (
          <View
            key={s.id}
            onLayout={(e: { nativeEvent?: { layout?: { y?: number } } }) => offsets.current.set(s.id, e.nativeEvent?.layout?.y ?? 0)}
          >
            <NativeCard testID={`${testID}-section-${s.id}`} className="overflow-hidden">
              <View className="flex-row gap-3 border-b border-border px-4 py-3">
                {s.icon ? <View className="mt-0.5" accessibilityElementsHidden>{s.icon}</View> : null}
                <View className="min-w-0 flex-1">
                  <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
                    {s.title}
                  </Text>
                  {s.description ? <Text className="text-sm text-muted-foreground">{s.description}</Text> : null}
                </View>
              </View>
              <SectionRows>{s.content}</SectionRows>
            </NativeCard>
          </View>
        ))}
    </ScrollView>
  );
}

/** The section's rows with a line between each, as the web's divided card. */
function SectionRows({ children }: { children: ReactNode }) {
  const rows = flattenChildren(children);
  return (
    <View>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 ? <NativeListItemDivider /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}
