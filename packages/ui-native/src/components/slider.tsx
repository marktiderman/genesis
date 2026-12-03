/**
 * Slider + Range — single-thumb and dual-thumb sliders.
 *
 * NativeSlider: pick one value within [min, max].
 * NativeRangeSlider: pick a [low, high] range.
 *
 * Built on PanResponder + measured layout — no native module dependency.
 * A drag that starts on the slider keeps it: inside a ScrollView the page
 * doesn't take the gesture over, as a UISlider in a scrolling list behaves.
 * Both honor 44pt thumb hit areas. The slider, and each thumb of the range,
 * is one accessible element with role "adjustable", a value and increment /
 * decrement actions, so VoiceOver's swipe up / down (and TalkBack's volume
 * keys) move it by one step.
 *
 * @stability Beta
 */
import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { snapToStep } from "@marktiderman/genesis-core/headless";
import { cn } from "../utils";

interface BaseProps {
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  trackClassName?: string;
  fillClassName?: string;
  thumbClassName?: string;
  /** What a screen reader calls the slider ("Volume"). */
  accessibilityLabel?: string;
  /** The value in words for a screen reader ("$40"). Default the number. */
  formatValue?: (value: number) => string;
  testID?: string;
}

export interface NativeSliderProps extends BaseProps {
  value: number;
  onChange: (value: number) => void;
}

// The grid a thumb snaps to is genesis-core's, as the web's RangeSlider and NumberInput use.
const snap = snapToStep;

// A drag that started on the slider stays on it: a parent ScrollView asking to take the gesture
// over is refused, and the native scroll is blocked while the thumb moves.
const HOLD_GESTURE = {
  onPanResponderTerminationRequest: () => false,
  onShouldBlockNativeResponder: () => true,
} as const;

// A range thumb: a 44pt transparent touch target (the track's full height) centred on the visible
// 24pt knob, so the thumb is easy to catch. The knob sits at the value, never left of the track.
const THUMB_HIT = "absolute top-0 h-11 w-11 items-center justify-center";
const THUMB_KNOB = "h-6 w-6 rounded-full border-2 border-primary bg-background shadow";
const thumbHitLeft = (x: number) => Math.max(0, x - 12) - 10;

const ADJUST_ACTIONS = [{ name: "increment" }, { name: "decrement" }];

/** One step up or down the grid, for VoiceOver's swipe up / down. */
function adjusted(actionName: string, current: number, step: number, min: number, max: number): number | null {
  const direction = actionName === "increment" ? 1 : actionName === "decrement" ? -1 : 0;
  if (direction === 0) return null;
  const next = snap(current + direction * step, step, min, max);
  return next === current ? null : next;
}

function a11yValue(now: number, min: number, max: number, formatValue?: (value: number) => string) {
  return formatValue ? { now, min, max, text: formatValue(now) } : { now, min, max };
}

function useTrackWidth() {
  const [width, setWidth] = useState(0);
  const onLayout = (e: { nativeEvent?: { layout?: { width?: number } } }) => {
    const w = e.nativeEvent?.layout?.width;
    if (typeof w === "number") setWidth(w);
  };
  return { width, onLayout };
}

export function NativeSlider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  className,
  trackClassName,
  fillClassName,
  thumbClassName,
  accessibilityLabel,
  formatValue,
  testID,
}: NativeSliderProps) {
  const { width, onLayout } = useTrackWidth();
  const startValue = useRef(value);

  // Recreate the PanResponder when any of the derivable inputs change so its
  // closures never read a stale `value` / `width` / range. PanResponder
  // returns a fresh object each call but reuses its handler implementation,
  // so this is cheap.
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        ...HOLD_GESTURE,
        onPanResponderGrant: () => {
          startValue.current = value;
        },
        onPanResponderMove: (_e, g) => {
          if (width <= 0) return;
          const delta = (g.dx / width) * (max - min);
          onChange(snap(startValue.current + delta, step, min, max));
        },
      }),
    [max, min, onChange, step, value, width]
  );

  const ratio = width === 0 ? 0 : (value - min) / (max - min);
  const fillWidth = Math.round(ratio * width);

  return (
    <View
      testID={testID ?? "native-slider"}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={a11yValue(value, min, max, formatValue)}
      accessibilityActions={ADJUST_ACTIONS}
      onAccessibilityAction={(e) => {
        const next = adjusted(e.nativeEvent.actionName, value, step, min, max);
        if (next !== null) onChange(next);
      }}
      onLayout={onLayout}
      className={cn("h-11 w-full justify-center", className)}
      {...responder.panHandlers}
    >
      <View className={cn("h-1.5 rounded-full bg-muted", trackClassName)} />
      <View
        className={cn(
          "absolute h-1.5 rounded-full bg-primary",
          fillClassName
        )}
        style={{ width: fillWidth }}
      />
      <View
        testID={testID ? `${testID}-thumb` : undefined}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={cn(
          "absolute h-6 w-6 rounded-full border-2 border-primary bg-background shadow",
          thumbClassName
        )}
        style={{ left: Math.max(0, fillWidth - 12) }}
      />
    </View>
  );
}

export interface NativeRangeSliderProps extends BaseProps {
  value: [number, number];
  onChange: (value: [number, number]) => void;
  /**
   * What a screen reader calls each thumb, after `accessibilityLabel` ("Price, minimum").
   * Default `["Minimum", "Maximum"]`.
   */
  thumbLabels?: [string, string];
}

export function NativeRangeSlider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  className,
  trackClassName,
  fillClassName,
  thumbClassName,
  accessibilityLabel,
  formatValue,
  thumbLabels = ["Minimum", "Maximum"],
  testID,
}: NativeRangeSliderProps) {
  const thumbLabel = (i: 0 | 1) => (accessibilityLabel ? `${accessibilityLabel}, ${thumbLabels[i]}` : thumbLabels[i]);
  const { width, onLayout } = useTrackWidth();
  const startLow = useRef(value[0]);
  const startHigh = useRef(value[1]);

  const lowResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        ...HOLD_GESTURE,
        onPanResponderGrant: () => {
          startLow.current = value[0];
        },
        onPanResponderMove: (_e, g) => {
          if (width <= 0) return;
          const delta = (g.dx / width) * (max - min);
          const next = snap(startLow.current + delta, step, min, value[1]);
          onChange([next, value[1]]);
        },
      }),
    [max, min, onChange, step, value, width]
  );

  const highResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        ...HOLD_GESTURE,
        onPanResponderGrant: () => {
          startHigh.current = value[1];
        },
        onPanResponderMove: (_e, g) => {
          if (width <= 0) return;
          const delta = (g.dx / width) * (max - min);
          const next = snap(startHigh.current + delta, step, value[0], max);
          onChange([value[0], next]);
        },
      }),
    [max, min, onChange, step, value, width]
  );

  const lowRatio = width === 0 ? 0 : (value[0] - min) / (max - min);
  const highRatio = width === 0 ? 0 : (value[1] - min) / (max - min);
  const lowX = Math.round(lowRatio * width);
  const highX = Math.round(highRatio * width);

  return (
    <View
      testID={testID ?? "native-range-slider"}
      onLayout={onLayout}
      className={cn("h-11 w-full justify-center", className)}
    >
      <View className={cn("h-1.5 rounded-full bg-muted", trackClassName)} />
      <View
        className={cn(
          "absolute h-1.5 rounded-full bg-primary",
          fillClassName
        )}
        style={{ left: lowX, width: highX - lowX }}
      />
      <View
        testID={testID ? `${testID}-thumb-low` : undefined}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={thumbLabel(0)}
        accessibilityValue={a11yValue(value[0], min, value[1], formatValue)}
        accessibilityActions={ADJUST_ACTIONS}
        onAccessibilityAction={(e) => {
          const next = adjusted(e.nativeEvent.actionName, value[0], step, min, value[1]);
          if (next !== null) onChange([next, value[1]]);
        }}
        className={THUMB_HIT}
        style={{ left: thumbHitLeft(lowX) }}
        {...lowResponder.panHandlers}
      >
        <View className={cn(THUMB_KNOB, thumbClassName)} />
      </View>
      <View
        testID={testID ? `${testID}-thumb-high` : undefined}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={thumbLabel(1)}
        accessibilityValue={a11yValue(value[1], value[0], max, formatValue)}
        accessibilityActions={ADJUST_ACTIONS}
        onAccessibilityAction={(e) => {
          const next = adjusted(e.nativeEvent.actionName, value[1], step, value[0], max);
          if (next !== null) onChange([value[0], next]);
        }}
        className={THUMB_HIT}
        style={{ left: thumbHitLeft(highX) }}
        {...highResponder.panHandlers}
      >
        <View className={cn(THUMB_KNOB, thumbClassName)} />
      </View>
    </View>
  );
}
