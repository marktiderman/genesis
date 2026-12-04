// Actions on the phone (ADR 0030, stage c): the system alert as the runner's confirm, and a view's
// actions as definitions, each with the part it plays on a row (the edit sheet, the delete, a
// view action with its swipe placement, or the app's own). NativeResourceView and
// NativeRecordView run every one through core's `createActionRunner`.

import { Alert } from "react-native";
import {
  actionsOfView,
  defineAction,
  resourceActions,
  withActions,
  type AnyActionDefinition,
  type ConfirmSpec,
  type ResolvedAvailability,
} from "@marktiderman/genesis-core/actions";
import type { ResolvedViewAction, Viewer } from "@marktiderman/genesis-core/resource-view";
import type { AnyResourceView, NativeResourceScreenCan, NativeResourceSwipeAction } from "./mapping";
import { fill, type NativeResourceViewMessages } from "./messages";

type Row = Record<string, unknown>;

/** What `nativeConfirm` takes beside the question. @stability Beta */
export interface NativeConfirmOptions {
  /** The cancel button's word. Default "Cancel". */
  cancelLabel?: string;
}

/**
 * The runner's confirm on the phone (ADR 0030, point 3): the system alert, Cancel and the action's
 * button (red for a destructive action). Answers `true` only when the person presses the action;
 * Cancel, or dismissing the alert (Android's back or a tap outside), answers `false`.
 *
 * ```ts
 * const runner = createActionRunner({ provider, confirm: nativeConfirm });
 * const remove = useAction(removeMembers, { confirm: (spec, a) => nativeConfirm(spec, a, { cancelLabel: "Cancel" }) });
 * ```
 *
 * @stability Beta
 */
export function nativeConfirm(spec: ConfirmSpec, action?: Pick<AnyActionDefinition, "label" | "tone">, options: NativeConfirmOptions = {}): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let answered = false;
    const answer = (value: boolean) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    // Two buttons: within Android's three (React Native docs, Alert).
    Alert.alert(
      spec.title,
      spec.body,
      [
        { text: options.cancelLabel ?? "Cancel", style: "cancel", onPress: () => answer(false) },
        { text: spec.confirmLabel ?? action?.label ?? "OK", style: action?.tone === "destructive" ? "destructive" : "default", onPress: () => answer(true) },
      ],
      { cancelable: true, onDismiss: () => answer(false) },
    );
  });
}

/**
 * The part an action plays on a native list: the default create (the create button and its sheet),
 * update (Edit, which opens the sheet; the sheet's save runs it) and delete, one of the view's own
 * actions (`defineView({ actions })`), or one of the app's own.
 *
 * @stability Beta
 */
export type NativeActionRole = "create" | "update" | "delete" | "view" | "own";

/** One action as a native list offers it. @stability Beta */
export interface NativeActionEntry {
  /** The definition the runner runs: the default, or the app's own of the same id. */
  readonly action: AnyActionDefinition;
  readonly role: NativeActionRole;
  /** For a `view` entry: the view's action, for its name and where it swipes. */
  readonly viewAction?: ResolvedViewAction;
}

/** How NativeResourceView's defaults write: through its own `useResource`s, so writes share their cache handling. */
export interface NativeDefaultWriters<T extends Row> {
  create: (data: Record<string, unknown>) => Promise<unknown>;
  update: (row: T, data: Record<string, unknown>) => Promise<unknown>;
  remove: (row: T) => Promise<unknown>;
}

/** What `nativeResourceActions` takes. @stability Beta */
export interface NativeResourceActionsOptions<T extends Row> {
  messages: NativeResourceViewMessages;
  /** The provider bins deletes: the delete says "Move to Bin". */
  softDelete: boolean;
  /** The row as people know it, for the delete's question. */
  titleOf: (row: T) => string;
  /** The screen's own rule: it only narrows (`false` hides, a sentence refuses). */
  screen?: NativeResourceScreenCan<T> | undefined;
  /** The view has a create form: without one there's no create. */
  creatable: boolean;
  /** The view has fields an edit may change: without them there's no Edit. */
  editable: boolean;
  writers: NativeDefaultWriters<T>;
  /** The view's own actions, when something can run them here; `false` leaves them out. */
  viewActions: false | ViewActionsOptions<T>;
  /** The app's own: one with a default's or a view action's id replaces it in its place; a new id is added. */
  own?: readonly AnyActionDefinition[] | undefined;
}

/** How a view's own actions run. @stability Beta */
export interface ViewActionsOptions<T extends Row> {
  /** The version the row was read at, for the action's conflict check. */
  versionOf?: ((row: T) => string | null | undefined) | undefined;
  /** The screen's own runner for the view's actions (the older `onAction` prop), in place of the provider's `runAction`. */
  onAction?: ((name: string, row: T) => unknown) | undefined;
  /** The confirm's body: the action's description (the record header asks this way). */
  confirmBody?: boolean;
}

/**
 * The view's own actions as definitions (core's `actionsOfView`, its one-row forms), each beside
 * the view action it came from. With `onAction`, each runs through it.
 *
 * @stability Beta
 */
export function viewActionEntries<T extends Row>(view: AnyResourceView<T>, options: ViewActionsOptions<T> = {}): NativeActionEntry[] {
  const declared = view.actions();
  const defs = actionsOfView(view as never, options.versionOf ? { versionOf: options.versionOf as never } : {}).filter((a) => a.target === "one");
  // actionsOfView keeps the view's order and leaves out only an action whose id is taken or that has
  // no id: match each in order by its label.
  const out: NativeActionEntry[] = [];
  let at = 0;
  for (const viewAction of declared) {
    const i = defs.findIndex((d, j) => j >= at && d.label === viewAction.label);
    if (i < 0) continue;
    at = i + 1;
    let action = defs[i]!;
    const { onAction } = options;
    const body = options.confirmBody && viewAction.description ? viewAction.description : undefined;
    if (onAction || body) {
      action = defineAction({
        ...action,
        ...(body && viewAction.confirm ? { confirm: { title: viewAction.confirm, body, confirmLabel: viewAction.label } } : {}),
        ...(onAction ? { run: async ({ target }: { target: T }) => onAction(viewAction.name, target) } : {}),
      } as never);
    }
    out.push({ action, role: "view", viewAction });
  }
  return out;
}

/** The app's own over the entries: a taken id is replaced in its place, a new one added as the app's own. */
function withOwn(entries: NativeActionEntry[], own: readonly AnyActionDefinition[] | undefined): NativeActionEntry[] {
  if (!own?.length) return entries;
  // withActions checks the app's list (two with one id throw) and says which ids are new.
  const merged = withActions(
    entries.map((e) => e.action),
    own,
  );
  const byId = new Map(own.map((a) => [a.id, a]));
  const kept = entries.map((e) => ({ ...e, action: byId.get(e.action.id) ?? e.action }));
  const added = merged.slice(entries.length).map((action): NativeActionEntry => ({ action, role: "own" }));
  // Delete stays last, as iOS lists it.
  const del = kept.findIndex((e) => e.role === "delete");
  return del < 0 ? [...kept, ...added] : [...kept.slice(0, del), ...added, ...kept.slice(del)];
}

/**
 * A native list's actions (ADR 0030, stage c): the view's defaults (`resourceActions`: create,
 * update, delete) with the phone's words and writers, the view's own (`actionsOfView`), and the
 * app's own merged over them (`withActions`). In the order a row shows them: create, Edit, the
 * view's, the app's, Delete.
 *
 * @stability Beta
 */
export function nativeResourceActions<T extends Row>(view: AnyResourceView<T>, options: NativeResourceActionsOptions<T>): NativeActionEntry[] {
  const { messages, softDelete, titleOf, screen, writers } = options;
  const defaults = resourceActions(view as never);
  const verb = (v: "create" | "update" | "delete") => defaults.find((a) => a.id.endsWith(`.${v}`))!;
  // The screen's rule first (it only narrows), then the view's guard.
  const gate =
    (v: "create" | "update" | "delete", base: AnyActionDefinition) =>
    (target: T | undefined, viewer: Viewer) => {
      const own = screen?.(v, target);
      if (own === false) return { hidden: true as const };
      if (typeof own === "string") return own;
      return base.available ? base.available(target as never, viewer) : true;
    };
  const entries: NativeActionEntry[] = [];
  if (options.creatable) {
    const base = verb("create");
    entries.push({
      role: "create",
      action: defineAction({ ...base, available: gate("create", base) as never, run: ({ input }: { input: Record<string, unknown> }) => writers.create(input) } as never),
    });
  }
  if (options.editable) {
    const base = verb("update");
    entries.push({
      role: "update",
      action: defineAction({
        ...base,
        label: messages.common.edit,
        icon: "edit",
        available: gate("update", base) as never,
        run: ({ target, input }: { target: T; input: Record<string, unknown> }) => writers.update(target, input),
      } as never),
    });
  }
  if (options.viewActions) entries.push(...viewActionEntries(view, options.viewActions));
  {
    const base = verb("delete");
    const words = softDelete ? messages.bin : messages.delete;
    entries.push({
      role: "delete",
      action: defineAction({
        ...base,
        label: words.action,
        icon: "trash",
        available: gate("delete", base) as never,
        confirm: (row: T) => ({ title: fill(words.confirmTitle, { name: titleOf(row) }), body: words.confirmBody, confirmLabel: words.action }),
        run: ({ target }: { target: T }) => writers.remove(target),
      } as never),
    });
  }
  return withOwn(entries, options.own);
}

/** What `rowActionsFromEntries` takes. @stability Beta */
export interface RowActionsFromEntriesOptions<T> {
  /** Whether an action is offered for the row (the runner's `availability`). */
  availability: (action: AnyActionDefinition, row: T) => ResolvedAvailability;
  /** Edit: open the sheet (its save runs the update). */
  onEdit: (row: T) => void;
  /** Delete: run it (the runner asks first). */
  onDelete: (row: T) => void;
  /** Any other action: run it through the runner. A view action passes its name too, for a screen's own `onAction`. */
  onRun: (entry: NativeActionEntry, row: T) => void;
  /** A refused action was pressed: say why. */
  onRefused: (label: string, reason: string) => void;
}

/**
 * A row's actions from the definitions: the one-row ones, in order, each hidden or refused with its
 * reason as `available` says (a screen reader hears the reason). Edit and Delete swipe trailing (never
 * on a full swipe), a view action where the view says (ADR 0028), the app's own trailing. The ids
 * are the row's names for them: `edit`, `delete`, the view action's name, else the action's id.
 *
 * @stability Beta
 */
export function rowActionsFromEntries<T extends Row>(entries: readonly NativeActionEntry[], row: T, options: RowActionsFromEntriesOptions<T>): NativeResourceSwipeAction[] {
  const out: NativeResourceSwipeAction[] = [];
  for (const entry of entries) {
    const { action, role, viewAction } = entry;
    if (action.target !== "one") continue;
    const offered = options.availability(action, row);
    if (offered.state === "hidden") continue;
    const reason = offered.state === "disabled" ? offered.reason : undefined;
    const id = role === "update" ? "edit" : role === "delete" ? "delete" : role === "view" && viewAction ? viewAction.name : action.id;
    const swipe = viewAction?.swipe;
    const place: Pick<NativeResourceSwipeAction, "swipe" | "tone" | "accent" | "confirms"> =
      role === "view" && viewAction
        ? {
            // Unset leaves `swipe` unset: NativeResourceView's own swipe keeps it to the menu, a screen's own `swipeable` puts it trailing.
            ...(swipe === false ? { swipe: false as const } : swipe ? { swipe: { side: swipe.side, ...(swipe.full ? { full: true } : {}) } } : {}),
            ...(viewAction.tone ? { tone: viewAction.tone } : {}),
            ...(viewAction.accent ? { accent: viewAction.accent } : {}),
            // The runner asks the action's `confirm` before it runs (a full swipe included).
            ...(action.confirm ? { confirms: true } : {}),
          }
        : { swipe: { side: "trailing" }, ...(role === "own" && action.confirm ? { confirms: true } : {}) };
    const icon = role === "view" ? viewAction?.icon : action.icon;
    const label = action.label;
    out.push({
      id,
      label,
      ...(icon ? { icon } : {}),
      ...(action.tone === "destructive" ? { destructive: true } : {}),
      ...place,
      ...(reason ? { reason } : {}),
      onPress: reason
        ? () => options.onRefused(label, reason)
        : role === "update"
          ? () => options.onEdit(row)
          : role === "delete"
            ? () => options.onDelete(row)
            : () => options.onRun(entry, row),
    });
  }
  return out;
}

/** The entry a role plays, when there is one. */
export function entryOf(entries: readonly NativeActionEntry[], role: NativeActionRole): NativeActionEntry | undefined {
  return entries.find((e) => e.role === role);
}
