/**
 * Slider + Range — single-thumb and dual-thumb sliders.
 *
 * NativeSlider: pick one value within [min, max].
 * NativeRangeSlider: pick a [low, high] range.
 *
 * The drag is a native pan when the app hands Genesis react-native-gesture-handler
 * (`GenesisModules.gesture`): a horizontal drag on the slider is the slider's,
 * so neither a ScrollView nor the navigation stack's full-width swipe back takes
 * it, and a vertical one still scrolls the page, as a UISlider in a scrolling
 * list behaves. Without the module it falls back to a PanResponder that claims
 * a touch only once it moves mostly sideways, so a vertical scroll that starts
 * on the slider still scrolls the page; once claimed, a ScrollView can't take
 * the drag over (the stack's swipe back still can).
 * Both honor 44pt thumb hit areas. The slider, and each thumb of the range,
 * is one accessible element with role "adjustable", a value and increment /
 * decrement actions, so VoiceOver's swipe up / down (and TalkBack's volume
 * keys) move it by one step.
 *
 * @stability Beta
 */
import { useRef, useState, type ReactElement } from "react";
import { PanResponder, View } from "react-native";
import { useGenesisModules, type GenesisPanGesture } from "../native-modules";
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

// The PanResponder fallback claims a touch only when it moves mostly sideways, past a few points,
// as the native pan's activeOffsetX / failOffsetY do: a vertical move is left to the ScrollView.
const CLAIM_X = 4;
/** Whether a move (dx, dy points from the touch's start) is the slider's to take. */
function claimsSliderMove(dx: number, dy: number): boolean {
  return Math.abs(dx) > CLAIM_X && Math.abs(dx) > Math.abs(dy);
}

// Once claimed, the drag stays on the slider: a parent ScrollView asking to take the gesture
// over is refused, and the native scroll is blocked while the thumb moves.
const HOLD_GESTURE = {
  onPanResponderTerminationRequest: () => false,
  onShouldBlockNativeResponder: () => true,
} as const;

// A range thumb: a 44pt transparent touch target (the track's full height) centred on the visible
// 24pt knob, so the thumb is easy to catch. The knob sits at the value, never left of the track.
const THUMB_HIT = "absolute top-0 h-11 w-11 items-center justify-center";
/** The thumb's touch target, in points (THUMB_HIT's size). */
const THUMB_TARGET = 44;
const THUMB_KNOB = "h-6 w-6 rounded-full border-2 border-primary bg-background shadow";
const thumbHitLeft = (x: number) => Math.max(0, x - 12) - 10;
/** How far (points) a drag on overlapping range thumbs goes before its direction picks the thumb. */
const PICK_DISTANCE = 3;

const ADJUST_ACTIONS = [{ name: "increment" }, { name: "decrement" }];

/** One step up or down the grid, for VoiceOver's swipe up / down. */
function adjusted(actionName: string, current: number, step: number, min: number, max: number): number | null {
  const direction = actionName === "increment" ? 1 : actionName === "decrement" ? -1 : 0;
  if (direction === 0) return null;
  const next = snap(current + direction * step, step, min, max);
  // Never against the direction asked: a range thumb's bound comes from the other thumb, and a
  // value already past it would otherwise snap back the wrong way.
  return next === current || Math.sign(next - current) !== direction ? null : next;
}

function a11yValue(now: number, min: number, max: number, formatValue?: (value: number) => string) {
  return formatValue ? { now, min, max, text: formatValue(now) } : { now, min, max };
}

interface Drag {
  /** The value the drag starts from. */
  from: () => number;
  /** Move to the start value plus `delta` (in value units). */
  to: (start: number, delta: number) => void;
  /** The track's width in points, and the value span it stands for. */
  width: number;
  span: number;
}

// The native pan: it takes the touch after a few points sideways (before the stack's swipe back
// does) and hands a mostly vertical one back to the ScrollView.
const PAN_ACTIVE_X = [-4, 4];
const PAN_FAIL_Y = [-12, 12];

/** What a slider (or a range thumb) spreads on its view, and wraps the view in. */
interface DragBinding {
  panHandlers: object;
  wrap: (view: ReactElement) => ReactElement;
}

/**
 * The slider's (or thumb's) drag, made once for its whole life: a gesture-handler pan when the app
 * gives Genesis the module, a PanResponder otherwise. Both read the latest props through a ref, so
 * a re-render mid-drag (every onChange is one) never swaps the handler and loses the gesture's
 * start: the thumb follows the finger the whole way.
 */
function useDrag(drag: Drag): DragBinding {
  const { gesture } = useGenesisModules();
  const latest = useRef(drag);
  latest.current = drag;
  const start = useRef(0);
  const begin = () => {
    start.current = latest.current.from();
  };
  const move = (dx: number) => {
    const { width, span, to } = latest.current;
    if (width <= 0) return;
    to(start.current, (dx / width) * span);
  };
  const [pan] = useState<GenesisPanGesture | null>(() =>
    gesture
      ? gesture.Gesture.Pan()
          .activeOffsetX(PAN_ACTIVE_X)
          .failOffsetY(PAN_FAIL_Y)
          .shouldCancelWhenOutside(false)
          .runOnJS(true)
          .onStart(() => begin())
          .onUpdate((e) => move(e.translationX))
      : null
  );
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) => claimsSliderMove(g.dx, g.dy),
      ...HOLD_GESTURE,
      onPanResponderGrant: () => begin(),
      onPanResponderMove: (_e, g) => move(g.dx),
    })
  );
  if (gesture && pan) {
    const { GestureDetector } = gesture;
    return { panHandlers: {}, wrap: (view) => <GestureDetector gesture={pan}>{view}</GestureDetector> };
  }
  return { panHandlers: responder.panHandlers, wrap: (view) => view };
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
  const responder = useDrag({
    from: () => value,
    to: (start, delta) => {
      const next = snap(start + delta, step, min, max);
      if (next !== value) onChange(next);
    },
    width,
    span: max - min,
  });

  const ratio = width === 0 ? 0 : (value - min) / (max - min);
  const fillWidth = Math.round(ratio * width);

  return responder.wrap(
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
  // The thumbs stay one step apart, both ways: they never stack, so neither is trapped under the other.
  const gap = step > 0 && Number.isFinite(step) ? Math.min(step, max - min) : 0;
  // Each thumb's bound from the other, kept inside the range: thumbs that meet at an end (`[0, 0]`)
  // would otherwise bound the minimum below `min` (or the maximum above `max`).
  const lowMax = Math.max(min, value[1] - gap);
  const highMin = Math.min(max, value[0] + gap);
  // Which thumb a drag moves. The thumbs' 44pt targets overlap when they're close, and the one on
  // top would take every drag there, even one it can't follow (the maximum at the top of the range,
  // dragged left). So while they overlap, the drag's first move picks the thumb: left moves the
  // minimum, right the maximum. Apart, the thumb touched moves.
  const grab = useRef<{ touched: 0 | 1; owner: 0 | 1 | null; start: [number, number]; overlap: boolean }>({ touched: 0, owner: null, start: [0, 0], overlap: false });
  const thumbsOverlap = () => width > 0 && (Math.abs(value[1] - value[0]) / (max - min)) * width < THUMB_TARGET;
  const moveThumb = (delta: number) => {
    const g = grab.current;
    if (g.owner === null) {
      if (delta === 0) return;
      if (g.overlap) {
        // Pick by direction only once the drag has gone a few points, so sub-point noise in the
        // first sample can't lock the drag onto the wrong thumb.
        const points = width > 0 && max > min ? (Math.abs(delta) / (max - min)) * width : 0;
        if (points < PICK_DISTANCE) return;
        g.owner = delta < 0 ? 0 : 1;
      } else g.owner = g.touched;
    }
    if (g.owner === 0) {
      const next = Math.min(snap(g.start[0] + delta, step, min, max), lowMax);
      if (next !== value[0]) onChange([next, value[1]]);
    } else {
      const next = Math.max(snap(g.start[1] + delta, step, min, max), highMin);
      if (next !== value[1]) onChange([value[0], next]);
    }
  };
  const grabThumb = (touched: 0 | 1) => {
    grab.current = { touched, owner: null, start: [value[0], value[1]], overlap: thumbsOverlap() };
    return 0;
  };
  const lowResponder = useDrag({
    from: () => grabThumb(0),
    to: (_start, delta) => moveThumb(delta),
    width,
    span: max - min,
  });

  const highResponder = useDrag({
    from: () => grabThumb(1),
    to: (_start, delta) => moveThumb(delta),
    width,
    span: max - min,
  });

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
      {lowResponder.wrap(<View
        testID={testID ? `${testID}-thumb-low` : undefined}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={thumbLabel(0)}
        accessibilityValue={a11yValue(value[0], min, lowMax, formatValue)}
        accessibilityActions={ADJUST_ACTIONS}
        onAccessibilityAction={(e) => {
          const next = adjusted(e.nativeEvent.actionName, value[0], step, min, lowMax);
          if (next !== null) onChange([next, value[1]]);
        }}
        className={THUMB_HIT}
        style={{ left: thumbHitLeft(lowX) }}
        {...lowResponder.panHandlers}
      >
        <View className={cn(THUMB_KNOB, thumbClassName)} />
      </View>)}
      {highResponder.wrap(<View
        testID={testID ? `${testID}-thumb-high` : undefined}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={thumbLabel(1)}
        accessibilityValue={a11yValue(value[1], highMin, max, formatValue)}
        accessibilityActions={ADJUST_ACTIONS}
        onAccessibilityAction={(e) => {
          const next = adjusted(e.nativeEvent.actionName, value[1], step, highMin, max);
          if (next !== null) onChange([value[0], next]);
        }}
        className={THUMB_HIT}
        style={{ left: thumbHitLeft(highX) }}
        {...highResponder.panHandlers}
      >
        <View className={cn(THUMB_KNOB, thumbClassName)} />
      </View>)}
    </View>
  );
}
