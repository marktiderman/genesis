// @feat:doctor-native
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  BUILTIN_RULES,
  loadGenesis,
  nativeLayouts,
  readPackageExports,
  runDoctor,
  sqlStatements,
  validateConfig,
  type DoctorConfig,
  type Finding,
} from "../src/doctor/index.js";
import { apiSchemas, argTypes, dynamicGrants } from "../src/doctor/supabase.js";
import { bundledNativeModules, excluded, overrideTarget } from "../src/doctor/expo-deps.js";
import { rangeSubset, satisfies } from "../src/doctor/semver.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

afterAll(cleanupApps);

const NATIVE: DoctorConfig = { packs: ["native"] };
/** Without git, `since` is what says which migrations are new; "0" makes every one new. */
const SUPABASE: DoctorConfig = { packs: ["supabase"], supabase: { since: "0" } };

const run = (fixture: string | null, config: DoctorConfig, extra: Record<string, string> = {}) =>
  runDoctor({ root: makeApp(fixture, extra), config });

/** `rule file:line subject` for compact assertions. */
const brief = (findings: Finding[], rule?: string) =>
  findings.filter((f) => !rule || f.rule === rule).map((f) => `${f.rule} ${f.file}:${f.line}${f.subject ? ` ${f.subject}` : ""}`);
const levels = (findings: Finding[], rule: string) => findings.filter((f) => f.rule === rule).map((f) => f.level);

/** A throwaway app with one migration. */
const migration = (sql: string, config: DoctorConfig = SUPABASE) => run(null, config, { "supabase/migrations/20260101000000_m.sql": sql });
const M = "supabase/migrations/20260101000000_m.sql";

const READY_APP_JSON = JSON.stringify({
  expo: {
    ios: {
      config: { usesNonExemptEncryption: false },
      infoPlist: {},
      privacyManifests: { NSPrivacyAccessedAPITypes: [] },
    },
    plugins: ["expo-router", ["expo-camera", { cameraPermission: "Scan a QR code to join a team." }]],
  },
});
const withDeps = (deps: Record<string, string>) => JSON.stringify({ name: "x", private: true, dependencies: deps });
/** A native app with only the given screen files (plus the fixture's package and app.json). */
const nativeApp = (files: Record<string, string>, config: DoctorConfig = NATIVE) =>
  run(null, config, { "package.json": withDeps({ "react-native": "1" }), "app.json": READY_APP_JSON, ...files });

describe("packs config", () => {
  it("validates packs and their settings", () => {
    expect(validateConfig({ packs: ["native", "supabase"], native: { routerRoot: "src/app" }, supabase: { base: "main" } }).packs).toEqual([
      "native",
      "supabase",
    ]);
    expect(() => validateConfig({ packs: ["android"] })).toThrow(/unknown pack "android"/);
    expect(() => validateConfig({ packs: "native" })).toThrow(/"packs" must be a list/);
    expect(() => validateConfig({ packs: ["native", "native"] })).toThrow(/lists a pack twice/);
    expect(() => validateConfig({ native: { routerRoot: "app" } })).toThrow(/native pack is not in "packs"/);
    expect(() => validateConfig({ packs: ["supabase"], supabase: { migration: "x" } })).toThrow(/supabase: unknown setting "migration"/);
    expect(() => validateConfig({ packs: ["supabase"], supabase: { exposedSchemas: "public" } })).toThrow(/must be a list/);
    expect(() => validateConfig({ packs: ["supabase"], supabase: { since: "" } })).toThrow(/must not be empty/);
  });

  it("normalizes pack folders, and rejects empty, absolute and outside paths", () => {
    const c = validateConfig({ packs: ["native", "supabase"], native: { routerRoot: "./app/" }, supabase: { migrations: "./db//migrations/", exposedSchemas: ["Public", "API"] } });
    expect(c.native?.routerRoot).toBe("app");
    expect(c.supabase?.migrations).toBe("db/migrations");
    expect(c.supabase?.exposedSchemas).toEqual(["public", "api"]);
    expect(() => validateConfig({ packs: ["native"], native: { routerRoot: "" } })).toThrow(/non-empty path/);
    expect(() => validateConfig({ packs: ["native"], native: { routerRoot: "/abs/app" } })).toThrow(/not absolute/);
    expect(() => validateConfig({ packs: ["supabase"], supabase: { migrations: "../elsewhere" } })).toThrow(/inside the app/);
    expect(() => validateConfig({ packs: ["supabase"], supabase: { migrations: "." } })).toThrow(/inside the app/);
  });

  it("pack rule ids are built-in, so rules and allow work and patterns can't take them", async () => {
    for (const id of ["native-raw-primitive", "native-literal-color", "native-custom-header", "native-screen-layout", "store-readiness", "eas-placeholder", "fingerprint-plugin-files", "release-lane-twice", "release-lane-live", "release-trigger-github", "preview-environment", "eas-workflow-size", "expo-native-deps"]) {
      expect(BUILTIN_RULES).toContain(id);
    }
    for (const id of ["migration-grants", "migration-rls", "migration-definer-search-path", "migration-edited", "migration-testing-kit", "migration-view-rls"]) expect(BUILTIN_RULES).toContain(id);
    await expect(run("clean", { patterns: [{ id: "migration-rls", files: ["src/**"], forbid: "x" }] })).rejects.toThrow(/built-in rule id/);
  });

  it("web apps are unaffected: no pack, no pack findings", async () => {
    const r = await run("native", {});
    expect(r.genesis.uiPackage).toBe("@marktiderman/genesis-ui");
    expect(r.findings.filter((f) => f.rule.startsWith("native-") || f.rule === "store-readiness")).toEqual([]);
  });
});

describe("native pack", () => {
  it("reads the native package and derives the screen layouts from its exports", () => {
    const g = loadGenesis(makeApp(null), NATIVE);
    expect(g.uiPackage).toBe("@marktiderman/genesis-ui-native");
    const pkg = readPackageExports(makeApp(null), "@marktiderman/genesis-ui-native")!;
    expect(nativeLayouts(pkg)).toEqual(["AuthScreen", "NativeResourcePage", "NativeResourceView", "ScreenContainer", "SettingsPage"]);
  });

  it("native-raw-primitive: wrapped primitives from react-native, multi-line and aliased imports included", async () => {
    const r = await run("native", NATIVE);
    expect(brief(r.findings, "native-raw-primitive")).toEqual([
      "native-raw-primitive components/ProfileScreen.tsx:2 ActivityIndicator",
      "native-raw-primitive components/ProfileScreen.tsx:3 Modal",
    ]);
    const modal = r.findings.find((f) => f.subject === "Modal")!;
    // Only replacements the installed package exports are named (NativeDrawer isn't in the fixture).
    expect(modal.message).toContain("use NativeDialog or NativeSheet from @marktiderman/genesis-ui-native");
    // A spinner points at the screen loading state first.
    const spinner = r.findings.find((f) => f.subject === "ActivityIndicator")!;
    expect(spinner.message).toContain("use NativeLoadingState or NativeSkeleton from @marktiderman/genesis-ui-native");
  });

  it("native-raw-primitive: namespace, require and export-from uses count; type-only imports don't", async () => {
    const r = await nativeApp({
      "src/a.ts": 'import * as RN from "react-native";\nexport const M = RN.Modal;\n',
      "src/b.ts": 'const Spin = require("react-native").ActivityIndicator;\nexport { Spin };\n',
      "src/c.ts": 'export { Modal } from "react-native";\n',
      "src/d.ts": 'const { Modal: M2 } = require("react-native");\nexport { M2 };\n',
      "src/e.ts": 'import type { Modal } from "react-native";\nimport { type ActivityIndicator, View } from "react-native";\nexport type T = [Modal, ActivityIndicator, typeof View];\n',
    });
    expect(brief(r.findings, "native-raw-primitive")).toEqual([
      "native-raw-primitive src/a.ts:2 Modal",
      "native-raw-primitive src/b.ts:1 ActivityIndicator",
      "native-raw-primitive src/c.ts:1 Modal",
      "native-raw-primitive src/d.ts:1 Modal",
    ]);
  });

  it("native-literal-color: replaces raw-color in native code; PlatformColor is fine", async () => {
    const r = await run("native", NATIVE);
    expect(brief(r.findings, "native-literal-color")).toEqual([
      "native-literal-color components/ProfileScreen.tsx:19 #ff0000",
      "native-literal-color components/ProfileScreen.tsx:19 rgba(0, 0, 0, 0.5)",
    ]);
    expect(brief(r.findings, "raw-color")).toEqual([]);
    expect(r.findings.find((f) => f.rule === "native-literal-color")!.message).toContain("useThemeRoles()");
  });

  it("native-custom-header: a hidden header with a hand-drawn one, and a hand-built tab bar (warn)", async () => {
    const r = await run("native", NATIVE);
    expect(brief(r.findings, "native-custom-header").sort()).toEqual([
      "native-custom-header app/(tabs)/_layout.tsx:5 tabBar prop",
      "native-custom-header app/_layout.tsx:8 AppHeader",
    ]);
    expect(levels(r.findings, "native-custom-header")).toEqual(["warn", "warn"]);
    expect(r.findings.find((f) => f.subject === "AppHeader")!.message).toContain("ScreenContainer's header props (composeHeaderOptions)");
  });

  it("native-custom-header: tabBar after an arrow-function screenOptions, and a layout's hidden header with the screen's own", async () => {
    const r = await nativeApp({
      "app/(tabs)/_layout.tsx":
        'import { Tabs } from "expo-router";\nexport default function L() {\n  return <Tabs screenOptions={({ route }) => ({ title: route.name })} tabBar={(p) => <Bar {...p} />} />;\n}\n',
      "app/_layout.tsx": 'import { Stack } from "expo-router";\nexport default function L() {\n  return <Stack screenOptions={{ headerShown: false }} />;\n}\n',
      "app/home.tsx": 'import { ScreenContainer } from "@marktiderman/genesis-ui-native";\nexport default function H() {\n  return (\n    <ScreenContainer>\n      <TopHeader />\n    </ScreenContainer>\n  );\n}\n',
    });
    expect(brief(r.findings, "native-custom-header").sort()).toEqual([
      "native-custom-header app/(tabs)/_layout.tsx:3 tabBar prop",
      "native-custom-header app/home.tsx:5 TopHeader",
    ]);
    expect(r.findings.find((f) => f.subject === "TopHeader")!.message).toContain("while app/_layout.tsx hides the navigator's");
  });

  it("native-custom-header: section headers and header-ish style names aren't a hand-drawn header", async () => {
    const r = await nativeApp({
      "app/list.tsx": [
        'import { Stack } from "expo-router";',
        'import { ScreenContainer } from "@marktiderman/genesis-ui-native";',
        "export default function L() {",
        "  return (",
        "    <ScreenContainer>",
        "      <Stack.Screen options={{ headerShown: false }} />",
        "      <SectionHeader title=\"A\" />",
        "      <ListHeader />",
        "      <View style={styles.headerImage} />",
        "    </ScreenContainer>",
        "  );",
        "}",
      ].join("\n"),
    });
    expect(brief(r.findings, "native-custom-header")).toEqual([]);
  });

  it("native-screen-layout: route screens render a layout directly, through a local import, or redirect", async () => {
    const r = await run("native", NATIVE);
    // index renders ScreenContainer, profile imports a screen that does, old-home redirects,
    // signing-in renders NativeLoadingState, _layout and +html aren't screens.
    expect(brief(r.findings, "native-screen-layout")).toEqual(["native-screen-layout app/settings.tsx:0"]);
    expect(r.findings.find((f) => f.rule === "native-screen-layout")!.level).toBe("warn");
  });

  it("native-screen-layout: honors native.routerRoot (./ prefix included) and says when the root is missing", async () => {
    const r = await run("native", validateConfig({ packs: ["native"], native: { routerRoot: "src/routes" } }));
    expect(brief(r.findings, "native-screen-layout")).toEqual(["native-screen-layout src/routes:0"]);
    const dotted = await run("native", validateConfig({ packs: ["native"], native: { routerRoot: "./app" } }));
    expect(brief(dotted.findings, "native-screen-layout")).toEqual(["native-screen-layout app/settings.tsx:0"]);
  });

  it("native-screen-layout: warns when src leaves the router root unscanned", async () => {
    const r = await run("native", { packs: ["native"], src: ["src"] });
    expect(brief(r.findings, "native-screen-layout")).toEqual(["native-screen-layout app:0"]);
    expect(r.findings.find((f) => f.rule === "native-screen-layout")!.message).toContain("add it to doctor.src");
  });

  it("store-readiness: encryption flag, Sign in with Apple, generic usage strings, privacy manifest (all warn)", async () => {
    const r = await run("native", NATIVE);
    expect(brief(r.findings, "store-readiness")).toEqual([
      "store-readiness app.json:0 usesNonExemptEncryption",
      "store-readiness app.json:0 NSCameraUsageDescription",
      "store-readiness app.json:0 privacyManifests",
      "store-readiness package.json:0 sign-in-with-apple",
    ]);
    expect(levels(r.findings, "store-readiness")).toEqual(["warn", "warn", "warn", "warn"]);
    const apple = r.findings.find((f) => f.subject === "sign-in-with-apple")!;
    expect(apple.message).toContain("Supabase google sign-in, expo-auth-session");
    expect(apple.message).toContain("guideline 4.8 asks for an equivalent login");
    expect(r.findings.find((f) => f.subject === "NSCameraUsageDescription")!.message).toContain("Expo's generic default string");
  });

  it("eas-placeholder: flags REPLACE_WITH_ left in eas.json and EAS workflows, not in comments (warn)", async () => {
    const r = await nativeApp({
      "eas.json": '{\n  "submit": {\n    "production": { "ios": { "ascAppId": "REPLACE_WITH_APP_STORE_CONNECT_APP_ID" } }\n  }\n}\n',
      ".eas/workflows/pr-preview.yml": 'on:\n  pull_request:\n    paths:\n      - "REPLACE_WITH_APP_FOLDER/**"\n',
      ".eas/workflows/e2e.yml": '# paths: ["REPLACE_WITH_APP_FOLDER/**"]\non:\n  workflow_dispatch: {}\n',
    });
    expect(brief(r.findings, "eas-placeholder")).toEqual([
      "eas-placeholder .eas/workflows/pr-preview.yml:4 REPLACE_WITH_APP_FOLDER",
      "eas-placeholder eas.json:3 REPLACE_WITH_APP_STORE_CONNECT_APP_ID",
    ]);
    expect(levels(r.findings, "eas-placeholder")).toEqual(["warn", "warn"]);
    expect(r.findings.find((f) => f.subject === "REPLACE_WITH_APP_FOLDER")!.message).toContain("only config changes start a preview");
    // Each says exactly what replaces it.
    expect(r.findings.find((f) => f.subject === "REPLACE_WITH_APP_STORE_CONNECT_APP_ID")!.message).toMatch(/^ascAppId is the template placeholder REPLACE_WITH_APP_STORE_CONNECT_APP_ID; replace it with the app's Apple ID from App Store Connect/);
    const filled = await nativeApp({ ".eas/workflows/pr-preview.yml": 'on:\n  pull_request:\n    paths:\n      - "src/**"\n' });
    expect(brief(filled.findings, "eas-placeholder")).toEqual([]);
  });

  it("fingerprint-plugin-files: the fingerprint policy and genesis-native's plugin need plugins hashed by their files (warn)", async () => {
    const config = 'export default { plugins: ["@marktiderman/genesis-cli", "@marktiderman/genesis-native/rich-push-plugin"] };\n';
    const missing = await nativeApp({ "app.config.ts": config });
    expect(brief(missing.findings, "fingerprint-plugin-files")).toEqual(["fingerprint-plugin-files app.config.ts:0"]);
    expect(levels(missing.findings, "fingerprint-plugin-files")).toEqual(["warn"]);
    expect(missing.findings.find((f) => f.rule === "fingerprint-plugin-files")!.message).toContain("genesis add template expo");
    const byPackage = await nativeApp({ "app.config.ts": config, "fingerprint.config.js": 'module.exports = { configPluginSourceType: "package" };\n' });
    expect(brief(byPackage.findings, "fingerprint-plugin-files")).toEqual(["fingerprint-plugin-files fingerprint.config.js:0"]);
    const ok = await nativeApp({ "app.config.ts": config, "fingerprint.config.js": 'module.exports = { configPluginSourceType: "files" };\n' });
    expect(brief(ok.findings, "fingerprint-plugin-files")).toEqual([]);
    // app.config.json, a static app.json passed through a dynamic app.config.js, and the withGenesis() wrapper all count.
    const plugins = { expo: { plugins: ["@marktiderman/genesis-cli", "@marktiderman/genesis-native/rich-push-plugin"] } };
    expect(brief((await nativeApp({ "app.json": "{}", "app.config.json": JSON.stringify(plugins) })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    expect(brief((await nativeApp({ "app.json": JSON.stringify(plugins), "app.config.js": "module.exports = ({ config }) => config;\n" })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    const wrapped = 'import { withGenesis } from "@marktiderman/genesis-cli/expo";\nexport default withGenesis({ plugins: ["@marktiderman/genesis-native/rich-push-plugin"], extra: { fingerprint: false } });\n';
    // The wrapper's call counts; `fingerprint: false` in the app's own config (extra) isn't its option.
    expect(brief((await nativeApp({ "app.config.ts": wrapped })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    // withGenesis told not to set the fingerprint policy (its options, the second argument): nothing to say.
    expect(brief((await nativeApp({ "app.config.ts": wrapped.replace("extra: { fingerprint: false } })", "extra: { fingerprint: false } }, { fingerprint: false })") })).findings, "fingerprint-plugin-files")).toEqual([]);
    // The plugin entry's own options, the same; another key named fingerprint doesn't turn it off.
    const entry = (options: string) => JSON.stringify({ expo: { extra: { fingerprint: false }, plugins: [["@marktiderman/genesis-cli", JSON.parse(options)], "@marktiderman/genesis-native/rich-push-plugin"] } });
    expect(brief((await nativeApp({ "app.json": entry('{"fingerprint": false}') })).findings, "fingerprint-plugin-files")).toEqual([]);
    expect(brief((await nativeApp({ "app.json": entry('{"privacy": {}}') })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    // The plugin by its /expo export is the same plugin, alone or with options.
    const viaExpo = (entry: unknown) => JSON.stringify({ expo: { plugins: [entry, "@marktiderman/genesis-native/rich-push-plugin"] } });
    expect(brief((await nativeApp({ "app.json": viaExpo("@marktiderman/genesis-cli/expo") })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    expect(brief((await nativeApp({ "app.json": viaExpo(["@marktiderman/genesis-cli/expo", { privacy: {} }]) })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    expect(brief((await nativeApp({ "app.json": viaExpo(["@marktiderman/genesis-cli/expo", { fingerprint: false }]) })).findings, "fingerprint-plugin-files")).toEqual([]);
    // An explicit runtimeVersion wins over the plugin's default (withGenesis keeps it): no fingerprint, nothing to say.
    const pinnedRuntime = (runtimeVersion: unknown) => JSON.stringify({ expo: { runtimeVersion, plugins: ["@marktiderman/genesis-cli", "@marktiderman/genesis-native/rich-push-plugin"] } });
    expect(brief((await nativeApp({ "app.json": pinnedRuntime("1.0.0") })).findings, "fingerprint-plugin-files")).toEqual([]);
    expect(brief((await nativeApp({ "app.json": pinnedRuntime({ policy: "appVersion" }) })).findings, "fingerprint-plugin-files")).toEqual([]);
    expect(brief((await nativeApp({ "app.json": pinnedRuntime({ policy: "fingerprint" }) })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    // Imported but never called, and not a plugin: Genesis sets nothing.
    const imported = 'import { withGenesis } from "@marktiderman/genesis-cli/expo";\nexport default { plugins: ["@marktiderman/genesis-native/rich-push-plugin"] };\n';
    expect(brief((await nativeApp({ "app.config.ts": imported })).findings, "fingerprint-plugin-files")).toEqual([]);
    // No genesis-native plugin: nothing to say.
    expect(brief((await nativeApp({ "app.config.ts": 'export default { runtimeVersion: { policy: "fingerprint" } };\n' })).findings, "fingerprint-plugin-files")).toEqual([]);
     // Comments are trivia: the wrapper's options still turn the fingerprint off, and a commented-out plugin isn't one.
    const commented = 'import { withGenesis } from "@marktiderman/genesis-cli/expo";\nexport default withGenesis({ plugins: ["@marktiderman/genesis-native/rich-push-plugin"] }, { /* opt out */ fingerprint: false, // a reason\n});\n';
    expect(brief((await nativeApp({ "app.config.ts": commented })).findings, "fingerprint-plugin-files")).toEqual([]);
    const urlInString = 'export default { plugins: [/* ["@marktiderman/genesis-cli", {}] */ "@marktiderman/genesis-native/rich-push-plugin"], extra: { url: "https://x.test/a" } };\n';
    expect(brief((await nativeApp({ "app.config.ts": urlInString })).findings, "fingerprint-plugin-files")).toEqual([]);
    // Only runtimeVersion sets the policy: `policy: "fingerprint"` in extra, with no Genesis plugin, isn't it.
    const extraPolicy = JSON.stringify({ expo: { extra: { policy: "fingerprint" }, plugins: ["@marktiderman/genesis-native/rich-push-plugin"] } });
    expect(brief((await nativeApp({ "app.json": extraPolicy })).findings, "fingerprint-plugin-files")).toEqual([]);
    const ownPolicy = JSON.stringify({ expo: { ios: { runtimeVersion: { policy: "fingerprint" } }, plugins: ["@marktiderman/genesis-native/rich-push-plugin"] } });
    expect(brief((await nativeApp({ "app.json": ownPolicy })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    // A runtimeVersion nested elsewhere (extra) isn't the config's: neither a policy nor an explicit pin.
    const extraRuntime = (runtimeVersion: unknown, plugins: unknown[]) => JSON.stringify({ expo: { extra: { runtimeVersion }, plugins } });
    expect(brief((await nativeApp({ "app.json": extraRuntime({ policy: "fingerprint" }, ["@marktiderman/genesis-native/rich-push-plugin"]) })).findings, "fingerprint-plugin-files")).toEqual([]);
    expect(brief((await nativeApp({ "app.json": extraRuntime("1.0.0", ["@marktiderman/genesis-cli", "@marktiderman/genesis-native/rich-push-plugin"]) })).findings, "fingerprint-plugin-files")).toHaveLength(1);
    const tsExtra = 'export default { extra: { runtimeVersion: "1.0.0" }, ios: { runtimeVersion: { policy: "fingerprint" } }, plugins: ["@marktiderman/genesis-native/rich-push-plugin"] };\n';
    expect(brief((await nativeApp({ "app.config.ts": tsExtra })).findings, "fingerprint-plugin-files")).toHaveLength(1);
  });

  it("release-lane-twice: native-release.yml beside a workflow that also releases (error)", async () => {
    const lane = { ".github/workflows/native-release.yml": "name: Native release\non:\n  push:\n    branches: [main]\njobs:\n  release:\n    steps:\n      - run: eas workflow:run .eas/workflows/deploy-production.yml --ref x\n" };
    const pushEas = { ".eas/workflows/deploy-production.yml": "on:\n  push:\n    branches: [main]\njobs:\n  update:\n    type: update\n" };
    const twice = await nativeApp({
      ...lane,
      ...pushEas,
      ".github/workflows/ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  a:\n    steps:\n      - run: eas update --channel production\n",
      // Only by hand: it can't double a release.
      ".github/workflows/manual.yml": "on:\n  workflow_dispatch: {}\njobs:\n  a:\n    steps:\n      - run: eas update --channel production\n",
    });
    expect(brief(twice.findings, "release-lane-twice")).toEqual(["release-lane-twice .eas/workflows/deploy-production.yml:0 .eas/workflows/deploy-production.yml", "release-lane-twice .github/workflows/ota.yml:0 .github/workflows/ota.yml"]);
    expect(levels(twice.findings, "release-lane-twice")).toEqual(["error", "error"]);
    // The lane dispatches to deploy-production.yml: its finding says to merge it, never to remove it; another rival's says to remove it.
    const message = (subject: string) => twice.findings.find((f) => f.rule === "release-lane-twice" && f.subject === subject)!.message;
    // Beside native-release.yml, deploy-production.yml's push trigger is EAS's lane: retire GitHub's, or merge the dispatch-only text.
    expect(message(".eas/workflows/deploy-production.yml")).toContain("genesis add template release --trigger eas, which retires it");
    expect(message(".eas/workflows/deploy-production.yml")).toMatch(/release\.trigger to "github" and merge deploy-production\.yml's \.genesis-next/);
    expect(message(".eas/workflows/deploy-production.yml")).not.toMatch(/remove/i);
    expect(message(".github/workflows/ota.yml")).toContain("Remove it");
    // The lane's own dispatch-only file, or no native-release.yml at all: nothing to say.
    expect(brief((await nativeApp({ ...lane, ".eas/workflows/deploy-production.yml": "on:\n  workflow_dispatch: {}\njobs:\n  u:\n    type: update\n" })).findings, "release-lane-twice")).toEqual([]);
    expect(brief((await nativeApp(pushEas)).findings, "release-lane-twice")).toEqual([]);
    // A custom EAS job that runs a release command itself counts; one that only queries (build:list, update:view) doesn't.
    const custom = (run: string) => ({ ...lane, ".eas/workflows/ship.yml": `on:\n  push:\n    branches: [main]\njobs:\n  ship:\n    steps:\n      - uses: eas/checkout\n      - run: ${run}\n` });
    expect(brief((await nativeApp(custom("npx --yes eas-cli@26.0.0 update --channel production --auto"))).findings, "release-lane-twice")).toEqual(["release-lane-twice .eas/workflows/ship.yml:0 .eas/workflows/ship.yml"]);
    expect(brief((await nativeApp(custom("eas build:list --json && eas update:view g --json"))).findings, "release-lane-twice")).toEqual([]);
    // EAS's lane (no native-release.yml): a GitHub workflow that also releases on push is its rival.
    const easTwice = await nativeApp({ ...pushEas, ".github/workflows/ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  a:\n    steps:\n      - run: eas update --channel production\n" });
    expect(brief(easTwice.findings, "release-lane-twice")).toEqual(["release-lane-twice .github/workflows/ota.yml:0 .github/workflows/ota.yml"]);
    expect(easTwice.findings.find((f) => f.rule === "release-lane-twice")!.message).toContain("beside .eas/workflows/deploy-production.yml");
    // A push trigger only for another branch (a preview lane) releases nothing from main.
    expect(brief((await nativeApp({ ...lane, ".eas/workflows/preview.yml": "on:\n  push:\n    branches: [preview]\njobs:\n  update:\n    type: update\n" })).findings, "release-lane-twice")).toEqual([]);
  });

  it("release-lane-live: a deploy-production.yml nothing starts is an error; files on the other trigger than release.trigger warn", async () => {
    const dispatchOnly = { ".eas/workflows/deploy-production.yml": "on:\n  workflow_dispatch: {}\njobs:\n  u:\n    type: update\n" };
    const pushEas = { ".eas/workflows/deploy-production.yml": "on:\n  push:\n    branches: [main]\njobs:\n  u:\n    type: update\n" };
    const githubLane = { ".github/workflows/native-release.yml": "on:\n  push:\n    branches: [main]\njobs:\n  release:\n    steps:\n      - run: eas workflow:run .eas/workflows/deploy-production.yml --ref x\n" };
    // Dispatch-only, and no live dispatcher (the case a consumer app's blocked GitHub Actions hid): a merge ships nothing.
    for (const extra of [{}, { ".github/workflows/native-release.yml": "on:\n  workflow_dispatch: {}\njobs: {}\n" }]) {
      const dead = await nativeApp({ ...dispatchOnly, ...extra });
      expect(brief(dead.findings, "release-lane-live")).toEqual(["release-lane-live .eas/workflows/deploy-production.yml:0 .eas/workflows/deploy-production.yml"]);
      expect(levels(dead.findings, "release-lane-live")).toEqual(["error"]);
      expect(dead.findings.find((f) => f.rule === "release-lane-live")!.message).toContain("nothing starts a release");
      expect(dead.findings.find((f) => f.rule === "release-lane-live")!.message).toContain("genesis add template release --trigger eas");
    }
    // One live trigger that matches release.trigger: quiet.
    expect(brief((await nativeApp(pushEas)).findings, "release-lane-live")).toEqual([]);
    // Drift: release.trigger eas with GitHub's lane still in place, or github with EAS's.
    const drift = await nativeApp({ ...dispatchOnly, ...githubLane, "genesis.config.json": JSON.stringify({ release: { trigger: "eas" } }) });
    expect(levels(drift.findings, "release-lane-live")).toEqual(["warn"]);
    expect(drift.findings.find((f) => f.rule === "release-lane-live")!.message).toContain('release.trigger is "eas", but releases still start from GitHub Actions');
    // On GitHub's trigger (set, or read from the lane in place): a warning of its own names the move.
    for (const config of [{}, { "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) }]) {
      const onGithub = await nativeApp({ ...dispatchOnly, ...githubLane, ...config });
      expect(brief(onGithub.findings, "release-lane-live")).toEqual([]);
      expect(levels(onGithub.findings, "release-trigger-github")).toEqual(["warn"]);
      expect(onGithub.findings.find((f) => f.rule === "release-trigger-github")!.message).toContain("genesis add template release --trigger eas");
    }
    const back = await nativeApp({ ...pushEas, "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) });
    expect(levels(back.findings, "release-lane-live")).toEqual(["warn"]);
    // No release workflow at all: nothing to say.
    expect(brief((await nativeApp({})).findings, "release-lane-live")).toEqual([]);
    // The repository's own starter (not native-release.yml) that dispatches the lane on a push: live, not an error.
    const ownStarter = { ".github/workflows/mobile-ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  ota:\n    steps:\n      - run: npx eas-cli workflow:run .eas/workflows/deploy-production.yml\n" };
    // On release.trigger "eas" (the default) it is drift, a warning naming that file; on "github", quiet.
    const ownDrift = await nativeApp({ ...dispatchOnly, ...ownStarter });
    expect(levels(ownDrift.findings, "release-lane-live")).toEqual(["warn"]);
    const ownMessage = ownDrift.findings.find((f) => f.rule === "release-lane-live")!.message;
    expect(ownMessage).toContain("remove .github/workflows/mobile-ota.yml in the same change");
    expect(ownMessage).not.toContain("retires");
    const ownGithub = await nativeApp({ ...dispatchOnly, ...ownStarter, "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) });
    expect(levels(ownGithub.findings, "release-lane-live")).toEqual([]);
    // One that runs another EAS workflow on a push (a preview) doesn't start the release: still the error.
    const otherWorkflow = { ".github/workflows/mobile-ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  ota:\n    steps:\n      - run: npx eas-cli workflow:run .eas/workflows/preview.yml\n" };
    expect(levels((await nativeApp({ ...dispatchOnly, ...otherWorkflow })).findings, "release-lane-live")).toEqual(["error"]);
    // One that publishes itself (eas update) ships on a merge: live.
    const directUpdate = { ".github/workflows/mobile-ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  ota:\n    steps:\n      - run: npx eas-cli update --channel production\n" };
    expect(levels((await nativeApp({ ...dispatchOnly, ...directUpdate, "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) })).findings, "release-lane-live")).toEqual([]);
    // Each command of a step on its own: a direct update beside a preview dispatch in one step is live.
    const mixedStep = { ".github/workflows/mobile-ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  ota:\n    steps:\n      - run: npx eas-cli update --channel production && npx eas-cli workflow:run .eas/workflows/preview.yml\n" };
    expect(levels((await nativeApp({ ...dispatchOnly, ...mixedStep, "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) })).findings, "release-lane-live")).toEqual([]);
    // A dispatch written over two lines (a `\` continuation) is still one command: live.
    const continued = { ".github/workflows/mobile-ota.yml": "on:\n  push:\n    branches: [main]\njobs:\n  ota:\n    steps:\n      - run: |\n          npx eas-cli workflow:run \\\n            .eas/workflows/deploy-production.yml\n" };
    expect(levels((await nativeApp({ ...dispatchOnly, ...continued, "genesis.config.json": JSON.stringify({ release: { trigger: "github" } }) })).findings, "release-lane-live")).toEqual([]);
    // A manual-only one still starts nothing.
    const manualStarter = { ".github/workflows/mobile-ota.yml": "on:\n  workflow_dispatch: {}\njobs:\n  ota:\n    steps:\n      - run: npx eas-cli workflow:run .eas/workflows/deploy-production.yml\n" };
    expect(levels((await nativeApp({ ...dispatchOnly, ...manualStarter })).findings, "release-lane-live")).toEqual(["error"]);
  });

  it("preview-environment: pr-preview.yml reading the release's EAS environment (warn)", async () => {
    const preview = (env: string) => ({ ".eas/workflows/pr-preview.yml": `on:\n  pull_request_labeled:\n    labels: [Preview]\njobs:\n  publish_update:\n    environment: ${env}\n    steps:\n      - run: echo\n` });
    const bad = await nativeApp(preview("production"));
    expect(brief(bad.findings, "preview-environment")).toEqual(["preview-environment .eas/workflows/pr-preview.yml:0 production"]);
    expect(levels(bad.findings, "preview-environment")).toEqual(["warn"]);
    expect(bad.findings.find((f) => f.rule === "preview-environment")!.message).toContain('"preview-release"');
    expect(brief((await nativeApp(preview("preview-release"))).findings, "preview-environment")).toEqual([]);
    // The release's environment is the one release.easEnvironment names.
    expect(brief((await nativeApp({ ...preview("store"), "genesis.config.json": JSON.stringify({ release: { easEnvironment: "store" } }) })).findings, "preview-environment")).toHaveLength(1);
  });

  it("release-lane-twice reads GitHub's lane from a live workflow; eas-workflow-size refuses a file EAS won't run", async () => {
    const pushEas = { ".eas/workflows/deploy-production.yml": "on:\n  push:\n    branches: [main]\njobs:\n  update:\n    type: update\n" };
    // A native-release.yml kept beside EAS's trigger with no push trigger releases nothing: no error.
    const kept = await nativeApp({ ...pushEas, ".github/workflows/native-release.yml": "on:\n  workflow_dispatch: {}\njobs:\n  release:\n    steps:\n      - run: eas workflow:run .eas/workflows/deploy-production.yml --ref x\n" });
    expect(brief(kept.findings, "release-lane-twice")).toEqual([]);
    const big = await nativeApp({ ".eas/workflows/huge.yml": `name: huge\n# ${"x".repeat(17000)}\njobs: {}\n` });
    expect(brief(big.findings, "eas-workflow-size")).toEqual(["eas-workflow-size .eas/workflows/huge.yml:0 huge.yml"]);
    expect(levels(big.findings, "eas-workflow-size")).toEqual(["error"]);
    expect(brief((await nativeApp(pushEas)).findings, "eas-workflow-size")).toEqual([]);
  });

  it("store-readiness: a ready app.json passes", async () => {
    const r = await run("native", NATIVE, {
      "app.json": READY_APP_JSON,
      "package.json": withDeps({ "expo-camera": "1", "expo-auth-session": "1", "expo-apple-authentication": "1" }),
    });
    expect(brief(r.findings, "store-readiness")).toEqual([]);
  });

  it("store-readiness: false opts a permission out; Supabase's apple provider is Sign in with Apple; expo-auth-session alone isn't sign-in", async () => {
    const appJson = JSON.parse(READY_APP_JSON);
    appJson.expo.plugins.push(["expo-image-picker", { photosPermission: "Pick a profile photo.", cameraPermission: false }]);
    const r = await run("native", NATIVE, {
      "app.json": JSON.stringify(appJson),
      "package.json": withDeps({ "expo-camera": "1", "expo-image-picker": "1", "expo-auth-session": "1" }),
      "src/lib/sign-in.ts": 'export const go = (s: any) => [s.auth.signInWithOAuth({ provider: "google" }), s.auth.signInWithOAuth({ provider: "apple" })];\n',
    });
    expect(brief(r.findings, "store-readiness")).toEqual([]);
    const authOnly = await run("native", NATIVE, {
      "app.json": READY_APP_JSON,
      "package.json": withDeps({ "expo-auth-session": "1" }),
      "src/lib/sign-in.ts": "export {};\n",
    });
    expect(brief(authOnly.findings, "store-readiness")).toEqual([]);
  });

  it("store-readiness: playback-only and library-only modules get a hedged warning; Face ID is checked", async () => {
    const r = await run("native", NATIVE, {
      "app.json": READY_APP_JSON,
      "package.json": withDeps({ "expo-av": "1", "expo-local-authentication": "1" }),
      "src/lib/sign-in.ts": "export {};\n",
    });
    expect(brief(r.findings, "store-readiness")).toEqual([
      "store-readiness app.json:0 NSMicrophoneUsageDescription",
      "store-readiness app.json:0 NSFaceIDUsageDescription",
    ]);
    expect(r.findings[0].message).toContain("expo-av, if the app records audio");
    expect(r.findings[0].message).toContain("microphonePermission: false if it doesn't");
  });

  it("store-readiness: scans a dynamic app.config.ts as text", async () => {
    const root = makeApp("native", {
      "app.config.ts": [
        "export default () => ({",
        "  ios: { config: { usesNonExemptEncryption: false }, privacyManifests: { NSPrivacyAccessedAPITypes: [] } },",
        "  plugins: [['expo-camera', { cameraPermission: process.env.CAMERA_COPY }]],",
        "});",
      ].join("\n"),
      "package.json": withDeps({ "expo-camera": "1", "expo-location": "1", "expo-apple-authentication": "1" }),
    });
    rmSync(path.join(root, "app.json"));
    const r = await runDoctor({ root, config: NATIVE });
    expect(brief(r.findings, "store-readiness")).toEqual(["store-readiness app.config.ts:0 NSLocationWhenInUseUsageDescription"]);
  });

  it("store-readiness: withGenesis() covers export compliance, and the privacy manifest when a package needs one", async () => {
    const appJson = (plugin: unknown) => JSON.stringify({ expo: { plugins: ["expo-router", plugin] } });
    const deps = { "expo-apple-authentication": "1", "@react-native-async-storage/async-storage": "1" };
    const covered = await run("native", NATIVE, { "app.json": appJson("@marktiderman/genesis-cli"), "package.json": withDeps(deps) });
    expect(brief(covered.findings, "store-readiness")).toEqual([]);

    // Its options turn each step off, and with no package that needs a manifest it writes none.
    const off = await run("native", NATIVE, {
      "app.json": appJson(["@marktiderman/genesis-cli", { exportCompliance: false, privacyManifest: false }]),
      "package.json": withDeps(deps),
    });
    expect(brief(off.findings, "store-readiness")).toEqual(["store-readiness app.json:0 usesNonExemptEncryption", "store-readiness app.json:0 privacyManifests"]);
    const nothingToDeclare = await run("native", NATIVE, {
      "app.json": appJson("@marktiderman/genesis-cli"),
      "package.json": withDeps({ "expo-apple-authentication": "1" }),
    });
    expect(brief(nothingToDeclare.findings, "store-readiness")).toEqual(["store-readiness app.json:0 privacyManifests"]);

    // A dynamic config is read as text.
    const root = makeApp("native", {
      "app.config.ts": 'export default () => ({ plugins: ["expo-router", "@marktiderman/genesis-cli"] });\n',
      "package.json": withDeps(deps),
    });
    rmSync(path.join(root, "app.json"));
    expect(brief((await runDoctor({ root, config: NATIVE })).findings, "store-readiness")).toEqual([]);

    // Importing the package isn't listing the plugin.
    const importOnly = makeApp("native", {
      "app.config.ts": 'import { doctor } from "@marktiderman/genesis-cli";\nexport default () => ({ plugins: ["expo-router"] });\n',
      "package.json": withDeps(deps),
    });
    rmSync(path.join(importOnly, "app.json"));
    expect(brief((await runDoctor({ root: importOnly, config: NATIVE })).findings, "store-readiness")).toEqual([
      "store-readiness app.config.ts:0 usesNonExemptEncryption",
      "store-readiness app.config.ts:0 privacyManifests",
    ]);
  });

  it("store-readiness: no Expo config is a warning", async () => {
    const root = makeApp("native");
    rmSync(path.join(root, "app.json"));
    const r = await runDoctor({ root, config: NATIVE });
    expect(brief(r.findings, "store-readiness")).toEqual(["store-readiness app.json:0"]);
    expect(r.findings.find((f) => f.rule === "store-readiness")!.level).toBe("warn");
  });

  it("allow and rules apply to pack rules", async () => {
    const r = await run("native", {
      packs: ["native"],
      rules: { "store-readiness": "off", "native-literal-color": "warn" },
      allow: [{ rule: "native-screen-layout", file: "app/settings.tsx", reason: "placeholder screen" }],
    });
    expect(brief(r.findings, "store-readiness")).toEqual([]);
    expect(brief(r.findings, "native-screen-layout")).toEqual([]);
    expect(levels(r.findings, "native-literal-color")).toEqual(["warn", "warn"]);
  });
});

describe("supabase pack", () => {
  it("reads SQL statements with comments, strings and dollar-quoted bodies blanked", () => {
    const s = sqlStatements("-- a; b\ncreate table t (x text default 'a;b');\n/* c; */ select $$ ; $$;\n\nSELECT \"Mixed\".x");
    expect(s).toEqual([
      { sql: "create table t (x text default '')", line: 2, bodies: [] },
      { sql: "select $$ $$", line: 3, bodies: [" ; "] },
      { sql: "select mixed.x", line: 5, bodies: [] },
    ]);
  });

  it("reads E'' strings with backslash escapes", () => {
    const s = sqlStatements("select E'it\\'s; fine';\nselect 'plain\\';\nselect 2");
    expect(s.map((x) => x.sql)).toEqual(["select e''", "select ''", "select 2"]);
  });

  it("keys functions by argument types", () => {
    expect(argTypes("p uuid, q text default 'x', out r int, variadic v int[]")).toEqual(["uuid", "text", "int[]"]);
    expect(argTypes("double precision, a timestamp with time zone, int, varchar(10)")).toEqual([
      "double precision",
      "timestamp with time zone",
      "integer",
      "character varying",
    ]);
  });

  it("migration-grants, migration-rls and migration-definer-search-path on the fixture", async () => {
    const r = await run("supabase", SUPABASE);
    expect(brief(r.findings)).toEqual([
      "migration-rls supabase/migrations/20260101000000_init.sql:5 public.todos",
      "migration-definer-search-path supabase/migrations/20260101000000_init.sql:13 private.do_thing(uuid)",
      // The body's `execute 'grant … to anon'` can't be read, so it's a warning.
      "migration-grants supabase/migrations/20260101000000_init.sql:13 dynamic grant",
      "migration-grants supabase/migrations/20260102000000_grants.sql:2 on all functions",
      "migration-grants supabase/migrations/20260102000000_grants.sql:3 alter default privileges",
      "migration-grants supabase/migrations/20260102000000_grants.sql:5 private.do_thing",
    ]);
    // A blanket grant to authenticated is a warning; to anon or public an error.
    expect(r.findings.map((f) => f.level)).toEqual(["error", "error", "warn", "warn", "error", "error"]);
    expect(r.findings.find((f) => f.subject === "private.do_thing")!.message).toContain("to anon;");
  });

  it("migration-testing-kit: the pgTAP kit never ships as a migration", async () => {
    const r = await migration("create table public.notes (id uuid primary key);\ncreate schema if not exists genesis_testing;\n");
    expect(brief(r.findings, "migration-testing-kit")).toEqual([`migration-testing-kit ${M}:2 genesis_testing`]);
    expect(levels(r.findings, "migration-testing-kit")).toEqual(["error"]);
    const clean = await migration("create table public.genesis_testings (id uuid primary key);\n");
    expect(brief(clean.findings, "migration-testing-kit")).toEqual([]);
  });

  it("migration-view-rls: a view in an exposed schema runs as the signed-in user", async () => {
    const r = await migration(
      [
        "create table public.tasks (id uuid primary key);",
        "alter table public.tasks enable row level security;",
        "create view public.plain as select * from public.tasks;",
        "create view public.safe with (security_invoker = true) as select * from public.tasks;",
        "create view public.fixed as select * from public.tasks;",
        "alter view public.fixed set (security_invoker = true);",
        "create view public.undone with (security_invoker) as select * from public.tasks;",
        "create or replace view public.undone as select * from public.tasks;",
        "create view public.reset with (security_invoker = on, security_barrier = true) as select * from public.tasks;",
        "alter view public.reset reset (security_invoker);",
        "create view public.off with (security_invoker = false) as select * from public.tasks;",
        "create view public.gone as select * from public.tasks;",
        "drop view public.gone;",
        "create view private.internal as select * from public.tasks;",
        "create view public.old_name as select * from public.tasks;",
        "alter view public.old_name rename to new_name;",
      ].join("\n") + "\n",
    );
    expect(brief(r.findings, "migration-view-rls")).toEqual([
      `migration-view-rls ${M}:3 public.plain`,
      `migration-view-rls ${M}:8 public.undone`,
      `migration-view-rls ${M}:9 public.reset`,
      `migration-view-rls ${M}:11 public.off`,
      `migration-view-rls ${M}:15 public.new_name`,
    ]);
    expect(levels(r.findings, "migration-view-rls")).toEqual(["error", "error", "error", "error", "error"]);
  });

  it("migration-grants: without git or since, grants are skipped with a warning instead of flagging applied migrations", async () => {
    const r = await run("supabase", { packs: ["supabase"] });
    expect(brief(r.findings, "migration-grants")).toEqual(["migration-grants supabase/migrations:0"]);
    expect(levels(r.findings, "migration-grants")).toEqual(["warn"]);
    expect(r.findings.find((f) => f.rule === "migration-grants")!.message).toContain("set doctor.supabase.since");
    // since: files sorting before it are applied and trusted.
    const since = await run("supabase", { packs: ["supabase"], supabase: { since: "20260102" } });
    expect(brief(since.findings, "migration-grants").every((s) => s.includes("20260102000000_grants.sql"))).toBe(true);
    const later = await run("supabase", { packs: ["supabase"], supabase: { since: "20260103" } });
    expect(brief(later.findings, "migration-grants")).toEqual([]);
  });

  it("migration-grants: false positives and negatives", async () => {
    const r = await migration(
      [
        "grant execute on all functions in schema public to service_role;",
        "grant execute on all functions in schema public to postgres;",
        "alter default privileges in schema public revoke grant option for execute on functions from public;",
        "grant execute on function public.g(p private.t) to anon;",
        "grant execute on function private.f() to anon granted by postgres;",
        "grant execute on function app_private.h(), public.ok() to public;",
        "grant usage on schema private to anon;",
        "grant usage on schema public to anon;",
        "alter default privileges for role postgres in schema public grant execute on functions to authenticated;",
      ].join("\n"),
    );
    expect(brief(r.findings, "migration-grants")).toEqual([
      `migration-grants ${M}:5 private.f`,
      `migration-grants ${M}:6 app_private.h`,
      `migration-grants ${M}:7 schema private`,
      `migration-grants ${M}:9 alter default privileges`,
    ]);
    expect(levels(r.findings, "migration-grants")).toEqual(["error", "error", "error", "warn"]);
  });

  it("migration-grants: grants built in dynamic SQL are a warning", async () => {
    const r = await migration(
      [
        "do $$ declare f text; begin",
        "  for f in select oid::regprocedure::text from pg_proc loop",
        "    execute format('grant execute on function %s to anon', f);",
        "  end loop;",
        "end $$;",
        "do $$ begin execute 'grant select on public.t to ' || current_setting('app.role'); end $$;",
        "do $$ begin execute format('grant usage on schema %I to authenticated', 'x'); end $$;",
        "do $$ begin perform 1; -- 'grant all to anon'\nend $$;",
        "do $$ begin execute $q$grant execute on function public.f() to anon$q$; end $$;",
      ].join("\n"),
    );
    expect(brief(r.findings, "migration-grants")).toEqual([
      `migration-grants ${M}:1 dynamic grant`,
      `migration-grants ${M}:6 dynamic grant`,
      `migration-grants ${M}:10 dynamic grant`,
    ]);
    expect(levels(r.findings, "migration-grants")).toEqual(["warn", "warn", "warn"]);
    expect(r.findings.filter((f) => f.rule === "migration-grants").map((f) => f.message)).toEqual([
      expect.stringContaining("grant to anon in dynamic SQL"),
      expect.stringContaining("computed role"),
      expect.stringContaining("grant to anon in dynamic SQL"),
    ]);
  });

  it("dynamicGrants: format specifiers, comments and raise messages", () => {
    expect(dynamicGrants("execute format('grant execute on function public.f() to %1$i', 'anon');")).toEqual([null]);
    expect(dynamicGrants("execute format('grant usage on schema x to %i', r);")).toEqual([null]);
    expect(dynamicGrants("execute format('grant usage on schema x to %10s', r);")).toEqual([null]);
    expect(dynamicGrants("execute format('grant usage on schema x to authenticated');")).toEqual([]);
    expect(dynamicGrants("/* execute 'grant all on t to anon'; */ perform 1;")).toEqual([]);
    expect(dynamicGrants("perform 1; -- see /* below\nexecute 'grant all on t to anon'; /* done */")).toEqual(["anon"]);
    expect(dynamicGrants("raise notice 'grant all on t to anon'; execute 'grant select on t to public';")).toEqual(["public"]);
    expect(dynamicGrants(`execute 'grant select on table public."raise" to anon';`)).toEqual(["anon"]);
    expect(dynamicGrants("raise 'grant all on t to anon'; raise using message = 'grant all on t to anon';")).toEqual([]);
  });

  it("dynamicGrants: a grant after another statement in the string, and default privileges", () => {
    expect(dynamicGrants("execute 'revoke all on t from public; grant select on t to ' || r;")).toEqual([null]);
    expect(dynamicGrants("execute 'revoke all on t from anon; grant select on t to authenticated';")).toEqual([]);
    expect(dynamicGrants("execute 'alter default privileges in schema x grant execute on functions to anon';")).toEqual(["anon"]);
    expect(dynamicGrants("execute e'grant select on t to \\'anon\\'';")).toEqual(["anon"]);
    expect(dynamicGrants("execute 'grant select on t to %s granted by postgres';")).toEqual([null]);
    expect(dynamicGrants("execute 'grant select on t to service_role with grant option';")).toEqual([]);
  });

  it("migration-rls: dynamic enables, disable, rename and set schema", async () => {
    const r = await migration(
      [
        "create table a (id int);",
        "create table b (id int);",
        "do $$ declare t text; begin foreach t in array array['a','b'] loop",
        "  execute format('alter table public.%I enable row level security', t);",
        "end loop; end $$;",
        "create table c (id int);",
        "alter table c enable row level security;",
        "alter table c disable row level security;",
        "create table d (id int);",
        "alter table d rename to e;",
        "alter table e enable row level security;",
        "create table f (id int);",
        "alter table f rename to g;",
        "create table private.h (id int);",
        "alter table private.h set schema public;",
      ].join("\n"),
    );
    expect(brief(r.findings, "migration-rls")).toEqual([`migration-rls ${M}:8 public.c`, `migration-rls ${M}:12 public.g`, `migration-rls ${M}:14 public.h`]);
    expect(r.findings.find((f) => f.subject === "public.c")!.message).toMatch(/^disables row level security/);
  });

  it("exposedSchemas widens the RLS check, case-insensitively", async () => {
    const r = await run("supabase", validateConfig({ packs: ["supabase"], supabase: { since: "0", exposedSchemas: ["PUBLIC", "Private"] } }));
    expect(brief(r.findings, "migration-rls").map((s) => s.split(" ").pop())).toEqual(["public.todos", "private.secrets"]);
  });

  it("migration-definer-search-path: overloads are separate; alter function can add definer or the search_path", async () => {
    const r = await migration(
      [
        "create function public.f(a int) returns int language sql security definer set search_path = '' as $$ select 1 $$;",
        "create function public.f(a text) returns int language sql security definer as $$ select 1 $$;",
        "create function public.g(p uuid) returns int language sql as $$ select 1 $$;",
        "alter function public.g(uuid) security definer;",
        "create function public.h(int) returns int language sql security definer as $$ select 1 $$;",
        "alter function public.h(integer) set search_path = public;",
        "create function public.k() returns int language sql security definer as $$ select 1 $$;",
        "alter function public.k() rename to k2;",
      ].join("\n"),
    );
    expect(brief(r.findings, "migration-definer-search-path")).toEqual([
      `migration-definer-search-path ${M}:2 public.f(text)`,
      `migration-definer-search-path ${M}:4 public.g(uuid)`,
      `migration-definer-search-path ${M}:7 public.k2()`,
    ]);
  });

  it("a missing migrations folder is a config error", async () => {
    await expect(run("clean", SUPABASE)).rejects.toThrow(/supabase\/migrations, which doesn't exist/);
  });

  describe("with git", () => {
    const git = (root: string, ...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=Doctor Test", "-c", "user.email=doctor@example.test", "-c", "commit.gpgsign=false", "-c", "core.fsmonitor=false", "-c", "maintenance.auto=false", ...args],
        { cwd: root, stdio: "pipe" },
      );
    const repo = () => {
      const root = makeApp("supabase", { ".gitignore": "node_modules\n", "supabase/migrations/README.md": "notes\n" });
      git(root, "init", "-q", "-b", "main");
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", "applied");
      git(root, "switch", "-q", "-c", "feature");
      return root;
    };

    it("migration-edited: a migration on the base was changed; grants are checked only in new or changed files", async () => {
      const root = repo();
      appendFileSync(path.join(root, "supabase/migrations/20260101000000_init.sql"), "\ncomment on table public.notes is 'x';\n");
      appendFileSync(path.join(root, "supabase/migrations/README.md"), "more notes\n");
      writeFileSync(path.join(root, "supabase/migrations/20260103000000_new.sql"), "grant execute on all routines in schema public to anon;\n");
      // A ./-prefixed folder is normalized, so git's paths still match.
      const r = await runDoctor({ root, config: validateConfig({ packs: ["supabase"], supabase: { base: "main", migrations: "./supabase/migrations" } }) });
      expect(brief(r.findings, "migration-edited")).toEqual([
        "migration-edited supabase/migrations/20260101000000_init.sql:0 supabase/migrations/20260101000000_init.sql",
      ]);
      expect(r.findings.find((f) => f.rule === "migration-edited")!.message).toContain("put the change in a new migration");
      // The untouched grants migration is no longer checked; the new one and the edited one are.
      expect(brief(r.findings, "migration-grants")).toEqual([
        "migration-grants supabase/migrations/20260101000000_init.sql:13 dynamic grant",
        "migration-grants supabase/migrations/20260103000000_new.sql:1 on all functions",
      ]);
    });

    it("migration-edited: deleting an applied migration counts too", async () => {
      const root = repo();
      rmSync(path.join(root, "supabase/migrations/20260102000000_grants.sql"));
      const r = await runDoctor({ root, config: { packs: ["supabase"], supabase: { base: "main" } } });
      expect(brief(r.findings, "migration-edited").map((s) => s.split(" ")[1])).toEqual(["supabase/migrations/20260102000000_grants.sql:0"]);
      expect(r.findings.find((f) => f.rule === "migration-edited")!.message).toMatch(/^deletes/);
    });

    it("warns when the base ref is missing, and skips grants unless since is set", async () => {
      const r = await runDoctor({ root: repo(), config: { packs: ["supabase"] } });
      expect(brief(r.findings, "migration-edited")).toEqual(["migration-edited supabase/migrations:0"]);
      expect(r.findings.find((f) => f.rule === "migration-edited")!.message).toContain("origin/main isn't available");
      expect(levels(r.findings, "migration-edited")).toEqual(["warn"]);
      expect(brief(r.findings, "migration-grants")).toEqual(["migration-grants supabase/migrations:0"]);
    });
  });
});

describe("security pack: data-api-schemas", () => {
  const RULE = "data-api-schemas";
  const TOML = { "supabase/config.toml": '[api]\nschemas = ["public", "API"]\n' };
  const SQL = [
    "create schema api;",
    "create table public.a (id int);",
    "create table api.b (id int);",
    "create view api.v as select 1;",
    "create schema private;",
    "create function private.f() returns int language sql as $$ select 1 $$;",
    "grant execute on function private.f() to anon;",
    "create function api.g() returns int language sql as $$ select 1 $$;",
    "grant execute on function api.g() to anon;",
  ].join("\n");
  const SECURITY: DoctorConfig = { packs: ["supabase", "security"], supabase: { since: "0" } };
  const subjects = (findings: Finding[], rule = RULE) => findings.filter((f) => f.rule === rule).map((f) => f.subject);

  it("validates the pack and its setting", () => {
    expect(validateConfig({ packs: ["security"], security: { allMigrations: true } }).security).toEqual({ allMigrations: true });
    expect(() => validateConfig({ security: { allMigrations: true } })).toThrow(/security pack is not in "packs"/);
    expect(() => validateConfig({ packs: ["security"], security: { allMigrations: "yes" } })).toThrow(/security.allMigrations must be true or false/);
    expect(() => validateConfig({ packs: ["security"], security: { oldMigrations: true } })).toThrow(/security: unknown setting "oldMigrations"/);
    // It reads the supabase pack's settings, so listing it allows them.
    expect(validateConfig({ packs: ["security"], supabase: { base: "main" } }).supabase).toEqual({ base: "main" });
    expect(() => validateConfig({ supabase: { base: "main" } })).toThrow(/neither the supabase nor the security pack is in "packs"/);
    expect(BUILTIN_RULES).toContain(RULE);
  });

  it("without the pack, nothing changes: config.toml's schemas aren't read", async () => {
    const r = await run(null, SUPABASE, { ...TOML, [M]: SQL });
    expect(subjects(r.findings)).toEqual([]);
    expect(subjects(r.findings, "migration-rls")).toEqual(["public.a"]);
    expect(subjects(r.findings, "migration-view-rls")).toEqual([]);
    // The supabase pack's output is the same with or without the security pack beside it.
    const supabaseRules = (findings: Finding[]) => findings.filter((f) => f.rule !== RULE).map((f) => `${f.level} ${f.rule} ${f.file}:${f.line} ${f.subject} ${f.message}`);
    const both = await run(null, SECURITY, { ...TOML, [M]: SQL });
    expect(supabaseRules(both.findings)).toEqual(supabaseRules(r.findings));
  });

  it("with the supabase pack, checks the served schemas it doesn't: RLS and views", async () => {
    const r = await run(null, SECURITY, { ...TOML, [M]: SQL });
    expect(subjects(r.findings)).toEqual(["api.b", "api.v"]);
    expect(levels(r.findings, RULE)).toEqual(["error", "error"]);
    expect(r.findings.find((f) => f.subject === "api.b")!.message).toMatch(/without enabling row level security.*supabase\/config.toml \[api\] schemas serves/);
    // The supabase pack's own findings are as before.
    expect(subjects(r.findings, "migration-rls")).toEqual(["public.a"]);
  });

  it("on its own, checks every served schema, grants included", async () => {
    const r = await run(null, { packs: ["security"], security: { allMigrations: true } }, { ...TOML, [M]: SQL });
    // private.f isn't served, so granting it to anon is flagged; api.g is served, so it isn't.
    expect(subjects(r.findings)).toEqual(["public.a", "api.b", "api.v", "private.f"]);
    expect(subjects(r.findings, "migration-rls")).toEqual([]);
  });

  it("is quiet when exposedSchemas is set, the API is off, there's no config.toml or no migrations folder", async () => {
    const set = await run(null, { ...SECURITY, supabase: { since: "0", exposedSchemas: ["public"] } }, { ...TOML, [M]: SQL });
    expect(subjects(set.findings)).toEqual([]);
    const off = await run(null, SECURITY, { "supabase/config.toml": '[api]\nenabled = false\nschemas = ["api"]\n', [M]: SQL });
    expect(subjects(off.findings)).toEqual([]);
    const none = await run(null, SECURITY, { [M]: SQL });
    expect(subjects(none.findings)).toEqual([]);
    const folder = await run("clean", { packs: ["security"] }, TOML);
    expect(subjects(folder.findings)).toEqual([]);
  });

  it("an allow entry silences one finding", async () => {
    const r = await run(null, { ...SECURITY, allow: [{ rule: RULE, match: "api.v", reason: "a view that filters its own rows" }] }, { ...TOML, [M]: SQL });
    expect(subjects(r.findings)).toEqual(["api.b"]);
  });

  it("only RLS and view findings name the served schema", async () => {
    const r = await run(null, { packs: ["security"], security: { allMigrations: true } }, { ...TOML, [M]: SQL });
    const message = (subject: string) => r.findings.find((f) => f.rule === RULE && f.subject === subject)!.message;
    expect(message("api.b")).toContain("[api] schemas serves");
    expect(message("private.f")).not.toContain("[api] schemas serves");
  });

  it("rules sets its level, or turns it off", async () => {
    const warn = await run(null, { ...SECURITY, rules: { [RULE]: "warn" } }, { ...TOML, [M]: SQL });
    expect(levels(warn.findings, RULE)).toEqual(["warn", "warn"]);
    const off = await run(null, { ...SECURITY, rules: { [RULE]: "off" } }, { ...TOML, [M]: SQL });
    expect(subjects(off.findings)).toEqual([]);
  });

  it("skips with a warning when it can't tell new migrations from applied ones, whatever level the rule has", async () => {
    const r = await run(null, { packs: ["security"], rules: { [RULE]: "error" } }, { ...TOML, [M]: SQL });
    expect(subjects(r.findings)).toEqual([]);
    expect(brief(r.findings, "security-skipped")).toEqual(["security-skipped supabase/migrations:0"]);
    expect(levels(r.findings, "security-skipped")).toEqual(["warn"]);
    expect(r.findings.find((f) => f.rule === "security-skipped")!.message).toContain("doctor.supabase.since");
    // since, set beside the security pack alone, says which migrations are new.
    const since = await run(null, { packs: ["security"], supabase: { since: "0" } }, { ...TOML, [M]: SQL });
    expect(subjects(since.findings)).toEqual(["public.a", "api.b", "api.v", "private.f"]);
  });

  describe("with git", () => {
    const git = (root: string, ...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=Doctor Test", "-c", "user.email=doctor@example.test", "-c", "commit.gpgsign=false", "-c", "core.fsmonitor=false", "-c", "maintenance.auto=false", ...args],
        { cwd: root, stdio: "pipe" },
      );

    /** An app whose base branch `main` holds `files`; the feature branch is checked out. */
    const repo = (files: Record<string, string>) => {
      const root = makeApp(null, { ".gitignore": "node_modules\n", ...files });
      git(root, "init", "-q", "-b", "main");
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", "applied");
      git(root, "switch", "-q", "-c", "feature");
      return root;
    };
    const OLD = "supabase/migrations/20260101000000_old.sql";
    const NEW = "supabase/migrations/20260102000000_new.sql";
    const BOTH: DoctorConfig = { packs: ["supabase", "security"], supabase: { base: "main" } };

    it("reports only new or changed migrations, unless allMigrations is set", async () => {
      const root = repo({ ...TOML, [OLD]: "create schema api;\ncreate table api.old (id int);\n" });
      writeFileSync(path.join(root, NEW), "create table api.new (id int);\n");
      const fresh = await runDoctor({ root, config: BOTH });
      expect(subjects(fresh.findings)).toEqual(["api.new"]);
      const all = await runDoctor({ root, config: { ...BOTH, security: { allMigrations: true } } });
      expect(subjects(all.findings)).toEqual(["api.old", "api.new"]);
    });

    it("a new migration that opens up an applied table or view is reported", async () => {
      const root = repo({
        ...TOML,
        [OLD]: [
          "create schema api;",
          "create schema private;",
          "create table api.t (id int);",
          "alter table api.t enable row level security;",
          "create table private.moved (id int);",
          "create view api.v with (security_invoker = true) as select 1;",
          "create view api.w as select 1;",
        ].join("\n"),
      });
      writeFileSync(
        path.join(root, NEW),
        ["alter table api.t disable row level security;", "alter table private.moved set schema api;", "alter view api.v set (security_invoker = false);"].join("\n"),
      );
      const r = await runDoctor({ root, config: BOTH });
      // api.w is an applied view nothing on this branch touched.
      // Findings stay where the object was created (so allow entries keep matching); the disable is where RLS went off.
      expect(subjects(r.findings)).toEqual(["api.moved", "api.v", "api.t"]);
      // The ratchet doesn't lower them to info, though api.moved and api.v sit in an untouched migration.
      const ratcheted = await runDoctor({ root, config: { ...BOTH, ratchet: true }, base: "main" });
      expect(levels(ratcheted.findings, RULE)).toEqual(["error", "error", "error"]);
    });

    it("a schema this branch's config.toml starts serving is checked in every migration", async () => {
      const root = repo({ "supabase/config.toml": '[api]\nschemas = ["public", "api"]\n', [OLD]: "create schema api;\ncreate schema extra;\ncreate table api.t (id int);\ncreate table extra.t (id int);\n" });
      writeFileSync(path.join(root, "supabase/config.toml"), '[api]\nschemas = ["public", "api", "extra"]\n');
      const r = await runDoctor({ root, config: BOTH });
      expect(subjects(r.findings)).toEqual(["extra.t"]);
    });

    it("on its own, with git: new migrations only, grants included", async () => {
      const root = repo({ ...TOML, [OLD]: "create table public.old (id int);\n" });
      writeFileSync(path.join(root, NEW), "create schema private;\ncreate function private.f() returns int language sql as $$ select 1 $$;\ngrant execute on function private.f() to anon;\ncreate table public.new (id int);\n");
      const r = await runDoctor({ root, config: { packs: ["security"], supabase: { base: "main" } } });
      expect(subjects(r.findings)).toEqual(["private.f", "public.new"]);
    });
  });
});

describe("supabase pack: exposed-schema-created-later", () => {
  const RULE = "exposed-schema-created-later";

  it("reads [api] schemas from config.toml: multi-line, comments, enabled", () => {
    expect(apiSchemas('[db]\nschemas = ["x"]\n\n[api]\nenabled = true\nschemas = [\n  "public", # a "quoted" comment\n  "API",\n]\n[auth]\n')).toEqual({
      enabled: true,
      schemas: ["public", "api"],
      line: 6,
    });
    expect(apiSchemas('[api] # the data api\nenabled = false\nschemas = ["api"]')?.enabled).toBe(false);
    expect(apiSchemas('[api]\n# schemas = ["api"]\nport = 1')).toEqual({ enabled: true, schemas: [], line: 1 });
    expect(apiSchemas('[db]\nport = 1')).toBeNull();
  });

  it("warns on the fixture that reproduces a preview branch failing its health check", async () => {
    const r = await run("supabase-exposed-later", SUPABASE);
    expect(brief(r.findings, RULE)).toEqual([`${RULE} supabase/config.toml:9 api`]);
    expect(levels(r.findings, RULE)).toEqual(["warn"]);
    const [f] = r.findings.filter((x) => x.rule === RULE);
    expect(f.message).toContain("supabase/migrations/20260102000000_api.sql:2");
    expect(f.message).toContain("before it runs migrations");
  });

  it("passes the fixture that exposes only the platform's schemas", async () => {
    const r = await run("supabase-exposed-ok", SUPABASE);
    expect(brief(r.findings, RULE)).toEqual([]);
  });

  it("warns on a schema no migration creates", async () => {
    const r = await run(null, SUPABASE, {
      "supabase/config.toml": '[api]\nschemas = ["public", "reporting"]\n',
      [M]: "create table public.t (id int);\nalter table public.t enable row level security;\n",
    });
    expect(brief(r.findings, RULE)).toEqual([`${RULE} supabase/config.toml:2 reporting`]);
    expect(r.findings.find((f) => f.rule === RULE)?.message).toContain("no migration creates");
  });

  it("reads doctor.supabase.exposedSchemas too, once per schema", async () => {
    const config: DoctorConfig = { ...SUPABASE, supabase: { since: "0", exposedSchemas: ["public", "api", "app"] } };
    const r = await run(null, config, {
      "supabase/config.toml": '[api]\nschemas = ["public", "api"]\n',
      [M]: "create schema api;\ncreate schema app;\n",
    });
    expect(brief(r.findings, RULE)).toEqual([`${RULE} genesis.config.json:0 app`, `${RULE} supabase/config.toml:2 api`]);
  });

  it("is quiet when the Data API is off, or there is no config.toml", async () => {
    const off = await run(null, SUPABASE, { "supabase/config.toml": '[api]\nenabled = false\nschemas = ["api"]\n', [M]: "create schema api;\n" });
    expect(brief(off.findings, RULE)).toEqual([]);
    const none = await migration("create schema api;\n");
    expect(brief(none.findings, RULE)).toEqual([]);
    // exposedSchemas (which the RLS and grants rules read too) doesn't bring it back while the API is off.
    const offConfigured = await run(null, { ...SUPABASE, supabase: { since: "0", exposedSchemas: ["public", "api"] } }, {
      "supabase/config.toml": '[api]\nenabled = false\nschemas = ["api"]\n',
      [M]: "create schema api;\n",
    });
    expect(brief(offConfigured.findings, RULE)).toEqual([]);
  });

  it("reads a quoted schema name in create schema", async () => {
    const r = await run(null, SUPABASE, { "supabase/config.toml": '[api]\nschemas = ["api"]\n', [M]: 'create schema if not exists "api";\n' });
    expect(r.findings.find((f) => f.rule === RULE)?.message).toContain("only a migration creates");
  });

  it("is quiet about a migration-created schema once automaticBranching is false, not about a missing one", async () => {
    const off = { ...SUPABASE, supabase: { since: "0", automaticBranching: false } };
    const r = await run("supabase-exposed-later", off);
    expect(brief(r.findings, RULE)).toEqual([]);
    const missing = await run(null, off, { "supabase/config.toml": '[api]\nschemas = ["reporting"]\n', [M]: "create table public.t (id int);\n" });
    expect(brief(missing.findings, RULE)).toEqual([`${RULE} supabase/config.toml:2 reporting`]);
    const on = await run("supabase-exposed-later", { ...SUPABASE, supabase: { since: "0", automaticBranching: true } });
    expect(brief(on.findings, RULE)).toEqual([`${RULE} supabase/config.toml:9 api`]);
    expect(on.findings.find((f) => f.rule === RULE)?.message).toContain("doctor.supabase.automaticBranching to false");
  });

  it("is allowed with a reason, like any rule", async () => {
    const config: DoctorConfig = {
      ...SUPABASE,
      allow: [{ rule: RULE, match: "api", reason: "automatic branching is off; previews are created on demand" }],
    };
    const r = await run("supabase-exposed-later", config);
    expect(brief(r.findings, RULE)).toEqual([]);
  });

  it("is a built-in rule id", () => {
    expect(BUILTIN_RULES).toContain(RULE);
  });
});

describe("expo-native-deps", () => {
  const SDK = {
    "react-native": "0.88.1",
    "expo-modules-core": "~58.1.0",
    "@shopify/flash-list": "2.3.2",
    "expo-router": "~58.0.32",
    "@react-native-community/datetimepicker": "9.2.1",
    "jest-expo": "~58.0.15",
  };
  const installed = (name: string, version: string, at = "node_modules", pkgName = name) => ({ [`${at}/${name}/package.json`]: JSON.stringify({ name: pkgName, version }) });
  const expoFiles = (at = "node_modules") => ({
    ...installed("expo", "58.0.26", at),
    [`${at}/expo/bundledNativeModules.json`]: JSON.stringify(SDK),
  });
  const app = (pkg: Record<string, unknown>, files: Record<string, string> = {}) =>
    nativeApp({ "package.json": JSON.stringify({ name: "x", private: true, ...pkg }), ...expoFiles(), ...files });
  const deps = { expo: "~58.0.19", "react-native": "0.88.0", "@shopify/flash-list": "2.3.3", "expo-router": "~58.0.26", "@react-native-community/datetimepicker": "9.2.1", zod: "^4.0.0" };
  const matching = { ...installed("react-native", "0.88.1"), ...installed("@shopify/flash-list", "2.3.2"), ...installed("expo-router", "58.0.32"), ...installed("expo-modules-core", "58.1.0") };
  const ok = { ...deps, "react-native": "0.88.1", "@shopify/flash-list": "2.3.2" };

  it("reports what expo install --check would: react-native and expo-modules-core as errors, the rest as warnings", async () => {
    const r = await app({ dependencies: deps, devDependencies: { "jest-expo": "~58.0.12" } }, {
      ...installed("react-native", "0.88.0"),
      ...installed("@shopify/flash-list", "2.3.3"),
      ...installed("expo-router", "58.0.33"),
      ...installed("@react-native-community/datetimepicker", "9.2.1"),
      ...installed("jest-expo", "58.0.12"),
      ...installed("zod", "4.1.0"),
      // expo's own copy, beside it: the one expo loads.
      ...installed("expo-modules-core", "58.0.4", "node_modules/expo/node_modules"),
      ...installed("expo-modules-core", "58.1.0"),
    });
    expect(brief(r.findings, "expo-native-deps").sort()).toEqual([
      "expo-native-deps package.json:0 @shopify/flash-list",
      "expo-native-deps package.json:0 expo-modules-core",
      "expo-native-deps package.json:0 jest-expo",
      "expo-native-deps package.json:0 react-native",
    ]);
    const level = (s: string) => r.findings.find((f) => f.rule === "expo-native-deps" && f.subject === s)!.level;
    expect(["react-native", "expo-modules-core", "@shopify/flash-list", "jest-expo"].map(level)).toEqual(["error", "error", "warn", "warn"]);
    const rn = r.findings.find((f) => f.subject === "react-native")!;
    expect(rn.message).toContain("react-native 0.88.0 is installed, but expo 58.0.26 expects 0.88.1");
    expect(rn.message).toContain("npx expo install --fix");
    expect(rn.fix?.id).toBe("expo.install-fix");
    expect(r.findings.find((f) => f.subject === "expo-modules-core")!.message).toContain("comes with expo");
  });

  it("follows pnpm's isolated store: expo-modules-core is the one beside expo's real folder", async () => {
    const store = "node_modules/.pnpm/expo@58.0.26/node_modules";
    const root = makeApp(null, {
      "package.json": JSON.stringify({ name: "x", private: true, dependencies: ok }),
      "app.json": READY_APP_JSON,
      ...expoFiles(store),
      ...installed("expo-modules-core", "58.0.4", store),
      ...installed("react-native", "0.88.1"),
    });
    symlinkSync(path.join(root, store, "expo"), path.join(root, "node_modules", "expo"), "dir");
    const r = await runDoctor({ root, config: NATIVE });
    expect(brief(r.findings, "expo-native-deps")).toEqual(["expo-native-deps package.json:0 expo-modules-core"]);
  });

  it("names an override that pins the drifted version, at the app or its install root", async () => {
    const own = await app({ dependencies: deps }, { "pnpm-workspace.yaml": "overrides:\n  react-native: 0.88.0\n  \"zod@<1\": ^1\n", ...matching, ...installed("react-native", "0.88.0") });
    expect(own.findings.find((f) => f.subject === "react-native")!.message).toContain("the pnpm-workspace.yaml overrides entry that pins it");
    // A monorepo: the override is the workspace root's, where pnpm applies it.
    const root = makeApp(null, {
      "pnpm-workspace.yaml": "packages: [apps/*]\noverrides:\n  react-native: 0.88.0\n",
      "apps/x/package.json": JSON.stringify({ name: "x", private: true, dependencies: deps }),
      "apps/x/app.json": READY_APP_JSON,
      ...expoFiles(),
      ...matching,
      ...installed("react-native", "0.88.0"),
    });
    const mono = await runDoctor({ root: path.join(root, "apps", "x"), config: NATIVE });
    expect(mono.findings.find((f) => f.subject === "react-native")!.message).toContain("the ../../pnpm-workspace.yaml overrides entry that pins it");
    // npm's nested overrides; a range-keyed floor the installed version is outside of isn't a pin.
    const npm = await app({ dependencies: deps, overrides: { foo: { "react-native": "0.88.0" } } }, { ...matching, ...installed("react-native", "0.88.0") });
    expect(npm.findings.find((f) => f.subject === "react-native")!.message).toContain("package.json overrides entry");
    const floor = await app({ dependencies: deps, overrides: { "react-native@<0.80.0": "0.80.0" } }, { ...matching, ...installed("react-native", "0.88.0") });
    expect(floor.findings.find((f) => f.subject === "react-native")!.message).not.toContain("entry that pins it");
  });

  it("honours expo.install.exclude as Expo reads it: a name, name@version, name@range", async () => {
    const files = { ...matching, ...installed("react-native", "0.88.0"), ...installed("@shopify/flash-list", "2.3.3"), ...installed("expo-router", "58.1.0") };
    const run = (exclude: string[]) => app({ dependencies: deps, expo: { install: { exclude } } }, files).then((r) => brief(r.findings, "expo-native-deps").map((b) => b.split(" ").pop()).sort());
    expect(await run([])).toEqual(["@shopify/flash-list", "expo-router", "react-native"]);
    expect(await run(["react-native", "@shopify/flash-list@2.3.2", "expo-router@^58.0.0"])).toEqual([]);
    // A version or range the SDK no longer suggests is checked again.
    expect(await run(["react-native@0.88.0", "@shopify/flash-list@2.3.1", "expo-router@~58.0.40"])).toEqual(["@shopify/flash-list", "expo-router", "react-native"]);
  });

  it("compares prereleases in range and a React Native TV install by major.minor, as @expo/cli does", async () => {
    const r = await app({ dependencies: ok }, { ...matching, ...installed("expo-modules-core", "58.1.1-canary.0", "node_modules/expo/node_modules"), ...installed("react-native", "0.88.0-0", "node_modules", "react-native-tvos") });
    expect(brief(r.findings, "expo-native-deps")).toEqual([]);
    // Outside the range they're still reported: a TV install of another minor, a prerelease past the range.
    const out = await app({ dependencies: ok }, { ...matching, ...installed("expo-modules-core", "58.2.0-canary.0", "node_modules/expo/node_modules"), ...installed("react-native", "0.87.2-0", "node_modules", "react-native-tvos") });
    expect(brief(out.findings, "expo-native-deps").sort()).toEqual(["expo-native-deps package.json:0 expo-modules-core", "expo-native-deps package.json:0 react-native"]);
    expect(levels(out.findings, "expo-native-deps")).toEqual(["error", "error"]);
  });

  it("is quiet when everything matches, when expo isn't installed, and in an app without expo", async () => {
    expect(brief((await app({ dependencies: ok }, matching)).findings, "expo-native-deps")).toEqual([]);
    const notInstalled = await nativeApp({ "package.json": withDeps(deps), ...installed("react-native", "0.88.0") });
    expect(brief(notInstalled.findings, "expo-native-deps")).toEqual([]);
    const noExpo = await app({ dependencies: { "react-native": "0.88.0" } }, installed("react-native", "0.88.0"));
    expect(brief(noExpo.findings, "expo-native-deps")).toEqual([]);
  });

  it("passes on the starter genesis init copies (its installed Expo SDK's versions)", async () => {
    const starter = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "apps", "genesis-rn-starter");
    const sdk = bundledNativeModules(starter);
    expect(sdk).not.toBeNull();
    const pkg = JSON.parse(readFileSync(path.join(starter, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(satisfies(sdk!.expoVersion, pkg.dependencies.expo!)).toBe(true);
    const r = await runDoctor({ root: starter, config: NATIVE });
    expect(r.findings.filter((f) => f.rule === "expo-native-deps").map((f) => f.message)).toEqual([]);
  });

  it("reads the package and range an override or resolution key names; rangeSubset", () => {
    expect(["react-native", "a>react-native", "react-native@<0.88.1", "**/react-native", "a/b/react-native", "@s/x", "a>@s/x@^1", "**/@s/x"].map((k) => overrideTarget(k).name)).toEqual([
      "react-native", "react-native", "react-native", "react-native", "react-native", "@s/x", "@s/x", "@s/x",
    ]);
    expect(overrideTarget("a>@s/x@^1").spec).toBe("^1");
    expect(excluded(["@s/x@~1.2.0"], "@s/x", "~1.2.3")).toBe(true);
    expect(rangeSubset("~58.1.0", "^58.0.0")).toBe(true);
    expect(rangeSubset("~58.1.0", "~58.0.0")).toBe(false);
    expect(rangeSubset("1.2.3", ">=1.2.3 <2")).toBe(true);
    // An `=` intersects the other bounds (tightens only): a contradictory outer is empty in either order.
    expect(rangeSubset("0.88.1", "=0.88.1")).toBe(true);
    expect(rangeSubset("0.88.1", ">=0.88.2 =0.88.1")).toBe(false);
    expect(rangeSubset("0.88.1", "=0.88.1 >=0.88.2")).toBe(false);
    expect(rangeSubset("0.88.1", "<0.88.1 =0.88.1")).toBe(false);
    expect(rangeSubset("0.88.1", "=0.88.1 <0.88.1")).toBe(false);
    expect(rangeSubset("0.88.1", ">0.88.1 =0.88.1")).toBe(false);
    expect(rangeSubset("0.88.1", "=0.88.1 >0.88.1")).toBe(false);
    // A `>` that starts a range isn't pnpm's parent>child separator.
    for (const k of ["react-native@>=0.88.0", "react-native@>0.80", "react-native@> 0.80", "a>react-native@>=0.88.0"]) expect(overrideTarget(k)).toEqual({ name: "react-native", spec: k.slice(k.lastIndexOf("react-native@") + 13) });
    expect(overrideTarget("a@>=1>@s/x@>=2")).toEqual({ name: "@s/x", spec: ">=2" });
    expect(["a>vue", "a>xml2js@^1"].map((k) => overrideTarget(k).name)).toEqual(["vue", "xml2js"]);
    // Prereleases follow node-semver's subset: admitted only where outer names one on the same x.y.z.
    expect(rangeSubset("1.2.3-beta.0", "^1.0.0")).toBe(false);
    expect(rangeSubset("~58.1.0-canary.1", "^58.0.0")).toBe(false);
    expect(rangeSubset("1.2.3-beta.1", ">=1.2.3-beta.0 <2")).toBe(true);
    expect(excluded(["@s/x@^1.0.0"], "@s/x", "~1.2.3-beta.0")).toBe(false);
  });

  it("checks the expo-modules-core beside expo even when the app declares a matching copy", async () => {
    const r = await app({ dependencies: { ...ok, "expo-modules-core": "~58.1.0" } }, { ...matching, ...installed("expo-modules-core", "58.0.4", "node_modules/expo/node_modules") });
    expect(brief(r.findings, "expo-native-deps")).toEqual(["expo-native-deps package.json:0 expo-modules-core"]);
    expect(r.findings.find((f) => f.subject === "expo-modules-core")!.message).toContain("expo-modules-core 58.0.4 is installed");
    // One copy both resolve to is checked once.
    const once = await app({ dependencies: { ...ok, "expo-modules-core": "~58.0.0" } }, { ...matching, ...installed("expo-modules-core", "58.0.4") });
    expect(brief(once.findings, "expo-native-deps")).toEqual(["expo-native-deps package.json:0 expo-modules-core"]);
  });
});
