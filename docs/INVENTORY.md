# The inventory: what an app writes, and how

`genesis inventory` maps an app's resources and actions from its code: which writes are declared
(an action, or the provider's named functions), which go around them, and which declared database
functions have no access-rule test. There is no file to keep: it is read from the code each time,
so it can't drift from it. ADR 0030 (point 7) is where it comes from. Its scan is the registry's
(docs/REGISTRY.md): `genesis inventory` prints the inventory of the same build.

**A report, not a gate.** It never exits non-zero for what it finds, nothing in CI runs it, and the
doctor's recommendations built on it are `info` only (below). It exits non-zero only when it can't
run at all.

## Use

```sh
genesis inventory                 # Markdown (the default; --md says so explicitly)
genesis inventory --json          # the stable JSON below
genesis inventory --check --provider src/provider.ts   # also ask the provider's describe()
genesis inventory -d apps/web -c apps/web/genesis.config.json
```

It reads what `genesis doctor` reads (the folders in `doctor.src`, the default `src`, and the
app's local packages, tests left out), plus `supabase/migrations` (or `doctor.supabase.migrations`)
and the app's test files.

The MCP server (`genesis mcp`) serves the same JSON as the read-only tool `inventory {status?}`;
`status` keeps only the items with one of the statuses given.

## What it reads

| From | It learns |
| --- | --- |
| `create table` / `drop table` in the migrations | the tables, and their schema |
| `create function` in the migrations | whether a declared function exists (`inMigrations`) |
| `defineResource(…)`, including the generated contract | the contracts, by name |
| `defineView(contract, { actions })` | the views over each resource, and their named actions |
| `resourceActions(view, { verb: false })` | the default `<resource>.create`, `.update`, `.delete` |
| `actionsOfView(view)`, a view's `actions` | the view's named actions as `<resource>.<name>` |
| `defineAction({ id, target, resource, emits, run })` | the app's own actions, and the `.rpc(fn)` its `run` calls |
| `defineEvent({ id, resource })` | the events actions emit |
| `createSupabaseProvider(…, { access, resources })` | each resource's `source`, `writes`, `actions` and `table` opt-in |
| tests naming `accessRules` / `AccessRuleSpec` | the functions an access-rule spec covers (`fn: "…"`) |
| `.from("t").insert/update/upsert/delete(…)`, `.rpc("fn")` outside actions | the writes that go around (Storage's `.from(bucket)` is not a table) |

An action's own code (inside `defineAction(…)`, or any file named `actions.ts` or in an `actions/`
folder) is never a write-around: that is where a write belongs. `supabase/` is the database's own
code and isn't read for writes.

## Statuses

Every resource, action and declared function gets `statuses` (all that apply) and `status` (the
worst of them), in this order:

| Status | Means |
| --- | --- |
| `written-around` | app code outside an action writes the table, or calls the function itself |
| `not-served` | only with `--check`: the provider's `describe()` refused the resource |
| `no-access-rule-test` | a database function it's declared through has no `accessRules` spec in the tests |
| `declared` | an action or the provider's `writes`, `actions` or `table.write` covers it |
| `undeclared` | nothing declares a write for it, and nothing writes it around (read only, or unused) |

Without `--check` nothing is `not-served`, and the JSON says `"served": "unchecked"`. With
`--check`, `--provider` names an app module that exports the provider (as `provider` or the
default export); the inventory calls its `describe(resource)` for each resource the provider or an
action names. A module that doesn't load, or a provider with no `describe`, leaves everything
unchecked and says so in `notes`.

## The JSON

The shape is exported as types from `@marktiderman/genesis-cli/inventory` (`Inventory` and the
types it is made of), with `buildInventory(root, options?)`, `inventoryFromScan(scan)`,
`checkServed(inventory, provider)` and `formatInventory(inventory)`. `schema` is `1`; a field is
only ever added, and `schema` goes up if one changes meaning.

```json
{
  "schema": 1,
  "app": "acme-app",
  "served": "unchecked",
  "scanned": { "files": 42, "migrations": 7, "testFiles": 12 },
  "resources": [
    {
      "name": "tasks", "schema": "public",
      "origins": ["action", "contract", "migration", "provider", "view"],
      "table": { "file": "supabase/migrations/20260101000000_init.sql", "line": 1 },
      "contract": { "file": "src/contracts.ts", "line": 2 },
      "views": [{ "name": "tasksView", "actions": ["archive"], "file": "src/views/tasks.view.ts", "line": 3 }],
      "provider": { "file": "src/provider.ts", "line": 3, "access": "declared", "source": "tasks_view",
                    "writes": { "create": "create_task" }, "actions": { "archive": "archive_task" }, "table": null },
      "actions": ["tasks.archive", "tasks.create"],
      "defaults": true,
      "status": "no-access-rule-test", "statuses": ["no-access-rule-test", "declared"]
    }
  ],
  "actions": [
    { "id": "tasks.create", "kind": "default", "resource": "tasks", "target": "none",
      "executor": { "kind": "provider", "functions": ["create_task"] }, "emits": [],
      "file": "src/client/tasks/actions.ts", "line": 12, "status": "declared", "statuses": ["declared"] }
  ],
  "functions": [
    { "name": "archive_task", "resource": "tasks", "use": "action:archive", "accessRuleTest": false,
      "inMigrations": true, "status": "no-access-rule-test", "statuses": ["no-access-rule-test", "declared"] }
  ],
  "writesAround": [
    { "kind": "table-write", "target": "notes", "verb": "insert", "resource": "notes", "file": "src/screens/notes.tsx", "line": 3 }
  ],
  "events": [{ "id": "tasks.assigned", "resource": "tasks", "file": "src/client/tasks/actions.ts", "line": 4 }],
  "summary": {
    "resources": { "written-around": 0, "not-served": 0, "no-access-rule-test": 1, "declared": 0, "undeclared": 0 },
    "actions": { "written-around": 0, "not-served": 0, "no-access-rule-test": 0, "declared": 1, "undeclared": 0 },
    "functions": { "written-around": 0, "not-served": 0, "no-access-rule-test": 1, "declared": 0, "undeclared": 0 },
    "writesAround": 1
  },
  "notes": []
}
```

- `actions[].kind`: `defined` (`defineAction`), `default` (from `resourceActions`) or `view` (a
  view's named action). An app's own `defineAction` with a default's id replaces it, as
  `withActions` does. A `defineAction` whose `id` isn't a string literal is listed as `?<constant>`.
- `actions[].executor`: `run` (the action's own function, and the functions its `run` calls with
  `.rpc`) or `provider` (the provider's declared function for that verb or action name, when there
  is one).
- `functions` are the ones `expectAccessRulesCover` checks: every `writes` entry, every `actions`
  entry and a `source: { rpc }`.
- `notes` says what it couldn't trace: a view whose contract argument isn't a known contract, a
  `resourceActions` whose view isn't a known view, an unloadable provider under `--check`.

It's a light scan of the source, not a type checker: a contract or view passed through several
variables, or a provider's options built from spreads, may not be traced, and `notes` lists what
wasn't.

## The doctor's recommendations

`genesis doctor` reads the same scan for three recommendations. They are always on and always
`info`: they never fail a run, `--strict` included. `doctor.rules` can switch one off (`"off"`);
any other level set there is ignored, so none can be made to fail. The text report gives one
count per rule under "Opportunities" and lists each finding only with `--verbose`; `--json` lists
them with the other findings, by rule id.

| Rule | Recommends |
| --- | --- |
| `actions/decouple` | a screen writes a table itself or calls `.rpc(fn)`: declare the write once as an action (`defineAction` in the client layer's `actions.ts`) and run it with `useAction` |
| `actions/combine` | two or more resources each write two or more of create, update and delete by hand (table writes, `.rpc` of their declared write functions, `provider.create/update/deleteOne("…")`), with no `resourceActions`: one line each gives them the defaults |
| `actions/package-verbs` | the app calls a Genesis package client's write method that the package ships as an action: run the package's action |

A package declares the verbs it ships as actions in its own `package.json`, and the rule reads
nothing else:

```json
{
  "genesis": {
    "actions": {
      "import": "@marktiderman/genesis-chat/actions",
      "clients": ["createChatClient", "useChatClient"],
      "verbs": { "send": "chat.send", "react": "chat.react" }
    }
  }
}
```

`clients` are the factories or hooks the app imports from the package; a call of one of `verbs`
on what they return (`const chat = createChatClient(…); chat.send(…)`, or
`createChatClient(…).send(…)`) is reported with the action id that replaces it. `actions` may be a
list of these.

## Opportunities: the same shape under another name

`genesis registry opportunities` reads the built registry (`genesis registry build`) and proposes
merges: two tables sharing most of their columns, two components sharing most of their props, two
declarations (views, `define*` modules, registry-shaped lists) with the same fields, one list of
labels or ids kept in two places, and two pieces of one type whose names are the same words, a
letter apart, or synonyms. Each opportunity has a kind, the nodes, evidence (the file and line each
was read from), a confidence, a plain-words proposal and a stable id. Nothing merges on its own:
each one is a decision for a person. Like the inventory, it never fails for what it finds.

```sh
genesis registry opportunities            # text, most confident first
genesis registry opportunities --json     # the Opportunity[] JSON
genesis registry opportunities --report   # send them to the configured reporter
genesis registry opportunities --all      # also pairs inside the installed packages
```

Where `--report` sends them is a port: `registry.reporter` in genesis.config.json names a built-in
(`"stdout"`, the default, or `"json"`), or a module of the app's, alone or with options
(`["./scripts/opportunities.ts", { "board": "decisions" }]`). A reporter that files opportunities
somewhere skips the ids it has already filed.

```ts
import { defineOpportunityReporter } from "@marktiderman/genesis-cli/registry/opportunities";

export default defineOpportunityReporter({
  name: "decisions",
  async report(opportunities, { options, log }) {
    for (const o of opportunities) log(`${String(options.board)}: ${o.id} ${o.proposal}`);
  },
});
```

`resolveOpportunities(registry, { scope?, synonyms? })` is the same reading as a pure function.
