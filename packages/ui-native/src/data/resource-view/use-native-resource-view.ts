// useNativeResourceView: the headless NativeResourceView. Cursor paging through
// useInfiniteResource (onEndReached), search debounced 300 ms, writes through useResource (so they
// share its cache patching, rollback and refusal handling), and the view's rows, sections, swipe
// actions and form fields resolved once.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { encodeRecordKey, useDataProvider, type BaseRecord, type DataRow, type FilterParam } from "@marktiderman/genesis-core";
import { useCapabilities, useInfiniteResource, useResource, useViewer } from "@marktiderman/genesis-core/hooks";
import {
  createActionRunner,
  type ActionEvent,
  type ActionResult,
  type ActionRunner,
  type AnyActionDefinition,
  type ResolvedAvailability,
} from "@marktiderman/genesis-core/actions";
import { filterParams as toFilters, type Allowed } from "@marktiderman/genesis-core/resource-view";
import { useNativeResourceViewMessages } from "./display";
import {
  formFieldsFor,
  refusalFields,
  refusalMessage,
  rowItem,
  sectionsFor,
  validateValues,
  writableValues,
  type AnyResourceView,
  type NativeFormField,
  type NativeResourceRowItem,
  type NativeResourceScreenCan,
  type NativeResourceSection,
  type NativeResourceSwipeAction,
} from "./mapping";
import { fill } from "./messages";
import { entryOf, nativeConfirm, nativeResourceActions, rowActionsFromEntries, type NativeActionEntry } from "./actions";

type Row = Record<string, unknown>;

/** A row's key from the view's key fields (its id when they can't encode it): the list keys rows by it. */
export const recordKey = (view: AnyResourceView<Row>, row: Row) => {
  try {
    return String(encodeRecordKey(view.contract, row as DataRow));
  } catch {
    return String((row as DataRow).id);
  }
};
type Filter = Readonly<Record<string, string | number | boolean | null | readonly (string | number)[]>>;

/** How long typing waits before the search goes to the server. */
export const SEARCH_DEBOUNCE_MS = 300;

export interface NativeResourceViewOptions<T extends Row = Row> {
  /** A tab the view defines: its server filter. */
  preset?: string;
  /**
   * Filters sent to the server (`{ client_id: id }`); `null` means "is empty" and a list means
   * "any of" (`{ status: ["open", "blocked"] }`, sent as `in`; a create never takes a list). A create
   * also saves every non-null value here (a tab's filter too), even for read-only fields such as
   * a required link: they come from the screen, never from an input. An edit never sends them.
   */
  filter?: Filter;
  /** Rows per page. Default 25. */
  perPage?: number;
  /**
   * Pages kept loaded when the provider pages by cursor (and serves `prevCursor`): scrolling far
   * drops pages from the front, and scrolling back to the top loads them again (`loadPrevious` on
   * the list's `onStartReached`, with `maintainVisibleContentPosition` so the rows on screen stay
   * put). Offset paging never drops pages. Default 10.
   */
  maxPages?: number;
  /** Fields the search box searches. Default: the view's `labelField`. */
  searchFields?: string[];
  /** The screen's own rule. It only narrows the view's guards. */
  can?: NativeResourceScreenCan<T>;
  /** Refetch loaded pages when the provider reports a change. */
  live?: boolean;
  /** The list state's filters (core `useListState`: a segment and the declared filters), on top of the screen's. */
  listFilters?: readonly FilterParam[];
  /** False while another type (a board, a calendar) draws the rows: the list reads nothing. Default true. */
  enabled?: boolean;
  /**
   * The app's own actions (ADR 0030, `defineAction`), merged over the view's defaults (create,
   * update, delete) and its own actions (`withActions`): one with a default's or a view action's id
   * replaces it in its place, a new id is added. Every one runs through core's runner: its
   * `available` hides it or refuses it with the reason (read to screen readers), its `confirm` asks
   * with the system alert (`nativeConfirm`), and it runs once at a time. A `one` action shows on
   * each row (the swipe, the long-press menu and the screen reader's actions), a `none` action in
   * the header. A `many` action waits on a selection bar the phone doesn't draw yet. Pass a stable
   * list (defined once, or `useMemo`): a new one rebuilds every row's actions.
   */
  actions?: readonly AnyActionDefinition[];
  /**
   * Runs one of the view's actions on a row (a swipe or the long-press menu), after its `confirm`.
   * Default: the provider's `runAction`. Prefer an action of your own with the same id (`actions`).
   */
  onAction?: ((name: string, row: T) => void | Promise<void>) | undefined;
  /** Each action's start, success and error, for the app's analytics (ADR 0030, point 3). */
  onActionEvent?: ((event: ActionEvent) => void) | undefined;
}

export type SaveResult = { ok: true } | { ok: false; message?: string; fields: Record<string, string> };

export interface UseNativeResourceViewReturn<T extends Row = Row> {
  rows: T[];
  /** Rows in `groupBy` sections (one untitled section when the view doesn't group). */
  sections: NativeResourceSection<T>[];
  /** Rows matching the filters and search, when the provider counts them. */
  total: number | undefined;
  /** The first page is loading. */
  loading: boolean;
  /** The read failed: its message, in plain words. */
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  /** Pass to the list's `onEndReached`: loads the next page by cursor. */
  loadMore: () => void;
  loadingMore: boolean;
  hasMore: boolean;
  /** Pass to the list's `onStartReached`: loads back a page `maxPages` dropped from the front. */
  loadPrevious: () => void;
  loadingPrevious: boolean;
  hasPrevious: boolean;
  /**
   * How many rows sit above `rows[0]`: the rows `maxPages` dropped from the front, 0 at the top.
   * A grid cuts its lines from here, so dropping or loading back a page never regroups them.
   */
  rowOffset: number;
  /** What the search box shows (the server sees it 300 ms after the last keystroke). */
  search: string;
  setSearch: (text: string) => void;
  /** The last refused write, in plain words, shown inline until dismissed or the next write. */
  refusal: string | null;
  dismissRefusal: () => void;
  item: (row: T) => NativeResourceRowItem;
  /** The row's swipe actions. Edit and delete call `onEdit` / `onDelete` you pass here. */
  actions: (row: T, handlers: { onEdit: (row: T) => void; onDelete: (row: T) => void; onRefused: (label: string, reason: string) => void; onAction?: ((name: string, row: T) => void) | undefined }) => NativeResourceSwipeAction[];
  /** Whether a new row may be created: true, or the guard's reason. False when the screen turns it off or there's no form. */
  canCreate: Allowed | false;
  /** The form sheet's fields. */
  formFields: (mode: "create" | "edit") => NativeFormField[];
  /**
   * Check and save the form's values. Sends only writable keys, and for an edit only the `dirty`
   * ones (all writable keys when `dirty` is left out). Stays pessimistic so the sheet can show
   * refusals.
   */
  save: (mode: "create" | "edit", values: Readonly<Record<string, unknown>>, row?: T, dirty?: ReadonlySet<string>) => Promise<SaveResult>;
  /** Delete a row optimistically: it leaves the list at once and comes back if the server refuses. */
  remove: (row: T) => void;
  /** The provider bins deleted rows (they can be restored). */
  softDelete: boolean;
  /** The screen's and the tab's filters, before the list state's: what segment counts start from. */
  baseFilters: FilterParam[];
  /**
   * Every action the screen offers (ADR 0030): the defaults with the phone's words and writers,
   * the view's own and the app's (`actions`), each with the part it plays.
   */
  actionEntries: readonly NativeActionEntry[];
  /** The runner they all go through (core's `createActionRunner`), with the system alert as its confirm. */
  runner: ActionRunner;
  /**
   * Runs one action as a press does: through the runner, a failure said in an alert (a delete's
   * inline), a success's words read to screen readers. Never throws.
   */
  runAction: (action: AnyActionDefinition, target?: unknown, input?: unknown) => Promise<ActionResult>;
  /** Whether an action is offered for a target: enabled, disabled with its reason, or hidden. */
  availability: (action: AnyActionDefinition, target?: unknown) => ResolvedAvailability;
}

function filterParams(filter: Filter | undefined): FilterParam[] {
  return toFilters(filter);
}

/** The values a create takes from the screen: every non-null equality filter, the screen's over the tab's. */
export function screenValues(...filters: (Filter | undefined)[]): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const filter of filters) {
    for (const [field, value] of Object.entries(filter ?? {})) {
      if (value !== null && !Array.isArray(value)) out[field] = value as string | number | boolean;
    }
  }
  return out;
}

/** The list (`in`) filters a screen holds fields to, the screen's over the tab's. */
export function screenLists(...filters: (Filter | undefined)[]): Record<string, (string | number)[]> {
  const out: Record<string, (string | number)[]> = {};
  for (const filter of filters) {
    for (const [field, value] of Object.entries(filter ?? {})) {
      if (Array.isArray(value)) out[field] = [...(value as readonly (string | number)[])];
      else delete out[field];
    }
  }
  return out;
}

/** Pages kept loaded by default (cursor paging). */
export const DEFAULT_MAX_PAGES = 10;

type ServerSort = { field: string; order: "asc" | "desc"; nulls?: "first" | "last" };

/**
 * The server sorts: the `groupBy` field first, so every page arrives in section order and a later
 * page never lands in the middle of an earlier section, then the view's `orderBy` within each
 * group. A provider without `multiSort` applies only the first.
 */
export function serverSorts<T extends Row>(view: AnyResourceView<T>): ServerSort[] {
  const groupBy = view.definition.groupBy as string | undefined;
  const orderBy = view.definition.orderBy;
  const order: ServerSort | undefined = orderBy ? { field: orderBy.field as string, order: orderBy.direction ?? "asc", ...(orderBy.nulls ? { nulls: orderBy.nulls } : {}) } : undefined;
  if (!groupBy) return order ? [order] : [];
  if (order?.field === groupBy) return [order];
  return [{ field: groupBy, order: "asc" }, ...(order ? [order] : [])];
}

/** The first of {@link serverSorts}: what a provider that sorts by one field gets. */
export function serverSort<T extends Row>(view: AnyResourceView<T>): ServerSort | undefined {
  return serverSorts(view)[0];
}

export function useNativeResourceView<T extends Row = Row>(
  view: AnyResourceView<T>,
  options: NativeResourceViewOptions<T> = {},
): UseNativeResourceViewReturn<T> {
  const { preset, filter, perPage, maxPages = DEFAULT_MAX_PAGES, searchFields: searchOption, can, live, listFilters, enabled = true, actions: ownActions, onAction, onActionEvent } = options;
  const messages = useNativeResourceViewMessages();
  const tab = preset ? view.definition.presets?.[preset] : undefined;
  if (preset && !tab) throw new Error(`NativeResourceView(${view.resource}): no preset "${preset}"`);

  // ── Reads: cursor pages, server filters, server search ──────────────────
  const tabFilter = tab?.filter as Filter | undefined;
  // By value: an inline `filter={{ status: ["open", "done"] }}` is one list, not a new one per render.
  const filterKey = JSON.stringify(filter ?? {});
  const defaultFilters = useMemo(
    () => [...filterParams(tabFilter), ...filterParams(JSON.parse(filterKey) as Filter)],
    [tabFilter, filterKey],
  );
  // By value, so an inline `filter={{ client_id }}` doesn't rebuild the form every render.
  const createKey = JSON.stringify(screenValues(tabFilter, filter));
  const createDefaults = useMemo(() => JSON.parse(createKey) as Record<string, string | number | boolean>, [createKey]);
  // A link the filter holds to a list (`in`) picks only among the list's rows (as on the web).
  const listKey = JSON.stringify(screenLists(tabFilter, filter));
  const within = useMemo(() => JSON.parse(listKey) as Record<string, (string | number)[]>, [listKey]);
  const sorts = useMemo(() => serverSorts(view), [view]);
  const searchFields = useMemo(
    () => searchOption ?? (view.labelField ? [view.labelField] : undefined),
    [searchOption, view.labelField],
  );
  const listStateKey = JSON.stringify(listFilters ?? []);
  const readFilters = useMemo(() => [...defaultFilters, ...(JSON.parse(listStateKey) as FilterParam[])], [defaultFilters, listStateKey]);
  const pages = useInfiniteResource<T & BaseRecord>(view.resource, {
    defaultFilters: readFilters,
    ...(sorts.length ? { defaultSorts: sorts } : {}),
    ...(perPage ? { perPage } : {}),
    maxPages,
    ...(searchFields ? { searchFields } : {}),
    keepPreviousData: true,
    enabled,
    ...(live ? { live } : {}),
  });

  const [search, setSearchText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { setSearch: sendSearch } = pages;
  const setSearch = useCallback(
    (text: string) => {
      setSearchText(text);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => sendSearch(text), SEARCH_DEBOUNCE_MS);
    },
    [sendSearch],
  );
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // ── Writes ────────────────────────────────────────────────────────────
  const [refusal, setRefusal] = useState<string | null>(null);
  const deleteFailed = fill(messages.refusal.deleteFailed, { noun: view.noun });
  const optimistic = useResource<T & BaseRecord>(view.resource, {
    enabled: false,
    mutationMode: "optimistic",
    // The row is already back in the list (the cache is put back); say why, inline.
    onError: (error) => setRefusal(refusalMessage(error, deleteFailed)),
  });
  const pessimistic = useResource<T & BaseRecord>(view.resource, { enabled: false, onError: () => {} });
  const capabilities = useCapabilities(view.resource);
  const softDelete = capabilities.data?.softDelete === true;

  // A create's form leaves out the fields the screen's filter fixes: the filter's value is what's
  // saved, so an input for it would be overridden without a word (the web hides them too).
  const formFields = useCallback(
    (mode: "create" | "edit") =>
      mode === "create"
        ? formFieldsFor(view, "create", { within }).filter((f) => !(f.key in createDefaults))
        : formFieldsFor(view, "edit", { pinned: Object.keys(createDefaults), within }),
    [view, createDefaults, within],
  );
  const editable = useMemo(() => formFieldsFor(view, "edit").some((f) => !f.readOnly), [view]);
  // Guards read the viewer (ViewerScope's id, scope and roles): a change asks them again.
  const viewer = useViewer();

  // useResource's writers change identity every render; refs keep the actions (and so every row's
  // actions) stable, so typing in the search doesn't redraw the rows.
  const writers = useRef(pessimistic);
  writers.current = pessimistic;
  const removeRow = useRef(optimistic.remove);
  removeRow.current = optimistic.remove;

  // ── Actions (ADR 0030): the defaults, the view's own and the app's, through one runner ──
  const provider = useDataProvider();
  const queryClient = useQueryClient();
  // The provider runs this view's actions when it has a runner and doesn't say it serves none for
  // this resource (`capabilities().actions === false`).
  const askCaps = !onAction && !!provider.runAction && !!provider.capabilities;
  const actionCaps = useCapabilities(view.resource, { enabled: askCaps });
  // Not on until the provider has said (an action shown before then could run without its version).
  const viewActionsOn = !!onAction || (!!provider.runAction && (!askCaps || actionCaps.isSuccess) && actionCaps.data?.actions !== false);
  const versionField = actionCaps.data?.version?.field;
  // The screen's handler through a ref, so an inline `onAction` doesn't rebuild every row's actions.
  const screenAction = useRef(onAction);
  screenAction.current = onAction;
  const hasScreenAction = !!onAction;
  const creatable = useMemo(() => formFieldsFor(view, "create").length > 0, [view]);
  const actionEntries = useMemo(
    () =>
      nativeResourceActions<T>(view, {
        messages,
        softDelete,
        titleOf: (row) => rowItem(view, row).title,
        screen: can,
        creatable,
        editable,
        writers: {
          create: (data) => writers.current.create(data as Partial<T & BaseRecord>),
          update: (row, data) => writers.current.update(row.id as string, data as Partial<T & BaseRecord>),
          remove: (row) => removeRow.current(row.id as string),
        },
        viewActions: viewActionsOn
          ? {
              // At the version the row was read at, so a row changed since is a conflict.
              ...(versionField ? { versionOf: (row: T) => (row[versionField] == null ? undefined : String(row[versionField])) } : {}),
              ...(hasScreenAction ? { onAction: (name: string, row: T) => screenAction.current?.(name, row) } : {}),
            }
          : false,
        own: ownActions,
      }),
    [view, messages, softDelete, can, creatable, editable, viewActionsOn, versionField, hasScreenAction, ownActions],
  );
  const events = useRef(onActionEvent);
  events.current = onActionEvent;
  const cancelWord = messages.common.cancel;
  const runner = useMemo(
    () =>
      createActionRunner({
        provider,
        viewer,
        confirm: (spec, action) => nativeConfirm(spec, action, { cancelLabel: cancelWord }),
        invalidate: (key) => queryClient.invalidateQueries({ queryKey: [...key] }),
        onActionEvent: (event) => events.current?.(event),
      }),
    [provider, viewer, cancelWord, queryClient],
  );
  const deleteId = entryOf(actionEntries, "delete")?.action.id;
  const runAction = useCallback(
    async (action: AnyActionDefinition, target?: unknown, input?: unknown): Promise<ActionResult> => {
      const isDelete = action.id === deleteId;
      if (isDelete) setRefusal(null);
      const result = await runner.run(action, target as never, input as never);
      if (result.status === "failed") {
        // A delete's refusal shows inline (the row is already back); anything else in an alert.
        if (isDelete) setRefusal(refusalMessage(result.error, deleteFailed));
        else Alert.alert(action.label, result.message);
      } else if (result.status === "unavailable" && result.reason) {
        Alert.alert(action.label, result.reason);
      } else if (result.status === "done" && result.message) {
        AccessibilityInfo.announceForAccessibility?.(result.message);
      }
      return result;
    },
    [runner, deleteId, deleteFailed],
  );
  const availability = useCallback((action: AnyActionDefinition, target?: unknown) => runner.availability(action, target as never), [runner]);
  // The create action's availability: the screen's rule, then the view's guard (the viewer's).
  // False when there's no create (no form, or the screen turns it off).
  const createAction = entryOf(actionEntries, "create")?.action;
  const canCreate = useMemo((): Allowed | false => {
    if (!createAction) return false;
    const offered = runner.availability(createAction);
    return offered.state === "enabled" ? true : offered.state === "disabled" ? offered.reason : false;
  }, [createAction, runner]);

  const save = useCallback(
    async (mode: "create" | "edit", values: Readonly<Record<string, unknown>>, row?: T, dirty?: ReadonlySet<string>): Promise<SaveResult> => {
      const fields = formFields(mode);
      const errors = validateValues(fields, values, messages);
      if (Object.keys(errors).length) return { ok: false, fields: errors };
      // A create is the person's writable values plus the screen's filter values, which win (the
      // new row must land in this list). An edit sends only writable values. The server's
      // WITH CHECK still decides.
      const data = (
        mode === "create"
          ? { ...writableValues(view, mode, fields, values), ...createDefaults }
          : writableValues(view, mode, fields, values, dirty)
      ) as Partial<T & BaseRecord>;
      setRefusal(null);
      // Nothing changed: nothing to send.
      if (mode === "edit" && Object.keys(data).length === 0) return { ok: true };
      const saveFailed = fill(messages.form.saveFailed, { noun: view.noun });
      const failure = (error: unknown): SaveResult => ({ ok: false, message: refusalMessage(error, saveFailed), fields: refusalFields(error) });
      // The default create or update (or the app's own of its id), through the runner.
      const entry = entryOf(actionEntries, mode === "create" ? "create" : "update");
      if (entry) {
        const result = await runner.run(entry.action, (mode === "create" ? undefined : row) as never, data as never);
        if (result.status === "done") return { ok: true };
        if (result.status === "failed") return failure(result.error);
        if (result.status === "unavailable") return { ok: false, ...(result.reason ? { message: result.reason } : {}), fields: {} };
        return { ok: false, fields: {} };
      }
      try {
        if (mode === "create") await writers.current.create(data);
        else await writers.current.update(row!.id as string, data);
        return { ok: true };
      } catch (error) {
        return failure(error);
      }
    },
    [view, messages, createDefaults, formFields, actionEntries, runner],
  );

  const remove = useCallback((row: T) => {
    setRefusal(null);
    // Optimistic: resolves at once; a refusal arrives through onError after the rollback.
    removeRow.current(row.id as string).catch(() => {});
  }, []);

  const item = useCallback((row: T) => rowItem(view, row), [view]);
  const actions = useCallback<UseNativeResourceViewReturn<T>["actions"]>(
    (row, handlers) =>
      rowActionsFromEntries(actionEntries, row, {
        availability: (action, target) => runner.availability(action, target as never),
        onEdit: handlers.onEdit,
        onDelete: handlers.onDelete,
        onRefused: handlers.onRefused,
        // A view action goes to the screen's `onAction` handler when it passes one here; anything else runs through the runner.
        onRun: (entry, target) => {
          if (entry.role === "view" && entry.viewAction && handlers.onAction) handlers.onAction(entry.viewAction.name, target);
          else void runAction(entry.action, target);
        },
      }),
    [actionEntries, runner, runAction],
  );

  const sections = useMemo(() => sectionsFor(view, pages.rows, messages), [view, pages.rows, messages]);

  // The rows above the loaded window, followed across reads by the first row: still loaded lower
  // down means pages came back in front; the new first row lower down in the last read means
  // pages were dropped. At the top (no previous page) it's 0, whatever happened. Compared with
  // the last committed read: the snapshot is written after commit, so a render React throws away
  // never moves it.
  const loaded = useRef<{ keys: string[]; offset: number }>({ keys: [], offset: 0 });
  const hasPrevious = pages.hasPreviousPage;
  const snapshot = useMemo(() => {
    const keys = pages.rows.map((row) => recordKey(view as AnyResourceView<Row>, row as Row));
    const last = loaded.current;
    let offset = 0;
    if (hasPrevious && keys.length > 0 && last.keys.length > 0) {
      const back = keys.indexOf(last.keys[0]!);
      const dropped = last.keys.indexOf(keys[0]!);
      offset = back >= 0 ? last.offset - back : dropped >= 0 ? last.offset + dropped : last.offset;
    }
    return { keys, offset: Math.max(0, offset) };
  }, [view, pages.rows, hasPrevious]);
  useLayoutEffect(() => {
    loaded.current = snapshot;
  }, [snapshot]);
  const rowOffset = snapshot.offset;

  const { query } = pages;
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [query]);

  const error = query.isError
    ? query.error?.name === "DataReadError" && query.error.message
      ? query.error.message
      : fill(messages.list.loadFailed, { nounPlural: view.nounPlural })
    : null;

  return {
    rows: pages.rows as T[],
    sections: sections as NativeResourceSection<T>[],
    total: pages.total,
    loading: query.isLoading,
    error,
    refreshing,
    refresh,
    loadMore: pages.fetchNextPage,
    loadingMore: pages.isFetchingNextPage,
    hasMore: pages.hasNextPage,
    loadPrevious: pages.fetchPreviousPage,
    loadingPrevious: query.isFetchingPreviousPage,
    hasPrevious,
    rowOffset,
    search,
    setSearch,
    refusal,
    dismissRefusal: useCallback(() => setRefusal(null), []),
    item,
    actions,
    canCreate,
    formFields,
    save,
    remove,
    softDelete,
    baseFilters: defaultFilters,
    actionEntries,
    runner,
    runAction,
    availability,
  };
}

