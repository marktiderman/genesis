# Genesis glossary

- Status: draft (written by hand; to be generated from a `glossary.json` later)
- Date: 2026-10-29
- Related: [ADR 0005](./adr/0005-package-layers.md) (layers), [ADR 0007](./adr/0007-tenancy.md)
  (tenancy), [REFERENCES.md](./REFERENCES.md)

One word per concept, in code, docs and package metadata. Each term has its definition and the
synonyms not to use for it in Genesis exports and docs. A *scoped* exception is allowed only inside
the package it names. Until a glossary lint exists (planned in warn mode first), reviewers check
new names against this page.

## Structure (the layer model)

| Term | Definition | Don't use |
|---|---|---|
| **package** | one published `@marktiderman/genesis-*` npm package. | library, lib (as a noun), kit. |
| **layer** | a package's dependency rank: `foundation \| primitive \| module \| tooling`. It is used only for packages. | tier (for packages), level. |
| **group** | a package's catalog category: core, data, ai, forms, collaboration, shells, modules. | "Domain blocks", "Platform services", "App shells" (the retired group names), and `category` (as a package field). A collection of people is never a `group` type. Scoped exception: `genesis-chat` "group" for a conversation with more than two members (`kind: "group"`, `isGroup`). |
| **foundation** | the layer every app needs (design-system, core, ui, ui-native, features). |  |
| **primitive** | a package in the primitive layer, a reusable capability that apps and modules compose. | service (as a kind), capability (as a layer), and "primitive" for UI atoms or catalog entries. |
| **module** | an installable mini app (schema, screens, nav, settings) built from the layers below it. | plugin, app (for this), domain block. |
| **block** | the install unit, a `defineBlock` declaration that `genesis add` applies at any layer. Scoped exception: `genesis-forms` "form block" for a definition's items, kept because the definition format is serialized. | extension, add-on. |
| **tooling** | CLI and agent packages. No runtime package imports them. |  |

## UI tiers (inside foundation UI)

| Term | Definition | Don't use |
|---|---|---|
| **tier** | a UI rank inside `genesis-ui` and `genesis-ui-native`: token → element → pattern → layout → data-bound. |  |
| **token** | a design value. | variable, design constant. |
| **component token** | a token a component reads for its size, shape or type (`COMPONENT_TOKENS`: `--control-height`, `--card-shadow`). ADR 0018. |  |
| **part** | a named piece of a component a style can change, marked `data-slot="<name>"` (`THEME_PARTS`). An app's own are `app-<name>`. ADR 0018. | slot (a slot is a fill), selector. |
| **element** | one interaction with no domain words (Button, Tooltip). It was the "primitive" tier. | primitive (for UI), atom. |
| **pattern** | two or more elements in a recurring shape, with no data. | molecule, organism, composite. |
| **layout component** | the layout tier: positions content without knowing what it is (AppShell, DetailPage). An app's **layout** as a look piece is in "Look and feel" below. | template (bare), chrome. |
| **data-bound** | a component that needs a resource contract (ResourceView, RecordView). | smart component, connected component. |
| **component** | any React component, whatever its tier. A generic word, never a tier name. |  |
| **slot / variant** | the two extension points. A slot is a named fill. A variant is a named style or behavior option. | render prop (in docs), flavour, mode (for variants). |
| **reuse / extend / invent** | the one rule for where code goes (FRAMEWORK G1 to G3). Reuse: the Genesis piece as it is. Extend: the Genesis piece with the app's additions (a prop, a variant, a slot, or a wrapper around it). Invent: the app's own piece, when nothing in Genesis does the job. ADR 0013's five levels and EXTENDING.md's rungs are steps inside these three. | eject, fork; gap (for an invention); a parallel piece as a way to customize. |

## Look and feel

The ten pieces of how an app looks and works (ADR 0018). Each combines freely with the others.

| Term | Definition | Don't use |
|---|---|---|
| **record page** | one record shown on its own: opened as a **side peek**, a **center peek** or a **full page** (a view's `open`: `side-peek`, `center-peek`, `page`), on a record page template (`standard`, `document`; ADR 0021). | detail panel, detail page (for this), workspace, modal (for a peek). |
| **custom view** | a screen an app draws itself over a view, while Genesis keeps the view's states, data, URL and permissions. | surface, custom UI, skin. |
| **layout** | how an app is navigated and framed: its navigation (sidebar, rail, top tabs, bottom bar, page tree), its **frame** (flush, inset) and its page templates. In a theme, the `AppShell` options it starts from (`AppThemeLayout`). | skeleton, chrome. |
| **page template** | a ready page layout component (DashboardPage, SettingsPage, FormPage, DetailPage, DocumentPage). | template (bare), page type. |
| **app style** | every component's size and shape, with no colours of its own: component tokens, part styles and raw CSS (`defineAppStyle`, `data-app-style`). Type sizes and weights are a style's. | skin, design system (sites' look rules), theme (for this). |
| **app brand** | an app's colours, typefaces, logo and name (`defineAppBrand`, `data-app-brand`). | brand for corners or spacing (those are the style's). |
| **app theme** | a named bundle: a brand, a style and a layout, each optional (`defineAppTheme`, genesis-ui). | theme for light and dark, skin. |
| **appearance** | light, dark or system: the person's choice (`GenesisThemeProvider`, `data-theme`). | theme, mode, color scheme (except sites' `colorScheme`). |
| **density** | how tightly rows and controls sit: compact, comfortable, spacious (`DENSITY_LEVELS`), the same words in the shell, lists and sites. A theme sets the default; the person's choice wins. | normal, generous (sites' older words, still accepted). |
| **widget** | a small tile on a dashboard or a record page's sidebar (a number, a streak, a mini list), fed by a view. A field's form-control hint is its `control` (core's field schema); its older name `widget` is a deprecated alias (ADR 0021). | gadget, card (for this), tile (in APIs). |
| **template** | always qualified: page template, record page template, site template, Code Connect template, `--template`. | template alone. |
| **surface** | only a coloured ground (a band's `surface`, a brand's surface scale) or an extension's window (`openSurface`). ADR 0009's "surface" is a **channel** (UI, API, AI tool). | surface for a custom view or a page. |

## Data

| Term | Definition | Don't use |
|---|---|---|
| **resource** | the typed contract for one data source a view reads and writes (`defineResource`). | entity, model, collection, schema (for this). |
| **record** | one item of a resource. Use "row" only inside grid and sheet UIs. | entity, item (in APIs), document. |
| **view** | the rules for a resource's list, whatever its view type: scope, filters, sort, paging, selection, permissions, live updates and URL state (`defineView`). How it shows is its **view type**. | list config, table config. Genesis Data's saved grids are **saved views**. |
| **view type** | how a view shows: table, list, grid, board, calendar, gallery, inbox, or one an app registers (`<ResourceView type>`, `defineViewType`, `registerViewType`; ADR 0021). Sheet is planned. | mode (except the `mode` prop, `type`'s alias), list UI, layout (for this). |
| **segment** | a named tab over a list with its own filter and an optional count (`defineView`'s `segments`; ADR 0017). | preset (a screen's fixed columns and filter), saved view (a person's own), tab (for this). |
| **filter** (on a view) | a field a person can narrow a list by, drawn by the platform (`defineView`'s `filters`): choices, a range or "contains". | facet, filter config. |
| **saved view** | a person's or a team's stored list state: segment, filters, search, sort, columns, view type and grouping, stamped with the view's `version`, kept by the app's **saved-view store** (`SavedViewStore`; ADR 0017). | preset, bookmark (for this). |
| **type switcher** | the control that switches a list between the view types its view supports (`ViewTypeSwitcher`, a view's `types`; ADR 0017). | view toggle (ResourcePage's older table, list and grid control), mode picker. |
| **client layer** | an app's own layer over Genesis, in one folder (`src/client/`, `genesis.config.json` `client.dir`): its provider and defaults, its ResourceView wrapper, one view per resource with its appearance, its cells, parts and registered view types (ADR 0020). | surface (a custom view), wrapper folder, app shell (the navigation frame). |
| **record view** | the description of one record's page (`defineRecordView`), which a **record page** renders. | resource workspace (removed earlier; `m.workspace.*` message keys and the `native-resource-workspace-menu` testID still carry it), detail panel. |
| **Genesis Data** | the table and record editor over an app's own tables (`@marktiderman/genesis-data`, `-data-server`, `genesis data init`; ADR 0025). Its exported names (`DataStudio`, `createStudioHandler`), the `genesis_studio` schema and the `genesis_studio_login` role keep the old word. | Data Studio, the studio, genesis-studio (the deprecated package names). |
| **Genesis Studio** | the creator suite: the tools for designing, building, maintaining and supporting an app. Defined when its first tool ships in Genesis (ADR 0025). | Studio for Genesis Data. |
| **table** | a Postgres table. Never used for a resource. |  |
| **data provider** | the implementation behind resources (`DataProvider`, `createSupabaseProvider`). |  |
| **adapter** | an implementation of a Genesis interface for an outside system: a switchboard backend, a storage backend or an AI vendor. | driver, connector (for this), and provider (for AI vendors). |
| **vendor** | an AI model company (Anthropic, OpenAI). It is already used in `genesis-ai` prose. |  |
| **connector** | an outside account linked through `genesis-connect` (OAuth plus secrets). | integration (as a type name). |
| **occurrence** | one dated instance of an event; a repeating series has many (`EventOccurrence`, `expandRecurrence` in core/dates). | instance (in APIs), recurrence (for one of them). |
| **calendar source** | one calendar an event comes from: a provider's calendar, an iCal feed, or an app's own rows through a `CalendarSourceAdapter` (`genesis-calendar`, ADR 0014). A **feed** is only the iCal kind. | feed (for every kind), subscription. |
| **mark** | a note people put on an occurrence or a series they review together: star, hide, hide the series (`genesis-calendar`). | tag, flag (for this). |
| **`*Provider` (component)** | a React context component. The suffix is exempt because it is React's convention. |  |

## Tenancy, people, access

| Term | Definition | Don't use |
|---|---|---|
| **tenant** | the isolation boundary that owns rows (`tenant_id`) and that the feature gate scopes to. | practice, account (for this), team (for this), org (as a type), company (for this), organisation (British spelling). |
| **organization** | what a tenant is, as people say it. A user-facing label an app chooses, never a Genesis type or column (ADR 0007). |  |
| **location** | a place a tenant runs (a site, a campus, a studio): a workspace kind and a table (`location_id`, ADR 0007). It is optional; a tenant with one place never sees the word. |  |
| **workspace** | where the viewer is working: one tenant, a roll-up of several, or personal (ADR 0004, `defineWorkspace`, `WorkspaceScope`). | workspace for Genesis Data UI, for forms-studio's page, or for a pnpm workspace in public API docs. |
| **scope** | the row filter a workspace gives views (`ResourceScope`, `{ tenantId }`, `{ personId }`). | context (for this). Always qualify OAuth scopes as "OAuth scope". |
| **space** | a collab sharing unit with a subject, an audience, roles and visibility (`genesis-collab`, `space_id`). | room, workspace (for this). |
| **user** | an auth login (`userId`). | account (for the login), principal, actor (outside audit logs). |
| **person** | someone in a tenant (staff, a client, a member), with roles there; with or without a login (`personId`, ADR 0007). | contact, client, member (as a type). |
| **viewer** | the user currently looking, with their scope (`Viewer`). | current user, me (in APIs). |
| **member** | a person's role-bearing membership in a tenant or space. |  |
| **profile** | a user's own presentational record (name, avatar). |  |
| **account** | a login's credentials and lifecycle (sign-in, deletion) only. |  |
| **feature** | an entry in `features.ts`: a capability with a status, an owner and acceptance criteria. | capability (as a type), module (for this). |
| **flag** | an exposure switch with an expiry, never authorization. | toggle (as a type), experiment (outside flag kinds). |
| **entitlement** | a record that someone paid for a feature. | license, subscription (as a type). |
| **plan** | an app-defined commercial bundle (`access: { plan }`). | tier (for this). |
| **gate** | the one on/off answer for a feature (`featureOn`, ADR 0001). |  |
| **tenant feature** | a tenant switching off a shipped feature. |  |

## Pages and work

| Term | Definition | Don't use |
|---|---|---|
| **page** | what a web route renders inside the shell. **screen**: the same on native. | view (for a page), panel (for a page). |
| **route** | a URL pattern and its file. |  |
| **nav item** | an entry in the navigation tree (`NavItem`, `BlockNavItem`). | destination (for navigation, which apps use). In Genesis, "destination" means only where a forms submission goes (`genesis-forms/destinations`). |
| **zone** | a navigation area (ADR 0003): a kind of work the viewer enters, named by `zone` on a navigation node (`resolveNavigationZones`). Time zones are always written `timeZone`. | bare `zone` for a time zone in new APIs. `dayIn(zone)` and `resolveZone("scope")` predate this rule. |
| **section** | a titled region of a page: a sites section, a RecordView section, the layout `Section`. They are compatible meanings, so the word is kept. |  |
| **AI task** | a versioned prompt with typed input and output (`defineTask`). Prose always says "AI task", because apps have their own to-do "tasks". |  |
| **job** | background work queued with `enqueueJob`. |  |
| **runner** | a process that drains a queue (jobs, notifications, chat). | worker (except `createOutboxWorker`), daemon. |
| **action** | a user-invoked operation on a record (RecordView `actions`, `runAction`). |  |
| **step** | always qualified: boot step, install step, form step. |  |
| **status vs stability** | a *feature* has a `status` (idea … retired). An exported *symbol* has a `@stability` (Experimental, Beta, Stable, Deprecated). Never mix the two. |  |

## The registry (tooling)

| Term | Definition | Don't use |
|---|---|---|
| **registry** | the generated map of what an app has, written by `genesis registry build` (ADR 0032). A build output: never kept by hand, never committed. The feature registry (`defineFeatures`) is always called that in full. | catalog (the catalog is the CLI's list of needs and primitives), index, manifest. |
| **node** | one thing in the registry, with an id `type:name` (`table:public.orders`, `component:<package>/TimePicker`), a purpose and its options. | entry, item, symbol. |
| **edge** | a typed link between two nodes (`partOf`, `uses`, `actsOn`, `opens`, `gatedBy`), `exact` or `heuristic`. | relation, link (as a type). |
| **gap** | a need nothing in Genesis or the app covers yet. A piece an app invented is not a gap: it is a node of layer `app`. | missing primitive, hole. |
| **collector** | a function that reads one part of an app and returns nodes, edges and notes (`Collector`). Genesis ships the core ones; packages and apps add theirs with `defineCollector`. | scanner (the doctor's file scan is the one scanner), plugin, extractor. |
