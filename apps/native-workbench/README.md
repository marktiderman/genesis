# Genesis (the native showcase and workbench)

The Genesis native showcase: a real Genesis app that shows off every native feature, and where
each one is built, checked on a simulator and proven. It opens straight into the features, with
no sign-in and no backend: every screen runs on sample data.

It's a full Genesis app, made the way any app is (`genesis init native-workbench --template
native`), so it has what every Genesis app has: GenesisNativeApp and its modules, app updates,
deep links, EAS and Maestro. Inside this workspace it stays linked to the packages
(`workspace:^`), so a package change shows here with nothing published. The features that need a
signed-in person or a server (notifications, push, support, chat sync) are off in
`starter.config.ts`; their UI is shown on sample data in the showcase's screens. Its local Supabase
stack (ports 5442x) is optional and nothing in the showcase needs it: `supabase/` stays so a
showcase screen that needs a real backend (chat sync, push) can run against a local one later.

## The showcase

One tab per section: **Standards** (how every Genesis app behaves on iOS: the native header, the
tab bar, a row's actions, the way back), **Components**, **Layouts** and **Messages**. Each tab
lists its screens by the package that ships them; each screen says what it demonstrates.

The registry is `src/workbench/registry.ts`. Each screen is in `src/workbench/screens/` with its
`id`, `title`, `summary`, `section`, `package` and `covers` (the exports it shows); its route is
`/<section>/<id>` and its testIDs are `workbench-<id>-…`.

## Proving a change

```bash
pnpm --filter native-workbench workbench:prove                 # every flow in .maestro/workbench
pnpm --filter native-workbench workbench:prove --flow header   # one flow
pnpm --filter native-workbench prove:ios                       # the smoke flows (.maestro/flows)
```

It builds the development variant for the Simulator (cached by its sources and the packages'
sources), installs it on its own simulator ("Genesis Proof") and runs the flows; no
stack, no login (`--no-stack`). The evidence is `.e2e/artifacts/<run>/`: `summary.md`, each flow's
screenshots and Maestro's logs. Link it in the pull request.

Swipes and drags that Maestro can't make are checked with real gestures through Argent
(`gesture-swipe` on the same simulator) and noted in the PR.

## Adding a package's screens

A pull request that changes a native package (AGENTS.md):

1. adds or updates its screen in `src/workbench/screens/` and its line in the registry;
2. adds or updates its flow in `.maestro/workbench/`;
3. removes what it covers from `workbench-coverage.json`'s `notYet` list;
4. runs `workbench:prove` and links the evidence.

## TestFlight

The showcase ships to TestFlight (iOS only) through Genesis's own release lane
(`genesis add template release`; `genesis.config.json` `appFolder` and `release`). On a merge to
Genesis `main` that changes this app (`apps/native-workbench/**`) or the packages it reads
(`packages/**`), `.eas/workflows/deploy-production.yml` runs on EAS: when the fingerprint changed it
waits for the maintainer to approve the build on expo.dev (`release.approveBuilds`), then builds
and submits to TestFlight; otherwise it publishes an update to the builds already out, without
asking. Docs,
Markdown, `.maestro/` and CI files never start it. Nobody builds or submits by hand.

On EAS, `postinstall` (`scripts/eas-build-packages.mjs`) builds the workspace packages the app
depends on, since their git-ignored `dist/` is what the app's config loads.

The app is "Genesis (6d4da9)" in App Store Connect (Apple ID `6843045351`, `eas.json`
`submit.production.ios.ascAppId`; "Genesis" was taken, rename it there if you like), bundle id
`com.streamlineddigital.genesis` (the development variant adds `.dev`, the preview `.preview`),
slug `genesis`, Apple team 97HZA3D7W4. The EAS project is `@streamlined-digital/genesis`
(`starter.config.ts` `app.easProjectId`), linked to GitHub `marktiderman/genesis` with base
directory `/apps/native-workbench`. EAS holds the distribution certificate, a provisioning profile
for the app and one for its notification service extension, the push key and the App Store
Connect API key it submits with. TestFlight's internal group "Team (Expo)" has the testers.

Build 1 (1.0.0) was built and submitted by hand once, to create the App Store record; every
release since goes through the lane. One setup step is still the maintainer's: **add `EXPO_TOKEN`**
(an Expo robot token) to the EAS environment `production`, and say where a failed release goes
(`release.failureEmails` here, or `RELEASE_FAILURE_WEBHOOK`). Until then the lane can't publish
updates.

A merge to `main` that changes native code asks for approval of the TestFlight build (expo.dev, the
project's Workflows, the run's "Approve iOS build" job), and builds and submits it once approved.
