/**
 * InboxPage — a list of conversations or tickets: unread state, a time, a
 * preview line, swipe actions, pull to refresh, paging and an empty state.
 *
 * Generic: the rows are whatever the app has (support reports, direct
 * messages, an idea board). Data and actions come in as props; the layout
 * draws them the platform's way. On iOS it is the Settings app's inset
 * grouped style, like `SettingsPage`: the page is `groupedBackground`, the
 * rows one rounded group on `surface` with hairline separators that start at
 * the text. On Android rows are full width.
 *
 * Swipe actions: each row's `swipeActions` are always reachable without a
 * gesture library, as VoiceOver / TalkBack custom actions and on long press
 * (`NativeContextMenu`). The swipe itself is `NativeSwipeRow`, once the app
 * passes `GenesisModules.swipeable` (`ReanimatedSwipeable` from
 * react-native-gesture-handler, an optional peer), with each action's `side`.
 * The `swipeable` slot takes your own wrapper instead; it receives the actions
 * and the row.
 *
 * Variant: `"grouped"` (the default, above) or `"plain"`, Messages' and Mail's list: full-width
 * rows on the page (`background`, the theme's background by default) with no rounded group, the
 * hairlines inset to the text as before.
 *
 * Rows: an unread row shows the unread dot, with or without a count (the count
 * shows at the end of the row, as in Mail); `avatar` puts a picture of who it is
 * between the dot and the text; `leading` replaces the dot.
 *
 * Grouped on iOS, the page draws the inset cell (margin, corner radius, clipping)
 * around each row and its swipe, so a swipe's buttons stay inside the card as
 * iOS draws them; a `row` slot of your own draws the cell's contents only.
 *
 * Slots: `row`, `swipeable`, `rowMenu` (a long-press menu of your own), `header` (above the group), `footer` (below it,
 * the paging spinner by default) and `empty`. `slots` swaps a part for your
 * component (same props), `slotProps` feeds the default more props, `null`
 * drops it.
 *
 * Header: `getInboxPageStackOptions()` for `<Stack.Screen options>`.
 *
 * @stability Beta
 */
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { renderSlot, type SlotPropsFor, type Slots } from "@marktiderman/genesis-core/slots";
import { Alert, FlatList, Platform, Pressable, ScrollView, StyleSheet, View, type ColorValue } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useThemeRoles } from "../hooks/use-theme-roles";
import { NativeEmptyState } from "../components/empty-state";
import { NativeText } from "../components/text";
import { NativeButton } from "../components/button";
import { NativeBadge } from "../components/badge";
import { NativeIcon } from "../components/icon";
import { Chevron } from "../components/list-item";
import { NativeRefreshControl } from "../components/refresh-control";
import { NativeSwipeRow, closeOpenSwipeRow } from "../components/swipe-row";
import { useRowActions, type RowActionProps, type RowActionsMenuProps, type RowActionsSwipeProps } from "../components/use-row-actions";
import { NativeLoadingState } from "../components/loading-state";
import { composeHeaderOptions, type ScreenHeaderProps } from "./screen-container";
import { formatInboxTime, type InboxItem, type InboxSwipeAction } from "@marktiderman/genesis-core/conversation";

// The conversation contract is genesis-core's, shared with genesis-ui's InboxPage.
export type { InboxItem, InboxSwipeAction } from "@marktiderman/genesis-core/conversation";
export { formatInboxTime } from "@marktiderman/genesis-core/conversation";

/** The parts `slots` and `slotProps` reach, with the props each receives. */
export type InboxPageSlotMap = {
  /**
   * `actionProps`: the row's screen reader's actions and long press (`useRowActions`), for the
   * row's pressable. A row of your own spreads them, as the default row does. An `actionProps` in
   * `slotProps.row` is laid over these key by key: give `accessibilityActions` and
   * `onAccessibilityAction` together, listing the row's own actions to keep them, and an
   * `onLongPress` of your own replaces the one that opens the menu.
   *
   * A row of your own draws its whole cell: grouped on iOS, the page adds no inset (margin,
   * corners, clipping) around it, as it does around the default row, so keep your own margin and
   * corners, and clip the swipe to them with a view around it if you want iOS's inset swipe.
   */
  row: InboxItem & {
    testID: string;
    isFirst: boolean;
    isLast: boolean;
    timeLabel: string | null;
    /** The page's `mutedLabel` on a muted row, else null. */
    mutedLabel?: string | null;
    /** The page's `pinnedLabel` on a pinned row, else null. */
    pinnedLabel?: string | null;
    /** The page's `variant`: a `"plain"` row is full width on the page, with no group around it. */
    variant?: "grouped" | "plain";
    actionProps?: RowActionProps;
  };
  swipeable: { actions: InboxSwipeAction[]; testID: string; appearance?: "fill" | "round"; /** `false`: the row already has the actions for screen readers (InboxPage puts them on it). */ accessibilityActions?: boolean; children?: ReactNode };
  /**
   * A row's long-press menu of the screen's own, in place of the sheet (and the system menu): none
   * by default. With it, no sheet is mounted; the swipe and the screen reader's actions don't change.
   */
  rowMenu: RowActionsMenuProps;
  header: { testID: string };
  footer: { loadingMore: boolean; testID: string };
  empty: { title: string; body: string; actionLabel?: string; onAction?: () => void; testID: string };
};

export interface InboxPageProps extends ScreenHeaderProps {
  /** Newest first, as they should show. Empty → the empty state. */
  items: InboxItem[];
  refreshing?: boolean;
  onRefresh?: () => void | Promise<void>;
  /** Called near the end of the list, to load the next page. */
  onEndReached?: () => void;
  /**
   * Called near the top, to load back a page the list dropped from the front (a list that keeps a
   * bounded number of pages). The rows on screen keep their place while it's added above.
   */
  onStartReached?: () => void;
  /** A next page is loading: the default footer shows a spinner. */
  loadingMore?: boolean;
  /** Above the group (a filter, a call to action). Prefer `slots.header` for a component. */
  header?: ReactNode;
  /** An optional title over the group, in the Settings header style. */
  sectionTitle?: string;
  emptyTitle?: string;
  emptyBody?: string;
  /** The first page is loading: a spinner instead of the empty state. */
  loading?: boolean;
  /** The read failed: the empty slot shows `errorTitle` / `errorBody` instead (and pull to refresh retries). */
  error?: boolean;
  errorTitle?: string;
  errorBody?: string;
  /** A button in the empty state ("Send feedback"). */
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  /**
   * How a row's time reads. Default: the time today, "Yesterday", the weekday this week, else the
   * date. A formatter of your own gets the exact clock on every render; the rows are built again only
   * when a label reads differently, so a row's memo holds. Keep it stable (useCallback), as
   * `slotProps`, `menuPreview` and `slots` (a new one redraws every row).
   */
  formatTime?: (date: Date, now: Date) => string;
  /** The clock, for tests. */
  now?: () => Date;
  /** How a row's swipe draws its actions: `"fill"` (default) or iOS 26's `"round"`, as Messages has them (ADR 0028). */
  swipeAppearance?: "fill" | "round";
  /** A peek of the row above its long-press menu (Messages shows the latest messages). */
  menuPreview?: (row: InboxPageSlotMap["row"]) => ReactNode;
  /** What a screen reader says for a muted row's bell-slash. Default `"Alerts off"`. */
  mutedLabel?: string;
  /** What a screen reader says for a pinned row's pin. Default `"Pinned"`. */
  pinnedLabel?: string;
  /**
   * `"grouped"` (default): the Settings app's inset group on iOS. `"plain"`: full-width rows on
   * the page with no group, as Messages and Mail draw their lists.
   */
  variant?: "grouped" | "plain";
  /** The page behind the rows. Default: the theme's grouped background, or its background for `"plain"`. */
  background?: ColorValue;
  slots?: Slots<InboxPageSlotMap>;
  slotProps?: SlotPropsFor<InboxPageSlotMap>;
  /** testID on the root. Default `"inbox-page"`. */
  testID?: string;
}

/** `<Stack.Screen options>` for an InboxPage: a large title that collapses on scroll. */
export function getInboxPageStackOptions(props: ScreenHeaderProps & { headerTitle?: string }): Record<string, unknown> {
  return composeHeaderOptions({
    headerTitle: props.headerTitle ?? "Inbox",
    large: props.large ?? true,
    scrollEdgeBehavior: props.scrollEdgeBehavior ?? "match",
    headerLeft: props.headerLeft,
    headerRight: props.headerRight,
    headerOptions: props.headerOptions,
  });
}


/** The row's leading padding, the unread dot's column, an avatar's default size and its gap to the text. */
const ROW_PADDING = 16;
const LEADING_WIDTH = 18;
const DEFAULT_AVATAR = 40;
const AVATAR_GAP = 12;

/** UIKit's inset grouped margin on a phone, in points (as SettingsPage). */
const IOS_GROUP_MARGIN = 16;

function iosGroupRadius(): number {
  return Number.parseFloat(String(Platform.Version)) >= 26 ? 26 : 10;
}

export function InboxPage({
  items,
  refreshing,
  onRefresh,
  onEndReached,
  onStartReached,
  loadingMore = false,
  header,
  sectionTitle,
  emptyTitle,
  emptyBody,
  emptyActionLabel,
  onEmptyAction,
  loading = false,
  error = false,
  errorTitle,
  errorBody,
  formatTime = formatInboxTime,
  now = defaultNow,
  slots = NO_SLOTS,
  slotProps = NO_SLOT_PROPS,
  swipeAppearance,
  menuPreview,
  mutedLabel = "Alerts off",
  pinnedLabel = "Pinned",
  variant = "grouped",
  background,
  testID = "inbox-page",
}: InboxPageProps) {
  const colors = useThemeRoles();
  const plain = variant === "plain";
  const page = background ?? (plain ? colors.background : colors.groupedBackground);
  // Built again only when the items change, or what a row's time reads does (so "Yesterday" and the
  // times turn over at midnight on a re-render): each row's props otherwise stay equal and its memo
  // holds. The default formatter reads only minutes, so the minute stands for its labels. A formatter
  // of the app's own gets the exact clock: its labels are read every render, and only a label that
  // reads differently builds the rows again.
  const exactClock = formatTime !== formatInboxTime;
  const nowMs = now().getTime();
  const tick = exactClock ? 0 : Math.floor(nowMs / 60_000) * 60_000;
  const timeLabelOf = (item: InboxItem, clock: Date) => (item.timestamp ? formatTime(typeof item.timestamp === "string" ? new Date(item.timestamp) : item.timestamp, clock) : null);
  const ownLabels = exactClock ? items.map((item) => timeLabelOf(item, new Date(nowMs))) : null;
  const ownLabelsKey = ownLabels ? JSON.stringify(ownLabels) : "";
  const rows: InboxPageSlotMap["row"][] = useMemo(
    () => {
      const clock = new Date(tick);
      return items.map((item, index) => ({
        ...item,
        testID: item.testID ?? `${testID}-row-${item.id}`,
        isFirst: index === 0,
        isLast: index === items.length - 1,
        timeLabel: ownLabels ? (ownLabels[index] ?? null) : timeLabelOf(item, clock),
        mutedLabel: item.muted ? mutedLabel : null,
        pinnedLabel: item.pinned ? pinnedLabel : null,
        ...(plain ? { variant: "plain" as const } : {}),
      }));
    },
    // The labels by what they read (`ownLabelsKey`) and the default formatter by the minute (`tick`),
    // not the formatter or the clock themselves, so a re-render whose labels read the same keeps the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, tick, ownLabelsKey, testID, mutedLabel, pinnedLabel, plain],
  );
  const rowSlot = slots.row;
  const swipeSlot = slots.swipeable;
  const rowProps = slotProps.row;
  const swipeProps = slotProps.swipeable;
  const menuSlot = slots.rowMenu;
  const menuProps = slotProps.rowMenu;
  const renderRow = useCallback(
    ({ item: row }: { item: InboxPageSlotMap["row"] }) => (
      <InboxRow
        row={row}
        rowSlot={rowSlot}
        rowProps={rowProps}
        swipeSlot={swipeSlot}
        swipeProps={swipeProps}
        menuSlot={menuSlot}
        menuProps={menuProps}
        swipeAppearance={swipeAppearance}
        menuPreview={menuPreview}
        sheetTestID={`${testID}-menu`}
      />
    ),
    [rowSlot, rowProps, swipeSlot, swipeProps, menuSlot, menuProps, swipeAppearance, menuPreview, testID],
  );

  const headerNode = (
    <View>
      {header ?? renderSlot(EmptyPart, slots.header, { testID: `${testID}-header` }, slotProps.header)}
      {sectionTitle ? <SectionTitle title={sectionTitle} testID={`${testID}-section-title`} /> : null}
    </View>
  );

  const refreshControl = onRefresh ? <NativeRefreshControl testID={`${testID}-refresh`} refreshing={!!refreshing} onRefresh={() => void onRefresh()} /> : undefined;

  if (items.length === 0) {
    // A scroll view, not a plain view: under a large-title (or translucent) header only a
    // scroll view's automatic content inset moves the content below the header, and pull to
    // refresh needs one too.
    return (
      <SafeAreaView testID={testID} edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: page }}>
        <ScrollView
          testID={`${testID}-empty-scroll`}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, paddingTop: 8, paddingBottom: 32 }}
          refreshControl={refreshControl}
        >
        {headerNode}
        {loading ? (
          <NativeLoadingState fullScreen={false} testID={`${testID}-loading`} />
        ) : (
          renderSlot(
            DefaultEmpty,
            slots.empty,
            error
              ? {
                  title: errorTitle ?? "Couldn't load this",
                  body: errorBody ?? "Check your connection, then pull to refresh.",
                  actionLabel: onRefresh ? "Try again" : undefined,
                  onAction: onRefresh ? () => void onRefresh() : undefined,
                  testID: `${testID}-error`,
                }
              : {
                  title: emptyTitle ?? "Nothing here yet",
                  body: emptyBody ?? "When there's something new, it shows up here.",
                  actionLabel: emptyActionLabel,
                  onAction: onEmptyAction,
                  testID: `${testID}-empty`,
                },
            slotProps.empty,
          )
        )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView testID={testID} edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: page }}>
      <FlatList
        testID={`${testID}-list`}
        data={rows}
        keyExtractor={inboxRowKey}
        contentInsetAdjustmentBehavior="automatic"
        // The header can hold a text field (the idea board's "Suggest"): its button's first tap
        // must press it, not only close the keyboard.
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={headerNode}
        ListFooterComponent={renderSlot(DefaultFooter, slots.footer, { loadingMore, testID: `${testID}-footer` }, slotProps.footer)}
        contentContainerStyle={{ paddingTop: plain ? 0 : 8, paddingBottom: 32 }}
        // A row's open swipe closes as the list starts to scroll, as on iOS.
        onScrollBeginDrag={closeOpenSwipeRow}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        {...(onStartReached ? { onStartReached, onStartReachedThreshold: 0.5, maintainVisibleContentPosition: { minIndexForVisible: 0 } } : {})}
        refreshControl={refreshControl}
        renderItem={renderRow}
      />
    </SafeAreaView>
  );
}

function EmptyPart(_props: InboxPageSlotMap["header"]) {
  return null;
}

function SectionTitle({ title, testID }: { title: string; testID: string }) {
  const colors = useThemeRoles();
  const ios = Platform.OS === "ios";
  return (
    <NativeText
      testID={testID}
      accessibilityRole="header"
      className={ios ? "px-4 pb-1.5 pt-2" : "px-4 pb-2 pt-4 text-primary-text"}
      style={
        ios
          ? { marginHorizontal: IOS_GROUP_MARGIN, color: colors.secondaryLabel, fontSize: 13, lineHeight: 18, textTransform: "uppercase" }
          : { fontSize: 14, lineHeight: 20, fontWeight: "500" }
      }
    >
      {title}
    </NativeText>
  );
}

/**
 * Opens a row's actions as the system alert.
 *
 * @deprecated Nothing in Genesis uses it: every row opens its actions the same way
 * (`useRowActions`: the system context menu with `GenesisModules.menu`, else `NativeContextMenu`'s
 * sheet). Wrap the row in `NativeRowActions`, or open a `NativeContextMenu` yourself.
 */
export function showInboxActions(title: string, actions: InboxSwipeAction[], cancelLabel = "Cancel"): void {
  Alert.alert(title, undefined, [
    ...actions.map((a) => ({ text: a.label, style: a.destructive ? ("destructive" as const) : ("default" as const), onPress: a.onPress })),
    { text: cancelLabel, style: "cancel" as const },
  ]);
}

const defaultNow = () => new Date();
const NO_ACTIONS: readonly InboxSwipeAction[] = Object.freeze([]);

/**
 * One row with its actions built as everywhere else (`useRowActions`): the system menu when the
 * app has one, else the sheet (`<page testID>-menu`, as it always was), the swipe (the page's
 * `swipeable` slot, or none with `null`), and the screen reader's actions on the row. Memoised, so
 * a page re-render with the same items doesn't redraw it.
 */
const InboxRow = memo(function InboxRow({
  row,
  rowSlot,
  rowProps,
  swipeSlot,
  swipeProps,
  menuSlot,
  menuProps,
  swipeAppearance,
  menuPreview,
  sheetTestID,
}: {
  row: InboxPageSlotMap["row"];
  rowSlot: Slots<InboxPageSlotMap>["row"];
  rowProps: Partial<InboxPageSlotMap["row"]> | undefined;
  swipeSlot: Slots<InboxPageSlotMap>["swipeable"];
  swipeProps: Partial<InboxPageSlotMap["swipeable"]> | undefined;
  menuSlot: Slots<InboxPageSlotMap>["rowMenu"];
  menuProps: Partial<InboxPageSlotMap["rowMenu"]> | undefined;
  swipeAppearance: "fill" | "round" | undefined;
  menuPreview: ((row: InboxPageSlotMap["row"]) => ReactNode) | undefined;
  sheetTestID: string;
}) {
  // The page's slotProps.row wins over the item, as everywhere else, so merge it once and build the
  // swipe, the long press and the screen reader's actions from the same row.
  const merged = useMemo(() => (rowProps ? { ...row, ...rowProps } : row), [row, rowProps]);
  const actions = merged.swipeActions ?? NO_ACTIONS;
  const swipe =
    swipeSlot === null
      ? null
      : (props: RowActionsSwipeProps) => renderSlot(NativeSwipeRow, swipeSlot, { ...props, actions: [...props.actions] }, swipeProps);
  const { rowProps: actionProps, wrap } = useRowActions(actions, {
    title: merged.title,
    ...(menuPreview ? { preview: () => menuPreview(merged) } : {}),
    ...(swipeAppearance ? { appearance: swipeAppearance } : {}),
    // The screen's own menu (the slot): `null` or none keeps the sheet.
    ...(menuSlot ? { renderMenu: (props: RowActionsMenuProps) => renderSlot(menuSlot, undefined, props, menuProps) } : {}),
    swipe,
    testID: merged.testID,
    sheetTestID,
  });
  // An actionProps the page gave in slotProps.row is laid over the generated one, key by key, as
  // slotProps wins everywhere: a long press of its own keeps the row's screen-reader actions.
  const withActions = useMemo(
    () => (actions.length ? { ...merged, actionProps: rowProps?.actionProps ? { ...actionProps, ...rowProps.actionProps } : actionProps } : merged),
    [merged, rowProps, actions.length, actionProps],
  );
  const cell = wrap(renderSlot(DefaultRow, rowSlot, withActions));
  // Grouped on iOS, the inset cell is around the swipe, not inside it: the row and its buttons
  // are clipped to the card's margins and corners, as iOS draws an inset grouped cell's swipe.
  // A row slot of the app's own draws its whole cell, margin and corners included, as it always
  // has, so the page adds no inset around it.
  if (Platform.OS !== "ios" || merged.variant === "plain" || rowSlot) return <>{cell}</>;
  const radius = iosGroupRadius();
  return (
    <View
      testID={`${merged.testID}-inset`}
      style={{
        marginHorizontal: IOS_GROUP_MARGIN,
        borderTopLeftRadius: merged.isFirst ? radius : 0,
        borderTopRightRadius: merged.isFirst ? radius : 0,
        borderBottomLeftRadius: merged.isLast ? radius : 0,
        borderBottomRightRadius: merged.isLast ? radius : 0,
        overflow: "hidden",
      }}
    >
      {cell}
    </View>
  );
});
const NO_SLOTS: Slots<InboxPageSlotMap> = Object.freeze({});
const NO_SLOT_PROPS: SlotPropsFor<InboxPageSlotMap> = Object.freeze({});
const inboxRowKey = (row: InboxPageSlotMap["row"]) => row.id;

/** A row redraws only when one of its own props changes (memo), not when the page does. */
const DefaultRow = memo(function DefaultRow(row: InboxPageSlotMap["row"]) {
  const colors = useThemeRoles();
  const [pressed, setPressed] = useState(false);
  const unreadLabel = row.unreadCount && row.unreadCount > 0 ? `${row.unreadCount} unread` : row.unread ? "Unread" : null;
  const label = [unreadLabel, row.avatar ? row.avatarLabel : null, row.title, row.pinnedLabel, row.mutedLabel, row.timeLabel, row.preview, row.meta].filter(Boolean).join(", ");
  // The separator starts at the text: the row's padding, the dot's column, and the avatar when there is one.
  const [avatarWidth, setAvatarWidth] = useState(0);
  const separatorInset = ROW_PADDING + LEADING_WIDTH + (row.avatar ? (avatarWidth || DEFAULT_AVATAR) + AVATAR_GAP : 0);
  const plain = row.variant === "plain";
  return (
    <View
      testID={`${row.testID}-cell`}
      // A plain row is clear: the page shows through, and so does an open swipe's pill. A grouped
      // row's inset, corners and clipping are on the page's cell around its swipe (InboxRow).
      style={{ backgroundColor: plain ? "transparent" : colors.surface }}
    >
      <Pressable
        testID={row.testID}
        accessibilityRole={row.onPress ? "button" : undefined}
        accessibilityLabel={label}
        accessibilityState={row.selected ? { selected: true } : undefined}
        {...row.actionProps}
        onPress={row.onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: ROW_PADDING, paddingVertical: 11, minHeight: 60, backgroundColor: (pressed && row.onPress) || row.selected ? colors.fill : undefined }}
      >
        <View style={{ width: LEADING_WIDTH, alignItems: "flex-start" }}>
          {row.leading ?? <UnreadDot unread={!!row.unread || (row.unreadCount ?? 0) > 0} testID={`${row.testID}-unread`} color={row.muted ? colors.secondaryLabel : colors.tint} />}
        </View>
        {row.avatar ? (
          <View
            testID={`${row.testID}-avatar`}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={(e) => setAvatarWidth(Math.round(e.nativeEvent.layout.width))}
            style={{ marginRight: AVATAR_GAP }}
          >
            {row.avatar}
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline" }}>
            <NativeText
              numberOfLines={1}
              style={{ flex: 1, color: colors.label, fontSize: 17, lineHeight: 22, fontWeight: row.unread || (row.unreadCount ?? 0) > 0 ? "600" : "400" }}
            >
              {row.title}
            </NativeText>
            {row.pinned ? (
              <View testID={`${row.testID}-pinned`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginLeft: 6, alignSelf: "center" }}>
                <NativeIcon name="pin" size={13} color={colors.secondaryLabel} />
              </View>
            ) : null}
            {row.muted ? (
              <View testID={`${row.testID}-muted`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginLeft: 6, alignSelf: "center" }}>
                <NativeIcon name="bell-off" size={13} color={colors.secondaryLabel} />
              </View>
            ) : null}
            {row.timeLabel ? (
              <NativeText testID={`${row.testID}-time`} style={{ marginLeft: 8, color: colors.secondaryLabel, fontSize: 15, lineHeight: 20 }}>
                {row.timeLabel}
              </NativeText>
            ) : null}
          </View>
          {row.preview ? (
            <NativeText numberOfLines={2} style={{ marginTop: 2, color: colors.secondaryLabel, fontSize: 15, lineHeight: 20 }}>
              {row.preview}
            </NativeText>
          ) : null}
          {row.meta ? (
            <NativeText testID={`${row.testID}-meta`} style={{ marginTop: 4, color: colors.tertiaryLabel, fontSize: 13, lineHeight: 18 }}>
              {row.meta}
            </NativeText>
          ) : null}
        </View>
        {row.unreadCount && row.unreadCount > 0 ? (
          <View style={{ marginLeft: 8 }}>
            <NativeBadge testID={`${row.testID}-count`} variant={row.muted ? "muted" : "default"}>{String(row.unreadCount)}</NativeBadge>
          </View>
        ) : null}
        {row.trailing ? <View style={{ marginLeft: 8 }}>{row.trailing}</View> : row.onPress ? <Chevron testID={`${row.testID}-chevron`} /> : null}
      </Pressable>
      {row.isLast ? null : (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", height: StyleSheet.hairlineWidth }}>
          <View testID={`${row.testID}-separator-inset`} style={{ width: separatorInset }} />
          <View testID={`${row.testID}-separator-line`} style={{ flex: 1, backgroundColor: colors.separator }} />
        </View>
      )}
    </View>
  );
});

function UnreadDot({ unread, testID, color }: { unread: boolean; testID: string; color: unknown }) {
  if (!unread) return <View testID={testID} style={{ width: 10, height: 10 }} />;
  return <View testID={testID} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color as string }} />;
}

function DefaultFooter({ loadingMore, testID }: InboxPageSlotMap["footer"]) {
  if (!loadingMore) return null;
  return (
    <NativeLoadingState fullScreen={false} size="small" accessibilityLabel="Loading more" className="py-4" testID={testID} />
  );
}

function DefaultEmpty({ title, body, actionLabel, onAction, testID }: InboxPageSlotMap["empty"]) {
  return (
    <NativeEmptyState
      variant="first-run"
      title={title}
      body={body}
      testID={testID}
      primaryAction={
        actionLabel && onAction ? (
          <NativeButton onPress={onAction} testID={`${testID}-action`}>
            {actionLabel}
          </NativeButton>
        ) : undefined
      }
    />
  );
}
