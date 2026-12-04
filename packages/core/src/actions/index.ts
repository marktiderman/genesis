// @marktiderman/genesis-core/actions: one definition for every operation a person runs (ADR 0030),
// and the facts they leave. No React: `useAction` is in ./hooks; genesis-ui and genesis-ui-native draw it.

import type { DataProvider, Identifier, InvalidationKey, WriteEvent } from "../provider/types";
import { relatedKeys } from "../hooks/related-keys";
import { resourceKeys } from "../query-keys";
import type { DataRow, ResourceContract } from "../schema/types";
import { encodeRecordKey } from "../schema/keys";
import { reportError } from "../errors";
import type { ResourceView } from "../resource-view/types";
import { NO_VIEWER, type Viewer } from "../viewer";

// ── Shape ──────────────────────────────────────────────────────────────────

/** What an action acts on: nothing (a collection, the app), one item, or many. @stability Beta */
export type ActionTargetKind = "none" | "one" | "many";

/** The value `run` gets for each target kind. @stability Beta */
export type ActionTargetOf<K extends ActionTargetKind, T> = K extends "none" ? undefined : K extends "one" ? T : readonly T[];

/**
 * Whether an action is offered: `true`, a reason it is disabled (shorthand for
 * `{ disabled: true, reason }`), `{ disabled, reason }`, or `{ hidden: true }`. A hint for what to
 * draw, never a security check: the database decides (ADR 0030, point 1).
 *
 * @stability Beta
 */
export type ActionAvailability = true | string | { readonly hidden: true } | { readonly disabled: true; readonly reason: string };

/** An availability, read: offered, disabled with its reason, or hidden. @stability Beta */
export type ResolvedAvailability = { readonly state: "enabled" } | { readonly state: "disabled"; readonly reason: string } | { readonly state: "hidden" };

/** A confirmation's words. The button names the action; the body says what happens and what doesn't. @stability Beta */
export interface ConfirmSpec {
  readonly title: string;
  readonly body?: string;
  readonly confirmLabel?: string;
}

/**
 * What an action did to one item of a bulk run: done (`ok`), done with something left to say
 * (`ok: false, committed: true`, counted as done) or not done, with why (`note`).
 *
 * @stability Beta
 */
export interface ItemOutcome {
  /** The item as people know it. */
  name: string;
  ok: boolean;
  committed?: boolean | undefined;
  note?: string | undefined;
}

/** A committed fact (`defineEvent`). @stability Beta */
export interface EventDefinition<TPayload = unknown> {
  /** `<resource or area>.<pastTenseFact>`: `team.membersRemoved`. */
  readonly id: string;
  /** The resource the fact is about, when it has one. */
  readonly resource?: string;
  readonly description?: string;
  /** Carries the payload type only; never set. */
  readonly __payload?: TPayload;
}

/** What `run` gets. @stability Beta */
export interface ActionRunArgs<TTarget, TInput> {
  readonly target: TTarget;
  readonly input: TInput;
  /** The app's data provider: an action reaches the database through it, or through the client layer's own client. */
  readonly provider: DataProvider | null;
  readonly viewer: Viewer;
}

/**
 * A callback that takes the action's result, checked bivariantly in its arguments (as a method
 * is): a list of any actions (`AnyActionDefinition`) then holds every definition, one whose `run`
 * only rejects (its result inferred as `never`) included. The runner only ever passes the result
 * its own `run` returned.
 */
type ResultCallback<A extends unknown[], R> = { bivarianceHack(...args: A): R }["bivarianceHack"];

/**
 * The part of a Standard Schema (https://standardschema.dev) the runner reads: `validate`, which
 * answers the value or its issues, at once or as a promise.
 *
 * @stability Beta
 */
export interface StandardSchemaLike<TOutput = unknown> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardSchemaResult<TOutput> | Promise<StandardSchemaResult<TOutput>>;
  };
}

/** What a Standard Schema's `validate` answers. @stability Beta */
export type StandardSchemaResult<TOutput> = { readonly value: TOutput; readonly issues?: undefined } | { readonly issues: readonly { readonly message: string }[] };

/** What `defineAction` takes (ADR 0030). @stability Beta */
export interface ActionDefinitionInput<K extends ActionTargetKind = ActionTargetKind, TItem = DataRow, TInput = undefined, TResult = unknown> {
  /** Stable, `<resource or area>.<verb>` in camelCase segments: the mutation key, the audit label, the analytics name. */
  id: string;
  target: K;
  /** The resource it acts on, when it has one: its keys are invalidated by default. */
  resource?: string;
  label: string;
  description?: string;
  /** A Genesis icon name. */
  icon?: string;
  /** Default `"default"`; `"destructive"` draws it red and asks with a destructive confirm. */
  tone?: "default" | "destructive";
  /** A keyboard shortcut for the palette (`mod+shift+r`). */
  shortcut?: string;
  /**
   * A Standard Schema for its input. The runner validates the input against it before `run` (a
   * refused input fails with the schema's first message, and nothing runs) and passes `run` the
   * schema's output. The generated dialog is ADR 0030 stage b.
   */
  input?: StandardSchemaLike<TInput>;
  /** The app's own dialog for its input, when a generated one won't do. Always allowed. */
  form?: unknown;
  /** Whether it's offered for a target: sync and cheap. Default offered. */
  available?: (target: ActionTargetOf<K, TItem>, viewer: Viewer) => ActionAvailability;
  /** Ask before running: words, or words for this target (undefined: don't ask this time). */
  confirm?: ConfirmSpec | ((target: ActionTargetOf<K, TItem>) => ConfirmSpec | undefined);
  run: (args: ActionRunArgs<ActionTargetOf<K, TItem>, TInput>) => Promise<TResult>;
  /** For a bulk run: what happened to each item. */
  outcome?: ResultCallback<[result: TResult, target: ActionTargetOf<K, TItem>], ItemOutcome[]>;
  /** Made stale once it succeeds (by prefix). Default the resource's keys. */
  invalidates?: readonly InvalidationKey[] | ResultCallback<[result: TResult, target: ActionTargetOf<K, TItem>], readonly InvalidationKey[]>;
  /** Said once it succeeds. Default nothing (a surface may say the label). */
  success?: string | ResultCallback<[result: TResult, target: ActionTargetOf<K, TItem>], string>;
  /** The facts its database function records with the write. */
  emits?: readonly EventDefinition[];
  /**
   * How one target item is known for run once: the provider's id for a row. Two runs on items
   * with one key and the same input are one run. Default the item's whole contents. The default
   * and view actions use the resource's declared key.
   */
  targetKey?: (item: TItem) => unknown;
  /**
   * The rows it wrote, once it succeeds, so the provider's own keys for each write
   * (`DataProvider.invalidates`, as the write hooks use) are made stale too. The default and view
   * actions say theirs.
   */
  writes?: ResultCallback<[result: TResult, target: ActionTargetOf<K, TItem>], readonly WriteEvent[]>;
}

/** A defined action: frozen. @stability Beta */
export type ActionDefinition<K extends ActionTargetKind = ActionTargetKind, TItem = DataRow, TInput = undefined, TResult = unknown> = Readonly<
  ActionDefinitionInput<K, TItem, TInput, TResult> & { tone: "default" | "destructive" }
>;

/** What an action's `run` takes as its target: nothing, one item or a list. @stability Beta */
export type ActionTargetOfDefinition<A extends AnyActionDefinition> = A["run"] extends (args: ActionRunArgs<infer T, infer _I>) => unknown ? T : unknown;
/** What an action's `run` takes as its input. @stability Beta */
export type ActionInputOf<A extends AnyActionDefinition> = A["run"] extends (args: ActionRunArgs<infer _T, infer I>) => unknown ? I : unknown;
/** What an action's `run` resolves to. @stability Beta */
export type ActionResultOf<A extends AnyActionDefinition> = A["run"] extends (args: never) => Promise<infer R> ? R : unknown;

/**
 * What running an action takes after the action: its target and its input, each required when its
 * `run` needs it (`run(save)`, `run(rename, row, { name })`); both optional for any action whose
 * types aren't known (`AnyActionDefinition`).
 *
 * @stability Beta
 */
export type ActionRunParams<A extends AnyActionDefinition> = 0 extends 1 & ActionTargetOfDefinition<A>
  ? [target?: ActionTargetOfDefinition<A>, input?: ActionInputOf<A>]
  : undefined extends ActionTargetOfDefinition<A>
    ? undefined extends ActionInputOf<A>
      ? [target?: ActionTargetOfDefinition<A>, input?: ActionInputOf<A>]
      : [target: ActionTargetOfDefinition<A>, input: ActionInputOf<A>]
    : undefined extends ActionInputOf<A>
      ? [target: ActionTargetOfDefinition<A>, input?: ActionInputOf<A>]
      : [target: ActionTargetOfDefinition<A>, input: ActionInputOf<A>];

/** Any action, for lists and registries: what a surface or a registry holds. @stability Beta */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any action, for lists and registries
export type AnyActionDefinition = ActionDefinition<ActionTargetKind, any, any, any>;

// Segments start with a lowercase letter; a resource name may carry `_` or `-` (`question_packs.create`).
const ACTION_ID = /^[a-z][a-zA-Z0-9_-]*(?:\.[a-z][a-zA-Z0-9_-]*)+$/;
const TARGETS: readonly ActionTargetKind[] = ["none", "one", "many"];

/** Thrown for an action or event that can't be defined, with every problem at once. @stability Beta */
export class ActionDefinitionError extends Error {
  readonly problems: readonly string[];
  constructor(what: string, problems: string[]) {
    super(`${what}: ${problems.join("; ")}`);
    this.name = "ActionDefinitionError";
    this.problems = Object.freeze(problems);
  }
}

/**
 * One operation a person runs, declared once (ADR 0030): the row menu, the bulk bar, the record
 * header, the swipe, the palette and AI tools all read the same definition, and `useAction` or a
 * runner (`createActionRunner`) runs it: availability, confirm, run once, outcome, invalidate.
 *
 * ```ts
 * export const removeMembers = defineAction({
 *   id: "team.removeMembers",
 *   target: "many",
 *   resource: "memberships",
 *   label: "Remove from the team",
 *   tone: "destructive",
 *   confirm: (rows) => ({ title: `Remove ${rows.length} from the team?`, body: "Their accounts stay.", confirmLabel: "Remove" }),
 *   run: ({ target, provider }) => provider!.runAction!("memberships", { id: target[0]!.id as string, action: "remove" }),
 * });
 * ```
 *
 * Throws for an id that isn't `area.verb`, an unknown target, an empty label or a missing `run`.
 *
 * @stability Beta
 */
export function defineAction<K extends ActionTargetKind, TItem = DataRow, TInput = undefined, TResult = unknown>(
  input: ActionDefinitionInput<K, TItem, TInput, TResult>,
): ActionDefinition<K, TItem, TInput, TResult> {
  const problems: string[] = [];
  if (typeof input?.id !== "string" || !ACTION_ID.test(input.id)) problems.push(`id "${String(input?.id)}" is <area>.<verb> in camelCase segments ("team.removeMembers")`);
  if (!TARGETS.includes(input?.target)) problems.push(`target is "none", "one" or "many"`);
  if (typeof input?.label !== "string" || !input.label.trim()) problems.push("label is empty");
  if (typeof input?.run !== "function") problems.push("run isn't a function");
  if (input?.tone !== undefined && input.tone !== "default" && input.tone !== "destructive") problems.push(`tone is "default" or "destructive"`);
  if (input?.outcome !== undefined && input.target !== "many") problems.push("outcome is for a many-target action");
  for (const e of input?.emits ?? []) if (!e || typeof e.id !== "string") problems.push("emits takes events from defineEvent");
  if (input?.input !== undefined && typeof (input.input as { "~standard"?: { validate?: unknown } })?.["~standard"]?.validate !== "function") problems.push("input is a Standard Schema (it has ~standard.validate)");
  if (input?.invalidates !== undefined && typeof input.invalidates !== "function" && !Array.isArray(input.invalidates)) problems.push("invalidates is a list of keys or a function that returns one");
  if (problems.length) throw new ActionDefinitionError(`defineAction ${String(input?.id)}`, problems);
  return Object.freeze({ ...input, tone: input.tone ?? "default" });
}

/**
 * A committed fact (ADR 0030, point 5): recorded by the database function that performs the write,
 * in its transaction, and read by clients as a hint (Realtime). An action lists what it `emits`.
 *
 * @stability Beta
 */
export function defineEvent<TPayload = unknown>(input: { id: string; resource?: string; description?: string }): EventDefinition<TPayload> {
  if (typeof input?.id !== "string" || !ACTION_ID.test(input.id)) throw new ActionDefinitionError(`defineEvent ${String(input?.id)}`, [`id "${String(input?.id)}" is <area>.<fact> in camelCase segments ("team.membersRemoved")`]);
  return Object.freeze({ ...input });
}

/** An availability, read. @stability Beta */
export function resolveAvailability(value: ActionAvailability): ResolvedAvailability {
  if (value === true) return { state: "enabled" };
  if (typeof value === "string") return { state: "disabled", reason: value };
  if ("hidden" in value) return { state: "hidden" };
  return { state: "disabled", reason: value.reason };
}

/** Whether `action` is offered for `target`. @stability Beta */
export function availabilityOf(action: AnyActionDefinition, target: unknown, viewer: Viewer = NO_VIEWER): ResolvedAvailability {
  const available = action.available;
  return available ? resolveAvailability(available(target as never, viewer)) : { state: "enabled" };
}

// ── Default actions and a view's own ────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any contract and row
type AnyView = ResourceView<ResourceContract<any>, any>;

/** One default action's configuration, by verb, or `false` to leave it out. @stability Beta */
export interface DefaultActionConfig {
  label?: string;
  icon?: string;
  confirm?: ConfirmSpec | false;
}

/** What `resourceActions` takes (ADR 0013's Configure level). @stability Beta */
export interface ResourceActionsOptions<Row extends DataRow = DataRow> {
  create?: DefaultActionConfig | false;
  update?: DefaultActionConfig | false;
  delete?: DefaultActionConfig | false;
  /** The version a row was read at, for the write's conflict check. Default none. */
  versionOf?: (row: Row) => string | null | undefined;
}

/**
 * An action id's first part for a resource: its name without the schema, as a camelCase segment
 * (`public.tasks` → `tasks`, `UserProfiles` → `userProfiles`, `2fa_codes` → `resource2fa_codes`).
 */
function idPrefix(resource: string): string {
  return idSegmentOf(resource.slice(resource.lastIndexOf(".") + 1), "resource") ?? "resource";
}

/**
 * A view guard's answer as an availability: `true`, or the reason it's disabled; hidden instead
 * when the view says `refusals: "hide"`.
 */
function guardOf(view: AnyView, allowed: true | string): ActionAvailability {
  if (allowed === true) return true;
  return view.definition.refusals === "hide" ? { hidden: true } : allowed;
}

/**
 * Only the fields the view's form may write in this mode: anything else in the input is dropped. A
 * create keeps the view's scope keys too (`league_id`): they stay out of forms, and the new row needs them.
 */
function writableOnly(view: AnyView, mode: "create" | "edit", input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object") return out;
  const names = mode === "create" ? [...view.writable(mode), ...((view.definition.scope ?? []) as readonly string[])] : view.writable(mode);
  for (const name of names) if (Object.prototype.hasOwnProperty.call(input, name)) out[name] = (input as Record<string, unknown>)[name];
  return out;
}

const DEFAULT_VERBS = new Set(["create", "update", "delete"]);

/**
 * A view action's name as an id segment. A name that's already a camelCase segment stays as it is;
 * any other name defineView accepts ("Archive", "mark paid", "2fa") is made one ("archive",
 * "markPaid", "action2fa"), and one with no ASCII letter or digit by its code points. Undefined only
 * for a blank name.
 */
function idSegmentOf(name: string, lead = "action"): string | undefined {
  if (/^[a-z][a-zA-Z0-9_-]*$/.test(name)) return name;
  const lowered = name.charAt(0).toLowerCase() + name.slice(1);
  if (/^[a-z][a-zA-Z0-9_-]*$/.test(lowered)) return lowered;
  if (/^[a-zA-Z0-9_-]+$/.test(name)) return `${lead}${name}`;
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  // A name with no ASCII letter or digit ("保存") is spelled by its code points: "actionU4fdd_U5b58".
  if (!words.length) return name.trim() ? `${lead}${[...name.trim()].map((c) => `U${c.codePointAt(0)!.toString(16)}`).join("_")}` : undefined;
  const joined = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join("");
  return /^[a-z]/.test(joined) ? joined : `${lead}${joined}`;
}

/**
 * A resource's default actions, derived from its view (ADR 0030, point 2): `<resource>.create`
 * (the resource's name without its schema)
 * (target none, input the form's values), `<resource>.update` (one row, input the changes) and
 * `<resource>.delete` (one row, confirmed). Their guards are the view's `can`, their words its
 * copy, their executor the provider's writes. Configure one by verb (`{ delete: { confirm } }`)
 * or leave it out (`false`); replace one with your own `defineAction` of the same id through
 * `withActions`.
 *
 * @stability Beta
 */
export function resourceActions<Row extends DataRow>(view: ResourceView<ResourceContract, Row> | AnyView, options: ResourceActionsOptions<Row> = {}): AnyActionDefinition[] {
  const v = view as AnyView;
  const resource = v.resource;
  const prefix = idPrefix(resource);
  const copy = v.definition.copy ?? {};
  const idOf = (row: Row) => encodeRecordKey(v.contract, row as DataRow);
  // The declared key as the provider has it: `1` and `"1"` stay two ids.
  const keyOfRow = (row: Row) => idOf(row);
  const versionArgs = (row: Row) => {
    const version = options.versionOf?.(row);
    return version == null ? {} : { expectedVersion: version };
  };
  const out: AnyActionDefinition[] = [];
  const need = (provider: DataProvider | null): DataProvider => {
    if (!provider) throw new Error(`[${resource}] no data provider: mount a GenesisProvider (or pass one to the runner).`);
    return provider;
  };
  if (options.create !== false) {
    const c = options.create || {};
    out.push(
      defineAction<"none", Row, Partial<Row>, unknown>({
        id: `${prefix}.create`,
        target: "none",
        resource,
        label: c.label ?? copy.create ?? `New ${v.noun}`,
        icon: c.icon ?? "plus",
        available: (_t, viewer) => guardOf(v, v.can("create", viewer)),
        ...(c.confirm ? { confirm: c.confirm } : {}),
        run: async ({ input, provider }) => (await need(provider).create(resource, { data: writableOnly(v, "create", input) as Partial<Row & { id: Identifier }> })).data,
        writes: (result) => (result && typeof result === "object" ? [{ resource, kind: "create", id: encodeRecordKey(v.contract, result as DataRow), record: result as WriteEvent["record"] }] : []),
      }),
    );
  }
  if (options.update !== false) {
    const c = options.update || {};
    out.push(
      defineAction<"one", Row, Partial<Row>, unknown>({
        id: `${prefix}.update`,
        target: "one",
        resource,
        label: c.label ?? copy.form?.editTitle ?? `Edit ${v.noun}`,
        icon: c.icon ?? "pencil",
        available: (row, viewer) => guardOf(v, v.can("update", row, viewer)),
        ...(c.confirm ? { confirm: c.confirm } : {}),
        run: async ({ target, input, provider }) => (await need(provider).update(resource, { id: idOf(target), data: writableOnly(v, "edit", input) as Partial<Row & { id: Identifier }>, ...versionArgs(target) })).data,
        writes: (_result, row) => [{ resource, kind: "update", id: idOf(row) }],
        targetKey: keyOfRow,
      }),
    );
  }
  if (options.delete !== false) {
    const c = options.delete || {};
    const confirm: ConfirmSpec | undefined = c.confirm === false ? undefined : (c.confirm ?? { title: `Delete this ${v.noun}?`, body: "This can't be undone.", confirmLabel: "Delete" });
    out.push(
      defineAction<"one", Row, undefined, unknown>({
        id: `${prefix}.delete`,
        target: "one",
        resource,
        label: c.label ?? `Delete ${v.noun}`,
        icon: c.icon ?? "trash",
        tone: "destructive",
        available: (row, viewer) => guardOf(v, v.can("delete", row, viewer)),
        ...(confirm ? { confirm } : {}),
        run: async ({ target, provider }) => need(provider).deleteOne(resource, { id: idOf(target), ...versionArgs(target) }),
        writes: (_result, row) => [{ resource, kind: "delete", id: idOf(row) }],
        targetKey: keyOfRow,
      }),
    );
  }
  return out;
}

/** What `actionsOfView` takes. @stability Beta */
export interface ActionsOfViewOptions<Row extends DataRow = DataRow> extends Pick<ResourceActionsOptions<Row>, "versionOf"> {
  /**
   * Runs a view action on one row in place of the provider's `runAction`: the screen's own executor
   * (ResourceView's and RecordView's `onAction`). The bulk form runs it per row too, unless the
   * view's `bulk.run` takes the rows itself.
   */
  run?: (name: string, row: Row) => unknown;
}

/**
 * The id `actionsOfView` gives a view's named action: `<resource>.<name as a camelCase segment>`
 * (`"mark paid"` on `invoices` → `invoices.markPaid`); its bulk form is the id with `Many` after.
 * Undefined for a blank name.
 *
 * @stability Beta
 */
export function viewActionId(view: ResourceView<ResourceContract, DataRow> | AnyView, name: string): string | undefined {
  const segment = idSegmentOf(name);
  return segment ? `${idPrefix((view as AnyView).resource)}.${segment}` : undefined;
}

/**
 * A view's named actions (`defineView({ actions })`, ADR 0017 and 0028) as definitions:
 * `<resource>.<name>`, one row, guarded by `can`, run by the provider's `runAction` at the row's
 * version. An action with `bulk` also gets a `many` form, `<resource>.<name>Many`, that runs its
 * own `bulk.run` or the row action per row, reporting each row's outcome.
 *
 * A view's `bulk.run` writes all the rows it's given or none (one database function, one
 * transaction): when it rejects, the run is `failed` for the whole selection and the resource is
 * refreshed. A handler that can't commit all or none runs per row instead (leave out `bulk.run`).
 *
 * @stability Beta
 */
export function actionsOfView<Row extends DataRow>(view: ResourceView<ResourceContract, Row> | AnyView, options: ActionsOfViewOptions<Row> = {}): AnyActionDefinition[] {
  const v = view as AnyView;
  const resource = v.resource;
  const out: AnyActionDefinition[] = [];
  const declared = v.definition.actions ?? [];
  const prefix = idPrefix(resource);
  const taken = new Map<string, string>();
  // An id two actions would share is reported, and the later one left out: one id, one action.
  const claim = (id: string, name: string): boolean => {
    const before = taken.get(id);
    if (before !== undefined) {
      // genesis-allow-console: a development hint about the app's own view definition; nothing failed.
      console.warn(`[genesis-core] actionsOfView(${resource}): "${name}" and "${before}" both make the action id "${id}"; "${name}" is left out. Rename one.`);
      return false;
    }
    taken.set(id, name);
    return true;
  };
  for (const a of v.actions()) {
    const own = declared.find((d: { name: string }) => d.name === a.name);
    const segment = idSegmentOf(a.name);
    if (!segment) {
      // genesis-allow-console: a development hint about the app's own view definition; nothing failed.
      console.warn(`[genesis-core] actionsOfView(${resource}): the action "${a.name}" has no letters or digits for an id, so it's left out.`);
      continue;
    }
    // genesis-allow-console: a development hint about the app's own view definition; nothing failed.
    if (DEFAULT_VERBS.has(segment)) console.warn(`[genesis-core] actionsOfView(${resource}): the action "${a.name}" has the id "${prefix}.${segment}", which is also a default action's (resourceActions): withActions puts it in the default's place, and a registry holding both refuses the second.`);
    const id = `${prefix}.${segment}`;
    if (!claim(id, a.name)) continue;
    const words = a.confirm ? { title: a.confirm, confirmLabel: a.label } : undefined;
    const runOne = async (row: Row, provider: DataProvider | null) => {
      if (options.run) return options.run(a.name, row);
      if (!provider?.runAction) throw new Error(`[${resource}] the data provider runs no actions, so "${a.name}" can't run here.`);
      const version = options.versionOf?.(row);
      return provider.runAction(resource, { id: encodeRecordKey(v.contract, row as DataRow), action: a.name, ...(version == null ? {} : { expectedVersion: version }) });
    };
    out.push(
      defineAction<"one", Row, undefined, unknown>({
        id,
        target: "one",
        resource,
        label: a.label,
        ...(a.description ? { description: a.description } : {}),
        ...(a.icon ? { icon: a.icon } : {}),
        tone: a.destructive ? "destructive" : "default",
        available: (row, viewer) => guardOf(v, v.canAction(a.name, row, viewer)),
        ...(words ? { confirm: words } : {}),
        run: ({ target, provider }) => runOne(target, provider),
        writes: (_result, row) => [{ resource, kind: "update", id: encodeRecordKey(v.contract, row as DataRow), action: a.name }],
        targetKey: (row) => encodeRecordKey(v.contract, row as DataRow),
      }),
    );
    if (!a.bulk || !claim(`${id}Many`, `${a.name}'s bulk form`)) continue;
    const bulkRun = own && typeof own.bulk === "object" ? own.bulk.run : undefined;
    const summary = (row: Row) => v.summary(row).title;
    out.push(
      defineAction<"many", Row, undefined, ItemOutcome[]>({
        id: `${id}Many`,
        target: "many",
        resource,
        label: a.bulk.label,
        tone: a.destructive ? "destructive" : "default",
        ...(a.bulk.confirm ? { confirm: (rows: readonly Row[]) => ({ title: a.bulk!.confirm!.replace("{count}", String(rows.length)), confirmLabel: a.bulk!.label }) } : {}),
        run: async ({ target, provider, viewer }) => {
          if (bulkRun) {
            // The same check as the row action's: a refused row never reaches the app's bulk handler.
            const refused = new Map<Row, string>();
            for (const row of target) {
              const allowed = v.canAction(a.name, row, viewer);
              if (allowed !== true) refused.set(row, allowed);
            }
            const allowedRows = target.filter((row) => !refused.has(row));
            if (allowedRows.length > 0) await bulkRun({ kind: "rows", rows: allowedRows }, viewer);
            return target.map((row) => (refused.has(row) ? { name: summary(row), ok: false, note: refused.get(row) } : { name: summary(row), ok: true }));
          }
          const outcomes: ItemOutcome[] = [];
          for (const row of target) {
            const allowed = v.canAction(a.name, row, viewer);
            if (allowed !== true) {
              outcomes.push({ name: summary(row), ok: false, note: allowed });
              continue;
            }
            try {
              await runOne(row, provider);
              outcomes.push({ name: summary(row), ok: true });
            } catch (error) {
              outcomes.push({ name: summary(row), ok: false, note: error instanceof Error ? error.message : String(error) });
            }
          }
          return outcomes;
        },
        outcome: (result) => result,
        targetKey: (row) => encodeRecordKey(v.contract, row as DataRow),
        writes: (result, rows) => rows.filter((_row, i) => result[i]?.ok || result[i]?.committed).map((row) => ({ resource, kind: "update" as const, id: encodeRecordKey(v.contract, row as DataRow), action: a.name })),
      }),
    );
  }
  return out;
}

/**
 * Defaults with the app's own over them (ADR 0013's Own level): an action of the same id replaces
 * the default in its place; a new id is added after. Two of your own with one id throw.
 *
 * @stability Beta
 */
export function withActions(defaults: readonly AnyActionDefinition[], own: readonly AnyActionDefinition[]): AnyActionDefinition[] {
  const repeated = [...new Set(own.map((a) => a.id).filter((id, i, ids) => ids.indexOf(id) !== i))];
  if (repeated.length) throw new ActionDefinitionError("withActions", repeated.map((id) => `two of your own actions have the id "${id}"`));
  const byId = new Map(own.map((a) => [a.id, a]));
  const out = defaults.map((a) => byId.get(a.id) ?? a);
  for (const a of own) if (!defaults.some((d) => d.id === a.id)) out.push(a);
  return out;
}

// ── The runner ─────────────────────────────────────────────────────────────

/** One step of a run, for the app's analytics (`onActionEvent`). @stability Beta */
export interface ActionEvent {
  readonly id: string;
  readonly phase: "start" | "success" | "error";
  readonly targetCount: number;
  /** From start, on success and error. */
  readonly durationMs?: number;
  readonly error?: unknown;
  /** On success of a bulk run that reports outcomes: how many items weren't done. */
  readonly failedCount?: number;
}

/**
 * What a run came to. A bulk run whose write committed is `done` even when items failed: read
 * `failedCount` (the outcomes not done) to tell "all done" from "some" or "none".
 *
 * @stability Beta
 */
export type ActionResult<TResult = unknown> =
  | { readonly status: "done"; readonly result: TResult; readonly outcomes?: readonly ItemOutcome[]; readonly failedCount?: number; readonly message?: string }
  | { readonly status: "cancelled" }
  | { readonly status: "unavailable"; readonly reason?: string }
  | { readonly status: "failed"; readonly error: unknown; readonly message: string };

/** What `createActionRunner` takes: the seams a platform fills. @stability Beta */
export interface ActionRunnerOptions {
  provider?: DataProvider | null;
  viewer?: Viewer;
  /** Ask the confirm question; answer `true` to go on. Without it, an action that declares `confirm` fails closed: it doesn't run. */
  confirm?: (spec: ConfirmSpec, action: AnyActionDefinition) => Promise<boolean>;
  /** Make keys stale (the query client's `invalidateQueries`, by prefix). */
  invalidate?: (key: InvalidationKey) => void | Promise<void>;
  onActionEvent?: (event: ActionEvent) => void;
  /** The words for a failure. Default the error's own message. */
  messageOf?: (error: unknown) => string;
  now?: () => number;
}

/**
 * Runs actions the one way (ADR 0030, point 3). Typed by the definition: `target` is what its
 * `run` takes (nothing, one item or a list), `input` its input, and the result its `run`'s.
 *
 * @stability Beta
 */
export interface ActionRunner {
  run<A extends AnyActionDefinition>(action: A, ...params: ActionRunParams<A>): Promise<ActionResult<ActionResultOf<A>>>;
  availability<A extends AnyActionDefinition>(action: A, target?: ActionTargetOfDefinition<A>): ResolvedAvailability;
  /** Whether this action is running for this target and input now. */
  isRunning<A extends AnyActionDefinition>(action: A, target?: ActionTargetOfDefinition<A>, input?: ActionInputOf<A>): boolean;
}

const plain = (error: unknown) => (error instanceof Error ? error.message : typeof error === "string" ? error : "That didn't work. Try again.");

// A value JSON can't write (a cycle, a function, a BigInt inside an object) is keyed by its identity instead.
const identityKeys = new WeakMap<object, number>();
let nextIdentityKey = 0;
// A symbol is its own identity: two `Symbol("x")` are two values.
const symbolKeys = new Map<symbol, number>();
function symbolKey(s: symbol): string {
  let key = symbolKeys.get(s);
  if (key === undefined) symbolKeys.set(s, (key = ++nextIdentityKey));
  return `y${key}`;
}
function identityKey(t: object): string {
  let key = identityKeys.get(t);
  if (key === undefined) identityKeys.set(t, (key = ++nextIdentityKey));
  return `#${key}`;
}

/**
 * A value's key by its contents, with each kind tagged so no two kinds meet (`1n` isn't `"1n"`, a
 * Date isn't its string): plain objects by their keys sorted, arrays element by element, a Date by
 * its time. Anything else that's an object (a File, a Blob, a Map, a Set, a class instance, a
 * function) and a cycle are keyed by identity, since their contents don't serialise. Throws what a
 * getter throws.
 */
function encode(value: unknown, stack: object[]): string {
  switch (typeof value) {
    case "undefined":
      return "u";
    case "boolean":
      return value ? "T" : "F";
    case "number":
      return `d${String(value)}`;
    case "bigint":
      return `g${String(value)}`;
    case "string":
      return `s${JSON.stringify(value)}`;
    case "symbol":
      return symbolKey(value);
    case "function":
      return identityKey(value);
  }
  if (value === null) return "n";
  const obj = value as object;
  if (stack.includes(obj)) return identityKey(obj);
  if (obj instanceof Date) return `t${obj.getTime()}`;
  const proto = Object.getPrototypeOf(obj);
  if (!Array.isArray(obj) && proto !== Object.prototype && proto !== null) return identityKey(obj);
  stack.push(obj);
  try {
    if (Array.isArray(obj)) {
      // Every slot, holes included, so `[]` and `Array(1)` stay apart.
      const parts: string[] = [];
      for (let i = 0; i < obj.length; i++) parts.push(i in obj ? encode(obj[i], stack) : "_");
      return `[${obj.length}:${parts.join(",")}]`;
    }
    const record = obj as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${encode(record[k], stack)}`)
      .join(",")}}`;
  } finally {
    stack.pop();
  }
}

/** A value's key; never throws (a getter that throws keys the value by identity). */
function contentKey(value: unknown): string {
  try {
    return encode(value, []);
  } catch {
    return value !== null && (typeof value === "object" || typeof value === "function") ? identityKey(value) : String(value);
  }
}

/**
 * The run-once key: the action, its target and its input. A target item is keyed by the action's
 * `targetKey` (a row's declared key, for the default and view actions), else by all of its contents,
 * never by an `id` alone (an `id` that isn't the resource's key, or repeats, would join two rows);
 * a selection element by element, so its boundaries can't blur.
 */
function runKey(action: AnyActionDefinition, target: unknown, input: unknown): string {
  const keyOf = action.targetKey;
  const itemKey = (item: unknown): string => {
    if (!keyOf) return contentKey(item);
    try {
      return `k${contentKey(keyOf(item))}`;
    } catch {
      return contentKey(item);
    }
  };
  const targetPart = action.target === "none" ? "" : action.target === "many" && Array.isArray(target) ? `[${target.length}:${target.map(itemKey).join(",")}]` : itemKey(target);
  return `${action.id}|${targetPart}|${contentKey(input)}`;
}

/**
 * The one runner every surface uses: availability → input check (`input`'s schema) → confirm →
 * run once per action, target and input (a second press with the same input while it runs gets the
 * same promise; other input is its own run) → outcome → invalidate → `onActionEvent`.
 * Pessimistic: the result is the server's. Never throws: a failure is `{ status: "failed" }` with
 * plain words, for the surface to show.
 *
 * @stability Beta
 */
export function createActionRunner(options: ActionRunnerOptions = {}): ActionRunner {
  const inFlight = new Map<string, Promise<ActionResult<unknown>>>();
  const viewer = options.viewer ?? NO_VIEWER;
  // The clock and the words are the app's too, so neither can turn a result into a rejection.
  const clock = options.now ?? (() => Date.now());
  const now = () => {
    try {
      return clock();
    } catch {
      return Date.now();
    }
  };
  const messageOf = options.messageOf ?? plain;
  const availability = (action: AnyActionDefinition, target?: unknown) => availabilityOf(action, target, viewer);
  const targetCount = (action: AnyActionDefinition, target: unknown) => (action.target === "none" ? 0 : action.target === "one" ? 1 : Array.isArray(target) ? target.length : 0);

  // A step after the write (or an analytics call) that throws is reported to the console and
  // skipped: the write has committed, and saying it failed would invite pressing again.
  const afterCommit = <T>(action: AnyActionDefinition, step: string, fn: () => T): T | undefined => {
    try {
      return fn();
    } catch (error) {
      reportError(error, { source: "core:actions", tags: { action: action.id, step, after: "commit" } });
      return undefined;
    }
  };
  const afterCommitAsync = async (action: AnyActionDefinition, step: string, fn: () => unknown): Promise<void> => {
    try {
      await fn();
    } catch (error) {
      reportError(error, { source: "core:actions", tags: { action: action.id, step, after: "commit" } });
    }
  };
  // Analytics never waits the write, and an async handler that rejects is reported, not left unhandled.
  const event = (action: AnyActionDefinition, e: ActionEvent) =>
    afterCommit(action, "onActionEvent", () => {
      const returned = (options.onActionEvent as ((e: ActionEvent) => unknown) | undefined)?.(e);
      if (returned && typeof (returned as PromiseLike<unknown>).then === "function") {
        Promise.resolve(returned).catch((error: unknown) => reportError(error, { source: "core:actions", tags: { action: action.id, step: "onActionEvent" } }));
      }
    });
  const words = (error: unknown) => {
    try {
      return messageOf(error);
    } catch {
      return plain(error);
    }
  };
  const failed = (error: unknown): ActionResult<unknown> => ({ status: "failed", error, message: words(error) });
  const resourceDefault = (action: AnyActionDefinition): InvalidationKey[] => (action.resource ? [resourceKeys(action.resource).all] : []);
  // A list of keys, each a list itself (`[["projects"]]`, never `["projects"]`); anything else is
  // skipped for the resource's own. An empty list stays empty: the action said nothing goes stale.
  const keyList = (keys: unknown): InvalidationKey[] | undefined => (Array.isArray(keys) && keys.every((k) => Array.isArray(k)) ? (keys as InvalidationKey[]) : undefined);
  const providerKeys = (action: AnyActionDefinition, result: unknown, target: unknown): InvalidationKey[] => {
    const provider = options.provider;
    if (!provider?.invalidates || !action.writes) return [];
    const events = afterCommit(action, "writes", () => action.writes!(result, target as never));
    return Array.isArray(events) ? events.flatMap((e) => relatedKeys(provider, e, undefined)) : [];
  };

  async function perform(action: AnyActionDefinition, target: unknown, input: unknown): Promise<ActionResult<unknown>> {
    // Before the write: any step that throws (a guard, the confirm) is a failure, and nothing ran.
    try {
      const offered = availability(action, target);
      if (offered.state !== "enabled") return { status: "unavailable", ...(offered.state === "disabled" ? { reason: offered.reason } : {}) };
      if (action.target === "many" && (!Array.isArray(target) || target.length === 0)) return { status: "unavailable", reason: "Nothing is selected." };
      // The selection as it is now: the confirm's words and the write cover the same rows, whatever
      // the caller does to its array while the question is open.
      if (Array.isArray(target)) target = [...target];
      // The input is checked first: nobody is asked to confirm a run that would be refused.
      const schema = action.input?.["~standard"];
      if (schema) {
        const checked = await schema.validate(input);
        if (checked.issues) return failed(new Error(checked.issues[0]?.message ?? "That input isn't valid."));
        input = checked.value;
      }
      const spec = typeof action.confirm === "function" ? action.confirm(target as never) : action.confirm;
      if (spec) {
        // Fail closed: an action that asks first never runs where nothing can ask.
        if (!options.confirm) return failed(new Error(`"${action.label}" asks before it runs, and this screen can't ask. Pass a confirm to the runner (useConfirm on the web).`));
        if (!(await options.confirm(spec, action))) return { status: "cancelled" };
      }
    } catch (error) {
      return failed(error);
    }
    const count = targetCount(action, target);
    const started = now();
    event(action, { id: action.id, phase: "start", targetCount: count });
    let result: unknown;
    try {
      result = await action.run({ target: target as never, input: input as never, provider: options.provider ?? null, viewer });
    } catch (error) {
      event(action, { id: action.id, phase: "error", targetCount: count, durationMs: now() - started, error });
      // A write that failed may still have changed something (part of a batch): refresh what it
      // touches, its own keys (a list of them; a function needs the result it didn't get) and its resource's.
      const failedKeys = [...(keyList(action.invalidates) ?? []), ...resourceDefault(action)];
      for (const key of failedKeys) await afterCommitAsync(action, "invalidate", () => options.invalidate?.(key));
      return failed(error);
    }
    // Committed. From here the result is done; each step is guarded on its own.
    const own = keyList(afterCommit(action, "invalidates", () => (typeof action.invalidates === "function" ? action.invalidates(result, target as never) : (action.invalidates ?? resourceDefault(action))))) ?? resourceDefault(action);
    const keys = [...own, ...providerKeys(action, result, target)];
    for (const key of keys) await afterCommitAsync(action, "invalidate", () => options.invalidate?.(key));
    const reported = action.outcome ? afterCommit(action, "outcome", () => action.outcome!(result, target as never)) : undefined;
    const outcomes = Array.isArray(reported) ? reported : undefined;
    const failedCount = outcomes ? outcomes.filter((o) => !o.ok && !o.committed).length : undefined;
    const message = afterCommit(action, "success", () => (typeof action.success === "function" ? action.success(result, target as never) : action.success));
    event(action, { id: action.id, phase: "success", targetCount: count, durationMs: now() - started, ...(failedCount === undefined ? {} : { failedCount }) });
    return { status: "done", result, ...(outcomes ? { outcomes, failedCount } : {}), ...(message ? { message } : {}) };
  }

  return {
    availability: (action, target) => availability(action, target),
    isRunning: (action, target, input) => inFlight.has(runKey(action, target, input)),
    run<A extends AnyActionDefinition>(action: A, ...[target, input]: ActionRunParams<A>) {
      const key = runKey(action, target, input);
      const running = inFlight.get(key);
      if (running) return running as Promise<ActionResult<ActionResultOf<A>>>;
      // Registered before any of the app's code runs (a guard, the confirm, onActionEvent's start),
      // so that code already sees it running and a second run with this key gets this promise.
      const p: Promise<ActionResult<unknown>> = Promise.resolve()
        .then(() => perform(action, target, input))
        .finally(() => {
          if (inFlight.get(key) === p) inFlight.delete(key);
        });
      inFlight.set(key, p);
      return p as Promise<ActionResult<ActionResultOf<A>>>;
    },
  };
}

/**
 * Actions by id, for the palette and the keyboard: `registry.get("team.removeMembers")`. A second
 * action under a taken id throws, so two definitions never answer to one name.
 *
 * @stability Beta
 */
export class ActionRegistry {
  readonly #byId = new Map<string, { action: AnyActionDefinition; owners: number }>();
  /**
   * Registers actions; returns what takes them back. The same definition registered twice is held
   * until both take it back, and each take-back works once.
   */
  register(...actions: AnyActionDefinition[]): () => void {
    const batch = new Map<string, AnyActionDefinition>();
    for (const a of actions) {
      const taken = this.#byId.get(a.id)?.action ?? batch.get(a.id);
      if (taken && taken !== a) {
        const of = (x: AnyActionDefinition) => (x.resource ? ` (resource ${x.resource})` : "");
        throw new ActionDefinitionError(`ActionRegistry ${a.id}`, [`an action with this id is already registered${of(taken)}; this one${of(a)} can't share it. Two resources with the same name in different schemas make the same ids: give one its own actions`]);
      }
      batch.set(a.id, a);
    }
    const mine = [...batch.values()];
    for (const a of mine) {
      const entry = this.#byId.get(a.id);
      if (entry) entry.owners += 1;
      else this.#byId.set(a.id, { action: a, owners: 1 });
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const a of mine) {
        const entry = this.#byId.get(a.id);
        if (!entry || entry.action !== a) continue;
        entry.owners -= 1;
        if (entry.owners <= 0) this.#byId.delete(a.id);
      }
    };
  }
  get(id: string): AnyActionDefinition | undefined {
    return this.#byId.get(id)?.action;
  }
  list(): readonly AnyActionDefinition[] {
    return [...this.#byId.values()].map((e) => e.action);
  }
}

