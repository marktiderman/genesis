# @marktiderman/genesis-native

## 0.17.1

### Patch Changes

- Updated dependencies [fd2f186]
  - @marktiderman/genesis-config@0.14.0

## 0.17.0

### Minor Changes

- b179a69: The preview screen no longer says "Nothing to open yet" when a preview just hasn't finished publishing. It now says the preview isn't on this phone yet, explains that a recent push may still be publishing (or that native code changed and needs a new build), and offers Try again first, with Back to the app beside it. A preview that crashed on the phone before still says so and only offers Back to the app.
- 4721b06: The preview screen shows what this phone has: its installed build, the runtime a preview must be published for, and whose code runs now (`previewPhoneLines`). A phone that already runs a preview's newest update no longer reads the server's "no update" as the preview missing: Load the newest now says "You have the newest" instead of "isn't on this phone yet". When a newer update of the same preview was downloaded since the app launched and waits for a restart, it says "Preview ready" and offers Restart now; an older download that may not launch again never counts. When another preview's update (or the release's) was downloaded since launch, a restart would load that one, so it says neither and answers "Nothing newer to load".

## 0.16.0

### Minor Changes

- c94018d: The push block no longer reads the notification permission behind the splash, so a slow notification service can't hold the boot. On iOS, expo-notifications' permission read waits for that service on Expo's one shared native queue, which can take 25–30 s on the first request after the phone starts. The session's Keychain read waited behind it, `genesis:session` timed out and the app opened on its fatal screen. `bootSteps` is now empty, and `PushRoot` reads the permission once the app is up. That read still holds Expo's queue while the service is slow, so an Expo call made in those seconds (signing in, which writes the session to the Keychain, or the image picker) waits for it, but the app no longer fails to open.

  Overlapping permission reads now share one call: `PermissionStore.refresh()` returns the read already in flight instead of starting another, so `start()` and `setUser()` after the boot put one `getPermissionsAsync` on Expo's queue, not two. `refresh({ fresh: true })` starts a new read even while one is pending, and only the newest read (or the system prompt's answer) updates the state; the push block uses it when the app comes back to the front, so turning notifications on in Settings registers the device even if an older read was still pending.

## 0.15.1

### Patch Changes

- 84127e9: **New doctor rule `expo-native-deps` (native pack), and the Expo starter on its SDK's versions.**

  - `genesis doctor` now makes the comparison `npx expo install --check` makes, offline: every installed package the installed `expo`'s `bundledNativeModules.json` names (the app's dependencies and devDependencies, plus `expo-modules-core` resolved from expo's real folder, pnpm's isolated store included) must be in the range that SDK expects, prereleases in range allowed and a React Native TV install compared by major.minor, as Expo does. `react-native` and `expo-modules-core` are errors: native code built for another React Native can crash the app at launch, in dyld, before any JavaScript runs. The others are warnings. The finding names an override or resolution that pins the installed version, in the app or at its install root (`expo install --fix` can't move one). `package.json` `expo.install.exclude` keeps a package off the check with Expo's meaning: a name always, `name@version` or `name@range` while the SDK's suggestion matches it. `genesis fix` points to `npx expo install --fix`, the reinstall and a new native build.
  - The starter `genesis init --template native` copies is on Expo SDK 58.0.26's versions: `react-native` 0.88.1 (it was 0.88.0, which `expo` ~58.0.19 resolving to 58.0.26 and its `expo-modules-core` 58.1.0 don't support), with `react-native-safe-area-context`, `expo-web-browser`, `@sentry/react-native`, `@shopify/flash-list`, `@react-native-community/datetimepicker` and the other Expo modules at the versions `expo install --fix` writes. The pnpm settings a new app gets override `react-native` to 0.88.1.
  - An app made from an earlier starter: run `genesis doctor`; on an `expo-native-deps` error, run `npx expo install --fix`, change `react-native` in `pnpm-workspace.yaml` `overrides` to the version it names, reinstall and make a new native build.
  - genesis-native and genesis-forms-native: development dependencies only (`expo` ~58.0.26, `react-native` 0.88.1), so the repository installs one expo and one expo-modules-core. Nothing they ship changes.

## 0.15.0

### Minor Changes

- 4e3144f: `@marktiderman/genesis-native/observability-settings`: error reporting's settings
  (`observabilitySettings`, `OBSERVABILITY_SETTING_SPECS`) and the DSN helpers, from an entry that
  imports no React or React Native, so a web app or a server can put them in its settings catalogue
  (the synced one included). `/observability` still exports the same names.

## 0.14.0

### Minor Changes

- e1278f3: Previews on the phone, opened by a link, and the doctor's missed-value check.

  - **genesis-native:** preview links (`previewLinkChannel`, `previewLink`, `previewPath`, `PREVIEW_PATH`), read by `normalizeLink` where the app's own `map` has no pattern for the path (an app's `/preview/:id` route keeps its links; `links.previews: false` turns previews off). `PreviewScreen`, `PreviewNotice` (the updates block's new `previewNotice` slot) and `useChannelState`. The channel switcher gains `prepare`, `restart`, `state`, `recover`, `subscribe`, `noteDownloaded`, `noteRelease` and `holdReload`, runs its writes one at a time, remembers the build's channel, and heals when a preview's channel was deleted. `switchTo` and `prepare` are async: a bad channel name, or switching while it's off, now rejects their promise instead of throwing synchronously, so catch it (`await` in a try, or `.catch`). The `channels` docs now turn switching on in release builds (`{ enabled: true }`); it can't work in a development client.
  - **genesis-cli:** `pr-preview.yml` publishes each pull request as an update on `pr-<number>` for the release builds people already have, and comments a preview link and QR code; it builds a preview only when native code changed. New `pr-preview-teardown.yml` deletes the channel when the pull request closes. `release.previews` (`origin`, `scheme`) and the `previews` template set (`genesis add template previews`). New rule `missed-value` (info) reports blocks an app doesn't use, ones it switched off, and a missing preview lane, with `doctor.declined` for the ones it doesn't want; block manifests take `detect`.

- 67d5859: Observability: Sentry from Genesis settings, with no build. `observabilitySettings` declares `observability.enabled`, `observability.sentryDsn` (checked against `SENTRY_DSN_PATTERN`) and `observability.sentryOrg`, also in package.json `genesis.settings` (now a list: devtools, observability). `sentrySink` returns a `SentrySink`: `applySettings(settings)` starts Sentry live from the settings' DSN when the build has none, closes it live when `observability.enabled` turns off: its hooks drop everything from that moment, the SDK's own captures included, and `SentryLike.close` then releases the client, and leaves a new DSN, or turning it back on, to the next launch (`status().restartPending`); `cache` (AsyncStorage, or localStorage) keeps the settings' values so later launches start at once; `healthCheck()` fits genesis-support's `healthChecks`. A `Sentry.init` that throws when the settings start it leaves Sentry off and is reported there (`status().problem`), never thrown into the settings watch. The build's `EXPO_PUBLIC_SENTRY_DSN` still wins. Also `resolveSentryDsn`, `parseSentryDsn`, `sentryDsnProblem` and `observabilitySettingValues`.

  Changed: without a DSN, the sink now always has its methods, and they do nothing while Sentry isn't running (it was a sink with none). The missing-DSN message is now a development-only notice, printed once when the settings have been read and give no DSN either; it was a `console.warn` outside development at start-up. `onMissingDsn` still replaces it, in any build.

### Patch Changes

- Updated dependencies [c9541ac]
  - @marktiderman/genesis-config@0.13.0

## 0.13.0

### Minor Changes

- dfd6577: `genesis build-stamp` writes `build-metadata.json` (version, git commit and branch, build time, channel) for the app to pass as `buildMetadata`. `BuildMetadata` gains `version`, `channel` and `builtAt`: the version signature (and so the devtools overlay) names when and for which channel it was built, and `nativeSections` puts `builtAt` (and the stamped version and channel when the binary gives none) in the dump's `build`.
- 06ccee9: `FatalScreen` takes `contact` (an email and/or an https support page) and shows "Contact support"
  under "Try again"; `createScreenErrorBoundary` takes `contact` (a value or a function) for its default
  fallback. `contactHref` and the `FatalScreenContact` type are exported.

  The contact page needs an https URL with a host, the mailbox is encoded in the `mailto:` link, and
  the address is checked in one pass (no backtracking on a hostile value).

- dfd6577: A health-check registry: `healthChecks` (genesis-support) takes named checks that answer ok, warn or fail with a message; `supabaseHealthChecks` adds Supabase reachable and auth session present; `healthChecksSection()` puts the latest results in the dump's `checks` (now with a `status`). genesis-native's devtools overlay runs and shows them with `createDevtools({ checks })`.
- 22bfd48: Support on the phone, after the final review. The person's thread asks "Is it fixed?" once support marks a report addressed (`client.verify`; reports carry `verifiedAt`). The agent thread links the requester's email, has an assignee picker and the desk controls (`AgentDeskControls`: send up, hand back, move), and the agent inbox has a tenant admin's desk switch (`AgentDeskSwitch`). Settings has a "Support inbox" row into the agent desk for the app's agents. The dump viewer says when it is loading, heads each dump with its trigger and local time (`dumpHeading`), shows it in the mono font and copies it (saying so when a copy fails). The feedback form shows "About: …" (`openFeedback({ about })`, else the screen's path) with "Not this". The native screens use genesis-ui-native's layout primitives and text presets, and errors show in `NativeInlineAlert`. `healthChecks.runCheck(name)` runs one check again.

  `createSupport` follows live settings (`appSettings` as a function, and `subscribeSettings` to update an open Settings screen): its Settings rows, the idea board, shake to report and "Report this". It forgets queued dumps and feedback on sign-out. `SupportRoute` never throws without a support block: it shows `unavailable` (default an empty state), and `onFeedbackSent` replaces the feedback screen's alert (a toast). Caught errors from a desk move or switch and a failed copy go to `onError` (`SupportErrorSource`).

  A block's Settings row can take a `useShown` hook (genesis-config), and genesis-native's `useBlockSettings` leaves out a row it hides. genesis-native's error screens take `labels` ("Contact support" included, `DEFAULT_FATAL_SCREEN_LABELS`) and offer "Report this" when a block takes reports (`NativeBlock.reportProblem`: the support block opens its feedback form with the error attached). The devtools overlay is a `NativeSheet`, shows health checks in words (`checkLabels`) with a "Try again" for each where the registry has `runCheck`, and its values wrap and can be selected.

  genesis-ui-native: `NativeSettingsRow` takes `descriptionLines` (`null` wraps the description whole) and `selectable`, and `NativeListItem` `subtitleLines` and `subtitleSelectable`.

### Patch Changes

- Updated dependencies [02a51b9]
- Updated dependencies [11219ef]
- Updated dependencies [8f49de2]
- Updated dependencies [4acea0b]
- Updated dependencies [ec8a3ba]
- Updated dependencies [22bfd48]
  - @marktiderman/genesis-config@0.12.0

## 0.12.0

### Minor Changes

- 33b8d83: **Support settings and zero config.** genesis-support declares its settings with genesis-config:
  `support.*` (the feedback form, the person's inbox, messenger, agent desk, help center, AI answers,
  idea board, chat threads, email, reply by email, desks, staff alerts, the GitHub sink, the webhook,
  the contact fallback), `diagnostics.*` (on, when a dump goes, its size, the hourly limit, retention)
  and `shake.*` (a person's own switch, and how hard), each with `max` / `standard` / `min` defaults,
  secrets by name and store, and in package.json `genesis.settings` for `genesis doctor`. New:
  `supportSettings`, `diagnosticsSettings`, `shakeSettings`, `supportSettingsCatalogue`,
  `resolveSupportSettings`, `supportSettingValues`. `createSupport`, `createDiagnostics`,
  `FeedbackPanel` and `createDiagnosticsHandler` take `appSettings` (explicit options still win;
  without either, the `max` preset). `Diagnostics.enabled` says whether dumps are on. Migration
  `0020_genesis_support_settings.sql` reads `diagnostics.perHour` and `diagnostics.retentionDays` in
  the database; `0021_genesis_support_default_hooks.sql` (a stand-in default tenant for 0004) and
  `0023_genesis_support_hook_defaults.sql` (Genesis's own wrappers answer with the reserved tenant
  `bda1457d-053b-422c-8887-e046e54b8344` and the platform admins as staff when the app has no hooks)
  let support run with no SQL of the app's own; Genesis keeps no function of the app's hook names and
  defines no viewer-people hook. The CommonJS server build bundles genesis-config's
  settings resolver.

  genesis-native's devtools overlay declares `devtools.*` (`overlay`, `shakeToOpen`, `hold`, `flags`,
  `signOut`); `createDevtools({ appSettings })` takes parts away, never turns the overlay on in a
  production build. genesis-supabase's `genesis-support-cleanup` leaves the dumps' age to the database
  (the setting) unless `GENESIS_SUPPORT_DIAGNOSTICS_RETENTION_DAYS` is set.

- 6ae0571: - `versionSignature({ buildMetadata })` and `createUpdates({ buildMetadata })`: the commit, OTA number and release the app stamps into its bundle at publish time. The signature carries `commit`, `otaNumber` and `release` (null without it; optional on the type, so signatures made by hand still type-check), and its text names them. The one-line `short` is unchanged. `BuildMetadata` is exported from `/updates`.
  - The devtools overlay has a `devtoolsDiagnostics` slot beside "Copy debug info" (`{ debugInfo, close, copy }`), which genesis-support fills with "Send diagnostics" when `createSupport` is given `diagnostics`.
  - The scrubber also catches phone numbers written in spaced digit groups (`44 20 7946 0958`), and `scrubValueStrict` scrubs without the pass for Sentry's id field names, for data that isn't a Sentry event.
  - Phone numbers in spaced groups are caught only in phone shapes (a trunk `0`, or a country code then two groups of 4), so counts, durations and dates stay; North American numbers without separators (`5555550101`) are caught, epoch times and ids are not.

### Patch Changes

- 4b7af48: Depends on `@marktiderman/genesis-config` (the new name of `@marktiderman/genesis-features`)
  instead of genesis-features. No change to what the package exports. `@marktiderman/genesis/features`
  now re-exports genesis-config.
- Updated dependencies [818908b]
- Updated dependencies [4b7af48]
- Updated dependencies [f4e39b1]
- Updated dependencies [6c40ccc]
- Updated dependencies [95bab84]
- Updated dependencies [71cb0e2]
  - @marktiderman/genesis-config@0.11.0

## 0.11.0

### Minor Changes

- 1cc95c3: Features: native-layouts
  `GenesisNativeApp` takes `keyboardSticky` (react-native-keyboard-controller's `KeyboardStickyView`), which keeps FormPage's Save / Cancel bar above the keyboard. Like `keyboardToolbar`, it needs `keyboardScroll`, and says so in development without it.

## 0.10.1

### Patch Changes

- Updated dependencies [234414b]
  - @marktiderman/genesis-features@0.9.0

## 0.10.0

### Minor Changes

- 0fd6a4c: One `FatalScreen` with `kind: "app" | "screen" | "plain"`; `ScreenErrorScreen` and `PlainFatalScreen` are deprecated wrappers (the doctor's `deprecated-import` flags them). `WhatsNewSheet` and genesis-product's `ProductWhatsNewSheet` both render genesis-ui-native's `NativeWhatsNewSheet`; `ProductWhatsNewSheet` is deprecated. Both packages now need genesis-ui-native 3.8 or later.

### Patch Changes

- 6568686: `genesis upgrade` and `genesis doctor`: fewer stops on the way through a release.

  - **A new export the app builds by hand.** The upgrade compares the component package before and after the install and names each swap, ahead of the doctor's `shadowed-export`, whose message now names the package.
  - **An app in a sub-folder of its repository.** A new `genesis.config.json` setting, `"appFolder": "mobile"`: the upgrade writes the EAS workflows' `paths` from the repository root, so an edit on every line no longer conflicts with each template change, and leaves `.github/workflows` to the repository. Without it, a conflict in a workflow says to set it.
  - **The next release after a resolved conflict.** Once a `.genesis-next` is worked into the file and deleted, with no run in between, the next release merges against that version instead of writing another `.genesis-next`. A `.genesis-next` gone from a file that hasn't changed since it was written is no longer taken as resolved, for the same version or a newer one. Any change to the file counts, even an unrelated one, so the summary says what it merged on and what to compare with. A lock written before this release can't tell: with the same version still shipped it's taken as resolved, as before, and with a newer one the new version goes to `.genesis-next`.
  - **`--pr` and gitignored files.** A changed file the repository ignores stays out of the commit and is named in the summary, instead of `git add` stopping the run on a new branch.
  - **The app-folder substitution** takes a relative path (`mobile/src`, `apps/web`, as the docs say to use), not only one folder name.
  - **Generated files.** The upgrade regenerates the agent guide (when the app has it) and runs `features build` (when it has a registry), and the pull request carries them. `--no-agents` and `--no-features-build` turn them off.
  - **Dependencies not installed.** The upgrade stops before changing anything and gives the install command; the doctor tells a missing install from a package the app doesn't use; the summary says why the doctor couldn't run.
  - **`Available but unused`** is a count unless you pass `genesis doctor --verbose` (`--json` still lists it).
  - **Major moves with no codemod** link each package's changelog and list its major changes, or say it has none of its own and moved with its dependencies. A codemod declared at a minor no longer hides a major move across it.
  - **A codemod that edits package.json** says plainly that nothing was installed, with the command, and the doctor's `genesis-eslint-config` warns when `eslint-plugin-testing-library` is listed but not installed.
  - **The `persistQueries` deprecation** links the migration guide by full URL (the published packages don't carry it), and says `persistOffline` needs expo-sqlite, a native module, so the switch can take a new native build rather than an OTA update.
  - **Two new codemods** for the doctor rules with a mechanical fix: `genesis-ui-overlays-fit-the-phone` and `genesis-ui-native-haptics`. docs/MIGRATION.md covers these and the two findings with no mechanical fix (`shadowed-export`, the `persistQueries` deprecation).

- Updated dependencies [5813132]
  - @marktiderman/genesis-features@0.8.2

## 0.9.0

### Minor Changes

- 00ac05c: Lists and records open at once from the device, then refresh. Features: data-offline.

  - **genesis-core, new `/offline` entry:** the `LocalCache` contract with `memoryLocalCache` and `indexedDbLocalCache` (the web, plain IndexedDB), and `persistOffline({ cache, resources, buster, maxAge? })`.
    - It keeps the listed resources' reads, each record stored once.
    - It saves only reads a fetch returned, never an optimistic change.
    - It restores them into the QueryClient marked with when they were fetched, so screens refetch, and never over a newer read.
    - Buckets are keyed to the person and workspace with `cacheScope(userId, workspace)`. A device is one person's: restoring someone deletes everyone else's reads, and a start with nobody signed in deletes them all.
    - A newer read replaces a stored row, a record that comes back empty is deleted, and each start deletes expired reads and the rows nothing refers to.
  - **genesis-core, `GenesisProvider`:** new `persist` and `persistScope` props (`undefined` while the session loads, `null` once nobody is signed in). Saved reads are restored before the first render, which waits at most 400 ms, and new reads are saved as they arrive. A `ViewerScope` inside keeps them for the restored person.
  - **genesis-native, new `/offline` entry:** `sqliteLocalCache({ db })` on expo-sqlite, plus `persistOffline` and `cacheScope`, for `GenesisNativeApp`'s `persist`. Its genesis-core floor is 2.12.
  - **Deprecated:** `persistQueries` and `createQueryPersistence` (`/persist`). Use `persistOffline` with `sqliteLocalCache` (docs/MIGRATION.md). They're removed in the next major.
  - **TanStack Query:** the workspace resolves one `@tanstack/query-core`, and `check:single-query-core` (in `lint:genesis`) keeps it that way.

## 0.8.0

### Minor Changes

- e3e7e9c: `@marktiderman/genesis-ui-native` (`>=3.3.0 <4.0.0`) and `@marktiderman/genesis-design-system` (`>=1.6.1 <2.0.0`) are peer dependencies instead of dependencies, as `@marktiderman/genesis-core` already is. As dependencies, a package manager could keep an older copy of each nested under genesis-native after an upgrade (Bun did), so the app loaded two copies and `genesis doctor` failed on the duplicates. The app lists both itself, as the native starter already does; npm, pnpm and Bun install a missing peer on their own.

## 0.7.0

### Minor Changes

- b51031f: `GenesisNativeApp` themes React Navigation. Before, nothing set a dark navigation theme, so in dark mode a header showed black text on a light strip.

  - ui-native: `GenesisModules` takes `navigation`: `{ ThemeProvider, DefaultTheme, DarkTheme }` from `expo-router` in an Expo Router app (it bundles its own React Navigation), or from `@react-navigation/native` otherwise. The new types are `GenesisNavigationModule` and `GenesisNavigationTheme`. The starter passes it.
  - native: with `modules.navigation`, the shell wraps the app in React Navigation's `ThemeProvider`, with a theme for the current mode. The theme takes React Navigation's own light or dark theme, keeps its fonts, and replaces primary, background, card, text, border and notification with the app's role colors. Those are `brandRoleVariables(brand)`, with the app's `brandVariables` map over them when it passes one. `navigationTheme` takes a theme of your own (or `{ light, dark }`); `false` sets none.

### Patch Changes

- Updated dependencies [b51031f]
- Updated dependencies [b51031f]
  - @marktiderman/genesis-design-system@1.6.1
  - @marktiderman/genesis-ui-native@3.3.0

## 0.6.0

### Minor Changes

- 9551c52: The brand passed to `GenesisNativeApp` now reaches NativeWind's role classes. Before, `bg-primary` and the other role classes read the Genesis variables the preset declares, so an app's own brand stayed Genesis purple on screen.

  - design-system: `brandRoleVariables(brand)` returns the theme role variables (`--primary`, `--background`, `--border`, …, light and dark) worked out from a brand, after its native `platformOverrides` (`{ platform: "web" }` for the web ones). `themeFromBrand(brand).variables` now includes them beside the `--color-*` scales. `createGenesisNativewindPreset({ brand })` (`presets/nativewind`) declares a brand's role variables instead of the Genesis ones; `genesisNativewindPreset` is unchanged.
  - native: `GenesisNativeApp` can set the brand's role variables on a view around the app (NativeWind's `vars()`), opt-in with `brandVariables`. `nativewind` is now a peer dependency, as it already was for ui-native.

- 9551c52: `@marktiderman/genesis-core` is a peer dependency (`>=2.1.0 <3.0.0`) instead of a dependency, so a fresh app installs one copy of core. A second copy kept the shell's data provider out of the screens' hooks. The app lists `@marktiderman/genesis-core` itself, as the native starter already does.

### Patch Changes

- d48d7e9: Brand role variables no longer read a color's `light` / `dark` keys as light and dark mode. Those keys are emphasis tints, so an app whose text tint was a light taupe got taupe body text on a white tint (under 4.5:1).

  - design-system: `brandRoleVariables` takes a brand's colors from its `DEFAULT`s, as `tailwindFromBrand` emits them for web. Dark mode keeps the Genesis dark theme, with the brand's accent as the primary only where it reaches 4.5:1 on the dark background.
  - native: `GenesisNativeApp` no longer sets role variables over the app's own by default. Opt in with `brandVariables`: `true` sets `brandRoleVariables(brand)`, and an object (one map, or `{ light, dark }`) sets the app's own. For your brand's classes, use `createGenesisNativewindPreset({ brand })` or your brand package's variables in `tailwind.config`.

- 1ed0cba: Package layers. Every package's package.json now says where it sits: `genesis.layer`
  (`foundation`, `primitive`, `module` or `tooling`), `genesis.group` (`core`, `data`, `ai`,
  `forms`, `collaboration`, `shells` or `modules`) and, on the foundation packages, `essential`.
  Dependencies only point down, and the repo's CI fails when one doesn't (docs/PACKAGE-STRATEGY.md,
  "Layers").

  - genesis-features: `PackageMeta`, `ModuleMeta`, `PACKAGE_LAYERS`, `PACKAGE_GROUPS`,
    `readPackageMeta` and `packageLayerProblems` (also from `/blocks`). The feature `layer` that
    meant one component is now `"element"`; `"primitive"` is still accepted as its deprecated name,
    and `findFeatures(…, { layer: "element" })` finds both, until the next major.
  - genesis-sites, genesis-support and genesis-product are modules: each declares a
    `genesis.module` card (name, summary, blocks, schema, install line, docs) and ships a
    `SKILL.md`. genesis-product gains a `product-board` block (`genesis add product-board`), and
    marks `/node` and its `genesis-product` bin as tooling.
  - genesis-cli: `genesis features find --layer element` (`--layer primitive` still works).

- 84dc6c8: Package housekeeping, no code changes. genesis-ui and genesis-design-system ship a README (their
  npm pages were empty). chat, collab, native, notifications, sites and supabase ship the MIT
  LICENSE. core, design-system, ui, ui-native, the umbrella and genesis-cli export
  `./package.json`, so tools can read a package's metadata through `exports`. genesis-switchboard's
  repository folder is now `packages/switchboard` (the package name is unchanged). genesis-studio and
  genesis-forms-studio no longer call themselves a "workspace", which in Genesis means where the
  viewer is working.
- Updated dependencies [6eb984b]
- Updated dependencies [d48d7e9]
- Updated dependencies [c2ba64f]
- Updated dependencies [b11005b]
- Updated dependencies [b028861]
- Updated dependencies [9551c52]
- Updated dependencies [9551c52]
- Updated dependencies [c0c573f]
- Updated dependencies [37972e2]
- Updated dependencies [1ed0cba]
- Updated dependencies [f9a11f2]
- Updated dependencies [84dc6c8]
  - @marktiderman/genesis-features@0.8.0
  - @marktiderman/genesis-design-system@1.6.0
  - @marktiderman/genesis-ui-native@3.2.2

## 0.5.2

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

- Updated dependencies [9a254df]
- Updated dependencies [9a254df]
- Updated dependencies [298f8cd]
- Updated dependencies [6e58627]
- Updated dependencies [4f198a7]
- Updated dependencies [5c80a38]
  - @marktiderman/genesis-features@0.7.0
  - @marktiderman/genesis-core@2.1.0
  - @marktiderman/genesis-design-system@1.5.1
  - @marktiderman/genesis-ui-native@3.1.0

## 0.5.1

### Patch Changes

- Updated dependencies [1bfdf53]
- Updated dependencies [4c5a9f4]
  - @marktiderman/genesis-core@2.0.0
  - @marktiderman/genesis-ui-native@3.0.0

## 0.5.0

### Minor Changes

- c103d2d: Deeper error handling and Sentry integration through the observability block.

  - **Failed queries and mutations are reported.** The shell watches its QueryClient's caches and reports a query or mutation that failed for good as a non-fatal `query` / `mutation` error, tagged with the key's first segment only (`query.key: "tasks"`). Only unexpected errors: offline, signed out, not found and the server's expected refusals are skipped. Opt out per query with `meta: { reportErrors: false }`, or with `reportQueryErrors={false}`. `reportQueryErrors(client, report)` and `queryKeyName` are exported.
  - **Screen errors.** `observability.screenBoundary()` is an Expo Router `ErrorBoundary` for a route: reported non-fatal (source `screen`), `ScreenErrorScreen` with "Try again", wrapped with `Sentry.wrapExpoRouterErrorBoundary` when the Sentry sink has it. `createScreenErrorBoundary()` (without the block) and `<ScreenErrorBoundary>` (outside Expo Router) are exported too. `GenesisErrorBoundary` takes `fatal` and `source`.
  - **Packages report through the block.** Creating the block makes it genesis-core's error reporter, so `reportError` from any package reaches the sinks (`reportErrors: false` opts out).
  - **Trace headers only to your hosts.** `sentrySink`'s new `tracePropagationTargets` lists the hosts that get `sentry-trace` and `baggage`; the default is none (Sentry's mobile default sent them to every request). It wins over `init.tracePropagationTargets`.
  - **Flush before an update reloads.** The update banner's reload and the channel switch await `runBeforeReload()`; the block registers a hook (`onBeforeReload`) that flushes the sinks within `flushBeforeReloadMs` (2000). `observability.flush(ms)` is public.
  - **Unhandled rejections count.** They are reported with `handled: false`, so release health counts them. `ErrorReport` and `ErrorContext` gain `handled` and `tags`.
  - **Support can point at the event.** `observability.lastEventId()` and `observability.replayId()`; sinks may implement `lastEventId`, `replayId`, `flush` and `wrapRouteErrorBoundary`.
  - **Safe text on error screens.** `FatalScreen` and `PlainFatalScreen` show the error's own text only in development; a release build shows the `classifyError` sentence for a known kind (offline, signed out…) and nothing for a plain bug. `classifyError`, `errorMessages` and `reportError` are re-exported from the root.

- d8b719e: `/web-handoff`: `openOnWeb(path, { endpoint, getAccessToken, browser })` opens a page of the web app signed in as the app's person, through genesis-supabase's web-handoff routes, in the in-app browser (`expo-web-browser`, passed in). It refuses paths that aren't the web app's own and never opens another origin; without a signed-in link it opens the page signed out so the person can sign in and land there. `signOutOnWeb({ endpoint, getAccessToken })`, called just before the app's own sign-out, ends the web sessions that app session handed off; it never throws. Features: web-handoff

### Patch Changes

- Updated dependencies [c103d2d]
- Updated dependencies [796bb53]
- Updated dependencies [a5a174a]
- Updated dependencies [b779f13]
- Updated dependencies [69f509a]
- Updated dependencies [69f509a]
- Updated dependencies [76ea9e4]
  - @marktiderman/genesis-core@1.14.0
  - @marktiderman/genesis-ui-native@2.7.0

## 0.4.4

### Patch Changes

- Updated dependencies [7cdf0fe]
- Updated dependencies [a9e6ea7]
  - @marktiderman/genesis-features@0.6.0
  - @marktiderman/genesis-core@1.12.0

## 0.4.3

### Patch Changes

- Updated dependencies [e35cabb]
- Updated dependencies [bc5a348]
  - @marktiderman/genesis-core@1.11.0
  - @marktiderman/genesis-features@0.5.0

## 0.4.2

### Patch Changes

- e1de4c1: - `native-screen-layout` counts a route as a screen through `NativeLoadingState` only when a full-screen loading state is all it renders (header options and fragments aside). A route that also renders other content, imports it, or uses `fullScreen={false}` still needs a Genesis layout.
  - Docs: `ScreenContainer`'s `loading` is for first loads (the body is unmounted while it's on); `loadingLabel` is visible and read aloud, so pass translated text; spread `notificationsPushPreferences` after your own keys.
- a85f1c7: Docs. genesis-chat: the README covers `/native` (Beta: its screens and their main props), lists migration 0003 and names the push category `messages`. genesis-native: the rich push plugin's first-build steps for the Notification Service Extension (enable Communication Notifications on `<bundle id>.NotificationService`, then `eas credentials` to make its profile). genesis-notifications: a push carries a type's `push.ids` (and, with previews shown, `push.display` and `mutableContent`), and the Notification Service Extension works with it through genesis-native.
- 48c4c90: README: an app with its own push `register` / `forget` takes its preferences from genesis-notifications' `notificationsPushPreferences(supabase)` instead of stubbing `loadPreferences` / `savePreferences`.
- Updated dependencies [e1de4c1]
- Updated dependencies [6f725f8]
  - @marktiderman/genesis-ui-native@2.5.0

## 0.4.1

### Patch Changes

- Updated dependencies [d67b516]
- Updated dependencies [fd09919]
- Updated dependencies [927b32f]
- Updated dependencies [5344767]
- Updated dependencies [c054142]
- Updated dependencies [66e1a5d]
- Updated dependencies [75965c0]
- Updated dependencies [b755b3e]
  - @marktiderman/genesis-features@0.4.0
  - @marktiderman/genesis-core@1.9.0

## 0.4.0

### Minor Changes

- edfb983: iOS rich push. `@marktiderman/genesis-native/rich-push-plugin` is an Expo config plugin that adds a Notification Service Extension. The extension attaches `data.image` and `data.senderAvatar` (https only; it always shows the notification, even when a download fails), and it turns `messages` pushes into Communication Notifications: the sender's photo is shown, and Focus treats them as messages. The plugin also sets the communication entitlement, `NSUserActivityTypes` and the extension's EAS app extension entry. `richPushMessage` (in `/push` and the React-free `/push-payload`) sets `mutableContent: true`, without which iOS never runs the extension. genesis-chat adds `chatPushPayload`, which builds a message push's category, thread, `mutableContent` and data (sender, group, photo; ids only with hidden previews). It is server safe, from the new `@marktiderman/genesis-chat/push` subpath.
- c2dbc4f: The push block connects to `@marktiderman/genesis-notifications`. `createPush` takes `deviceCategories` (notification categories with action buttons, registered when the block starts through `setNotificationCategoryAsync`) and `randomUUID`. A `PushBackend` that sets `usesInstallationId` gets this install's id (made once, kept across sign-ins) as `register`'s fourth argument, so a server can move a token between logins only on the same phone; `supabasePushBackend` is unchanged. `notificationAction(response)` reads a tapped action button: its id, the typed text (`userText`), the link and the notifier's `notification_id`. `NotificationResponseLike` gains `userText`, `NotificationsModuleLike` an optional `setNotificationCategoryAsync`, and `PushErrorSource` `"categories"`.

  Features: push, notifications

### Patch Changes

- 3c3c549: Push block: no more re-registering in a loop once notifications are allowed. Fetching the Expo token fetches the device token, and expo-notifications tells the push token listener each time, changed or not; the block forced a registration on every one (about 330 a minute on a simulator). An unchanged token is now ignored, the first one only confirms the registration, and a different one is a rotation.
- Updated dependencies [099084a]
- Updated dependencies [9c63a78]
  - @marktiderman/genesis-ui-native@2.4.0

## 0.3.0

### Minor Changes

- 73fb1f5: Blocks: `defineBlock` and `resolveBlocks` in `@marktiderman/genesis-features/blocks` (free of zod; also re-exported from the root) declare a block by its FeatureId with what it requires and contributes (nav, Settings rows, routes, slot fills, migrations, skills, privacy), and resolve the enabled ones with requirement, cycle and conflict checks. The registry's `requires` checks now live in `graph.ts`, shared by both, with the same messages.

  `GenesisNativeApp` takes `blocks` (and `appFeatures`, for requirements that aren't blocks): their boot steps, roots and slot fills (under the app's own slots; an unknown slot name is an error), with `useBlocks` and `useBlockSettings` for the nav tree and Settings. A setup error in the shell now hides the splash, so the fatal screen shows. `createUpdates` now returns a block (`app-updates`) that contributes the version signature row (`versionRow` sets or turns it off); `updates={…}` works as before.

  `genesis-supabase` adds migration `0004_genesis_tenant_features.sql`: per-tenant feature switches with a reason and a change history, `set_tenant_feature` for the tenant's admins through an app-supplied `private.genesis_tenant_admin` hook (fails closed without it), `tenant_features_off` for members, `tenant_feature_settings` and `tenant_feature_history` for admins, and `private.tenant_feature_on` for SQL gates; with the client helpers `tenantFeatures`, `setTenantFeature`, `tenantFeatureSettings` and `tenantFeatureHistory`, and `accountBlock` and `tenantFeaturesBlock` declarations.

- e3b994a: New entry, `@marktiderman/genesis-native/dev-warnings`: `ignoreKnownDependencyWarnings(LogBox, __DEV__)` keeps the development warnings an app can't act on out of LogBox (today React Native 0.88's `ImageBackground` deprecation, which NativeWind's runtime sets off at start-up). In React Native 0.88 the first warning pins LogBox's "Open debugger to view warnings." pill over the native tab bar, so the first tab tap after a launch, or after a link brought the app forward, landed on the pill and seemed ignored. Call it from the app's entry file before requiring `expo-router/entry`, as the starter's `index.ts` now does; it does nothing in release builds. It removes that trigger only: any other warning (the app's own included) still shows the pill until the debugger is opened.

  Features: native-app-shell

- a7db4d0: **`NativeSheet` no longer crashes on open when `@gorhom/bottom-sheet` is installed somewhere in the workspace.** It used the library whenever `require("@gorhom/bottom-sheet")` resolved, but the library throws on open without its `BottomSheetModalProvider` (and needs gesture-handler's `GestureHandlerRootView` and Reanimated), which nothing mounted.

  - By default the sheet is now React Native's own `Modal`, which needs no provider.
    - iOS: the system page sheet (`presentationStyle="pageSheet"`), which follows the finger when swiped down (`allowSwipeDismissal`).
    - Android: a bottom panel over a scrim, drawn under the system bars. A tap on the scrim or back closes it.
    - Content gets the sheet's own safe area, and the bottom inset is padded.
    - `disableBackdropDismiss` keeps it up against every way of dismissing it.
    - A sheet mounted open waits for the Reduce Motion setting before presenting.
  - The library is used only when the app opts in, in either of two ways:
    - `GenesisNativeApp`'s new `bottomSheet` prop (`import * as BottomSheet from "@gorhom/bottom-sheet"`, then `bottomSheet={BottomSheet}`). It mounts the provider inside the data, session and blocks providers, since sheet content renders in the library's portal.
    - The new `NativeSheetProvider`.
    - A module missing an export is reported with `console.error`, and sheets fall back to the modal.
  - On that path:
    - `enableDynamicSizing` is off, so `snapPoints` and `initialSnapIndex` mean what they say.
    - A dismiss that finishes after the app reopened the sheet isn't reported as the user closing it.
  - New `NativeSheetScrollView`: the library's `BottomSheetScrollView` under the provider, React Native's `ScrollView` otherwise. The what's-new notes scroll in it.
  - What may change for existing sheets:
    - The modal adds no padding of its own. The old fallback padded its content with `p-4`.
    - On iPhone the page sheet is nearly full height.
    - Sheets don't move above the keyboard.

  **Classes inside `@marktiderman/genesis-native` now style its screens.** Its exports only pointed at `dist/`, whose JSX tsup compiles to `react/jsx-runtime` calls, which NativeWind's JSX transform never sees, so the update screens' (force upgrade, maintenance, banner, what's new) and the push prompt's `className`s did nothing. Like ui-native, it now ships `src` and has `react-native` export conditions pointing at it, so Metro compiles it with the app's NativeWind transform.

  **`genesisNativewindContent()`** in `presets/nativewind` gives Tailwind the `src` and `dist` globs of every Genesis React Native package the app uses, found the way Node finds them (the app's node_modules, a hoisted workspace root or a workspace link), following their dependencies. `packages` adds starting points (your own wrapper package), and a listed package that isn't installed is warned about. `genesis init --native` and the starter use it in place of hand-written `node_modules` globs, which find nothing when a package is hoisted above the app.

- 46f8fcb: Optional native modules, passed in rather than required: `GenesisModulesProvider` (and
  `GenesisNativeApp`'s `modules`) hands components FlashList v2 (`NativeResourcePage`,
  `NotificationsPage`), expo-image (`NativeAvatar`, new `NativeImage`), Reanimated 4 (toast, drawer,
  skeleton; Reduce Motion respected), expo-glass-effect (new `NativeGlassSurface`: default toasts,
  the update banner, popovers and menus as iOS 26 Liquid Glass when both availability checks pass
  and Reduce Transparency is off), expo-symbols and a lucide icon set (new `NativeIcon` with
  semantic names, `lucideIcons` from `/icons/lucide`), and @expo/ui's drop-in date picker.
  `KeyboardScrollProvider` takes a `toolbar` (`KeyboardToolbar`), shown on `AuthScreen` and
  `SettingsSubPage`; `GenesisNativeApp` takes it as `keyboardToolbar`. Every module left out falls
  back to what the component drew before. `lucide-react-native` is now an optional peer, only the
  `/icons/lucide` subpath imports it, and its range is `>=0.475.0` (the names that subpath uses): an
  app on 0.400-0.474 that never imports it sees a peer warning on upgrade and nothing else.
- 0d165a8: The observability block, `@marktiderman/genesis-native/observability`, and the devtools overlay, `@marktiderman/genesis-native/devtools`.

  **Observability.** `createObservability({ sinks, events, useSegments })` is a block (`<GenesisNativeApp blocks={[observability]}>`) that fans errors, breadcrumbs, the user id, analytics events and timings out to vendor-neutral sinks:

  - `sentrySink(Sentry, { dsn, signature, applicationId })` starts Sentry (`@sentry/react-native`, an optional peer passed in, never imported) with the Expo Router integration, no default PII, screenshots, view hierarchy or accessibility labels, release `<applicationId>@<version>+<build>` and dist `<build>` from the version signature, and the update id, channel, runtime version and launch as tags. Without a DSN it starts nothing.
  - `observeSink(Observe)` sends events and timings to EAS Observe as `Observe.logEvent` (it has no custom timing metric); `consoleSink()` is for development.
  - A PII scrubber is on by default: emails, JWTs, Supabase keys, bearer tokens, tokens in query strings and long hex secrets are replaced in every string, values under secret keys (`authorization`, `cookie`, `apikey`, `password`, `token`, `email`, …) are replaced whole, URLs lose their query and fragment, request bodies and cookies are dropped, and the user is reduced to an id. Sentry gets it in `beforeSend`, `beforeSendTransaction`, `beforeSendSpan`, `beforeBreadcrumb` and `beforeSendLog`; a scrubber failure drops the event.
  - `defineEvents` and `track(name, props)`: typed analytics events whose props are closed string lists, numbers or booleans, never free text, checked at compile time and at run time.
  - With `useSegments` from expo-router, a breadcrumb per route change and a `route.time_on_screen` timing, by route pattern.
  - `observability.wrap(RootLayout)` applies Sentry's `wrap`; `useRecentActivity()` gives the last breadcrumbs and errors, scrubbed.

  **The shell.** A `NativeBlock` may carry `onError`: every error `GenesisNativeApp` catches (both boundaries, global errors, a failed boot, rejections) goes to each block's `onError` and then to the app's `onError`. A reporter that throws is now ignored instead of breaking the error path. `GenesisNativeApp` has a new slot, `devtoolsFeedback`.

  **Devtools overlay.** `createDevtools({ enabled, updates, observability, baseUrl, flags, accelerometer, devSettings, copy, clearCache, signOut })` is a block for development, preview and internal builds: a three-finger hold, a shake (with expo-sensors' `Accelerometer`) or "Open devtools" in the dev menu open a sheet with the version signature, the update channel and the updates block's guarded channel switch, the user id, the blocks and flags in effect, recent breadcrumbs and errors, the server URL, and "Copy debug info", "Crash test", "Clear cache" and "Sign out", with the `devtoolsFeedback` slot for the support block. With `enabled` false it mounts nothing. Import the entry behind a condition Metro folds (`__DEV__ || process.env.EXPO_PUBLIC_APP_VARIANT === "preview"`) and it is left out of production bundles.

  Features: observability, devtools-overlay, native-app-shell

- 99af0cd: The push block, `@marktiderman/genesis-native/push`: `createPush({ notifications, platform, projectId, backend: supabasePushBackend(supabase), categories, storage, appState, openSettings, links, hold, onOpen })`, a `defineBlock` block (`id: "push"`) for `<GenesisNativeApp blocks={[push]}>`. It contributes a Settings row (`useBlockSettings`, the permission as its subtitle), a bounded boot step that reads the permission, its route and its migration. `NativeAppSlots` gains `pushPrompt`.

  - **Permission**: never asked at launch. `usePushPrompt().offer(reason)` shows a soft pre-prompt (the `pushPrompt` slot, default `PushPromptSheet`) only after a launch grace, while signed in and while the system can still ask, with a cooldown after "Not now" and a cap on how often; its "Turn on" brings up the system prompt.
  - **Registration**: once permission is granted, the signed-in person's Expo push token is registered (`getExpoPushTokenAsync({ projectId })`), again when the OS rotates it, and forgotten on sign-out, account switch and deletion, even after the session has ended; a forget that fails offline is retried at the next start. No `projectId` is reported once, loudly.
  - **Android channels**: `default` plus one per category, private on the lock screen, made before the permission prompt and the token.
  - **Foreground and taps**: a foreground handler (`useSuppressNotifications` hides a screen's own kind), tap routing through `normalizeLink` and GenesisNativeApp's held link (the launching tap too, once), and the badge (`useBadge`).
  - **NotificationSettings**: a `SettingsPage` with `permission`, `categories`, `quietHours` and `privacy` parts, each a slot and a hook (`usePushPermission`, `useNotificationCategories`, `useQuietHours`, `usePrivacyPreviews`); saved at once, put back when a save fails.

  `@marktiderman/genesis-supabase` ships `migrations/0005_genesis_push.sql` (`push_devices`, `notification_preferences`, `push_receipts`, owner-only row level security, functions granted by name, `genesis_push_targets` honouring categories, time-zone-aware quiet hours and hidden previews) with a pgTAP test, and the `genesis-push-send` Edge Function template: Expo sends in batches of 100, neutral text for hidden previews, a receipt per ticket, a receipts poll, `DeviceNotRegistered` devices forgotten, and no token or content in its logs or answers.

  `@marktiderman/genesis-ui-native`: `SettingsPageSection` takes `children`, rendered inside the section's group after its rows, so a pattern built on `SettingsPage` can put a replaced part in the same section. On iOS, `NativeTimePicker` and `NativeDatePicker` render the compact picker alone (it is its own button); the extra button beside it showed the value twice.

  Features: push, push-sender

- e930dda: `withGenesis` writes a fuller iOS privacy manifest. Required-reason APIs now cover React Native (FileTimestamp C617.1, UserDefaults CA92.1, SystemBootTime 35F9.1), Expo (expo-file-system's FileTimestamp 0A2A.1 and 3B52.1 and DiskSpace E174.1 and 85F4.1, expo-constants' UserDefaults CA92.1), expo-updates, expo-application, expo-notifications and @sentry/react-native, each from the package's own PrivacyInfo.xcprivacy (Sentry's from its privacy-manifest guide), beside async-storage. It sets `NSPrivacyTracking: false` and `NSPrivacyCollectedDataTypes` from the Genesis blocks the app uses (`PRIVACY_BLOCKS`: `account` from genesis-supabase, `observability` from genesis-native with Sentry, `push` from genesis-native with expo-notifications, `support` from genesis-support), unioned per Apple type (block type names are matched whatever their case). An app picks the blocks, or lists everything it collects (any of Apple's 35 types), in genesis.config.json `privacy` (`blocks`, `collects`, `tracking`) or the plugin's `privacy` option; a misspelt data type, purpose or block fails the config, as does a tracking setting that contradicts the app's own `NSPrivacyTracking`. Without either, the plugin warns that only Genesis blocks are declared. The app's own manifest entries always win.

  genesis-native's observability block now also declares "other diagnostic data" (Sentry's device and OS details, breadcrumbs and sessions) and, with `events`, analytics as a purpose of the user id, matching what the privacy manifest declares.

  Features: expo-config-plugin, observability

- e930dda: `createNativeQueryClient` defaults queries and mutations to `networkMode: "offlineFirst"` instead of `"always"`. A request still runs once whatever the network says; its retries now pause while NetInfo (through `connectQueryLifecycle`) reports offline and continue when the network is back, and stale queries refetch on reconnect (`"always"` turned `refetchOnReconnect` off, so the NetInfo wiring did nothing). Offline, a query with saved data keeps showing it; one with nothing saved stays `pending` with `isPaused` instead of failing after its retries; a mutation, with no retries by default, still fails at once. Pass `networkMode: "always"` in `defaultOptions` to keep the old behaviour. `NativeResourcePage` shows an offline message (`offlineState` to replace it) in place of the empty state while its list is paused with nothing saved (search and filters stay above it), and its pull-to-refresh spinner stops while a refetch is paused offline. `connectQueryLifecycle`'s cleanup sets the app back online, so no query stays paused on a stale "offline".

  Features: native-app-shell

- 0fd477c: Fixes from running the native starter on an iOS simulator.

  **PKCE uses S256 on React Native.** Hermes has no `crypto.subtle`, so supabase-js sent the PKCE challenge as `plain` (the verifier itself), and with no `crypto` at all made the verifier with `Math.random`. `createGenesisSupabase` takes `crypto` (`import * as ExpoCrypto from "expo-crypto"`), which installs `crypto.getRandomValues` and a SHA-256-only `crypto.subtle.digest` on `globalThis` from it, never replacing real WebCrypto. A PKCE client made with neither, on any platform, throws in development and logs an error in a release build. With the polyfill in place, `auth.getClaims()` always has the server check the token (`getUser`), because the polyfill can hash but can't verify a signature; supabase-js would otherwise try to verify asymmetric tokens locally and throw. `installWebCrypto`, `hasPkceCrypto`, `assertPkceCrypto` and `isDigestOnlyPolyfill` are on `/native`.

  **The keyboard moves the form.** `GenesisNativeApp` takes `keyboardProvider` (react-native-keyboard-controller's `KeyboardProvider`) and mounts it once around the app. `keyboardScroll`'s `KeyboardAwareScrollView` did nothing without it. It is read once, so an inline wrapper can't remount the app. In development, `keyboardScroll` without `keyboardProvider` logs an error. The ui-native `KeyboardScrollProvider` docs say it needs `KeyboardProvider` above it.

  **Genesis components are styled under NativeWind v4.** New `presets/nativewind` (`genesisNativewindPreset`): the Tailwind v3 preset plus the theme's role colors (`bg-primary`, `border-input`, `text-foreground`, `text-destructive`…, as `hsl(var(--…))`) and their variables, light on `:root` and dark under `prefers-color-scheme: dark`, with the same values as `themes/genesis.css`. With `presets/tailwind` alone, none of those classes were generated and `--radius` was never declared, so inputs had black square borders and primary buttons had no fill. The CLI's scaffolder writes the new preset into an Expo app's Tailwind config.

- 697c18c: `GenesisNativeApp` mounts `NativeToastProvider` around the screens, so `useToast()` from genesis-ui-native works on every screen without the app mounting one (it threw before). Toasts sit at the top by default, where a tab bar can't cover them; `toast={{ position, disableAnimation }}` places them and `toast={null}` leaves the provider to the app. A top toast now sits below the safe area's top (the status bar and the Dynamic Island) when a `SafeAreaProvider` is above it. `FeedbackForm` takes `sentAlert={false}` to leave the confirmation to `onSent`; the starter shows a toast after a sent report.

  Features: native-app-shell, native-components, support-feedback

### Patch Changes

- 4f1869d: `genesis add`, `genesis migrate`, `genesis upgrade` and `genesis init --template native`.

  - `genesis add <block>` adds a block from what its Genesis package declares (`package.json` `genesis.blocks`, or `defineBlock` declarations at a Node-safe `./blocks` export): installs its packages at the pinned release, copies its migrations in as new timestamped files with a checksum header, and its pgTAP tests, Edge Functions, skills and AGENTS.md fragment; writes Expo Router stubs for missing routes, adds its feature registry entry (or prints it), runs `features build` and prints what is left by hand. It never overwrites a file the app has. `--dry-run`, `--yes`, `--no-install`, `--list`.
  - `genesis migrate` copies new package migrations in after every existing one, and reports (never rewrites) a copy edited in the app or a package migration changed upstream; `--forward` writes a forward migration stub instead.
  - `genesis upgrade` moves every Genesis dependency to one release with the genesis-upgrade workflow's own bump (now shared: the workflow embeds `src/upgrade/bump-core.mjs`), runs codemods only for a declared breaking version (the registry is empty), refreshes the files Genesis owns in the app (`genesis.lock.json`) with a three-way decision and `git merge-file`, runs the doctor, and opens a pull request with `--pr`.
  - `genesis init <app> --template native` makes a new Expo app from the RN starter outside the monorepo: app-owned files only, renamed, `workspace:` deps pinned to the release, plain Metro config, the pnpm settings Metro needs, the eas, maestro and ci templates, and a `genesis.lock.json`. The CLI now ships the starter, the templates and a catalog of every package's block manifests in `dist/`. `init --native` is unchanged.

  `genesis-supabase` declares its `account` and `tenant-features` blocks in `package.json` (`genesis.blocks`: migrations, the `genesis-apple-revoke` function and its secrets, setup steps) and exports the declarations at `@marktiderman/genesis-supabase/blocks`. `genesis-native` declares `push` (migration 0005, the `genesis-push-send` function, the notification settings route), `app-updates` (migration 0002), `observability` and `devtools-overlay` the same way, with a test that each manifest says what its block declares.

- b3ee22b: Send feedback from the devtools overlay captures the screen once the overlay's sheet has finished closing, not after a fixed 400 ms that sometimes caught it half way down. The devtools block's `close()` (and the `devtoolsFeedback` slot's `close`) now returns a promise that resolves on the sheet's `onDismiss` (iOS), or after 800 ms where the platform doesn't report it (Android, which always waits that long); the sheet stays mounted while it slides away. The support block's slot waits for it, and still waits 400 ms for an overlay whose `close` returns nothing.

  Features: devtools-overlay, support-feedback

- 59d217d: The push soft prompt's content is centred in its sheet (iOS shows it as a full-height page sheet, where the few lines sat at the top). The version signature never prints an empty value: expo-updates gives `""` for the runtime version in a development build, so the devtools overlay's Build section read "Runtime " with nothing after it; it now reads "Runtime none" with updates off and "unknown" otherwise, and an empty version, build, channel or update id counts as not given.

  Features: push, app-updates

- Updated dependencies [73fb1f5]
- Updated dependencies [03e1fa0]
- Updated dependencies [1718648]
- Updated dependencies [a7db4d0]
- Updated dependencies [46f8fcb]
- Updated dependencies [99af0cd]
- Updated dependencies [e930dda]
- Updated dependencies [e930dda]
- Updated dependencies [3e596b9]
- Updated dependencies [0b8987b]
- Updated dependencies [0fd477c]
- Updated dependencies [b3ee22b]
- Updated dependencies [697c18c]
  - @marktiderman/genesis-features@0.3.0
  - @marktiderman/genesis-ui-native@2.3.0
  - @marktiderman/genesis-design-system@1.5.0

## 0.2.0

### Minor Changes

- 581f319: The updates block, `@marktiderman/genesis-native/updates`: `createUpdates({ platform, application, updates, policy, storage, appState, openURL })` and `<GenesisNativeApp updates={updates}>` (leave the prop out to turn it off).

  - **Force upgrade**: a minimum store version per platform, compared with `expo-application`'s installed version, shows a blocking screen with a store link and "Check again". A minimum without a store link forces nothing.
  - **Maintenance**: a live maintenance flag shows a blocking screen with "Try again".
  - **Update banner**: expo-updates is checked on launch and on coming to the front; a downloaded update for this runtime version shows a banner that reloads only on tap, and never while `useBlockReload(true)` is mounted or `canReload()` says no.
  - **What's new**: release notes once per version, remembered in storage; never on a fresh install.
  - **Version signature** (`useVersionSignature`) for an About row and support reports, and **channel switching** for test builds, off unless `channels: { enabled: true }`.
  - **Policy sources**: `staticPolicySource` and `supabasePolicySource`, cached on the phone. It fails open: no answer, a timeout (3 s behind the splash), a malformed version, a cache older than 7 days or dated in the future never blocks, and a cached maintenance flag never blocks a cold start.

  Each renderer is a slot of `GenesisNativeApp` (`forceUpgrade`, `maintenance`, `updateBanner`, `whatsNew`), a primitive (`ForceUpgradeScreen`, `MaintenanceScreen`, `UpdateBanner`, `WhatsNewSheet`) and a hook. The `updateBanner` slot now receives `{ reload, dismiss, canReload, blocked, reloading }` and renders only with the `updates` prop (it was a placeholder that rendered nothing by default). `expo-updates` and `expo-application` are passed in, never imported; `react-native-safe-area-context` is a new peer, for the banner. Blocking screens are drawn over the screens, which stay mounted.

  `@marktiderman/genesis-supabase` ships `migrations/0002_genesis_app_release_policy.sql`: `public.app_release_policy`, one row per app, row level security on, `select` for anon and authenticated only (granted and revoked by name), written only by the service role, with check constraints that keep malformed versions, links and notes out and require a store link with each minimum version, and a pgTAP test. The README's leftover merge markers are resolved.

  Features: app-updates, native-app-shell

### Patch Changes

- a3ce5bf: New package, `@marktiderman/genesis-native`: `<GenesisNativeApp>`, one root above an Expo app's screens. It runs ordered, run-once boot steps behind the splash (a per-step timeout, a retry that waits for a timed-out run, a minimum). It shows a fatal screen with "Try again" for a failed boot, a render error or a fatal global error, with a last-resort screen above every provider. Unhandled promise rejections on Hermes and every caught error reach `onError`. It keeps a TanStack Query client that works offline, and reads the Supabase session without hanging offline (it falls back to the stored session). It releases a deep link held across a sign-in. With `@marktiderman/genesis-native/persist` it saves chosen query-key roots to async storage, scoped to the signed-in user, with a 24-hour max age and an app-version buster, and clears them whenever the user changes. `boot`, `fatal`, `errorBoundary`, `signedOut` and `updateBanner` are slots. Each part is also exported on its own, with `normalizeLink` for expo-router's `+native-intent` and `createHydrationGate` for persisted stores. The umbrella re-exports it as `@marktiderman/genesis/native-app` and `/native-app/persist`.

  Features: native-app-shell

- Updated dependencies [e649267]
- Updated dependencies [47b13ff]
- Updated dependencies [954fb55]
- Updated dependencies [a38a00f]
  - @marktiderman/genesis-ui-native@2.2.0
  - @marktiderman/genesis-design-system@1.4.1
