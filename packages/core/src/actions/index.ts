// @marktiderman/genesis-core/actions: one definition for every operation a person runs (ADR 0030),
// and the facts they leave. No React: `useAction` is in ./hooks; genesis-ui and genesis-ui-native draw it.

import type { DataProvider, Identifier, InvalidationKey } from "../provider/types";
import { resourceKeys } from "../query-keys";
import type { DataRow, ResourceContract } from "../schema/types";
import { encodeRecordKey } from "../schema/keys";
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
  readonly signal?: AbortSignal;
}

/**
 * A callback that takes the action's result, checked bivariantly in its arguments (as a method
 * is): a list of any actions (`AnyActionDefinition`) then holds every definition, one whose `run`
 * only rejects (its result inferred as `never`) included. The runner only ever passes the result
 * its own `run` returned.
 */
type ResultCallback<A extends unknown[], R> = { bivarianceHack(...args: A): R }["bivarianceHack"];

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
  /** A Standard Schema for its input: the generated dialog (genesis-ui, ADR 0030 stage b). */
  input?: { readonly "~standard": unknown };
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
  /** Opt in: how to take it back, and for how long it's offered. */
  undo?: { run: ResultCallback<[result: TResult], Promise<void>>; windowMs?: number };
}

/** A defined action: frozen. @stability Beta */
export type ActionDefinition<K extends ActionTargetKind = ActionTargetKind, TItem = DataRow, TInput = undefined, TResult = unknown> = Readonly<
  ActionDefinitionInput<K, TItem, TInput, TResult> & { tone: "default" | "destructive" }
>;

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

/** An action id's first part for a resource: its name without the schema (`public.tasks` → `tasks`). */
function idPrefix(resource: string): string {
  return resource.slice(resource.lastIndexOf(".") + 1);
}

/** A view guard's answer as an availability: `true`, or the reason it's disabled. */
function guardOf(allowed: true | string): ActionAvailability {
  return allowed === true ? true : allowed;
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
        available: (_t, viewer) => guardOf(v.can("create", viewer)),
        ...(c.confirm ? { confirm: c.confirm } : {}),
        run: async ({ input, provider }) => (await need(provider).create(resource, { data: (input ?? {}) as Partial<Row & { id: Identifier }> })).data,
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
        available: (row, viewer) => guardOf(v.can("update", row, viewer)),
        ...(c.confirm ? { confirm: c.confirm } : {}),
        run: async ({ target, input, provider }) => (await need(provider).update(resource, { id: idOf(target), data: (input ?? {}) as Partial<Row & { id: Identifier }>, ...versionArgs(target) })).data,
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
        available: (row, viewer) => guardOf(v.can("delete", row, viewer)),
        ...(confirm ? { confirm } : {}),
        run: async ({ target, provider }) => need(provider).deleteOne(resource, { id: idOf(target), ...versionArgs(target) }),
      }),
    );
  }
  return out;
}

/**
 * A view's named actions (`defineView({ actions })`, ADR 0017 and 0028) as definitions:
 * `<resource>.<name>`, one row, guarded by `can`, run by the provider's `runAction` at the row's
 * version. An action with `bulk` also gets a `many` form, `<resource>.<name>Many`, that runs its
 * own `bulk.run` or the row action per row, reporting each row's outcome.
 *
 * @stability Beta
 */
export function actionsOfView<Row extends DataRow>(view: ResourceView<ResourceContract, Row> | AnyView, options: Pick<ResourceActionsOptions<Row>, "versionOf"> = {}): AnyActionDefinition[] {
  const v = view as AnyView;
  const resource = v.resource;
  const out: AnyActionDefinition[] = [];
  const declared = v.definition.actions ?? [];
  for (const a of v.actions()) {
    const own = declared.find((d: { name: string }) => d.name === a.name);
    const id = `${idPrefix(resource)}.${a.name}`;
    const words = a.confirm ? { title: a.confirm, confirmLabel: a.label } : undefined;
    const runOne = async (row: Row, provider: DataProvider | null) => {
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
        available: (row, viewer) => guardOf(v.canAction(a.name, row, viewer)),
        ...(words ? { confirm: words } : {}),
        run: ({ target, provider }) => runOne(target, provider),
      }),
    );
    if (!a.bulk) continue;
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
      }),
    );
  }
  return out;
}

/**
 * Defaults with the app's own over them (ADR 0013's Own level): an action of the same id replaces
 * the default in its place; a new id is added after.
 *
 * @stability Beta
 */
export function withActions(defaults: readonly AnyActionDefinition[], own: readonly AnyActionDefinition[]): AnyActionDefinition[] {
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
}

/** What a run came to. @stability Beta */
export type ActionResult<TResult = unknown> =
  | { readonly status: "done"; readonly result: TResult; readonly outcomes?: readonly ItemOutcome[]; readonly message?: string }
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

/** Runs actions the one way (ADR 0030, point 3). @stability Beta */
export interface ActionRunner {
  run<TResult>(action: AnyActionDefinition, target?: unknown, input?: unknown): Promise<ActionResult<TResult>>;
  availability(action: AnyActionDefinition, target?: unknown): ResolvedAvailability;
  /** Whether this action is running for this target now. */
  isRunning(action: AnyActionDefinition, target?: unknown): boolean;
}

const plain = (error: unknown) => (error instanceof Error ? error.message : typeof error === "string" ? error : "That didn't work. Try again.");

// A target with no id that JSON can't write (a cycle, a BigInt) is keyed by its identity instead.
const identityKeys = new WeakMap<object, number>();
let nextIdentityKey = 0;
function identityKey(t: object): string {
  let key = identityKeys.get(t);
  if (key === undefined) identityKeys.set(t, (key = ++nextIdentityKey));
  return `#${key}`;
}

function targetKey(action: AnyActionDefinition, target: unknown): string {
  // Never throws: an `id` getter, a string conversion or JSON that throws falls back to the
  // target's identity, so `run` always returns its promise.
  const keyOf = (t: unknown) => {
    try {
      if (t && typeof t === "object" && "id" in t) return String((t as { id: unknown }).id);
      return JSON.stringify(t ?? null);
    } catch {
      // A primitive JSON refuses (a BigInt) keys by its value, so 1n and 2n stay apart.
      return t && typeof t === "object" ? identityKey(t) : String(t);
    }
  };
  if (action.target === "many") return `${action.id}:[${(Array.isArray(target) ? target : []).map(keyOf).join(",")}]`;
  return `${action.id}:${action.target === "none" ? "" : keyOf(target)}`;
}

/**
 * The one runner every surface uses: availability → confirm → run once per action and target (a
 * second press while it runs gets the same promise) → outcome → invalidate → `onActionEvent`.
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
      console.error(`[genesis-core] action "${action.id}": ${step} threw after the write committed:`, error);
      return undefined;
    }
  };
  const afterCommitAsync = async (action: AnyActionDefinition, step: string, fn: () => unknown): Promise<void> => {
    try {
      await fn();
    } catch (error) {
      console.error(`[genesis-core] action "${action.id}": ${step} threw after the write committed:`, error);
    }
  };
  const event = (action: AnyActionDefinition, e: ActionEvent) => afterCommit(action, "onActionEvent", () => options.onActionEvent?.(e));
  const words = (error: unknown) => {
    try {
      return messageOf(error);
    } catch {
      return plain(error);
    }
  };
  const failed = (error: unknown): ActionResult<unknown> => ({ status: "failed", error, message: words(error) });

  async function perform(action: AnyActionDefinition, target: unknown, input: unknown): Promise<ActionResult<unknown>> {
    // Before the write: any step that throws (a guard, the confirm) is a failure, and nothing ran.
    try {
      const offered = availability(action, target);
      if (offered.state !== "enabled") return { status: "unavailable", ...(offered.state === "disabled" ? { reason: offered.reason } : {}) };
      if (action.target === "many" && (!Array.isArray(target) || target.length === 0)) return { status: "unavailable", reason: "Nothing is selected." };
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
      // A write that failed may still have changed something (part of a batch): refresh what it touches.
      if (action.resource) await afterCommitAsync(action, "invalidate", () => options.invalidate?.(resourceKeys(action.resource!).all));
      return failed(error);
    }
    // Committed. From here the result is done; each step is guarded on its own.
    const keys = afterCommit(action, "invalidates", () => (typeof action.invalidates === "function" ? action.invalidates(result, target as never) : (action.invalidates ?? (action.resource ? [resourceKeys(action.resource).all] : [])))) ?? (action.resource ? [resourceKeys(action.resource).all] : []);
    for (const key of keys) await afterCommitAsync(action, "invalidate", () => options.invalidate?.(key));
    const outcomes = action.outcome ? afterCommit(action, "outcome", () => action.outcome!(result, target as never)) : undefined;
    const message = afterCommit(action, "success", () => (typeof action.success === "function" ? action.success(result, target as never) : action.success));
    event(action, { id: action.id, phase: "success", targetCount: count, durationMs: now() - started });
    return { status: "done", result, ...(outcomes ? { outcomes } : {}), ...(message ? { message } : {}) };
  }

  return {
    availability,
    isRunning: (action, target) => inFlight.has(targetKey(action, target)),
    run<TResult>(action: AnyActionDefinition, target?: unknown, input?: unknown) {
      const key = targetKey(action, target);
      const running = inFlight.get(key);
      if (running) return running as Promise<ActionResult<TResult>>;
      const p = perform(action, target, input).finally(() => {
        if (inFlight.get(key) === p) inFlight.delete(key);
      });
      inFlight.set(key, p);
      return p as Promise<ActionResult<TResult>>;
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
  readonly #byId = new Map<string, AnyActionDefinition>();
  register(...actions: AnyActionDefinition[]): () => void {
    const batch = new Map<string, AnyActionDefinition>();
    for (const a of actions) {
      const taken = this.#byId.get(a.id) ?? batch.get(a.id);
      if (taken && taken !== a) throw new ActionDefinitionError(`ActionRegistry ${a.id}`, ["an action with this id is already registered"]);
      batch.set(a.id, a);
    }
    for (const a of actions) this.#byId.set(a.id, a);
    return () => {
      for (const a of actions) if (this.#byId.get(a.id) === a) this.#byId.delete(a.id);
    };
  }
  get(id: string): AnyActionDefinition | undefined {
    return this.#byId.get(id);
  }
  list(): readonly AnyActionDefinition[] {
    return [...this.#byId.values()];
  }
}

