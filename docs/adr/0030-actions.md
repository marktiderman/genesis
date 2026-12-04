# ADR 0030: Actions: one definition for every operation a person runs, and events for the facts they leave

- Status: accepted
- Date: 2026-12-01
- Features: `view-actions`, `cli-inventory`, `row-actions`, `command-registry`, `audit-log`
- Related: ADR 0009 (one resource contract), ADR 0010 (product events), ADR 0013 (the customization
  layer), ADR 0017 (lists: bulk actions), ADR 0020 (the app client layer), ADR 0021 (view types and
  record pages), ADR 0028 (row actions), docs/PACKAGE-STRATEGY.md (M1, M3), docs/FRAMEWORK.md (G1–G6)

## Context

A person changes data in a Genesis app in two ways that don't meet.

- **Create, edit and delete are wired, not declared.** The view describes the form, the guards and
  the words (`ResourceView.form`, `writable`, `can` and `copy.form`, core `resource-view/types.ts`).
  The web runs them through `ResourcePage` and `useResource`; the phone has its own copy
  (`use-native-resource-view.ts`: two `useResource`s, `save` and `remove`). In the row menu they
  are `builtIn` callbacks around the view's actions (ui `list-controls.tsx`, `rowMenu`), so an app
  can't rename, confirm, remove, list or override them the way it can a named action.
- **Named actions (`ViewAction`, ADR 0017 and 0028) are bound to a view and a row.** The runner
  needs both. There is no action on a collection ("close the quarter"), none with input ("move
  to which team"), and no way to run a declared action from a drawer, a wizard or a page header
  without re-implementing the call. The provider path (`runAction`: one database function called
  with `p_id`) takes no arguments; anything richer is a screen's `onAction` switch.
- **Two runners do the same job.** The web's `useListActions` (ui `list-controls.tsx`) and the
  phone's `NativeResourceView` `runAction` each hold the confirm state, the run-once guard, the
  row version, the toast and the refresh. Neither is reusable outside a list.
- **A committed action leaves no named fact.** The Supabase provider reports `runAction` as
  `{ kind: "update" }` and drops the action's name (`supabase-provider.ts`, `runAction`'s
  `committed`). Genesis Data's audit log and outbox record `run:<name>` in the write's
  transaction, but only there; `genesis_events` (ADR 0010) is analytics, closed to clients.
- **Commands are acknowledged as scattered.** PACKAGE-STRATEGY: "Nothing declares an action once
  for the palette, shortcuts, menus and, later, AI tools." `CommandPalette` is a flat
  `{ id, label, onSelect }` list that knows nothing of view actions.

A consumer app shows the cost: one screen of 1,024 lines hand-builds its bulk actions with
`useMutation`, toasts and a local confirm hook, and the doctor says nothing. Its confirm hook and
outcome list were written because Genesis had none; they are promoted into genesis-ui
(`ConfirmDialog`, `useConfirm`, `OutcomeList`) in the change this one stacks on.

`pnpm features find action`: `view-actions` and `row-actions` (the pieces to extend, G2),
`command-registry` (planned: commands from navigation, PR #449) and `audit-log` (planned). None fits
as it is: `ViewAction` is the closest and grows; the others read or record what it declares.

## Decision

1. **`defineAction` in genesis-core, grown from `ViewAction`** (`@marktiderman/genesis-core/actions`,
   foundation layer, no new package).

   <!-- docs-check: skip -->
   ```ts
   defineAction<K, TItem, TInput, TResult>({ // K the target kind, TItem one item's type; usually inferred
     id: "team.removeMembers",       // stable: the mutation key, the audit label, the analytics name, the palette entry
     target: "none" | "one" | "many", // many: `run` gets an array; one is the n=1 case
     resource?: "teams",             // the resource it acts on, when it has one (inventory, invalidation)
     label, description?, icon?, tone?: "default" | "destructive", shortcut?,
     input?: StandardSchemaV1<TInput>,// checked by the runner before run; a generated dialog (stage b)
     form?: unknown,                  // or the app's own dialog component (always allowed)
     available?: (target, viewer) => true | string | { hidden: true } | { disabled: true; reason: string },
     confirm?: ConfirmSpec | ((target) => ConfirmSpec | undefined),
     run: ({ target, input, provider, viewer }) => Promise<TResult>,
     outcome?: (result, target) => ItemOutcome[], // per item: ok, committed with a note, failed
     invalidates?: InvalidationKey[] | ((result, target) => InvalidationKey[]),
     success?: string | ((result, target) => string),
     emits?: readonly EventDefinition[],
     writes?: (result, target) => WriteEvent[], // the rows it wrote: the provider's own keys go stale too
   })
   ```

   **Planned** (`view-actions`): `undo` (opt in: `undo.run({ result, target, provider, viewer })`
   and how long it's offered) and a cancel `signal` for `run`. Stage (a) ships neither, so an
   action declares neither until the runner runs them.

   - `id` is `<resource or area>.<verb>`, camelCase segments. One id is the mutation key, the
     audit label, the `onActionEvent` name and the palette entry; that one id is the layer's
     payoff.
   - `run` gets the app's `DataProvider`, not a database client: screens never reach the database
     (`direct-data-access`). An action defined in the client layer (`src/client/<type>/actions.ts`,
     ADR 0020) may close over the app's own client for a database function the provider doesn't
     model.
   - `available` is a hint for what to draw (hidden, or disabled with its reason), sync and cheap,
     never a security check. `ViewAction.can` is its shorthand: a string is the reason it's
     disabled.
   - **Enforcement is the database's**: row-level security for plain writes, a `security definer`
     function with an explicit check for a domain verb (atomic, one name server-side). The function
     names the action and writes the audit row and its events in the same transaction (point 5).
   - `ViewAction` stays, as an action configured on a view: `defineView({ actions })` keeps taking
     it, and `actionsOfView(view)` turns each into a definition (`id` = `<resource>.<name>`, the name
     made a camelCase segment when it isn't one, "mark paid" → `markPaid`, and an id two would share
     reported with the later one left out; a refused guard is hidden under `refusals: "hide"`,
     `target: "one"`, `run` = the provider's `runAction`, with its `bulk` as the many-row form).
     Nothing an app wrote changes.
   - No new package: a primitive-layer package can't be imported by core, ui and ui-native
     (PACKAGE-STRATEGY's layer rule), so ResourceView couldn't offer default actions.

2. **Every resource has default actions: `resourceActions(view)`** returns `<resource>.create`,
   `<resource>.update` and `<resource>.delete` in the same shape, derived from the view: the form
   (`form(mode)`, `writable`), the guards (`can`), the words (`copy.form` and the delete words) and
   the executor (the provider's `create`, `update` and `deleteOne`, at the row's version).
   Surfaces list the defaults, then the named actions, so the row menu, the swipe, the record
   header, the bulk bar, the palette and AI tools read one list. An app moves up ADR 0013's ladder,
   lowest first:
   - **Configure**: `resourceActions(view, { delete: { confirm, label }, create: false })`, by verb,
     `false` to remove one.
   - **Brand**: `icon`, `tone`.
   - **Compose**: slots for the action's form, its confirm and its menu item.
   - **Adapt**: the executor: the provider (any provider), or an action's own `run`.
   - **Own**: a `defineAction` with the same id in `src/client/<type>/actions.ts` replaces the
     default (`withActions(defaults, own)`); a new id adds one.

3. **One runner, in core.** `createActionRunner({ provider, viewer, invalidate, confirm,
   onActionEvent })` does, in one place, in this order: availability → the input's schema →
   confirm → `onActionEvent` `start` → `run`, once per action, target and input (a second press with
   the same input while it runs gets the same promise; other input is its own run) → on success,
   invalidate (`invalidates`, else the resource's keys, plus the provider's own for what it
   `writes`) → outcome (`failedCount`) → `success` words → `onActionEvent` `success`; on failure,
   `onActionEvent` `error` → invalidate (its listed keys and the resource's). Each event is
   `{ id, phase, targetCount, durationMs?, failedCount?, error? }`. The app wires `onActionEvent` to its analytics; Genesis
   picks no vendor. It is pessimistic: the outcome is the server's. Hooks: `useAction(def)` gives
   `{ run(target, input?), pending, availability(target) }` for a drawer, a wizard or a button;
   `ActionRegistry` finds one by id for the palette and keyboard, which run it through the runner.
   genesis-ui and genesis-ui-native only draw it: the web's `useListActions` runs on it (stage b);
   on the phone (stage c, done) `NativeResourceView` runs every action through it, its form sheet
   saves through the default create and update actions (or the app's own of those ids), and
   Delete runs the delete action. On the web, ResourcePage's create, edit and delete callbacks
   becoming the default actions remains (point 9).
   - The confirm is `ConfirmDialog` / `useConfirm` on the web and the system alert on the phone,
     behind one `confirm(spec) => Promise<boolean>` the runner takes.
   - A bulk run reports per item (`ItemOutcome`: ok, committed with a note, failed with why), and
     the surface shows them in `OutcomeList`, not two toasts that hide which items failed.

4. **Surfaces render definitions** (the web in stage b, the phone in stage c). ResourceView's row menu and bulk bar, RecordView's header,
   NativeResourceView's swipe, long-press menu and screen-reader actions (ADR 0028's
   `useRowActions`) and `CommandPalette` all take the same list. `available` decides hidden, or
   disabled with its reason (ADR 0028's `reason`, which screen readers hear). The palette reads the
   actions whose target the current screen provides (`none` always, `one` on a record's page);
   PR #449's `defineNavigation` adds destinations beside them later, decoupled: actions don't wait
   on it.

5. **`defineEvent` is separate: a committed fact, not an intent.**

   <!-- docs-check: skip -->
   ```ts
   const membersRemoved = defineEvent<{ teamId: string; memberIds: string[] }>({
     id: "team.membersRemoved", resource: "teams", description: "Members left a team.",
   });
   defineAction({ id: "team.removeMembers", emits: [membersRemoved] /* … */ });
   ```

   - An event is a name, a typed payload, and the subject resource and id. Triggers, jobs and other
     apps cause facts too, several actions emit the same fact, and the inventory and AI tools read
     facts on their own; so events are not part of actions, and an action lists what it `emits`.
   - **Planned** (`audit-log`): **recorded in the write's transaction**: the database function that performs the write
     inserts the event, generalising Genesis Data's `audit_log` and outbox into the planned
     `audit-log` feature (a genesis-supabase migration: a `genesis_domain_events` table with
     row-level-security-scoped reads, `auth.uid()` captured). Never from the client after the fact.
   - **Planned** (`audit-log`): **clients subscribe through Realtime as hints**, the way `ResourceChangeEvent` already works:
     a fact makes a query stale, it is never the data. The server consumes through the outbox
     worker or `genesis_jobs`; a bridge may copy chosen facts into `genesis_events` (ADR 0010) for
     analytics.
   - `defineEvent` shares the naming grammar of M1's analytics `defineEvents` and is a different
     kind: domain, not analytics.

6. **Fix: a provider names the action it ran.** `WriteEvent` gains `action?: string`; the Supabase
   provider's `runAction` commits `{ kind: "update", action }` (it dropped the name). `kind` stays
   `"update"`, which is what the row underwent, so an `invalidates(event)` written against it keeps
   working; `onWrite` and `invalidates` can now tell which action committed.

7. **`genesis inventory`** (`cli-inventory`, stage e), the app's own map, generated from code with no
   registry file: resources (a migration's table, a contract, a view, a provider resource) → their
   views → actions (`defineAction`, `resourceActions` defaults, a view's named actions, with their
   executor and the database functions they reach) → the events they emit, and the places app code
   writes around them. Each resource, action and declared function has a status: `declared`,
   `written-around`, `no-access-rule-test`, `undeclared`, and with `--check` (a provider's
   `describe()`) `not-served`. It reuses the doctor's scan, writes Markdown and `--json` (a stable
   schema, exported from `@marktiderman/genesis-cli/inventory` with `buildInventory(root)` for the
   setup wizard's tab), is an MCP tool (`inventory`), and never fails for what it finds
   ([docs/INVENTORY.md](../INVENTORY.md)). **Planned**: the screens that render each view, an HTML
   page, and `genesis client init` writing `actions.ts` (the derived defaults, overrides as
   comments) beside `view.ts`.

8. **Doctor recommendations, shipped at `info`** (`cli-inventory`, with the doctor), read from the
   inventory's scan. Always on and always `info`: they never fail a run, `--strict` included, and
   `doctor.rules` can switch one off but can't raise it. Not guards: they block nothing.
   - `actions/decouple`: a screen writes a table or calls `.rpc(fn)` itself; declare an action.
   - `actions/combine`: two or more resources each repeat create, update and delete by hand with
     no `resourceActions`; use the defaults.
   - `actions/package-verbs`: the app calls a Genesis package client's write method the package
     ships as an action (declared in its package.json `genesis.actions`); run that action.

   **Planned**, proposed here and built only once the maintainer approves them (they would warn):
   - `actions/declared` (warn, `newOnly`): a screen that renders a view while running
     `useMutation`, a literal `bulkActions` array or a local confirm hook.
   - `actions/one-runner`: a screen that calls `provider.runAction` itself.
   - `events/declared`: a `postgres_changes` subscription in a screen.

9. **Staged, beta**: (a) core: `defineAction`, `defineEvent`, `resourceActions`, `actionsOfView`,
   the runner, `useAction` and the `WriteEvent` fix (this change); (b) genesis-ui: ResourceView,
   RecordView and CommandPalette on the runner, `useListActions` replaced, the input dialog
   (**done**: `actions` on ResourceView and RecordView, `ActionsProvider` for the palette,
   `useActionSurface`, an action's `form` as its input dialog; the dialog generated from an
   `input` schema, the board, calendar, inbox and sheet types, and create and edit running as the
   default actions remain);
   (c) genesis-ui-native: NativeResourceView on the runner (**done**: NativeResourceView and the
   record header's menu run every action through `createActionRunner`, take the app's own as
   `actions`, and confirm with the system alert, `nativeConfirm`; a `many` action waits on a
   phone selection bar); genesis-chat's verbs ship as actions too, from
   `@marktiderman/genesis-chat/actions`, and its screens run them through the runner;
   (d) genesis-supabase: the events table and `audit-log`; (e) genesis-cli: `inventory` and the
   `client init` template (**done**: `genesis inventory` and the doctor's recommendations, point
   8; the `client init` template remains). Each stage ships with its tests; an app adopts stage by
   stage.

## Proposals

Not decisions: directions written down for apps to try, adopted into Genesis's packages only by a
later ADR.

- **Commands: one declaration per verb, in the app.** An app may declare each verb once as a
  command: the typed database function that does it, the input schema, and the capability a row
  must hold for a person to run it (one of the row's capabilities as the data source returns them,
  the same facts a view's `can` guards read). From that one declaration the app derives the Genesis
  action (`defineAction`: its target, its `input`, `available` from that capability, `run` calling
  the function), the view's row actions, the provider's create and update rules (`writes`) and its
  MCP tools, so a verb is written once and every surface offers the same thing. Genesis's actions
  stay the runtime every surface runs: a command only produces action definitions and adds no
  second runner, registry or confirm. Nothing in Genesis's packages ships or requires it; it moves
  into a package only once an app has shown the shape holds.

## Glossary

- **Action**: one operation a person runs, declared once with `defineAction`: on nothing (a
  collection or the app), on one record, or on many. Not "command" (the palette is one place an
  action shows), not "mutation" (TanStack's word for the call behind it), not "row action" (ADR
  0028's word for one way a row offers it).
- **Default action**: `create`, `update` or `delete` of a resource, derived from its view.
- **Event**: a fact that committed (`team.membersRemoved`), recorded with the write. Not an
  analytics event (ADR 0010's `genesis_events`), not a `WriteEvent` (the provider's notice, in the
  client, that a write committed).
- **Outcome**: what an action did to one item of a bulk run: done, done with a note, or failed.

## Alternatives

- **A new `genesis-actions` package.** A primitive-layer package can't be imported by core, ui or
  ui-native, so ResourceView couldn't offer default actions. Lost to core.
- **`defineAction` beside `ViewAction`.** Two shapes for one idea drift (ADR 0028 turned down two
  lists for the same reason). Lost to growing `ViewAction` into it.
- **Commands from navigation first (PR #449's `defineNavigation`).** It waits on navigation and
  covers destinations, not operations on data. Kept as the palette's second source, decoupled.
- **Events as part of actions.** Facts also come from triggers, jobs and other apps, and one fact
  has several causes. Lost to `defineEvent` with `emits`.
- **Recording events from the client (`onWrite`).** Unreliable (a closed tab loses it) and
  forgeable. Lost to the write's own transaction.
- **A command bus or event store.** Most writes are plain writes; the layer pays off where one verb
  appears on several surfaces, which a list and record framework already has. No bus.

## Consequences

- Additive: every existing `ViewAction`, `bulk` and `onAction` keeps working. `onAction` is
  deprecated for one window once stage (b) lands, in favour of an action's own `run`, with a
  codemod from the switch statement where it's mechanical.
- A shared-contract change (core types, ResourceView, the provider): it needs an adversarial review
  before triage merges it.
- Apps: definitions in `src/client/<type>/actions.ts` beside `view.ts`; a domain verb's database
  function names the action and records its events in its transaction.
- Later: the doctor rules in point 8 (the maintainer's call), the native confirm adapter, AI tools
  over the same definitions (ADR 0009).
