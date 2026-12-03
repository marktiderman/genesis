/**
 * NativeSwipeRow — a row with actions behind a swipe, as Mail and Messages have them: leading
 * actions behind a swipe to the right (Read, Pin), trailing behind a swipe to the left (Archive,
 * Delete). Each action's `swipe` (`{ side, full }`, trailing by default), `icon`, `tone` and
 * `accent` come from the one row-action shape (`RowSwipeAction` in `genesis-core/row-actions`,
 * ADR 0028), so a view's actions, an inbox row's and an app's own list read the same.
 *
 * - **Full swipe:** the first `full` action on a side runs when the row is let go past
 *   `fullSwipeRatio` (0.6) of its width on that side, as Mail's Delete does (`fullSwipeSide`).
 * - **Appearance:** `"fill"` draws each action as a colored block with its icon and label;
 *   `"round"` draws iOS 26's round icon buttons (50pt, 10pt apart, smaller in a row too short for
 *   them), icon only as Messages and Mail draw them (`roundLabels` puts the label under each),
 *   and while they're open the row itself becomes a pill (systemGray5, inset 6pt), as Messages does:
 *   a row that reads `useInSwipePill()` (NativeListItem does) goes clear then, so the pill shows.
 * - **One open row:** as on iOS, opening a row's actions closes the row already open, and so does
 *   touching another swipe row (that touch only closes it); a list closes it as it starts to
 *   scroll (`closeOpenSwipeRow`, exported: NativeResourceView and InboxPage call it, and an app's
 *   own list calls it from `onScrollBeginDrag`).
 * - **Inset rows:** the swipe's whole surface (the row and its buttons) is the element it's given,
 *   so put an inset group's margin, corner radius and `overflow: "hidden"` on a view around the
 *   NativeSwipeRow, not on the row inside it: the buttons are then clipped to the cell, as iOS does.
 * - **Screen readers:** the buttons behind the row are hidden from VoiceOver (a screen reader
 *   doesn't swipe); the same actions go on the row as `accessibilityActions` instead (and so
 *   Maestro and XCUITest can run them), unless `accessibilityActions={false}` says the row
 *   already has them (InboxPage, NativeResourceView).
 * - An action with `swipe: false` stays off the swipe (the long-press menu and the screen
 *   reader still offer it).
 *
 * The gesture is the app's `GenesisModules.swipeable` (react-native-gesture-handler's
 * `ReanimatedSwipeable`, an optional peer). Without it the row draws as it is and its actions
 * stay reachable as accessibility actions; put them on long press too (`NativeRowActions`, or a
 * `NativeListItem`'s `actions`, does both). A swipe that opens taps `medium` through `useHaptics`.
 *
 * @stability Beta
 */
import { Fragment, cloneElement, createContext, createElement, isValidElement, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { I18nManager, Platform, PlatformColor, Pressable, View } from "react-native";
import { rowActionLabel, rowActionSwipe, type RowSwipeAction } from "@marktiderman/genesis-core/row-actions";
import { useHaptics } from "../hooks/use-haptics";
import { useThemeRoles } from "../hooks/use-theme-roles";
import { useGenesisModules, type GenesisReanimatedModule } from "../native-modules";
import { isNativeIconName } from "../icon-names";
import { ROW_PILL, useRowActionColors } from "../tokens/row-action-tones";
import { NativeIcon } from "./icon";
import { NativeText } from "./text";

export interface NativeSwipeRowProps {
  actions: readonly RowSwipeAction[];
  children?: ReactNode;
  /** `"fill"` (colored blocks, the default) or `"round"` (iOS 26's round icon buttons). */
  appearance?: "fill" | "round";
  /**
   * Round buttons: the label under each circle. Default `false`: the circles alone, as Messages and
   * Mail draw them, each button keeping its label as its accessibility label. An action with no
   * icon keeps its label either way, so its circle is never empty.
   */
  roundLabels?: boolean;
  /** At most this many actions on a side; the rest stay in the menu and the screen reader's actions. Default 3, as Mail. */
  maxPerSide?: number;
  /** How far across the row (a share of its width) a drag runs the side's `full` action when let go. Default 0.6, as iOS. */
  fullSwipeRatio?: number;
  /**
   * Put the actions on the child as `accessibilityActions` (merged into its own, when it's a
   * single element). Default `true`; pass `false` when the row already has them.
   */
  accessibilityActions?: boolean;
  testID?: string;
}

/** How long a drag that started counts as swiping when gesture-handler reports no end, in ms. */
export const SWIPE_PRESS_HOLD_MS = 2000;

/**
 * Tells NativeSwipeRow's row whether its press is a real one. Not while the row is open; not when a
 * drag started after the touch did (gesture-handler's start of a drag, which can come just after the
 * release); and, for a touch it didn't see start, not within `SWIPE_PRESS_HOLD_MS` of a drag that
 * reported no end. It reads the Swipeable's own callbacks and a touch's start, and never takes the
 * touch, so the swipe always gets its gesture.
 */
/** How long after its touch started the press of a touch that closed another row is swallowed. */
const SWALLOW_MS = 1000;

export function createSwipePressGuard(now: () => number = () => Date.now()) {
  let open = false;
  let dragAt: number | null = null;
  let touchAt: number | null = null;
  // This touch closed another row's open actions: it does only that, as on iOS.
  let swallowed = false;
  return {
    touchStart(closedAnother = false) {
      touchAt = now();
      swallowed = closedAnother;
    },
    dragStart() {
      dragAt = now();
    },
    opened() {
      open = true;
      dragAt = null;
    },
    closed() {
      open = false;
      dragAt = null;
    },
    /** No swipe pending: a press can run at once. */
    idle() {
      return !open && dragAt === null;
    },
    blocks() {
      // The touch that closed another row swallows its own press only: the first press checked
      // after it, and only while that touch can still be the tap it started (a later press, say
      // a screen reader's activation with no touch, runs).
      if (swallowed) {
        swallowed = false;
        if (touchAt !== null && now() - touchAt < SWALLOW_MS) return true;
      }
      if (open) return true;
      if (dragAt === null) return false;
      // This touch became a drag.
      if (touchAt !== null && dragAt >= touchAt) return true;
      // A touch it didn't see start: a drag lately, with no end reported.
      return touchAt === null && now() - dragAt < SWIPE_PRESS_HOLD_MS;
    },
  };
}

type Pressish = { onPress?: (...args: unknown[]) => void; children?: ReactNode };

/** How deep the guard looks for the row's press: a system menu or another wrapper can sit around the row. */
const PRESS_SEARCH_DEPTH = 4;

/** One frame later: gesture-handler can report a drag's start just after the release that ends it. */
const nextFrame = (run: () => void) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => run()) : setTimeout(run, 16));

/**
 * The row with its press guarded: the first element with an `onPress` (the row, or the row inside a
 * menu wrapper, up to `PRESS_SEARCH_DEPTH` levels down, or beside its siblings: a row and the
 * separator under it) gets it wrapped. A press the guard blocks
 * does nothing but `onBlocked`. With no swipe pending the press runs at once, as it always did; while
 * a drag is still reported (it can come just after the release) it runs a frame later, unless the
 * drag turned out to be this touch's.
 */
function withPressGuard(children: ReactNode, guard: ReturnType<typeof createSwipePressGuard>, onBlocked: () => void, depth = 0): ReactNode {
  if (depth > PRESS_SEARCH_DEPTH) return children;
  if (Array.isArray(children)) {
    // Siblings: the first that holds a press gets the guard; the rest stay as they are.
    let found = false;
    const guarded = children.map((sibling: ReactNode) => {
      if (found) return sibling;
      const next = withPressGuard(sibling, guard, onBlocked, depth);
      found = next !== sibling;
      return next;
    });
    if (!found) return children;
    // NativeSwipeRow's own children: back as a fragment's spread children, as JSX gave them, so
    // they need no keys (a plain array would be a list, and React warns about its missing keys).
    // Deeper down, the parent element below takes them spread the same way.
    return depth === 0 ? createElement(Fragment, null, ...(guarded as ReactNode[])) : guarded;
  }
  if (!isValidElement(children)) return children;
  const child = children as ReactElement<Pressish>;
  const onPress = child.props.onPress;
  if (typeof onPress === "function") {
    return cloneElement(child, {
      onPress: (...args: unknown[]) => {
        if (guard.blocks()) return onBlocked();
        if (guard.idle()) return onPress(...args);
        nextFrame(() => {
          if (guard.blocks()) return;
          onPress(...args);
        });
      },
    });
  }
  const inner = child.props.children;
  const guarded = withPressGuard(inner, guard, onBlocked, depth + 1);
  if (guarded === inner) return children;
  // Siblings go back as the element's own children (spread), as JSX gave them, so they need no keys.
  return Array.isArray(guarded) ? cloneElement(child, undefined, ...(guarded as ReactNode[])) : cloneElement(child, { children: guarded });
}

let warnedUnguarded = false;

/** In development, once: a swiped row whose press the guard couldn't find, so a swipe may also press it. */
function warnUnguarded(testID: string) {
  if (warnedUnguarded || typeof __DEV__ === "undefined" || !__DEV__) return;
  warnedUnguarded = true;
  // genesis-allow-console: a development-only hint about a swiped row the press guard can't reach, not an error to report
  console.warn(
    `[genesis-ui-native] NativeSwipeRow "${testID}": no onPress within ${PRESS_SEARCH_DEPTH + 1} levels of the row, so a swipe can also press it. Give the row element (NativeSwipeRow's child, or the element a menu wrapper holds) the row's onPress.`,
  );
}

/** The one row whose actions are open: iOS keeps one row open at a time. */
let openRow: { close: () => void } | null = null;

/**
 * Closes the swipe row whose actions are open, if any: a list calls it as it starts to scroll
 * (NativeResourceView and InboxPage do), as iOS closes an open row then. An app's own list of
 * NativeSwipeRows (or NativeListItems with `actions`) calls it from its `onScrollBeginDrag`.
 *
 * @stability Beta
 */
export function closeOpenSwipeRow(): void {
  const row = openRow;
  openRow = null;
  row?.close();
}

/** `me` is opening: the row open before it closes. */
function claimOpen(me: { close: () => void }) {
  if (openRow && openRow !== me) openRow.close();
  openRow = me;
}

function releaseOpen(me: { close: () => void }) {
  if (openRow === me) openRow = null;
}

const SwipePillContext = createContext(false);

/**
 * True inside a round swipe row while it's open as a pill: a row with a background of its own
 * draws clear then, so the pill's color shows (NativeListItem does).
 *
 * @internal
 */
export function useInSwipePill(): boolean {
  return useContext(SwipePillContext);
}

/** How far past a side's open actions a full swipe must go, in points. */
export const FULL_SWIPE_CLEARANCE = 40;

/**
 * The swipe's measurements, in points: what a side opens to (`openWidth`) and what the buttons
 * draw with come from here, so the two never disagree.
 */
export const SWIPE_METRICS = {
  /** A fill button's width: room for a short label. */
  fillWidth: 80,
  /** A round button's slot (its circle and label) and the circle inside it (iOS 26's 50pt). */
  roundSlot: 56,
  roundCircle: 50,
  /** The space between round buttons, and at the side's edges. */
  roundGap: 10,
  /** The open row as a pill: its inset from the row's edges and its corner radius. */
  pillInset: 6,
  pillRadius: 26,
  /** The smallest a round button's circle draws in a short row. */
  roundCircleMin: 28,
  /** What a label under a round circle takes: its gap and its line. */
  roundLabelSpace: 20,
} as const;

/**
 * A round button's circle in a row `height` points tall: iOS 26's 50pt, smaller in a row too short
 * for it (and its label, when drawn) inside the pill's inset, so it is never cut off.
 */
export function roundCircleSize(height: number, labelled: boolean): number {
  const m = SWIPE_METRICS;
  if (!height) return m.roundCircle;
  return Math.max(m.roundCircleMin, Math.min(m.roundCircle, height - 2 * m.pillInset - (labelled ? m.roundLabelSpace : 0)));
}

/** The width a side's `n` actions open to: fill buttons side by side, or round ones with their gaps. */
export function openWidth(n: number, appearance: "fill" | "round"): number {
  if (n === 0) return 0;
  return appearance === "round" ? n * SWIPE_METRICS.roundSlot + (n + 1) * SWIPE_METRICS.roundGap : n * SWIPE_METRICS.fillWidth;
}

/** At most `max` of a side's actions, in order, keeping the destructive ones (Delete stays on the swipe). */
function capSide(list: readonly RowSwipeAction[], max: number): RowSwipeAction[] {
  if (list.length <= max) return [...list];
  const destructive = list.filter((a) => a.destructive).slice(0, max);
  const others = list.filter((a) => !a.destructive).slice(0, max - destructive.length);
  return list.filter((a) => destructive.includes(a) || others.includes(a));
}

/** Whether a full swipe runs it, from its placement. */
const isFull = (a: RowSwipeAction) => {
  const place = rowActionSwipe(a);
  return place !== false && place.full === true;
};

/** The actions a swipe shows, by side (an action with `swipe: false` shows on neither), in the row's reading direction. */
export function splitSwipeActions(actions: readonly RowSwipeAction[], maxPerSide = Infinity) {
  const side = (a: RowSwipeAction) => {
    const place = rowActionSwipe(a);
    return place === false ? null : place.side;
  };
  const leading = capSide(actions.filter((a) => side(a) === "leading"), maxPerSide);
  const trailing = capSide(actions.filter((a) => side(a) === "trailing"), maxPerSide);
  return { leading, trailing, fullLeading: leading.find(isFull), fullTrailing: trailing.find(isFull) };
}

/**
 * The row's actions as React Native's `accessibilityActions` and the handler that runs them: the
 * one place they're built (`useRowActions` and NativeSwipeRow use it). A refused action's label
 * carries its reason, so a screen reader hears why before pressing it.
 */
export function rowAccessibilityActions(actions: readonly RowSwipeAction[]) {
  return {
    accessibilityActions: actions.map((a) => ({ name: a.id, label: rowActionLabel(a) })),
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => actions.find((a) => a.id === event.nativeEvent.actionName)?.onPress(),
  };
}

/** A row's accessibility actions and their handler, as React Native's props name them. */
export type RowAccessibilityProps = {
  accessibilityActions?: readonly { name: string; label?: string }[];
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
};

const warnedTaken = new Set<string>();

/** In development, once per name: a row action left off the row because the row's own action has its name. */
function warnTaken(name: string) {
  if (typeof __DEV__ === "undefined" || !__DEV__ || warnedTaken.has(name)) return;
  warnedTaken.add(name);
  // genesis-allow-console: a development-only hint about an accessibility action left off a row, not an error to report
  console.warn(
    `[genesis-ui-native] The row already has an accessibility action named "${name}", so the row action "${name}" isn't added to it: a screen reader runs the row's own. Give one of them another name (or, when they're the same action, pass accessibilityActions={false} to NativeSwipeRow).`,
  );
}

/**
 * A row's own accessibility actions with `mine` after them, each name once, and a handler that sends
 * each to its owner: the one place they're merged (NativeSwipeRow, NativeRowActions). On a name
 * both have, the row's own wins and development warns once. Undefined when `mine` adds nothing.
 */
export function mergeAccessibilityActions(own: RowAccessibilityProps, mine: RowAccessibilityProps): Required<RowAccessibilityProps> | undefined {
  const ownList = own.accessibilityActions ?? [];
  const isOwn = (name: string) => ownList.some((o) => o.name === name);
  const added = (mine.accessibilityActions ?? []).filter((a) => {
    if (!isOwn(a.name)) return true;
    warnTaken(a.name);
    return false;
  });
  if (added.length === 0) return undefined;
  return {
    accessibilityActions: [...ownList, ...added],
    onAccessibilityAction: (event) => {
      if (isOwn(event.nativeEvent.actionName)) own.onAccessibilityAction?.(event);
      else mine.onAccessibilityAction?.(event);
    },
  };
}

/** Merges the row's actions into a single child's own accessibility actions. */
function withAccessibilityActions(children: ReactNode, actions: readonly RowSwipeAction[]): ReactNode {
  if (!isValidElement(children) || actions.length === 0) return children;
  const child = children as ReactElement<RowAccessibilityProps>;
  const merged = mergeAccessibilityActions(child.props, rowAccessibilityActions(actions));
  return merged ? cloneElement(child, merged) : children;
}

/**
 * Whether a release runs a side's full-swipe action. `dx` is the row's offset as the release is
 * reported (the latest UI-thread value, so the finger's position, not the furthest it went: a drag
 * that backs out, or crosses to the other side, doesn't run it). `direction` is where the row is
 * opening, as gesture-handler 2.21 and later name it: `"right"` when the row moves right and
 * uncovers the left-hand actions (2.20 and earlier named it the other way, so the peer range starts
 * at 2.21). The offset must be on that side (a release flung across to the other side opens that
 * side and runs nothing), and further than the side's open actions (`open`, their width) by
 * `FULL_SWIPE_CLEARANCE`. The report comes a frame or so after the finger lifts, so a release right
 * at the threshold can land either side of it.
 */
export function fullSwipeSide(
  dx: number,
  width: number,
  ratio: number,
  direction?: "left" | "right",
  open: { left: number; right: number } = { left: 0, right: 0 },
): "left" | "right" | undefined {
  const side = dx > 0 ? "left" : "right";
  // Past the ratio and clear of the side's open actions, so a row springing open to its buttons
  // (wider than the ratio on a narrow phone) never counts as a full swipe.
  if (!width || Math.abs(dx) < Math.max(width * ratio, open[side] + FULL_SWIPE_CLEARANCE)) return undefined;
  if (direction && (direction === "right" ? "left" : "right") !== side) return undefined;
  return side;
}

declare const __DEV__: boolean | undefined;
const warnedFull = new Set<string>();

/** In development, once per action id: a destructive full swipe that doesn't say it confirms or can be undone. */
function warnUnconfirmedFull(actions: readonly RowSwipeAction[]) {
  if (typeof __DEV__ === "undefined" || !__DEV__) return;
  for (const a of actions) {
    if (!isFull(a) || !a.destructive || a.confirms || warnedFull.has(a.id)) continue;
    warnedFull.add(a.id);
    // genesis-allow-console: a development-only hint about an unconfirmed destructive full swipe, not an error to report
    console.warn(
      `[genesis-ui-native] NativeSwipeRow: the destructive action "${a.id}" runs on a full swipe without \`confirms\`. One gesture is easy to make by mistake: ask first (or offer undo) in its onPress and set \`confirms: true\`.`,
    );
  }
}

type GroupStyle = Record<string, unknown>;

/**
 * The buttons behind one side, seen only while the row is off its resting place toward that side, so
 * only the side being revealed shows (never the other side's, under the row) and neither shows in an
 * inset row's margins at rest. With Reanimated the row's own translation drives it on the UI thread
 * (a drag, a ref's `openLeft()`, a spring back): the left side while it's moved right, the right
 * side while it's moved left. Without it, the row's `open` state and the side it opened to do.
 */
function ActionGroup({ R, translation, side, shown, style, children }: { R?: GenesisReanimatedModule; translation?: { value: number }; side: "left" | "right"; shown: boolean; style: GroupStyle; children: ReactNode }) {
  if (R && translation) return <AnimatedActionGroup R={R} translation={translation} side={side} style={style}>{children}</AnimatedActionGroup>;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ ...style, opacity: shown ? 1 : 0 }}>
      {children}
    </View>
  );
}

/** Whether a side's buttons show with the row moved `dx` (right is positive): only the side it uncovers. */
export function swipeSideShown(side: "left" | "right", dx: number): boolean {
  "worklet";
  return side === "left" ? dx > 0 : dx < 0;
}

function AnimatedActionGroup({ R, translation, side, style, children }: { R: GenesisReanimatedModule; translation: { value: number }; side: "left" | "right"; style: GroupStyle; children: ReactNode }) {
  const shown = R.useAnimatedStyle(() => {
    "worklet";
    return { opacity: swipeSideShown(side, translation.value) ? 1 : 0 };
  });
  const AnimatedView = R.default.View;
  return (
    <AnimatedView accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[style, shown]}>
      {children}
    </AnimatedView>
  );
}

export function NativeSwipeRow({
  actions,
  children,
  appearance = "fill",
  roundLabels = false,
  fullSwipeRatio = 0.6,
  maxPerSide = 3,
  accessibilityActions = true,
  testID = "swipe-row",
}: NativeSwipeRowProps) {
  const { swipeable: Swipeable, reanimated } = useGenesisModules();
  const colors = useThemeRoles();
  const colorsOf = useRowActionColors();
  const play = useHaptics();
  const swipe = useRef<{ close?: () => void } | null>(null);
  const guard = useRef(createSwipePressGuard()).current;
  const offset = useRef<{ value: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const width = size.width;
  // This row in the one-open-row registry; leaves it when it unmounts.
  const me = useRef({ close: () => swipe.current?.close?.() }).current;
  useEffect(() => () => releaseOpen(me), [me]);
  // The row off its resting place: from a drag starting (or a ref opening it) until it is back home.
  // It makes the open row a pill (round) and, without Reanimated, shows the buttons, which stay
  // mounted (the swipe measures them) but unseen at rest, so they never show in an inset row's margins.
  const [open, setOpen] = useState(false);
  // The side the row uncovered, from gesture-handler's direction (the way the row moves); null when
  // it didn't say. Only the side shown without Reanimated (with it, the translation decides).
  const [openSide, setOpenSide] = useState<"left" | "right" | null>(null);
  const uncovered = (direction?: "left" | "right") => {
    if (direction) setOpenSide(direction === "right" ? "left" : "right");
  };
  // A touch's start, without taking it (no responder): the guard tells a press that became a drag.
  // A touch on this row while another is open closes that one, and does nothing else.
  const touchStart = {
    onTouchStart: () => {
      const other = openRow !== null && openRow !== me;
      if (other) closeOpenSwipeRow();
      guard.touchStart(other);
    },
  } as Record<string, unknown>;
  const row = accessibilityActions ? withAccessibilityActions(children, actions) : children;
  const { leading, trailing, fullLeading, fullTrailing } = splitSwipeActions(actions, maxPerSide);
  // Nothing to swipe (no actions on a side, or no gesture-handler): the row as it is, unguarded.
  if (!Swipeable || leading.length + trailing.length === 0) return <>{row}</>;
  // A tap on a swiped-open row closes it instead of pressing it.
  const content = withPressGuard(row, guard, () => swipe.current?.close?.());
  if (content === row && isValidElement(row)) warnUnguarded(testID);
  warnUnconfirmedFull([...leading, ...trailing]);

  // The action first (an alert it asks shows over the row), then the row closes behind it.
  const run = (action: RowSwipeAction) => {
    action.onPress();
    swipe.current?.close?.();
  };
  const round = appearance === "round";
  const m = SWIPE_METRICS;
  const group = (list: readonly RowSwipeAction[], side: "left" | "right") => (_progress?: unknown, translation?: { value: number }) => {
    if (translation) offset.current = translation;
    // The circle fits the row (with a label under it when one is drawn on this side).
    const circle = roundCircleSize(size.height, list.some((a) => roundLabels || !(a.icon && isNativeIconName(a.icon))));
    return (
      <ActionGroup
        {...(reanimated ? { R: reanimated } : {})}
        {...(translation ? { translation } : {})}
        side={side}
        shown={open && (openSide === null || openSide === side)}
        style={{ flexDirection: "row", alignItems: round ? "center" : "stretch", gap: round ? m.roundGap : 0, paddingHorizontal: round ? m.roundGap : 0 }}
      >
        {list.map((action) => {
          const { background, foreground } = colorsOf(action);
          const icon = action.icon && isNativeIconName(action.icon) ? <NativeIcon name={action.icon} size={round ? 20 : 22} color={foreground} /> : null;
          return (
            <Pressable
              key={action.id}
              testID={`${testID}-action-${action.id}`}
              // A round button drawn without its label is still named (the rest are as they were).
              {...(round && !roundLabels ? { accessibilityRole: "button" as const, accessibilityLabel: action.label } : {})}
              onPress={() => run(action)}
              style={{ width: round ? m.roundSlot : m.fillWidth, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: round ? "transparent" : background }}
            >
              {round ? (
                <View testID={`${testID}-action-${action.id}-circle`} style={{ width: circle, height: circle, borderRadius: circle / 2, alignItems: "center", justifyContent: "center", backgroundColor: background }}>{icon}</View>
              ) : (
                icon
              )}
              {/* Without its label a round button shows only its icon: one with no icon keeps its label. */}
              {round && !roundLabels && icon ? null : (
                <NativeText testID={`${testID}-action-${action.id}-label`} preset="label" style={{ color: round ? colors.label : foreground, fontSize: round ? 12 : 14 }} numberOfLines={1}>
                  {action.label}
                </NativeText>
              )}
            </Pressable>
          );
        })}
      </ActionGroup>
    );
  };
  // In a right-to-left language, leading is the right edge.
  const [left, right, fullLeft, fullRight] = I18nManager.isRTL ? [trailing, leading, fullTrailing, fullLeading] : [leading, trailing, fullLeading, fullTrailing];

  return (
    <View
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setSize((s) => (s.width === w && s.height === h ? s : { width: w, height: h }));
      }}
    >
      <Swipeable
        ref={swipe}
        testID={testID}
        // 1:1 with the finger, as iOS rows track it (and so a full swipe can reach 0.6 of the row).
        friction={1}
        // Past its actions a side with a full action keeps tracking the finger, so a long drag reaches
        // the full-swipe point; a side without one stops at its actions.
        overshootLeft={!!fullLeft}
        overshootRight={!!fullRight}
        overshootFriction={1}
        onSwipeableWillOpen={(direction) => {
          // Called on release: a row let go past the ratio of its width, on the side it's opening, runs that side's full action.
          const side = fullSwipeSide(offset.current?.value ?? 0, width, fullSwipeRatio, direction, { left: openWidth(left.length, appearance), right: openWidth(right.length, appearance) });
          const action = side === "left" ? fullLeft : side === "right" ? fullRight : undefined;
          if (action) {
            // A refused action explains itself instead of running: no success tap before it.
            if (!(action as { reason?: string }).reason) play("success");
            run(action);
          } else {
            play("medium");
            claimOpen(me);
            uncovered(direction);
            // A row opening onto its buttons (a drag already set this; a ref's openLeft() didn't).
            setOpen(true);
          }
        }}
        onSwipeableOpenStartDrag={(direction?: "left" | "right") => {
          guard.dragStart();
          uncovered(direction);
          // The row already open closes as this one starts to open.
          claimOpen(me);
          setOpen(true);
        }}
        onSwipeableOpen={(direction?: "left" | "right") => {
          guard.opened();
          uncovered(direction);
          claimOpen(me);
          setOpen(true);
        }}
        // Cleared once the row is home, not as it starts back: the buttons stay seen while it slides.
        onSwipeableClose={() => {
          guard.closed();
          releaseOpen(me);
          setOpen(false);
          setOpenSide(null);
        }}
        renderLeftActions={left.length ? group(left, "left") : undefined}
        renderRightActions={right.length ? group(right, "right") : undefined}
      >
        {/* A fill row is opaque while it's off its place (the cell's surface behind a row drawn
            clear), so it slides over the buttons, as iOS's cells do: only what it uncovers shows. */}
        <View testID={`${testID}-touch`} {...touchStart} style={!round && open ? { backgroundColor: colors.surface } : undefined}>
          {round ? (
            // Always the same tree, so opening never remounts the row. The pill is a layer behind the
            // row, inset 6pt; the row keeps its full width and slides, as iOS's does, so opening
            // never rewraps its text or changes its height (a margin on the row would narrow it).
            <View testID={`${testID}-pill`}>
              <View
                testID={`${testID}-pill-fill`}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: m.pillInset,
                  right: m.pillInset,
                  borderRadius: m.pillRadius,
                  backgroundColor: open ? (Platform.OS === "ios" ? PlatformColor(ROW_PILL.ios) : ROW_PILL.fallback) : "transparent",
                }}
              />
              <SwipePillContext.Provider value={open}>{content}</SwipePillContext.Provider>
            </View>
          ) : (
            content
          )}
        </View>
      </Swipeable>
    </View>
  );
}
