/**
 * The JSON shape of `genesis inventory --json` (ADR 0030, point 7). Stable: a field is only ever
 * added, and `schema` goes up if one changes meaning. The setup wizard's inventory tab and the MCP
 * tool `inventory` read exactly this.
 *
 * A report, not a gate: nothing here fails a run.
 */

/** The version of this shape. */
export const INVENTORY_SCHEMA = 1;

/**
 * What the inventory says about a resource, an action or a database function, worst first:
 *
 * - `written-around`: app code outside an action writes the table (`.from(t).insert/update/upsert/delete`)
 *   or calls the function itself (`.rpc(fn)`), past the declared path.
 * - `not-served`: with `--check`, the provider's `describe()` refused the resource. Never present
 *   without `--check` (the inventory then says `served: "unchecked"`).
 * - `no-access-rule-test`: a database function it is declared through has no `accessRules` spec in
 *   the app's tests (docs/DATA-ACCESS.md).
 * - `declared`: an action (`defineAction`, `resourceActions`, a view's named action) or the
 *   provider's `writes`/`actions`/`table.write` covers it.
 * - `undeclared`: nothing declares a write for it, and nothing writes it around (read only, or
 *   unused).
 */
export type InventoryStatus = "written-around" | "not-served" | "no-access-rule-test" | "declared" | "undeclared";

/** Every status, worst first: an item's `status` is the first of its `statuses` in this order. */
export const INVENTORY_STATUSES: readonly InventoryStatus[] = ["written-around", "not-served", "no-access-rule-test", "declared", "undeclared"];

/** Where something is in the app: an app-relative POSIX path and a 1-based line. */
export interface InventoryLocation {
  file: string;
  line: number;
}

/** Where the inventory learned a resource exists. */
export type ResourceOrigin = "migration" | "contract" | "view" | "provider" | "action" | "write";

/** One view over a resource (`defineView`). */
export interface InventoryView extends InventoryLocation {
  /** The constant it is assigned to, or null for an unassigned call. */
  name: string | null;
  /** The names of its named actions (`actions: [{ name }]`), in order. */
  actions: string[];
}

/** What the Supabase provider declares for a resource (`createSupabaseProvider(…, { resources })`). */
export interface InventoryProviderResource extends InventoryLocation {
  /** The provider's `access` option: `declared`, or `open` when left out or anything else. */
  access: "declared" | "open";
  /** The read: a view's name, `rpc:<fn>` for a function source, or null when none is declared. */
  source: string | null;
  /** The write functions by verb. */
  writes: { create?: string; update?: string; delete?: string };
  /** The action functions by action name. */
  actions: Record<string, string>;
  /** The table opt-in (`table: { …, why }`), when declared. */
  table: { read: boolean; write: boolean; why: string | null } | null;
}

/** One resource: a table, a contract or a provider resource, by its unqualified name. */
export interface InventoryResource {
  /** The name without its schema (`tasks`). */
  name: string;
  /** The schema a migration creates it in, when one does. */
  schema: string | null;
  origins: ResourceOrigin[];
  /** The migration that creates its table, when one does. */
  table: InventoryLocation | null;
  /** The contract (`defineResource`, or the generated contract) that describes it. */
  contract: InventoryLocation | null;
  views: InventoryView[];
  provider: InventoryProviderResource | null;
  /** The ids of the actions on it (each listed in `actions`). */
  actions: string[];
  /** Whether `resourceActions(view)` gives it its default create, update and delete. */
  defaults: boolean;
  /** The worst of `statuses`. */
  status: InventoryStatus;
  statuses: InventoryStatus[];
}

/**
 * Where an action comes from: `defineAction` (`defined`), a default of `resourceActions`
 * (`default`), or a view's named action (`view`, which `actionsOfView` turns into one).
 */
export type InventoryActionKind = "defined" | "default" | "view";

/** One action, as its id. */
export interface InventoryAction extends InventoryLocation {
  /** `<resource or area>.<verb>`; for a `defineAction` whose id isn't a literal, `?` plus the constant's name. */
  id: string;
  kind: InventoryActionKind;
  /** The resource it acts on, unqualified, when known. */
  resource: string | null;
  /** `none`, `one` or `many`, when known (`defineAction`'s `target`; `one` for a view's; `create` is `none`). */
  target: "none" | "one" | "many" | null;
  /**
   * What runs it: `run` (its own function) or `provider` (the provider's write, or `runAction`).
   * `functions` are the database functions it reaches, as far as the source shows (an `.rpc` in its
   * `run`, or the provider's declared function for its verb or name).
   */
  executor: { kind: "run" | "provider"; functions: string[] };
  /** The event ids it lists in `emits`. */
  emits: string[];
  status: InventoryStatus;
  statuses: InventoryStatus[];
}

/** Where a database function is used in the provider's declarations. */
export type InventoryFunctionUse = "create" | "update" | "delete" | "source" | `action:${string}`;

/** One database function the provider declares (the ones `expectAccessRulesCover` checks). */
export interface InventoryFunction {
  name: string;
  resource: string;
  use: InventoryFunctionUse;
  /** Whether an `accessRules` spec in the app's tests names it (`fn: "<name>"`). */
  accessRuleTest: boolean;
  /** Whether a migration creates it: null when the app has no migrations folder. */
  inMigrations: boolean | null;
  status: InventoryStatus;
  statuses: InventoryStatus[];
}

/** One place app code goes past the declared path. */
export interface InventoryWriteAround extends InventoryLocation {
  kind: "table-write" | "rpc";
  /** The table (`table-write`) or function (`rpc`) named. */
  target: string;
  /** `insert`, `update`, `upsert` or `delete` for a table write; `call` for an rpc. */
  verb: "insert" | "update" | "upsert" | "delete" | "call";
  /** The resource it touches, unqualified, when known (the table, or the resource declaring the function). */
  resource: string | null;
}

/** One domain event (`defineEvent`). */
export interface InventoryEvent extends InventoryLocation {
  id: string;
  resource: string | null;
}

/** `genesis inventory --json`. */
export interface Inventory {
  schema: typeof INVENTORY_SCHEMA;
  /** The app's package.json name, when it has one. */
  app: string | null;
  /** `checked` only with `--check` and a provider whose `describe()` ran; otherwise no item is `not-served`. */
  served: "checked" | "unchecked";
  /** What was read. */
  scanned: { files: number; migrations: number; testFiles: number };
  resources: InventoryResource[];
  actions: InventoryAction[];
  functions: InventoryFunction[];
  writesAround: InventoryWriteAround[];
  events: InventoryEvent[];
  summary: {
    resources: Record<InventoryStatus, number>;
    actions: Record<InventoryStatus, number>;
    functions: Record<InventoryStatus, number>;
    writesAround: number;
  };
  /** Things the inventory couldn't read or decide, in words (an unloadable provider under `--check`, say). */
  notes: string[];
}
