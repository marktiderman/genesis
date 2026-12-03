// NativeResourceView: a native list screen from a genesis-core view, in one line
// (docs/RESOURCE-VIEW.md, "Native"). It reads the same view as the web's ResourceView:
//   - `view.summary(row)` → NativeListItem (title, subtitle, a chip); `view.columns()` → the peek;
//   - `definition.groupBy` → SectionList sections (sorted on the server first), inset grouped on iOS;
//   - `view.can()` → swipe actions (InboxPage's shape: long press and accessibility actions,
//     the `swipeable` slot for the gesture), every refusal with its reason;
//   - `view.form(mode)` + `view.writable(mode)` → the form sheet, over the row fetched by id,
//     sending only the writable fields the person changed.
//   - `mode="grid"` → cards in `numColumns` columns (as the web's `mode="grid"`); `renderCard` →
//     the app's own row or card, wired by the screen (press, long press, accessibility, swipe).
// Paging is by cursor on `onEndReached`, search is debounced 300 ms, a delete is optimistic and
// comes back if the server refuses, and a refusal shows inline in plain words.
//
// List performance follows React Native's "Optimizing FlatList configuration" (SectionList is a
// VirtualizedList and a PureComponent): a memoised row component, a stable `renderItem` and
// `keyExtractor`, and `extraData` only for what rows read besides their item.

import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Alert, Platform, Pressable, SectionList, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { BaseRecord, DataRow } from "@marktiderman/genesis-core";
import { personTimeZone } from "@marktiderman/genesis-core/dates";
import { resourceKeys, useDataProvider, useViewer } from "@marktiderman/genesis-core";
import { scopeClock, useCapabilities, useListState, useOne, useOptionalViewerScope } from "@marktiderman/genesis-core/hooks";
import { useQueryClient } from "@tanstack/react-query";
import type { GalleryItem } from "@marktiderman/genesis-core/gallery";
import { rowActionPlaced } from "@marktiderman/genesis-core/row-actions";
import type { RowPicture, SavedViewStore, ViewGallery } from "@marktiderman/genesis-core/resource-view";
import { NativeAvatar } from "../../components/avatar";
import { NativeBadge } from "../../components/badge";
import { NativeImage } from "../../components/image";
import { NativeButton } from "../../components/button";
import { NativeEmptyState } from "../../components/empty-state";
import { NativeGalleryGrid } from "../../components/gallery-grid";
import { NativeInlineAlert } from "../../components/inline-alert";
import { NativeListItem } from "../../components/list-item";
import { NativeLoadingState } from "../../components/loading-state";
import { NativeRefreshControl } from "../../components/refresh-control";
import { NativeSearchBar } from "../../components/search-bar";
import { NativeSectionListHeader } from "../../components/section-list";
import { NativeSheet } from "../../components/sheet";
import { NativeSwipeRow, closeOpenSwipeRow } from "../../components/swipe-row";
import { useRowActions, type RowActionsMenuProps, type RowActionsSwipeProps } from "../../components/use-row-actions";
import { NativeText } from "../../components/text";
import { useGenesisModules } from "../../native-modules";
import { useThemeRoles } from "../../hooks/use-theme-roles";
import { InboxPage, type InboxPageSlotMap } from "../../layouts/inbox-page";
import { NativeDetailPanel } from "../NativeDetailPanel";
import {
  badgeVariant,
  DisplayTimeZonesProvider,
  useDisplayCell,
  useNativeResourceViewMessages,
  type DisplayTimeZones,
} from "./display";
import type { AnyResourceView, NativeResourceRowItem, NativeResourceSection, NativeResourceSwipeAction } from "./mapping";
import { fill } from "./messages";
import { NativeResourceFormSheet } from "./NativeResourceFormSheet";
import { NativeListControls, NativeResourceBoard, NativeResourceCalendar, nativeSwitchableTypes } from "./list-controls";
import {
  recordKey,
  useNativeResourceView,
  type NativeResourceViewOptions,
  type UseNativeResourceViewReturn,
} from "./use-native-resource-view";

type Row = Record<string, unknown>;

/** The gesture wrapper around a row, the same props as InboxPage's `swipeable` slot. */
export type NativeResourceSwipeableProps = Omit<InboxPageSlotMap["swipeable"], "actions"> & {
  actions: NativeResourceSwipeAction[];
};

/** How rows show: a list (the default) or cards in columns, as the web's `mode`. */
export type NativeResourceViewMode = "list" | "grid";

/** The view types the phone draws (ADR 0021). @stability Beta */
export type NativeResourceViewType = NativeResourceViewMode | "gallery" | "inbox" | "board" | "calendar";

/**
 * Spread onto your card's Pressable: the press (the screen's `onRowPress`, else the peek), the
 * long press (the row's actions), and the label and actions screen readers use. The same wiring
 * the built-in rows have, so a custom card never hand-rolls it.
 */
export interface NativeResourceCardPressableProps {
  testID: string;
  accessibilityRole: "button";
  accessibilityLabel: string;
  accessibilityActions: { name: string; label: string }[];
  onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => void;
  onPress: () => void;
  onLongPress: (() => void) | undefined;
}

/** What `renderCard` gets beside the row: the native counterpart of the web's ResourceCardActions. */
export interface NativeResourceCardActions {
  /** `view.summary(row)`: the title, subtitle, chips and picture the built-in row draws. */
  item: NativeResourceRowItem;
  /** The row's actions (edit, delete), each refusal with its reason; pressing one acts or explains. */
  actions: NativeResourceSwipeAction[];
  /** Opens the row, as pressing a built-in row does. */
  open: () => void;
  /** Shows the row's actions in an action sheet (what a long press does). */
  showActions: () => void;
  /** Everything above, for a Pressable: `<Pressable {...card.pressableProps}>`. */
  pressableProps: NativeResourceCardPressableProps;
  /** First and last in its section (list mode), for rounded group corners and separators. */
  first: boolean;
  last: boolean;
}

export interface NativeResourceViewProps<T extends Row = Row> extends NativeResourceViewOptions<T> {
  view: AnyResourceView<T>;
  /** The heading above the list. Default the view's title; `false` when the navigation bar shows it. */
  title?: string | false;
  subtitle?: string;
  /**
   * A row was pressed: push its detail route (`router.push(\`/brands/${row.id}\`)`), so deep links
   * and notification taps land on the same screen. Without it, a press opens a peek sheet.
   */
  onRowPress?: (row: T) => void;
  /**
   * Wraps each row that has actions in a swipe gesture. Default `NativeSwipeRow` (which swipes once
   * the app passes `GenesisModules.swipeable`) on list rows: Edit and Delete trailing, and the
   * view's actions where their `swipe` says (ADR 0028), at most three a side. Grid cards and
   * `renderCard` rows swipe only with a `swipeable` of the screen's own. `null` turns it off.
   */
  swipeable?: ComponentType<NativeResourceSwipeableProps> | null;
  /**
   * The `"inbox"` type's rows: a long-press menu of the screen's own, in place of the sheet and the
   * system menu (InboxPage's `rowMenu` slot). The swipe and the screen reader's actions stay.
   */
  rowMenu?: ComponentType<RowActionsMenuProps>;
  /** Above the list, under the search (a filter, a call to action). */
  header?: ReactNode;
  /** Replaces the empty state. */
  emptyState?: ReactNode;
  /**
   * `"grid"`: cards in `numColumns` columns, as the web's `mode="grid"`. Sections, paging, pull to
   * refresh, the empty and error states, long press, accessibility and swipe actions all stay.
   * Default `"list"`. Prefer `type`; `mode` stays as its alias.
   */
  mode?: NativeResourceViewMode;
  /**
   * The view type (ADR 0021), as the web's `<ResourceView type>`: `"list"` (default), `"grid"`, or
   * `"gallery"` (the grid as photos, from the view's `gallery` block), or `"inbox"` (InboxPage's
   * rows from the view's `inbox` block: unread in bold, a preview, a time, swipe actions), `"board"`
   * (the view's board block: columns side by side, a long press moves a card) or `"calendar"` (the
   * view's calendar block: an agenda or a month). Wins over `mode`, and fixes the type: the
   * switcher stays off unless `switcher` asks for it.
   */
  type?: NativeResourceViewType;
  /**
   * The view-type switcher above the list (ADR 0017 §11): the view's `types` the phone draws, the
   * person's choice kept in `savedViews`. Default on when the view declares `types` (two or more
   * the phone draws) and the screen fixes neither `type` nor `mode`.
   */
  switcher?: boolean;
  /** Where the person's choices (the view type) are kept: the app's saved-view store, the web's contract. */
  savedViews?: SavedViewStore;
  /** The segment the list opens on. Default the view's first. */
  defaultSegment?: string;
  /**
   * Runs one of the view's actions on a row (a swipe or the long-press menu). Default: the
   * provider's `runAction`, after the action's `confirm`.
   */
  onAction?: (name: string, row: T) => void | Promise<void>;
  /** Columns in grid mode (React Native's FlatList name). Default 2. */
  numColumns?: number;
  /**
   * With `mode="grid"`: overrides the view's `gallery` block, or adds one. With a gallery, grid mode
   * draws a photo per row in justified rows (NativeGalleryGrid, the web's layout) in place of
   * cards; a row without an image is a placeholder tile, and a press opens the row as a card's does.
   */
  gallery?: Partial<ViewGallery>;
  /**
   * Draws each row (list) or card (grid) yourself, as the web's `renderCard`. Spread
   * `card.pressableProps` on your Pressable for the press, long press and accessibility; the
   * screen still wraps it in `swipeable`. It owns the whole row: no inset group cell or separator
   * is drawn around it. `index` is the row's place in its section. Pass a stable function
   * (`useCallback`) so rows redraw only when their data does.
   */
  renderCard?: (row: T, index: number, card: NativeResourceCardActions) => ReactNode;
  /** Hide the search box. Shown by default when the view has something to search. */
  searchable?: boolean;
  /**
   * The IANA zone of whatever this screen is scoped to (a location, a league, a team), for columns
   * with `timeZone: "scope"`. Default: ViewerScope's `scopeTimeZone`, else the viewer's clock.
   * Timestamps on other columns read on the viewer's clock (ViewerScope's zone, else the device's).
   */
  scopeTimeZone?: string;
  testID?: string;
}

/** UIKit's inset grouped margin on a phone, in points (as InboxPage and SettingsPage). */
const IOS_GROUP_MARGIN = 16;
/** The group's corner radius: computed once, the OS version doesn't change while the app runs. */
const GROUP_RADIUS = Number.parseFloat(String(Platform.Version)) >= 26 ? 26 : 10;
const IOS = Platform.OS === "ios";

// Rows are keyed by the view's key fields (`recordKey`, shared with the hook), so composite keys never collide.

/**
 * A native list screen from a view:
 *
 * ```tsx
 * <NativeResourceView view={brandsView} onRowPress={(b) => router.push(`/brands/${b.id}`)} />
 * ```
 */
export function NativeResourceView<T extends Row = Row>(props: NativeResourceViewProps<T>) {
  const scope = useOptionalViewerScope();
  const viewer = scope?.timeZone;
  const scopeZone = props.scopeTimeZone ?? scope?.scopeTimeZone;
  const zones = useMemo<DisplayTimeZones>(() => {
    const own = personTimeZone({ timeZone: viewer });
    // An unknown zone is loud (core's scopeClock), never a quiet fall back to the viewer's clock.
    return { viewer: own, scope: scopeClock(scopeZone, own) };
  }, [viewer, scopeZone]);
  return (
    <DisplayTimeZonesProvider value={zones}>
      <Screen {...props} />
    </DisplayTimeZonesProvider>
  );
}

interface RowProps<T extends Row> {
  view: AnyResourceView<T>;
  row: T;
  first: boolean;
  last: boolean;
  item: UseNativeResourceViewReturn<T>["item"];
  actions: UseNativeResourceViewReturn<T>["actions"];
  handlers: Parameters<UseNativeResourceViewReturn<T>["actions"]>[1];
  onPress: (row: T) => void;
  chevron: boolean;
  Swipeable: ComponentType<NativeResourceSwipeableProps> | undefined;
  cancelLabel: string;
  surface: string;
  separator: string;
  testID: string;
}

/** A row picture's size, in points (Mail's and Contacts' list avatars). */
const PICTURE_SIZE = 40;

/**
 * NativeListItem's `leading` from `rowPicture(summary)`: the image (decorative unless it has
 * `alt`), with its initials if it fails to load; initials alone; or nothing.
 */
function RowLeading({ picture, testID }: { picture: RowPicture; testID: string }) {
  // Which src failed, not a flag: a recycled row for another record starts fresh.
  const [failed, setFailed] = useState<string | null>(null);
  if (picture.kind === "image" && failed !== picture.src) {
    return (
      <NativeImage
        testID={`${testID}-image`}
        src={picture.src}
        {...(picture.alt ? { alt: picture.alt } : {})}
        width={PICTURE_SIZE}
        height={PICTURE_SIZE}
        className="rounded-full"
        onError={() => setFailed(picture.src)}
      />
    );
  }
  const initials = picture.kind === "image" ? picture.fallback : picture.text;
  if (!initials) return null;
  return (
    // The row's label already names it; the letters would only be read twice.
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <NativeAvatar testID={`${testID}-initials`} fallback={initials} size={PICTURE_SIZE} />
    </View>
  );
}

/**
 * The press, long press, accessibility, menu and swipe of one row or card: shared by every way a
 * row draws, and built as every Genesis row builds its actions (`useRowActions`): the system
 * context menu with `GenesisModules.menu`, else the sheet; each refusal's reason read to screen
 * readers. `wrap` puts the row inside the menu and the swipe (`Swipeable`; none when undefined).
 */
function useCard<T extends Row>(
  row: T,
  { item: itemFor, actions: actionsFor, handlers, onPress, cancelLabel, testID, first, last }: Pick<RowProps<T>, "item" | "actions" | "handlers" | "onPress" | "cancelLabel" | "testID" | "first" | "last">,
  Swipeable: ComponentType<NativeResourceSwipeableProps> | undefined,
): { card: NativeResourceCardActions; wrap: (content: ReactNode) => ReactNode } {
  const item: NativeResourceRowItem = itemFor(row);
  const actions = actionsFor(row, handlers);
  const chip = item.chips[0];
  const picture = item.picture;
  const open = () => onPress(row);
  const rowTestID = `${testID}-row-${item.id}`;
  const { rowProps, wrap, openMenu } = useRowActions(actions, {
    title: item.title,
    cancelLabel,
    testID: rowTestID,
    swipe: Swipeable ? (props: RowActionsSwipeProps) => <Swipeable {...props} actions={[...props.actions] as NativeResourceSwipeAction[]} /> : null,
  });
  return {
    card: {
      item,
      actions,
      open,
      showActions: openMenu,
      first,
      last,
      pressableProps: {
        testID: rowTestID,
        accessibilityRole: "button",
        accessibilityLabel: [picture?.kind === "image" ? picture.alt : null, item.title, item.subtitle, chip?.label].filter(Boolean).join(", "),
        accessibilityActions: rowProps.accessibilityActions ?? [],
        onAccessibilityAction: rowProps.onAccessibilityAction ?? (() => undefined),
        onPress: open,
        // With the system menu, the long press is the menu's own gesture.
        onLongPress: rowProps.onLongPress,
      },
    },
    wrap,
  };
}

/** A screen's own swipe; the default is for list rows only (a card or a tile doesn't swipe). */
function ownSwipe(Swipeable: ComponentType<NativeResourceSwipeableProps> | undefined) {
  return Swipeable === DefaultSwipeable ? undefined : Swipeable;
}

/**
 * The default swipe: NativeSwipeRow with Edit, Delete and the view's actions that say where they
 * swipe; an action without `swipe` stays in the long-press menu and the screen reader's actions.
 * Without its own accessibility actions (the row has them).
 */
function DefaultSwipeable({ actions, ...props }: NativeResourceSwipeableProps) {
  return <NativeSwipeRow {...props} actions={actions.filter(rowActionPlaced)} accessibilityActions={false} />;
}

/** One row. Memoised: it redraws only when its row or what it reads changes, not per keystroke. */
const ResourceRow = memo(function ResourceRow<T extends Row>({
  row,
  first,
  last,
  item: itemFor,
  actions: actionsFor,
  handlers,
  onPress,
  chevron,
  Swipeable,
  cancelLabel,
  surface,
  separator,
  testID,
}: RowProps<T>) {
  const { card, wrap } = useCard(row, { item: itemFor, actions: actionsFor, handlers, onPress, cancelLabel, testID, first, last }, Swipeable);
  const { item, pressableProps } = card;
  const chip = item.chips[0];
  const picture = item.picture;
  const rowTestID = pressableProps.testID;
  // The cell's contents; on iOS its inset, corners and clipping are on the view around the swipe
  // (below), so a swiped row and its buttons stay inside the inset group, as iOS draws them.
  const content = (
    <View testID={`${rowTestID}-cell`} style={{ backgroundColor: surface }}>
      <Pressable {...pressableProps}>
        <NativeListItem
          testID={`${rowTestID}-item`}
          title={item.title}
          subtitle={item.subtitle}
          leading={picture ? <RowLeading picture={picture} testID={rowTestID} /> : undefined}
          className="bg-transparent"
          trailing={
            chip ? (
              <NativeBadge testID={`${rowTestID}-chip`} variant={badgeVariant(chip.tone)}>
                {chip.label}
              </NativeBadge>
            ) : undefined
          }
          showChevron={chevron}
        />
      </Pressable>
      {!last ? <View style={{ height: 0.5, marginLeft: 16, backgroundColor: separator }} /> : null}
    </View>
  );
  if (!IOS) return <>{wrap(content)}</>;
  return (
    <View
      testID={`${rowTestID}-inset`}
      style={{
        marginHorizontal: IOS_GROUP_MARGIN,
        borderTopLeftRadius: first ? GROUP_RADIUS : 0,
        borderTopRightRadius: first ? GROUP_RADIUS : 0,
        borderBottomLeftRadius: last ? GROUP_RADIUS : 0,
        borderBottomRightRadius: last ? GROUP_RADIUS : 0,
        overflow: "hidden",
      }}
    >
      {wrap(content)}
    </View>
  );
}) as <T extends Row>(props: RowProps<T>) => ReactNode;

type RenderCard<T extends Row> = NonNullable<NativeResourceViewProps<T>["renderCard"]>;

/** A row the app draws (`renderCard`), with the screen's wiring and swipe around it. */
const CustomRow = memo(function CustomRow<T extends Row>(props: RowProps<T> & { index: number; renderCard: RenderCard<T> }) {
  const { card, wrap } = useCard(props.row, props, ownSwipe(props.Swipeable));
  return <>{wrap(props.renderCard(props.row, props.index, card))}</>;
}) as <T extends Row>(props: RowProps<T> & { index: number; renderCard: RenderCard<T> }) => ReactNode;

/** The space between grid cards and around the grid, in points. */
const GRID_GAP = 12;

/** The built-in grid card: the row's picture, title, subtitle and chip on the surface. */
function GridCard<T extends Row>(props: RowProps<T>) {
  const { card, wrap } = useCard(props.row, props, ownSwipe(props.Swipeable));
  const { item, pressableProps } = card;
  const chip = item.chips[0];
  const content = (
    <Pressable
      {...pressableProps}
      style={{ backgroundColor: props.surface, borderRadius: GROUP_RADIUS, padding: 12, gap: 8, minHeight: 44, flexGrow: 1 }}
    >
      {item.picture ? <RowLeading picture={item.picture} testID={pressableProps.testID} /> : null}
      <NativeText preset="label" numberOfLines={2}>
        {item.title}
      </NativeText>
      {item.subtitle ? (
        <NativeText preset="body-sm" className="text-muted-foreground" numberOfLines={2}>
          {item.subtitle}
        </NativeText>
      ) : null}
      {chip ? (
        <View style={{ flexDirection: "row" }}>
          <NativeBadge testID={`${pressableProps.testID}-chip`} variant={badgeVariant(chip.tone)}>
            {chip.label}
          </NativeBadge>
        </View>
      ) : null}
    </Pressable>
  );
  return <>{wrap(content)}</>;
}

/**
 * A grid line: line `n` of a section holds the section's rows `n * numColumns` up to the next
 * line, counted from the section's real start, rows `maxPages` dropped included. So a line is
 * the same line whatever pages are loaded, and its key never changes while it's on screen.
 */
interface GridLine<T> {
  key: string;
  /** The first row's place in its section. */
  index: number;
  /** Empty columns before the first row: the rest of the line was dropped from the front. */
  lead: number;
  rows: T[];
  /** The section's last row's place, when this line holds it; else -1. */
  lastIndex: number;
}

type GridLineProps<T extends Row> = Omit<RowProps<T>, "row" | "first" | "last"> & {
  line: GridLine<T>;
  numColumns: number;
  renderCard: RenderCard<T> | undefined;
};

/** One line of the grid. Memoised like a row; spacers keep each card in its column. */
const GridRow = memo(function GridRow<T extends Row>({ line, numColumns, renderCard, ...shared }: GridLineProps<T>) {
  const cells: ReactNode[] = [];
  for (let i = 0; i < line.lead; i += 1) cells.push(<View key={`lead-${i}`} style={{ flex: 1 }} />);
  line.rows.forEach((row, offset) => {
    const index = line.index + offset;
    const props = { ...shared, row, first: index === 0, last: index === line.lastIndex };
    cells.push(
      <View key={recordKey(shared.view as AnyResourceView<Row>, row)} style={{ flex: 1 }}>
        {renderCard ? <CustomRow<T> {...props} index={index} renderCard={renderCard} /> : <GridCard<T> {...props} />}
      </View>,
    );
  });
  for (let i = line.lead + line.rows.length; i < numColumns; i += 1) cells.push(<View key={`spacer-${i}`} style={{ flex: 1 }} />);
  return (
    <View testID={`${shared.testID}-grid-line-${line.key}`} style={{ flexDirection: "row", gap: GRID_GAP, paddingHorizontal: 16, paddingBottom: GRID_GAP }}>
      {cells}
    </View>
  );
}) as <T extends Row>(props: GridLineProps<T>) => ReactNode;

/**
 * A section's loaded rows cut into grid lines of `numColumns`, `above` of its rows being above
 * the loaded window. A line whose rows haven't changed is the same object as last time
 * (`previous`), so its memoised GridRow skips the redraw.
 */
export function gridLines<T>(
  sectionKey: string,
  rows: T[],
  above: number,
  numColumns: number,
  previous: Map<string, GridLine<T>> = new Map(),
): GridLine<T>[] {
  const lines: GridLine<T>[] = [];
  const lastIndex = above + rows.length - 1;
  let j = 0;
  while (j < rows.length) {
    const index = above + j;
    const n = Math.floor(index / numColumns);
    const lead = index - n * numColumns;
    const take = numColumns - lead;
    const next: GridLine<T> = {
      key: `${sectionKey || "none"}-${n}`,
      index,
      lead,
      rows: rows.slice(j, j + take),
      lastIndex: index + take > lastIndex ? lastIndex : -1,
    };
    const old = previous.get(next.key);
    const same =
      old !== undefined &&
      old.index === next.index &&
      old.lastIndex === next.lastIndex &&
      old.rows.length === next.rows.length &&
      old.rows.every((row, i) => row === next.rows[i]);
    lines.push(same ? old : next);
    j += take;
  }
  return lines;
}

function Screen<T extends Row = Row>(props: NativeResourceViewProps<T>) {
  const {
    view,
    title,
    subtitle,
    onRowPress,
    swipeable: swipeableProp,
    rowMenu,
    header,
    emptyState,
    searchable,
    mode: modeProp = "list",
    type,
    numColumns: columnsProp,
    gallery: screenGallery,
    renderCard,
    scopeTimeZone: _zone,
    testID = "native-resource-view",
    switcher,
    savedViews,
    defaultSegment,
    onAction,
    ...options
  } = props;
  const Swipeable = swipeableProp === null ? undefined : (swipeableProp ?? DefaultSwipeable);
  // The list's state (ADR 0017): core's, the same the web's ResourceView holds. The segment and
  // declared filters narrow the read; the type comes from the switcher when it's on.
  const switchTypes = useMemo(() => nativeSwitchableTypes(view as AnyResourceView<Row>), [view]);
  // On by default only where the view declares its `types` and the screen fixes neither type nor mode.
  const switcherOn = (switcher ?? (type === undefined && props.mode === undefined && !!view.definition.types)) && switchTypes.length >= 2;
  const list = useListState({
    view: view as never,
    store: savedViews,
    types: switchTypes,
    defaultType: type ?? (switcherOn ? switchTypes[0] : undefined) ?? modeProp,
    rememberType: switcherOn,
    defaultSegment,
  });
  const shown = (switcherOn ? (list.type as NativeResourceViewType | undefined) : undefined) ?? type;
  // `type` is the view type's name (ADR 0021); `mode` its alias. A gallery is the grid as photos.
  // An inbox is the list drawn as InboxPage's rows (from the view's inbox block).
  const inbox = shown === "inbox";
  const board = shown === "board";
  const calendar = shown === "calendar";
  const mode: NativeResourceViewMode = shown === "gallery" ? "grid" : shown === "grid" ? "grid" : shown === undefined ? modeProp : "list";
  if (shown === "gallery" && !view.definition.gallery && !screenGallery?.image) {
    throw new Error(`NativeResourceView(${view.resource}): type="gallery" needs a gallery block: the view's gallery.image, or gallery={{ image }}`);
  }
  if (inbox && !view.definition.inbox) {
    throw new Error(`NativeResourceView(${view.resource}): type="inbox" needs the view's inbox block (which field is the title, the time, unread)`);
  }
  void _zone;
  // The board and the calendar read their own rows; the list waits for them, and for the screen.
  const state = useNativeResourceView<T>(view, { ...options, listFilters: list.filters, enabled: options.enabled !== false && !board && !calendar });
  // The view's own actions, run through the provider (or the screen's `onAction`) after their confirm.
  const provider = useDataProvider();
  const queryClient = useQueryClient();
  const viewer = useViewer();
  // The provider runs this view's actions when it has a runner and doesn't say it serves none for
  // this resource (`capabilities().actions === false`).
  const askCaps = !onAction && !!provider.runAction && !!provider.capabilities;
  const actionCaps = useCapabilities(view.resource, { enabled: askCaps });
  const runAction = useCallback(
    async (name: string, row: T) => {
      if (onAction) await onAction(name, row);
      else if (provider.runAction) {
        // At the version the row was read at, so a row changed since is a conflict.
        const field = actionCaps.data?.version?.field;
        const value = field ? (row as Record<string, unknown>)[field] : undefined;
        await provider.runAction(view.resource, {
          id: recordKey(view as AnyResourceView<Row>, row),
          action: name,
          ...(value == null ? {} : { expectedVersion: String(value) }),
        });
      }
      await queryClient.invalidateQueries({ queryKey: resourceKeys(view.resource).all });
    },
    [onAction, provider, view, queryClient, actionCaps.data],
  );
  // Not on until the provider has said (an action shown before then could run without its version).
  const actionsOn = !!onAction || (!!provider.runAction && (!askCaps || actionCaps.isSuccess) && actionCaps.data?.actions !== false);
  const cancelWord = useNativeResourceViewMessages().common.cancel;
  const confirmAction = useCallback(
    (name: string, row: T) => {
      const action = view.actions().find((a) => a.name === name);
      const run = () => void runAction(name, row).catch((error: unknown) => Alert.alert(action?.label ?? name, error instanceof Error ? error.message : String(error)));
      if (action?.confirm) Alert.alert(action.confirm, undefined, [{ text: cancelWord, style: "cancel" }, { text: action.label, style: action.destructive ? "destructive" : "default", onPress: run }]);
      else run();
    },
    [view, runAction, cancelWord],
  );
  // Opening an unread inbox row runs the view's markRead action, when it declares one and allows it.
  const markRead = view.inboxActions().markRead;
  const keyExtractor = useCallback((row: T) => recordKey(view as AnyResourceView<Row>, row), [view]);
  const messages = useNativeResourceViewMessages();
  const colors = useThemeRoles();
  const cell = useDisplayCell();

  const [peekId, setPeekId] = useState<{ row: T } | null>(null);
  const [sheet, setSheet] = useState<{ mode: "create" | "edit"; row?: T } | null>(null);

  const refused = useCallback((label: string, reason: string) => Alert.alert(label, reason), []);
  const { remove, softDelete, item: itemFor, actions: actionsFor } = state;
  const confirmDelete = useCallback(
    (row: T) => {
      const name = itemFor(row).title;
      const words = softDelete ? messages.bin : messages.delete;
      Alert.alert(fill(words.confirmTitle, { name }), words.confirmBody, [
        { text: messages.common.cancel, style: "cancel" },
        {
          text: words.action,
          style: "destructive",
          onPress: () => {
            setPeekId(null);
            remove(row);
          },
        },
      ]);
    },
    [itemFor, softDelete, messages, remove],
  );
  const edit = useCallback((row: T) => {
    setPeekId(null);
    setSheet({ mode: "edit", row });
  }, []);
  const handlers = useMemo(
    () => ({ onEdit: edit, onDelete: confirmDelete, onRefused: refused, ...(actionsOn ? { onAction: confirmAction } : {}) }),
    [edit, confirmDelete, refused, actionsOn, confirmAction],
  );

  // The screen's handler through a ref, so an inline `onRowPress` doesn't redraw every row.
  const rowPress = useRef(onRowPress);
  rowPress.current = onRowPress;
  const press = useCallback((row: T) => (rowPress.current ? rowPress.current(row) : setPeekId({ row })), []);
  const chevron = !!onRowPress;

  const shared = useMemo(
    () => ({
      view,
      item: itemFor,
      actions: actionsFor,
      handlers,
      onPress: press,
      chevron,
      Swipeable,
      cancelLabel: messages.common.cancel,
      surface: colors.surface as string,
      separator: colors.separator as string,
      testID,
    }),
    [view, itemFor, actionsFor, handlers, press, chevron, Swipeable, messages, colors.surface, colors.separator, testID],
  );
  const renderItem = useCallback(
    ({ item: row, index, section }: { item: T; index: number; section: NativeResourceSection<T> }) => {
      const props = { ...shared, row, first: index === 0, last: index === section.data.length - 1 };
      return renderCard ? <CustomRow<T> {...props} index={index} renderCard={renderCard} /> : <ResourceRow<T> {...props} />;
    },
    [shared, renderCard],
  );

  // Grid mode: each section's rows in lines of `numColumns`. SectionList has no columns of its
  // own, so a line is one item; sections, paging and refresh stay the list's.
  const numColumns = Math.max(1, Math.floor(columnsProp ?? 2));
  const grid = mode === "grid";
  // Each section's real start, so a section cut by `maxPages` keeps its lines; and last time's
  // lines, so unchanged ones stay the same objects. Only the first loaded section can be cut.
  const sectionStarts = useRef(new Map<string, number>());
  const lastLines = useRef(new Map<string, GridLine<T>>());
  const { rowOffset, hasPrevious } = state;
  // Both refs are read here and written in the layout effect below, after commit, so a render
  // React throws away never moves them.
  const gridState = useMemo(() => {
    const starts = new Map<string, number>();
    const lines = new Map<string, GridLine<T>>();
    let at = rowOffset;
    if (!grid) return { sections: [], starts, lines };
    const out = state.sections.map((section, i) => {
      const seen = sectionStarts.current.get(section.key);
      const start = i === 0 && hasPrevious && seen !== undefined ? Math.min(seen, at) : at;
      starts.set(section.key, start);
      const data = gridLines(section.key, section.data, at - start, numColumns, lastLines.current);
      for (const line of data) lines.set(line.key, line);
      at += section.data.length;
      return { key: section.key, title: section.title, data };
    });
    return { sections: out, starts, lines };
  }, [grid, state.sections, numColumns, rowOffset, hasPrevious]);
  useLayoutEffect(() => {
    if (!grid) return;
    sectionStarts.current = gridState.starts;
    lastLines.current = gridState.lines;
  }, [grid, gridState]);
  const gridSections = gridState.sections;
  const gridKey = useCallback((line: GridLine<T>) => line.key, []);
  const renderGridLine = useCallback(
    ({ item: line }: { item: GridLine<T> }) => <GridRow<T> {...shared} line={line} numColumns={numColumns} renderCard={renderCard} />,
    [shared, numColumns, renderCard],
  );

  // Rows are counted only as far as they're loaded, so the header shows the title alone.
  const renderSectionHeader = useCallback(
    ({ section }: { section: NativeResourceSection<T> }) =>
      section.title ? (
        <NativeSectionListHeader
          testID={`${testID}-section-${section.key || "none"}`}
          title={section.title}
          className="border-b-0 bg-transparent pt-4"
        />
      ) : null,
    [testID],
  );

  const create = () => {
    if (state.canCreate === true) setSheet({ mode: "create" });
    else if (typeof state.canCreate === "string") refused(fill(messages.common.create, { noun: view.noun }), state.canCreate);
  };

  // A board and a calendar read the segment and filters, not the search box.
  const showSearch = !board && !calendar && (searchable ?? !!(options.searchFields?.length || view.labelField));
  const heading = title === false ? null : (title ?? view.title);
  const hasRows = state.rows.length > 0;

  const listHeader = (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 12 }}>
      {heading || state.canCreate !== false ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            {heading ? (
              <NativeText preset="h2" accessibilityRole="header">
                {heading}
              </NativeText>
            ) : null}
            {(subtitle ?? view.definition.copy?.subtitle) ? (
              <NativeText preset="body-sm" className="text-muted-foreground mt-0.5">
                {subtitle ?? view.definition.copy?.subtitle}
              </NativeText>
            ) : null}
          </View>
          {state.canCreate !== false ? (
            <NativeButton size="sm" testID={`${testID}-create`} onPress={create}>
              {view.definition.copy?.create ?? fill(messages.common.create, { noun: view.noun })}
            </NativeButton>
          ) : null}
        </View>
      ) : null}
      {showSearch ? (
        <NativeSearchBar
          testID={`${testID}-search`}
          value={state.search}
          onChange={state.setSearch}
          placeholder={fill(messages.common.search, { nounPlural: view.nounPlural })}
        />
      ) : null}
      {state.error && hasRows ? (
        // A refetch or the next page failed: keep the rows, say so above them.
        <View testID={`${testID}-read-error`} style={{ gap: 8 }}>
          <NativeInlineAlert variant="destructive" description={state.error} />
          <NativeButton variant="outline" size="sm" onPress={() => void state.refresh()}>
            {messages.list.retry}
          </NativeButton>
        </View>
      ) : null}
      {state.refusal ? (
        <NativeInlineAlert
          testID={`${testID}-refusal`}
          variant="destructive"
          description={state.refusal}
          onDismiss={state.dismissRefusal}
        />
      ) : null}
      <NativeListControls view={view as AnyResourceView<Row>} state={list} baseFilters={state.baseFilters} types={switcherOn ? switchTypes : []} enabled={options.enabled !== false} testID={testID} />
      {header}
      {state.loadingPrevious ? (
        <NativeLoadingState fullScreen={false} size="small" label={messages.list.loadingMore} testID={`${testID}-previous`} />
      ) : null}
    </View>
  );

  const empty = state.loading ? (
    <NativeLoadingState fullScreen={false} testID={`${testID}-loading`} />
  ) : state.error ? (
    <NativeEmptyState
      testID={`${testID}-error`}
      variant="error"
      title={state.error}
      primaryAction={
        <NativeButton variant="outline" size="sm" onPress={() => void state.refresh()}>
          {messages.list.retry}
        </NativeButton>
      }
    />
  ) : (
    (emptyState ??
    (state.search ? (
      <NativeEmptyState testID={`${testID}-empty`} variant="no-results" title={messages.list.noResultsTitle} body={messages.list.noResultsBody} />
    ) : (
      <NativeEmptyState
        testID={`${testID}-empty`}
        title={view.definition.copy?.empty?.title ?? fill(messages.list.emptyTitle, { nounPlural: view.nounPlural })}
        body={view.definition.copy?.empty?.body ?? messages.list.emptyBody}
      />
    )))
  );

  // The peek and the edit sheet read the row by id: the list's select may be narrower. They read in
  // the list's scope (as the web's inbox and table do): a function source takes its scope there.
  const recordScope = useMemo(() => [...state.baseFilters, ...list.filters], [state.baseFilters, list.filters]);
  const peekRow = useOne<T & BaseRecord>(view.resource, peekId ? ((peekId.row as DataRow).id as string) : null, { scope: recordScope });
  const editRow = useOne<T & BaseRecord>(view.resource, sheet?.mode === "edit" ? ((sheet.row as DataRow).id as string) : null, { scope: recordScope });
  const peek = peekId ? ((peekRow.data as T | undefined) ?? peekId.row) : null;

  // Peek: the view's full column list, drawn like the cells (so `when` hides there too), never
  // every key of the row: sensitive values and columns the view leaves out stay out. As the web's.
  const peekFields = useMemo(
    () =>
      view.columns().map((column) => ({
        key: column.key,
        label: column.label,
        render: (_value: unknown, row: Row) => cell(column as never, row),
      })),
    [view, cell],
  );
  const { formFields } = state;
  const createFields = useMemo(() => formFields("create"), [formFields]);
  const editFields = useMemo(() => formFields("edit"), [formFields]);
  // A gallery block draws grid mode as photos: every loaded row, in order (no image: a placeholder).
  const galleryKey = JSON.stringify(screenGallery ?? null);
  const photos = useMemo(() => {
    if (!grid || !(view.definition.gallery || screenGallery?.image)) return null;
    const byId = new Map<string, T>();
    const items: GalleryItem[] = [];
    for (const section of state.sections) {
      for (const row of section.data) {
        const photo = view.galleryItem(row as never, screenGallery);
        if (!photo) continue;
        byId.set(photo.id, row);
        items.push(photo);
      }
    }
    return { items, byId };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the override by value, not identity
  }, [grid, view, galleryKey, state.sections]);
  const galleryRowHeight = screenGallery?.rowHeight ?? view.definition.gallery?.rowHeight;
  const peekActions = peek ? actionsFor(peek, handlers) : [];
  const editLoading = sheet?.mode === "edit" && editRow.data === undefined && !editRow.isError;

  return (
    <SafeAreaView testID={testID} edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: colors.groupedBackground }}>
      {board ? (
        <NativeResourceBoard
          view={view as AnyResourceView<Row>}
          filters={[...state.baseFilters, ...list.filters]}
          enabled={options.enabled !== false}
          {...(options.can ? { can: options.can as never } : {})}
          onOpen={(row) => press(row as T)}
          header={listHeader}
          testID={testID}
        />
      ) : calendar ? (
        <NativeResourceCalendar view={view as AnyResourceView<Row>} filters={[...state.baseFilters, ...list.filters]} enabled={options.enabled !== false} onOpen={(row) => press(row as T)} header={listHeader} testID={testID} />
      ) : inbox ? (
        <InboxPage
          testID={`${testID}-inbox`}
          // The screen's own `swipeable` wraps inbox rows too, and `null` turns their swipe off (the menu and accessibility actions stay).
          // The screen's own long-press menu too (InboxPage's `rowMenu`).
          slots={{
            ...(swipeableProp === null ? { swipeable: null } : swipeableProp ? { swipeable: swipeableProp as unknown as ComponentType<InboxPageSlotMap["swipeable"]> } : {}),
            ...(rowMenu ? { rowMenu } : {}),
          }}
          items={state.rows.map((row) => {
            const r = view.inboxRow(row as never);
            return {
              id: r.id,
              title: r.title,
              unread: r.unread,
              ...(r.preview ? { preview: r.preview } : {}),
              ...(r.time ? { timestamp: r.time } : {}),
              ...(r.from || r.badge ? { meta: [r.from, r.badge?.label].filter(Boolean).join(" · ") } : {}),
              onPress: () => {
                if (r.unread && markRead && actionsOn && view.canAction(markRead, row as never, viewer) === true) void runAction(markRead, row).catch(() => undefined);
                press(row);
              },
              // The view's swipe actions (edit, delete, its own), as the list's rows have them.
              // As list rows: without a swipe of the screen's own, an action that doesn't say where it swipes stays in the menu.
              swipeActions: swipeableProp ? actionsFor(row, handlers) : actionsFor(row, handlers).map((a) => (rowActionPlaced(a) ? a : { ...a, swipe: false as const })),
            };
          })}
          header={listHeader}
          loading={state.loading}
          error={Boolean(state.error)}
          refreshing={state.refreshing}
          onRefresh={() => state.refresh()}
          loadingMore={state.loadingMore}
          {...(state.hasMore ? { onEndReached: state.loadMore } : {})}
          // maxPages drops pages from the front, as in the list: reaching the top loads them back.
          {...(state.hasPrevious ? { onStartReached: state.loadPrevious } : {})}
          {...(view.definition.copy?.empty?.title ? { emptyTitle: view.definition.copy.empty.title } : {})}
          {...(view.definition.copy?.empty?.body ? { emptyBody: view.definition.copy.empty.body } : {})}
        />
      ) : photos ? (
        <NativeGalleryGrid
          testID={`${testID}-gallery`}
          items={photos.items}
          {...(galleryRowHeight !== undefined ? { rowHeight: galleryRowHeight } : {})}
          onItemPress={(photo) => {
            const row = photos.byId.get(photo.id);
            if (row) press(row);
          }}
          header={
            <>
              {listHeader}
              {photos.items.length === 0 ? empty : null}
            </>
          }
          footer={state.loadingMore ? <NativeLoadingState fullScreen={false} size="small" label={messages.list.loadingMore} testID={`${testID}-more`} /> : null}
          {...(state.hasMore ? { loadMore: state.loadMore } : {})}
        />
      ) : (
        <SectionList<T, NativeResourceSection<T>>
          testID={`${testID}-list`}
          // Grid mode hands the list lines of cards in place of rows; everything else is the same list.
          sections={grid ? (gridSections as unknown as NativeResourceSection<T>[]) : state.sections}
          keyExtractor={grid ? (gridKey as unknown as (row: T) => string) : keyExtractor}
          renderItem={grid ? (renderGridLine as unknown as typeof renderItem) : renderItem}
          renderSectionHeader={renderSectionHeader}
          // Rows read their item and actions besides `sections`; they change only with the view,
          // the bin capability or the words, never per keystroke.
          extraData={actionsFor}
          stickySectionHeadersEnabled={false}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          // A row's open swipe closes as the list starts to scroll, as on iOS.
          onScrollBeginDrag={closeOpenSwipeRow}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={empty}
          ListFooterComponent={
            state.loadingMore ? (
              <NativeLoadingState fullScreen={false} size="small" label={messages.list.loadingMore} testID={`${testID}-more`} />
            ) : null
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 32 }}
          onEndReached={state.hasMore ? state.loadMore : undefined}
          onEndReachedThreshold={0.5}
          // maxPages drops pages from the front; reaching the top loads them back, and the rows on
          // screen keep their place while they're added above (VirtualizedList's onStartReached and
          // ScrollView's maintainVisibleContentPosition, both inherited by SectionList).
          onStartReached={state.hasPrevious ? state.loadPrevious : undefined}
          onStartReachedThreshold={0.5}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          refreshControl={<NativeRefreshControl testID={`${testID}-refresh`} refreshing={state.refreshing} onRefresh={() => void state.refresh()} />}
        />
      )}

      <NativeSheet open={peek !== null} onOpenChange={(open) => (open ? undefined : setPeekId(null))} testID={`${testID}-peek`}>
        {peek ? (
          <NativeDetailPanel<Row>
            item={peek}
            title={itemFor(peek).title}
            fields={peekFields}
            footer={
              peekActions.length ? (
                <View testID={`${testID}-peek-actions`} style={{ gap: 12 }}>
                  {peekActions.map((action) => (
                    <View key={action.id} style={{ gap: 4 }}>
                      <NativeButton
                        testID={`${testID}-peek-${action.id}`}
                        variant={action.destructive ? "destructive" : "outline"}
                        // A refused action stays, dimmed, and pressing it says why.
                        className={action.reason ? "opacity-50" : undefined}
                        onPress={action.onPress}
                      >
                        {action.label}
                      </NativeButton>
                      {action.reason ? (
                        <NativeText testID={`${testID}-peek-${action.id}-reason`} preset="caption" className="text-muted-foreground">
                          {action.reason}
                        </NativeText>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null
            }
          />
        ) : null}
      </NativeSheet>

      <NativeResourceFormSheet
        open={sheet !== null}
        mode={sheet?.mode ?? "create"}
        title={fill(sheet?.mode === "edit" ? messages.common.editTitle : messages.common.create, { noun: view.noun })}
        fields={sheet?.mode === "edit" ? editFields : createFields}
        initial={sheet?.mode === "edit" ? ((editRow.data as Row | undefined) ?? (editRow.isError ? sheet.row : undefined)) : undefined}
        loading={editLoading}
        recordKey={sheet?.row ? recordKey(view as AnyResourceView<Row>, sheet.row) : "new"}
        onCancel={() => setSheet(null)}
        onSave={async (values, dirty) => {
          const result = await state.save(sheet?.mode ?? "create", values, sheet?.row, dirty);
          if (result.ok) setSheet(null);
          return result;
        }}
        testID={`${testID}-form`}
      />
    </SafeAreaView>
  );
}
