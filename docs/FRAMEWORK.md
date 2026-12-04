# The Genesis Way

Why Genesis exists, how we decide where code goes, and the layered contract that decides what
belongs in Genesis at all. Read this before you build anything, in Genesis or in an app on it.

- **Part 1, the Genesis way:** the purpose, the decision rule (reuse, extend, invent), what
  counts as config and what counts as custom code, and how an invention moves up into Genesis.
- **Part 2, the layered contract:** the package layers, the UI tiers inside the foundation, the
  rules, and what is explicitly out.

`docs/component-reference.md` is the inventory. This document is the rule that decides whether
the next thing added to that inventory belongs there at all.

---

# Part 1 — The Genesis way

## The purpose

Genesis exists so that every app built on it writes as little custom code as possible.
Everything an app needs again and again lives in Genesis once, and every app reuses it. An app
configures what Genesis gives it, extends it where it needs to, and invents only what is truly
its own.

## In Mark's words

The rule below comes from this, as Mark put it:

> What is custom code? What's the difference between custom code and configuration?
>
> Anytime you are adding in with a slot, choosing a variant, or populating functions with variables
> and configuration, that should be called config. That's how I consider that config, and I still
> consider that no-code.
>
> Custom code is when we are recreating the header, or we're recreating a button, or rewriting
> something from scratch. Anytime we're writing something out that already exists somewhere else,
> or should exist somewhere else. That's why we have reuse, extend, invent.
>
> Think of it as: anytime we're doing full custom code, we're inventing something. And inventing is
> possible. Inventing is actually needed at times. That's how all this even started. Everything
> starts with an invention, but we just don't want to go there first.
>
> You want to ask, "Can we reuse first?" If so, do it. If we can't reuse what's already there, is
> there a way to extend it? Maybe we add a variant to it, or we add a different something to go work
> with a slot, or we create a component based on another component. If those don't work, then we
> invent it, and we first invent in the client app.
>
> Again, we still want to be wise about what we're writing, how we're writing our code, and being as
> clean as possible. At some point, we're going to say, "Oh, this actually would benefit us multiple
> times inside of our current client app." Then we would make it a component inside the client app.
>
> Let's just say there's something that one app needs that really doesn't need to ship to Genesis
> yet. It's a custom component for coaching your growth. The worksheet component really is: as we
> start dialing into that next, there's going to be some real power there that we might really
> customize for that app that never needs to go to Genesis.
>
> For instance, as we're building out the course builder and the lessons, as we decide, "Hey, we
> actually want a whole learning package inside of Genesis," then it makes sense to move that
> component all the way up to Genesis. Now we're actually inventing something inside of Genesis, but
> from now on, all the other client apps will be able to reuse that, possibly extend it, and then
> possibly invent.
>
> It's really the Genesis way, and it's what we're trying to do here: the purpose of Genesis.

And on 2026-11-11, after an agent in a consumer app first treated the app's own components as
a breach, then kept them as copies beside Genesis parts that did the same job:

> REUSE genesis primitives first. EXTEND genesis primitives with slots etc. and your own
> extensions. INVENT your own screens and primitives in the client app. Customize and use them
> to your heart's content, and recommend them to genesis if you think that would be helpful.
>
> I want the client apps […] to invent their own customizations and primitives as needed
> without any limits.
>
> If they are close and share the same JTBD, then extending them or adding a customize layer on
> top would be a better fit, versus creating parallel structures.

The same day's other lesson: that agent had called pieces missing that Genesis had. It had
looked at two pages of the library, and the app was thirty releases behind. So before deciding
Genesis lacks something, look at all of it, and check the app is on a current release.

## The rule: reuse, then extend, then invent

Ask these in order, every time, before writing code.

| ID | Principle | What it means |
|---|---|---|
| **G1 Reuse** | Can we reuse what's already there? If so, do it. | Use the Genesis component, hook, layout or provider as it is, configured with its props. |
| **G2 Extend** | If we can't reuse it, is there a way to extend it? | Add a variant, fill a slot, pass a function or configuration, or build a component based on another component: the app's own wrapper around the Genesis piece, with its additions on top. When a Genesis piece is close and does the same job, this is the answer, never a parallel piece beside it. |
| **G3 Invent, in the app first** | If those don't work, invent it, first inside the client app. | Inventing is allowed and sometimes needed. Everything starts with an invention; we just don't go there first. An app invents its own screens and components as it needs them, without a limit, and nothing has to be written up or approved by Genesis first. Recommending one to Genesis is welcome when it would help other apps, never required. |
| **G4 Promote when it pays** | When an invention would benefit us several times, give it a home one level up. | Used in several places in one app: make it a component inside that app. Wanted by many apps, or a capability Genesis decides to own (a learning package, say): move it into Genesis. |
| **G5 Never recreate** | Don't write out something that already exists somewhere else. | Recreating a header, a button or a page layout is the one kind of code Genesis is here to remove. The test is the job: when Genesis has a piece that does the same job, reuse or extend it. When nothing does that job, building it is an invention (G3), not a recreation. |
| **G6 Be wise and clean** | Whatever we write, write it as cleanly as possible. | Config is still code people read. An invention is held to the same standard as Genesis itself. |

In reviews, cite the ID ("this recreates `PageHeader`, G5") rather than re-arguing the rule.

## Config or custom code

| It is… | When you… | Counts as custom code? |
|---|---|---|
| **Config** (no-code) | choose a variant, fill a slot, set props, pass functions, variables or configuration to a Genesis component, hook or provider, describe a resource, a form or a feature | No |
| **An extension** | build a component on Genesis primitives through their extension points (slots, variants, a wrapper that composes them) | No, as long as it doesn't recreate what it extends |
| **An invention** | write something new that doesn't exist anywhere yet, because reuse and extension didn't fit | Yes, and that's allowed: say why in the PR |
| **A recreation** | write out something Genesis or another package already has a piece for: the same job, built again beside it | Yes, and the target is zero |

## One rule, three words

Reuse, extend and invent are the words. Other pages name finer steps inside them, and each maps
onto one of the three:

| The rule | [ADR 0013](./adr/0013-customization-layer.md)'s levels | [EXTENDING.md](../packages/ui/EXTENDING.md) | In a Figma app file ([FIGMA-GUIDELINES](./FIGMA-GUIDELINES.md)) |
|---|---|---|---|
| **Reuse** (G1) | 1 Configure, 2 Brand | rung 1, the pattern | a library instance, set through its properties, in the app's Brand mode |
| **Extend** (G2) | 3 Compose, 4 Adapt | rungs 2 to 4 (slots, the primitives, the hook), or a wrapper | an app component that wraps the library instance |
| **Invent** (G3) | 5 Own | your own component | an app component of its own |

The promotion ladder further down answers a different question: not how to build a thing, but
where an invention lives once it exists.

**Measuring custom code.** An app's custom code is its inventions plus its recreations, never
its config. Track both, separately: inventions show where an app is genuinely its own (and
which might be worth promoting); recreations show where Genesis isn't being used, or has a gap.
`genesis doctor` already flags several kinds of recreation (raw HTML in place of Genesis
components, exports that shadow Genesis's, hard-coded colors), and the native rule pack flags
screens that don't use a Genesis screen layout. Each Genesis package also declares the
primitives it owns and the doctor enforces them in every app that installs it: data screens
that hand-build a list instead of a view rendered by `ResourceView` (and the app wrappers around
those tables), record views that assemble their own header instead of `RecordView`, and
direct data access (`supabase.from`, `.rpc`) in screens instead of the view and the resource's
provider. `genesis catalog` lists every such rule. To hold new code to them while old code
moves screen by screen, list them in `doctor.ratchet` and run the doctor with `--base` (a rule
its package declares `newOnly` ratchets without the list); otherwise existing findings stay
warnings, which `--strict` fails.

## Where an invention lives: the promotion ladder

| Rung | Where | When it moves up |
|---|---|---|
| **1 · In the feature** | inside the one screen or module that needs it | It would benefit the app in several places. |
| **2 · In the app** | an app component, built on Genesis primitives | More than one app wants it, or we decide Genesis should own the capability. |
| **3 · Genesis, experimental** | a Genesis package, marked experimental, with no stability promise | It has an owner, tests, accessibility and docs, and an app has replaced its own copy with it. |
| **4 · Genesis, stable** | a Genesis package, in the reference catalogue, checked by `genesis doctor` | — |

Some inventions stay on rung 2 forever, and that's right: a component made for one app's own
domain (a coaching worksheet, say) may never need to go to Genesis. Promote on purpose, not by
default. When something moves up, the app deletes its own copy in the same change.

When an invention moves into Genesis, it becomes something every other app can reuse, extend,
and only then invent around. That's the loop, and it's the point.

## How this stays true

- **In code review:** the pull request template asks what you reused and why extending didn't
  fit. Cite the principle IDs above.
- **In tools:** `genesis features find <term>` searches what exists before you build;
  `genesis doctor` flags recreations in apps; the repo's own lint rules guard Genesis.
- **On both platforms:** every genesis-ui component has a genesis-ui-native twin, or the
  reverse, or `ui-parity.json` records why. A twin is `X` ↔ `NativeX` (or the same name, for page
  layouts), or a pair listed in its `twins`. A gap is either platform-shaped (a right-click menu,
  pull to refresh), which the reason explains, or `notYet:` with what's missing. Remove an entry
  once its twin exists.
- **For agents:** `AGENTS.md` (which `CLAUDE.md` loads) points every agent here first.
- **Changing this document:** it changes by pull request like code. Changing a principle needs
  Mark's sign-off and a line in the pull request saying what changed and why. Part 2 records
  its own corrections in place rather than quietly rewriting them; Part 1 does the same.

---

# Part 2 — The layered contract

What Genesis is, what belongs in it, and — just as importantly — what does not.

## What it is, in one sentence

**Packages in layers (foundation → primitives → modules, with tooling beside them), and inside
the foundation's UI a tier stack (tokens → elements → patterns → layouts → data-bound), where
each may only depend downward, and every concept has exactly one home.**

The goal is not "more components." It is **the least custom code per application**, across
many applications, without every application inheriting our maintenance burden.

---

## Why layering is the whole design

Genesis is meant to serve many projects, including projects we do not own. That changes the
arithmetic on every decision:

- A bug in a primitive is a bug in every consumer, and we cannot hotfix their deploys.
- A breaking change is a migration multiplied by the number of consumers.
- A concept with two implementations becomes two divergent implementations, on their
  schedule, not ours.

So layering is not filing tidiness. It is the mechanism that keeps those three costs bounded
as the consumer count grows, and it gives a stranger four honest entry points at four levels
of commitment:

| I want… | I take | I commit to |
|---|---|---|
| your look | tokens | nothing |
| your components | + elements | React + Tailwind |
| your page structure | + patterns, layouts | our composition opinions |
| your whole app skeleton | + data-bound | our resource contract |

A consumer can stop at any rung. That is the product.

---

## Package layers

Every package says where it sits in its package.json (`genesis.layer`, `genesis.group`), and CI
fails when a dependency points the wrong way (`pnpm check:package-layers`;
[PACKAGE-STRATEGY.md](./PACKAGE-STRATEGY.md#layers) has the full placement).

| Layer | What it is | May depend on |
|---|---|---|
| **Foundation** | What every app needs: design-system, core, ui, ui-native, features | foundation only |
| **Primitives** | A capability an app or a module composes: data, AI, forms, collaboration, the native and extension shells, the umbrella | foundation and other primitives |
| **Modules** | A mini app with its own tables, screens, nav entries and settings, installed with `genesis add` and switched on per tenant: sites, support, product | foundation, primitives, and only the modules it lists in `genesis.module.requiresModules` |
| **Tooling** | The CLI and agent rules | anything; no runtime package imports it |

Presented simply: **level 1 is the foundation and the primitives; level 2 is the modules built
from them.** The test for where a package goes: if another package or app embeds it as a part,
it is a primitive; if someone installs it and gets a working product surface to switch on for
tenants, it is a module. A **block** stays the install unit at every layer (primitives ship
blocks too: push, notifications, ai-providers); a module is a package of blocks that together
form a mini app. Which plan unlocks a module is the app's decision, in its own `features.ts`,
never the package's.

## The UI tiers

Inside the foundation's UI packages (`genesis-design-system`, `genesis-ui`, `genesis-ui-native`),
components sit in tiers. *Elements* is the tier this document called "primitives" before
2026-10-29; the word "primitives" now means the package layer above.

| Tier | Job | Admission test | Leans on | Banned from it |
|---|---|---|---|---|
| **Tokens** | Values | Is it a value, not a component? | **nothing** | React, JSX, behavior |
| **Elements** | One interaction | Does it do exactly one thing, with no domain vocabulary? | Radix · CVA · a focused third-party lib | Domain words, data fetching, layout opinions |
| **Patterns** | Compose elements | Does it combine 2+ elements into a recurring shape? | elements only | Data fetching, routing |
| **Layouts** | Page structure | Does it position things without knowing what they are? | elements, patterns | Domain, data |
| **Data-bound** | Bind to a resource | Does it need a resource contract to be useful? | TanStack Query · RHF + zod · adapters | Direct DB/HTTP outside an adapter |

### The test that does the most work

**Domain vocabulary.** An element that knows the words `onTrack`, `atRisk`, `engagement` or
`quarterlyGoal` is not an element — it is a pattern. This is the test that most often catches a
component filed one layer too low, and a component filed too low is how a second
implementation gets born: the next person needing that shape doesn't find it where they
look, so they write another.

---

## The rules

### 1. One home per concept

Before adding anything, **name the question it answers.** If an existing component answers
that question, extend it instead. `Badge` answers *"what colour is this?"* and `StatusBadge`
answers *"what does this business state look like?"* — different questions, so both may live.
Whereas root `EmptyState` and `/data` `EmptyState` answered the *same* question, which is why
one had to become a deprecated alias of the other.

### 2. Downward dependencies only

An element importing a pattern is a build error, not a review comment — the rule that stops
the tiers fusing into mud. Between packages it is **machine-checked**: `pnpm
check:package-layers` reports when a foundation package uses a primitive, a primitive uses a
module, a module uses a module it doesn't declare, a runtime package uses tooling, or packages
form a cycle (it fails CI only when a module's skill wouldn't ship). Inside `genesis-ui` the
element→pattern→layout direction is **not machine-checked yet**. Step 4 below tracks that half.

### 3. Behavior belongs to Radix

Focus management, keyboard interaction, portals, ARIA relationships, dismissal — **Radix**.
Hand-rolling any of those requires a written justification in the file.

This is the inverse of how the package grew, and the cost is not theoretical: `Tooltip`
shipped `role="tooltip"` with no `id` and no `aria-describedby`, so a screen-reader user
focusing the trigger saw it open and heard nothing. Radix has done that association since day
one, along with the portal, collision detection, delay and dismissal ours still lacks.

### 4. Don't rebuild the ecosystem

Forms → `react-hook-form` + `zod`. Server state → `@tanstack/react-query`. Dates →
`date-fns` + `react-day-picker`. Toasts → `sonner`. Charts → `recharts`. Icons →
`lucide-react`. Command → `cmdk`.

Genesis's value is **composition and opinion**, not reimplementation. Every library we
re-implement is code we own across every consumer, forever.

The one exception is form *products* (feedback, surveys, exercises, onboarding, intake):
`@marktiderman/genesis-forms` owns its state, because values, visibility, navigation and
validation there are one reactive graph that must also run on the server. CRUD forms
(`ResourceForm`) stay on `react-hook-form` + `zod`. See [FORMS.md](./FORMS.md).

### 5. Additive by default, one deprecation window

At many consumers a breaking change is many migrations. New capability ships additively;
removals ship as a deprecated alias that survives until the next major. The `EmptyState`
convergence is the reference implementation of this: source-compatible, visually changed,
documented as such.

### 6. A dependency is declared where it is imported

If `genesis-ui` doesn't import it, `genesis-ui` doesn't declare it. Duplicate declarations
across packages are the same overlap problem one level up, and they make every consumer
install things they never use.

### 7. A name says what kind of thing it is

Accepted 2026-10-29 (R5). An export's prefix tells a reader, and an agent, what it does before
they open it:

| Prefix | Means | Example |
| --- | --- | --- |
| `define*` | A checked, frozen declaration, made once at module scope | `defineView`, `defineTask`, `defineBlock`, `defineAction` |
| `create*` | A runtime instance: a client, a store, a handler, a provider | `createSupabaseProvider`, `createAiHandler` |
| `use*` | A React hook | `useResourceForm`, `useWorkspace` |
| `with*` | A wrapper that returns the same kind of thing it takes | `withGenesis` |
| `is*`, `has*`, `to*`, `parse*` | A pure check or conversion | `isColorScale`, `toRecords` |
| `resolve*` | A pure computation over a registry or config | `resolveBlocks`, `resolveThemeRoles` |
| `register*` | A side effect that registers into a registry | `registerSection` |

`build*`, `new*` and `make*` are not used for new exports: a declaration is `define*`, an
instance `create*`, a pure result `to*` or `resolve*`. Factory suffixes follow the same idea:
`…Handler` (Request → Response), `…Provider`, `…Adapter`, `…Store`, `…Client`, `…Runner`,
`…Sink`. The check (`pnpm check:export-prefixes`, CI on pull requests) reads only exports a pull
request adds, so nothing existing is renamed; an old name moves only through a deprecated alias.

A package's writes are actions ([ADR 0030](./adr/0030-actions.md)): each verb a person runs is a
`defineAction` definition, run through genesis-core's one runner (`createActionRunner`,
`useAction`), so its screens, an app's own screens, the palette and AI tools run the same thing.
A resource's are `resourceActions(view)` and `actionsOfView(view)`; genesis-chat's are
`chatActions(client)` from `@marktiderman/genesis-chat/actions` (`chat.send`, `chat.pin`,
`chat.deleteForMe`…), which its own web and native
screens run.

## Native screens follow iOS

Every Genesis native app gets these by default, and `genesis doctor` holds new screens to them
(ui-native's rules `screens-use-native-header` and `tab-bar-hidden-per-screen`). They follow
Apple's Human Interface Guidelines for navigation bars, tab bars and lists.

1. **The header is the stack's own.** A screen never hides the header to draw a title bar, a back
   button or a search field of its own. `ScreenContainer`'s `header` sets the native header from
   inside the screen (through `GenesisModules.router.StackScreen`, expo-router's `Stack.Screen`):
   a large title that collapses on scroll on a top-level screen, a standard one (`large: false`)
   on a drill-down, header buttons as native items (`headerRightItems`, react-native-screens'
   `unstable_headerRightItems`) and search as the system field (`search`, its
   `headerSearchBarOptions`, with iOS 26's `placement: "integrated"`). `composeHeaderOptions`
   gives the same options for a `<Stack.Screen options>` of your own. Full-screen media
   (`NativeLightbox`, `NativeFullScreenModal`) and sign-in (`AuthScreen`) are the exceptions.
2. **The tab bar hides per screen, never by hand.** Top-level screens show it. A drill-down or an
   immersive screen (a conversation, a viewer) may hide it while it's focused:
   `<ScreenContainer tabBar="hidden">` or `useHideTabBar()`, with `TabBarVisibilityProvider` around
   the tab navigator, as UIKit's `hidesBottomBarWhenPushed`. It follows focus through
   `GenesisModules.router`; without it a screen never hides the bar. The stack keeps the back button, the
   push transition and the edge swipe back, and a deep link opens the screen the same way.
3. **A row's actions show three ways, from one list** ([ADR 0028](./adr/0028-row-actions.md)):
   behind a swipe (leading and trailing, at most three a side, a full swipe for the first, iOS
   26's round style; a destructive one on a full swipe confirms), in
   the long-press menu (the system context menu with `GenesisModules.menu`), and as VoiceOver's
   actions. A view's `actions` say where they swipe (`swipe: "leading"`); any other list passes
   the same `RowSwipeAction` list to `NativeListItem`'s `actions` or `NativeRowActions`. The web
   lists every action in the row's menu.
4. **An operation is declared once** ([ADR 0030](./adr/0030-actions.md)): `defineAction`, run by
   core's one runner. On the web, `ResourceView` and `RecordView` take `actions` and draw them in
   the row menu, the bulk bar, the toolbar and the record header, and `CommandPalette` lists them
   inside an `ActionsProvider`; a screen never hand-builds a bulk action with `useMutation`.

---

## What is explicitly OUT

Naming the exclusions matters as much as the inclusions — scope creep is how overlap gets in.

| Out | Why | Where it lives instead |
|---|---|---|
| **Business domain** | an app's nouns (its kinds of customer, session, plan or engagement) are one company's vocabulary | consuming apps |
| **Auth policy** | every org's providers, sessions and sign-up rules are different | app. The sign-in screens are in: `AuthScreen` on native (assembled from `AuthBranding`, `SocialAuthRow` and `AuthForm`, each a slot), and `AuthPage` with `AuthForm` on the web, used with whatever auth the app runs. The two `AuthForm`s are different components: native's takes `onSubmit` and `errorMessage` and its `mode` is `password` or `magic-link`; the web's makes its calls through a client and its `mode` is the page (sign-in, sign-up, forgot or new password) |
| **Routing** | router-agnostic is already a contribution gate | app; genesis-ui ships thin per-router adapters on their own subpaths (`/router/react-router`, `/router/tanstack-router`), each router an optional peer |
| **Server-state config** | consumers own cache policy | app, via TanStack Query |
| **The data source** | this is the whole point of adapters | switchboard adapters |

The last one is load-bearing. **Adapters are what let a stranger plug in Postgres, Supabase
or REST and still get our pages.** Without that boundary, "use Genesis" means "use our
database", and the framework stops being adoptable.

---

## Current state, measured

**Packages:** 28 published packages plus the private agent rules, in four layers: foundation,
primitives (grouped as core, data, AI, forms, collaboration and shells), modules and tooling
([README](../README.md#packages); the full
list with every entry point and export is generated at [genesisone.dev/packages](https://genesisone.dev/packages)
and in [component-reference.md](./component-reference.md)).

**`genesis-design-system` has zero dependencies.** Pure values. That layer is exactly right.

**`genesis-ui`:** 56 elements in `ui/` and 13 patterns in `patterns/`, the page layouts in
`layout/`, and the data-bound tier in `data/` (`ResourceView`, `RecordView`, `ResourcePage`,
`ResourceForm`). Radix comes through the one `radix-ui` peer. The generated
[component pages](https://genesisone.dev/showcase/elements) list every web and native component.

The gaps this section used to list are closed: the folders are split, `tooltip`, `tabs` and
`scroll-area` are on Radix, the unimported peers are gone, and `Stack`, `Grid`, `Split`,
`Section` and `Container` ship.

---

## Target structure

```text
genesis-design-system     tokens          (unchanged — already clean)

genesis-ui
  ui/                     elements        one interaction, no domain
  patterns/               patterns        compositions, no data
  layout/                 layouts         structure, no domain, no data
  data/                   data-bound      resource contract required

genesis-core              hooks, DataProvider, resource contracts
genesis-switchboard       adapters (supabase, jsonb, code)
```

Moving `AppShell`/`PageHeader`/`ViewToggle`/`ViewSettings` out of `data/` and `StatusBadge`/
`FormField`/`SettingsRow`/`ToggleRow`/`UserAvatar`/`PageLoading`/`EmptyState` out of `ui/` is
not cosmetic — it is what makes rules 1 and 2 enforceable by a script instead of by memory.

Two notes from executing this section against the actual source:

- **`ViewToggle`/`ViewSettings` were missing from the list**, and had to move. Neither touches
  a resource. `ViewSettings` composes three elements; `ViewToggle` composes only `Button`,
  so the admission test alone would not have caught it. The binding reason is rule 2:
  `PageHeader` imports both, so leaving them in `data/` made the Layout tier depend on the
  data-bound tier — the exact violation this split exists to prevent.
- **`StatusBadge` moves, and an earlier revision of this document was edited to say it should
  not.** Recorded rather than quietly reverted, because editing the contract to match the
  implementation is the failure mode this document exists to prevent. The argument for keeping
  it consulted only the **Leans on** column and skipped **Banned from it**, which bans domain
  words from elements (then called primitives) — and the emphasized test below the tiers table
  settles it: *"An element that knows the words `onTrack`, `atRisk`, `engagement` or
  `quarterlyGoal` is not an element — it is a pattern."* `status-badge.tsx` is typed as
  `"onTrack" | "atRisk" | "offTrack" | ...`, the only domain-carrying file among the 51 left in
  `ui/`. Failing the Patterns admission test does not make a component an element when the
  Elements row bans what it carries. Domain vocabulary is banned from *elements*, not from
  patterns (which ban data fetching and routing) — carrying it is part of what makes something
  a pattern.

---

## On Radix: adopt the unified package

`radix-ui@1.6.7` is a single package re-exporting all 34 public primitives, and **it replaces
21 peer declarations with one.** The main cost of leaning harder on Radix — a consumer install
list that grows with every primitive we adopt — does not survive that. It also makes version
skew impossible: one range instead of 21 independently drifting ones.

Available and not yet used (13). The ones worth taking:

| Primitive | Why |
|---|---|
| `tooltip` | replaces own-code missing portal, collision detection, delay, dismissal |
| `tabs` | replaces own-code missing roving tabindex, arrow/Home/End, `aria-controls` |
| `scroll-area` | replaces own-code; cross-browser scrollbar styling is genuinely miserable |
| `toolbar` | **new** — note this is an *element*, not a layout: Radix Toolbar owns roving tabindex and arrow/Home/End navigation, so it fails the layout test ("positions things without knowing what they are") and passes the element one |
| `visually-hidden` | **new** — screen-reader-only text, needed by every icon-only control |
| `accessible-icon` | **new** — the correct pattern for icon buttons |
| `password-toggle-field` | **new** — but Radix exports it as `unstable_PasswordToggleField` and calls the API subject to change. Adopt as `@stability Experimental` behind that name, or wait; do **not** ship it as Stable |

Deliberately **not** taken: `toast` (sonner is better DX and already adopted),
`one-time-password-field` (`input-otp` works), `progress` and `separator` (a `<div
role="separator">` does not need a dependency), `form` (our `form-field` + RHF is the
established doctrine), `menu` (low-level; `dropdown-menu`/`context-menu` already wrap it).

### The honest downsides

- **Bundle.** The unified package depends on all 55. Tree-shaking removes what is unimported,
  but a misconfigured bundler gets more than it uses; granular packages give a harder
  guarantee. Mitigated by keeping subpath exports so consumers import narrowly.
- **Migration.** 23 files change import path. Mechanical, but not free.
- **Version coupling.** One range means no pinning a single Radix primitive back — in practice a
  benefit, but a real loss of granularity.
- **Maturity.** The unified package is younger than the granular ones it wraps. Low risk, not
  zero.

None of these outweighs collapsing 21 peers into 1 and closing three behavioral gaps.

---

## Layout tier

Two sub-tiers, and keeping them apart is what prevents the next overlap.

**Layout elements** — unopinionated bones. No data, no domain, infinite reuse, zero
lock-in: `Stack`, `Grid`, `Split` (master-detail), `Section`, `Container`. Radix `Toolbar`
is **not** in this list — it carries keyboard behavior, so it belongs with the elements; a
`Toolbar` *layout* that only handles spacing would be a separate, data-free composition.

**Page templates** — where the leverage is. Note the split: `AppShell` is a true layout
(structure, no data), while anything requiring a resource contract is **data-bound** and
lives in that layer. `ResourcePage` is the existing example — page-shaped, but it needs a
`DataProvider`, so it is not a layout.

**Listing a template here does not file it in this tier.** Each one is filed by the layers
table's admission test — *"does it need a resource contract to be useful?"* — and the answer
differs per template, so the tier is named per template rather than inherited from this
heading. This is the same correction `StatusBadge` earned in step 3, recorded under *Target
structure*: the layers table wins over the prose.

| Template | Needs a resource contract? | Layer | Ships from |
|---|---|---|---|
| `AppShell` | no — positions nav, header and content | layout | `genesis-ui/layout` |
| `PageHeader` | no — a title row plus list chrome | layout | `genesis-ui/layout` |
| `DetailPage` | no — positions header, content and a metadata column | layout | `genesis-ui/layout` |
| `FormPage` | no — positions header, fields, summary and an action bar | layout | `genesis-ui/layout` |
| `DashboardPage` | no — tiles and regions arrive as props | layout | `genesis-ui/layout` |
| `SettingsPage` | no — rows and their persistence are the app's | layout | `genesis-ui/layout` |
| `DocumentPage` | no — positions a cover, an icon, a title and a reading column | layout | `genesis-ui/layout` |
| `ResourceView` (over `ResourcePage`) | **yes** — lists a resource from its view | data-bound | `genesis-ui/data` |
| `RecordView` | **yes** — one record from its record view | data-bound | `genesis-ui/data` |
| `ResourceDetailPage` | **yes** — fetches a record by id | data-bound | `genesis-ui/data` |

Where a template has both a structure job and a binding job, it is **split** rather than
filed under whichever job is louder: `DetailPage` (layout) owns the shape, and
`ResourceDetailPage` (data-bound) binds `useOne` to it — the same pairing `AppShell` and
`ResourcePage` already have. An app with its own fetching gets the page shape without
inheriting the provider, which is the whole reason the rungs in the table at the top of this
document are separable.

Not every template earns a data-bound half, and the reason is per template rather than a
policy: `FormPage`'s already exists as `ResourceForm` (rule 1 — one home per concept),
`DashboardPage`'s would need an aggregate contract `genesis-core` does not ship, and
`SettingsPage`'s persistence is not a resource contract at all.

**`AuthPage` is a layout, not a flow** — auth policy is out of scope above, so the page
knows nothing about how you authenticate. The form is `AuthForm` (a pattern), which draws
the sign-in steps and makes every call through the client it is given; the app picks the
backend and the policy (`createAuthFormClient` from genesis-supabase is one client).
*Corrected 2026-11-01: this said "No `AuthPage`" before `AuthPage` and `AuthForm` shipped.*

**The target: a new app is shell + templates + a resource config.** Not dozens of
hand-assembled pages.

**An app's layout is options, not a new shell** (ADR 0022). How an app is navigated and framed
is `AppShell` configuration: `navigation` (`sidebar`, `rail`, `top-tabs`, `bottom-bar`,
`page-tree`) over the one navigation tree, `frame` (`flush`, `inset`, read from the
`--shell-frame-*` component tokens) and `density` (`compact`, `comfortable`, `spacious`, the
same words lists and sites use). An app theme's layout sets them as defaults
(`appShellOptionsFromTheme`), and the person's own choices win. An app that wants another look
for its navigation changes options, tokens or parts (`shell-top-tabs`, `shell-page-tree`,
`shell-frame`); it never draws a second shell beside `AppShell` (G2). Zones
(`NavigationNode.zone`, `resolveNavigationZones`) say which area of the app the viewer is in,
so an app can key a theme on it.

### Why templates need the contract first

Templates only pay off if the data layer conforms. A consuming app can hold hundreds of
`genesis-ui` imports and still hand-write every form, because `ResourcePage` needs a
`DataProvider` and the app has competing data patterns — a situation observed in a
real consuming app.

Two different axes, worth not conflating. **Within the data-bound layer** the order is
contract → templates: a template is unusable until its contract exists. **Across the package**
the sequence below runs hygiene → elements → layouts → templates, each step independently
shippable.

---

## Migration sequence

The sequence this document set out, and where each step stands. Each was independently
shippable.

1. **Dependency truth**: done. `genesis-ui` declares only the peers it imports.
2. **Unified Radix**: done. One `radix-ui` peer replaces the granular ones.
3. **Folder split**: done. `patterns/` and `layout/` are real; `AppShell` and `PageHeader`
   from `/data` remain as deprecated aliases per rule 5.
4. **Enforce layering**: half done. Between packages, `pnpm check:package-layers` fails CI on
   an upward dependency (2026-10-29). Inside `genesis-ui`, element→pattern→layout direction is
   still kept by review.
5. **Behavioral Radix adoption**: done (`tooltip`, `tabs`, `scroll-area`).
6. **New Radix capability**: done (`toolbar`, `visually-hidden`, `accessible-icon`,
   `password-toggle-field`, the last experimental).
7. **Layout elements**: done (`Stack`, `Grid`, `Split`, `Section`, `Container`).
8. **Page templates**: done (`DetailPage`, `FormPage`, `DashboardPage`, `SettingsPage`, and
   `ResourceDetailPage`). The data-bound tier has since moved on to `ResourceView` and
   `RecordView` ([RESOURCE-VIEW.md](./RESOURCE-VIEW.md)).

Steps 1–4 are structural and carry no visual change. Steps 5–6 are behavior changes. Steps
7–8 add public API. **Every step that changes a released package needs a changeset** with the
semver bump to match — additive surface is a minor, behavior change on existing API is a
minor on 0.x and a major on 1.x+, per the versioning policy.
