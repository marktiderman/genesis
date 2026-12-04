/**
 * Finds and validates the app's genesis.config.json.
 *
 * The doctor's lookup order: `--config <path>`, then `genesis.config.json`
 * in the app root, then the `genesis` key of package.json. Either file holds
 * the settings under `doctor`, beside other blocks: `features` (read by
 * `genesis features`) and `links` (validated here, read by the Expo config
 * plugin).
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { SETTING_KEY, SETTINGS_PRESETS, isLockedEntry, type SettingsPreset } from "@marktiderman/genesis-config/settings";
import { checkPreview, type GenesisPreview } from "../preview/config.js";
import type { DoctorConfig } from "./types.js";
import { isFullyRequired, POLICY_PACKS, requiredRule, VALIDATION_RULES } from "./guards.js";

export type { GenesisPreview };

/** A genesis.config.json that can't be read or has a block of the wrong shape. */
export class GenesisConfigError extends Error {
  override name = "GenesisConfigError";
}

export class DoctorConfigError extends GenesisConfigError {
  override name = "DoctorConfigError";
}

/** The `links` block: the web hosts (and optional path prefixes) the app opens as universal / app links. */
export interface GenesisLinks {
  /** Bare host names, such as `example.com` or `app.example.com`: no scheme, path or port. */
  hosts: string[];
  /** Path prefixes the app handles, each starting with `/`. Default: every path. */
  paths?: string[];
  /** Also add `webcredentials:` domains (password autofill). Default true. */
  webcredentials?: boolean;
}

/**
 * Apple's collected data types (`NSPrivacyCollectedDataType`), every one in
 * Apple's reference, keyed by the stores' own words, lower case, as Genesis
 * blocks name them in `privacy.collects`. Look one up with
 * {@link privacyDataType}, which ignores case (blocks write `"device ID"`,
 * `"user ID"`). The values are Apple's exact strings, `PhotosorVideos`
 * included.
 */
export const PRIVACY_DATA_TYPES: Readonly<Record<string, string>> = {
  name: "NSPrivacyCollectedDataTypeName",
  "email address": "NSPrivacyCollectedDataTypeEmailAddress",
  "phone number": "NSPrivacyCollectedDataTypePhoneNumber",
  "physical address": "NSPrivacyCollectedDataTypePhysicalAddress",
  "other user contact info": "NSPrivacyCollectedDataTypeOtherUserContactInfo",
  health: "NSPrivacyCollectedDataTypeHealth",
  fitness: "NSPrivacyCollectedDataTypeFitness",
  "payment info": "NSPrivacyCollectedDataTypePaymentInfo",
  "credit info": "NSPrivacyCollectedDataTypeCreditInfo",
  "other financial info": "NSPrivacyCollectedDataTypeOtherFinancialInfo",
  "precise location": "NSPrivacyCollectedDataTypePreciseLocation",
  "coarse location": "NSPrivacyCollectedDataTypeCoarseLocation",
  "sensitive info": "NSPrivacyCollectedDataTypeSensitiveInfo",
  contacts: "NSPrivacyCollectedDataTypeContacts",
  "emails or text messages": "NSPrivacyCollectedDataTypeEmailsOrTextMessages",
  "photos or videos": "NSPrivacyCollectedDataTypePhotosorVideos",
  "audio data": "NSPrivacyCollectedDataTypeAudioData",
  "gameplay content": "NSPrivacyCollectedDataTypeGameplayContent",
  "customer support": "NSPrivacyCollectedDataTypeCustomerSupport",
  "other user content": "NSPrivacyCollectedDataTypeOtherUserContent",
  "browsing history": "NSPrivacyCollectedDataTypeBrowsingHistory",
  "search history": "NSPrivacyCollectedDataTypeSearchHistory",
  "user id": "NSPrivacyCollectedDataTypeUserID",
  "device id": "NSPrivacyCollectedDataTypeDeviceID",
  "purchase history": "NSPrivacyCollectedDataTypePurchaseHistory",
  "product interaction": "NSPrivacyCollectedDataTypeProductInteraction",
  "advertising data": "NSPrivacyCollectedDataTypeAdvertisingData",
  "other usage data": "NSPrivacyCollectedDataTypeOtherUsageData",
  "crash data": "NSPrivacyCollectedDataTypeCrashData",
  "performance data": "NSPrivacyCollectedDataTypePerformanceData",
  "other diagnostic data": "NSPrivacyCollectedDataTypeOtherDiagnosticData",
  "environment scanning": "NSPrivacyCollectedDataTypeEnvironmentScanning",
  hands: "NSPrivacyCollectedDataTypeHands",
  head: "NSPrivacyCollectedDataTypeHead",
  "other data types": "NSPrivacyCollectedDataTypeOtherDataTypes",
};

/** Apple's string for a data type in the stores' words, whatever its case, or undefined. */
export function privacyDataType(type: string): string | undefined {
  return PRIVACY_DATA_TYPES[type.toLowerCase()];
}

/** Apple's collection purposes (`NSPrivacyCollectedDataTypePurposes`), by the stores' words. */
export const PRIVACY_PURPOSES: Readonly<Record<string, string>> = {
  "app functionality": "NSPrivacyCollectedDataTypePurposeAppFunctionality",
  analytics: "NSPrivacyCollectedDataTypePurposeAnalytics",
  "product personalization": "NSPrivacyCollectedDataTypePurposeProductPersonalization",
  "developer advertising": "NSPrivacyCollectedDataTypePurposeDeveloperAdvertising",
  "third-party advertising": "NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising",
  other: "NSPrivacyCollectedDataTypePurposeOther",
};

/** One kind of data the app collects, as a Genesis block's `privacy.collects` entry says it. */
export interface GenesisDataUse {
  /** A key of {@link PRIVACY_DATA_TYPES}: `"email address"`, `"user id"`, `"crash data"`… */
  type: string;
  /** Keys of {@link PRIVACY_PURPOSES}: `"app functionality"`, `"analytics"`… */
  purposes: string[];
  /** Tied to the person's identity. */
  linked: boolean;
  /** Used to track the person across other companies' apps and websites. */
  tracking: boolean;
}

/**
 * The `privacy` block: what goes in the iOS privacy manifest's collected data
 * types. Left out, the Genesis blocks the app's packages carry decide.
 */
export interface GenesisPrivacy {
  /** The Genesis blocks whose data the app sends anywhere (`account`, `observability`, `push`). Default: found from package.json. */
  blocks?: string[];
  /** Every kind of data the app collects. Replaces what the blocks give, so list everything. */
  collects?: GenesisDataUse[];
  /** `NSPrivacyTracking`. Default false; true needs `NSPrivacyTrackingDomains` in app.config. */
  tracking?: boolean;
}

/**
 * The top-level `supabase` setting: where this app's database files (migrations, pgTAP tests,
 * Edge Functions, config.toml) live. Left out (or `true`), they are this app's own `supabase/`.
 * `false`: this app has none. `{ app }`: another Genesis app's folder, relative to this one
 * (`"../app"`), whose `supabase/` holds them; a phone app beside a web app shares its database.
 * Either way `genesis add`, `migrate`, `upgrade` and `init` never write or plan Supabase files
 * here, and the doctor's supabase pack doesn't run.
 */
export type GenesisSupabase = false | { app: string };

/** genesis.config.json, parsed, with its shared blocks validated. */
export interface GenesisConfigFile {
  /** The whole parsed file, for blocks other readers own (`doctor`, `features`). */
  raw: Record<string, unknown>;
  links?: GenesisLinks;
  privacy?: GenesisPrivacy;
  /** Set only when the database files live elsewhere (see {@link GenesisSupabase}). */
  supabase?: GenesisSupabase;
  /** Where this app sits in its repository (`mobile`), when that isn't the root: see {@link validateAppFolder}. */
  appFolder?: string;
  /** Preview defaults the templates read (templates/vercel/ignore-build.sh): see {@link validateEnvironments}. */
  environments?: GenesisEnvironments;
  /** Local previews and `genesis dev` (docs/LOCAL-PREVIEWS.md): see {@link validatePreview}. */
  preview?: GenesisPreview;
  /** The app's client layer (ADR 0020): see {@link validateClient}. */
  client?: GenesisClient;
  /** The native release lane's settings (templates/ci/native-release.yml and the EAS build lane): see {@link validateRelease}. */
  release?: GenesisRelease;
  /** Where the app's errors go and how their stack traces are read: see {@link validateObservability}. */
  observability?: GenesisObservability;
  /** The settings preset (`max`, the default, `standard` or `min`), resolved as its own layer: see {@link validatePreset}. */
  preset?: SettingsPreset;
  /** The repository's branch protection (`genesis repo protect`): see {@link validateRepo}. */
  repo?: GenesisRepo;
  /**
   * A `repo` that isn't the branch-protection block (an app's own value from before Genesis read
   * the key, or a mistake in it): never fatal here (the Expo plugin reads this file), and refused
   * by `genesis repo`, which validates it strictly.
   */
  repoProblem?: string;
  /**
   * A top-level `preset` or `settings` that isn't the settings shape at all (an app that used the
   * key for something of its own before Genesis read it): left out of `preset` / `settings`, and
   * reported by the doctor (`invalid-setting`) with how to move it, so every other command still runs.
   */
  legacySettingsKeys?: Array<{ key: "preset" | "settings"; message: string }>;
  /** The app file's settings layer, by `namespace.key`: see {@link validateSettings}. Checked against the catalogue by the doctor (`invalid-setting`). */
  settings?: Record<string, unknown>;
}

const RENAME_HINT = 'Genesis now reads this key (the settings preset and layer, docs/MIGRATION.md): if it holds something of your own, rename it (for example to "app%KEY%") and update what reads it';

/**
 * The top-level `preset` and `settings` that aren't the settings shape at all, so they read as an
 * app's own use of the key, not a typo in the new block: a `preset` that isn't one of the presets,
 * a `settings` that isn't an object, or one none of whose keys is `namespace.key`. A value that is
 * the new shape with a mistake in it still fails when read (validatePreset, validateSettings).
 */
export function legacySettingsKeys(raw: Record<string, unknown>): Array<{ key: "preset" | "settings"; message: string }> {
  const out: Array<{ key: "preset" | "settings"; message: string }> = [];
  const hint = (key: string) => RENAME_HINT.replace("%KEY%", key[0]!.toUpperCase() + key.slice(1));
  if (raw.preset !== undefined && !(typeof raw.preset === "string" && (SETTINGS_PRESETS as readonly string[]).includes(raw.preset))) {
    out.push({ key: "preset", message: `"preset" is ${JSON.stringify(raw.preset)}, not one of ${SETTINGS_PRESETS.join(", ")}, so it was ignored and the app runs on max. ${hint("preset")}` });
  }
  if (raw.settings !== undefined) {
    const keys = isObject(raw.settings) ? Object.keys(raw.settings) : null;
    if (keys === null || (keys.length > 0 && !keys.some((k) => SETTING_KEY.test(k)))) {
      out.push({ key: "settings", message: `"settings" isn't an object of "namespace.key": value (it ${keys === null ? `is ${JSON.stringify(raw.settings).slice(0, 60)}` : `has ${keys.slice(0, 3).map((k) => JSON.stringify(k)).join(", ")}`}), so it was ignored. ${hint("settings")}` });
    }
  }
  return out;
}

/** Check the top-level `preset`: `max`, `standard` or `min`. */
export function validatePreset(raw: unknown, source = "config"): SettingsPreset {
  if (typeof raw !== "string" || !(SETTINGS_PRESETS as readonly string[]).includes(raw)) {
    throw new GenesisConfigError(`${source}: "preset" must be one of ${SETTINGS_PRESETS.join(", ")} (got ${JSON.stringify(raw)})`);
  }
  return raw as SettingsPreset;
}

/**
 * Check the top-level `settings` block's shape: an object of `namespace.key` → a value, or
 * `{ "value": …, "locked": true }` to lock it. A malformed key or lock fails here; whether the key
 * exists and its value fits is the doctor's `invalid-setting`, which reads the installed packages'
 * catalogue.
 */
export function validateSettings(raw: unknown, source = "config"): Record<string, unknown> {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: settings.${msg}`);
  };
  if (!isObject(raw)) throw new GenesisConfigError(`${source}: "settings" must be an object of "namespace.key": value`);
  for (const [key, value] of Object.entries(raw)) {
    if (!SETTING_KEY.test(key)) fail(`${key}: a setting is "namespace.key" (like "support.dumpOnShake")`);
    if (value === undefined) fail(`${key}: needs a value (null for "not set")`);
    if (isObject(value) && "locked" in value && "value" in value && Object.keys(value).length === 2 && !isLockedEntry(value)) {
      fail(`${key}: locked must be true or false`);
    }
  }
  return raw;
}

/**
 * The `release` block: how the native release lane is rendered into the app's release files
 * (docs/NATIVE-RELEASE.md). Every key is optional; {@link resolveRelease} fills in the defaults.
 */
export interface GenesisRelease {
  /**
   * What starts a release when code merges to main (default `"eas"`): `"eas"`, EAS Workflows'
   * own push trigger on `.eas/workflows/deploy-production.yml` (Expo's documented lane, nothing on
   * GitHub Actions); `"github"`, `.github/workflows/native-release.yml` on GitHub Actions, which
   * publishes JavaScript-only updates itself and starts deploy-production.yml (dispatch-only) for
   * the rest. Exactly one of the two is ever written, so a merge has one owner.
   */
  trigger?: "eas" | "github";
  /** Who EAS emails when a release run fails (with EAS's trigger; default none). */
  failureEmails?: string[];
  /**
   * Ask before every store build (default false): when native code changed, deploy-production.yml
   * waits on an approval job (EAS `require-approval`) per platform, and builds only once someone
   * approves it on expo.dev. Updates never wait. `genesis init --template native` writes it true.
   */
  approveBuilds?: boolean;
  /** Who EAS emails when a build starts waiting for approval (with `approveBuilds`; default none). */
  approvalEmails?: string[];
  /** Expo account usernames EAS emails when a build starts waiting for approval (default none). */
  approvalUsernames?: string[];
  /** The platforms released (default both). */
  platforms?: ("ios" | "android")[];
  /** The GitHub environment that holds the release secrets (default `production`). */
  environment?: string;
  /** Folders outside the app the bundle reads from, from the repository root (`packages/shared`). Default none. */
  paths?: string[];
  /** Upload each update's source maps to Sentry, and stop before publishing when it can't (default false). */
  sentry?: boolean;
  /** A script the app runs once a release is out, with the release facts in its environment (default none). */
  pushHook?: { script: string; secrets: string[] };
  /** The EAS build profile releases build with and fingerprint as (default `production`). */
  profile?: string;
  /** The EAS update channel production builds read (default `production`). */
  channel?: string;
  /** The EAS environment the release reads its variables from (default: the profile's name). */
  easEnvironment?: string;
  /** How CI installs the app (default: from the app's lockfile). */
  packageManager?: "pnpm" | "bun" | "npm" | "yarn";
  /**
   * How a commit's runtime version is found, to match it with a build: `"fingerprint"` (the
   * default: Expo's fingerprint, `runtimeVersion: { policy: "fingerprint" }`), or a command that
   * prints the runtime version of the platform in `RELEASE_PLATFORM` (an app that sets its own
   * per-platform `runtimeVersion`).
   */
  runtimeVersion?: "fingerprint" | { command: string };
  /**
   * Pull request previews (pr-preview.yml): the links its comment shares. `origin`: the web app's
   * origin, whose `/preview?channel=…` is a universal link into the app (and the landing page
   * without it); `scheme`: the app's scheme, for the QR code. Default: the scheme only, from app config.
   */
  previews?: { origin?: string; scheme?: string; branches?: string[]; everyPullRequest?: boolean; easEnvironment?: string };
}

/**
 * A plain email address EAS accepts: dot-separated atoms before the @ (no leading, trailing or
 * doubled dot) and dot-separated labels after it, ending in a letters-only top-level domain.
 */
export const EMAIL = /^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
const RELEASE_KEYS = ["trigger", "failureEmails", "approveBuilds", "approvalEmails", "approvalUsernames", "platforms", "environment", "paths", "sentry", "pushHook", "profile", "channel", "easEnvironment", "packageManager", "runtimeVersion", "previews"];
const RELEASE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const RELEASE_HOOK = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,119}\.(?:mjs|cjs|js)$/;
const RELEASE_SECRET = /^[A-Z][A-Z0-9_]{0,63}$/;

/** Check the top-level `release` block: unknown keys and values fail, so a typo can't silently do nothing. */
export function validateRelease(raw: unknown, source = "config"): GenesisRelease {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: release.${msg}`);
  };
  if (!isObject(raw)) throw new GenesisConfigError(`${source}: "release" must be an object (docs/NATIVE-RELEASE.md, "The release block")`);
  for (const key of Object.keys(raw)) if (key !== "$comment" && !RELEASE_KEYS.includes(key)) fail(`${key} isn't a setting (known: ${RELEASE_KEYS.join(", ")})`);
  const out: GenesisRelease = {};
  if (raw.trigger !== undefined) {
    if (raw.trigger !== "eas" && raw.trigger !== "github") fail(`trigger must be "eas" (EAS Workflows starts each release) or "github" (GitHub Actions does) (got ${JSON.stringify(raw.trigger)})`);
    out.trigger = raw.trigger as "eas" | "github";
  }
  if (raw.failureEmails !== undefined) {
    const list = raw.failureEmails;
    // Rendered into the workflow as a quoted list: plain addresses only.
    if (!Array.isArray(list) || list.length > 20 || list.some((e) => typeof e !== "string" || !EMAIL.test(e))) fail(`failureEmails must list email addresses, such as ["releases@example.com"] (got ${JSON.stringify(list)})`);
    out.failureEmails = [...new Set(list as string[])];
  }
  if (raw.approveBuilds !== undefined) {
    if (typeof raw.approveBuilds !== "boolean") fail(`approveBuilds must be true (ask before every store build) or false`);
    out.approveBuilds = raw.approveBuilds as boolean;
  }
  if (raw.approvalEmails !== undefined) {
    const list = raw.approvalEmails;
    if (!Array.isArray(list) || list.length > 20 || list.some((e) => typeof e !== "string" || !EMAIL.test(e))) fail(`approvalEmails must list email addresses, such as ["releases@example.com"] (got ${JSON.stringify(list)})`);
    out.approvalEmails = [...new Set(list as string[])];
  }
  if (raw.approvalUsernames !== undefined) {
    const list = raw.approvalUsernames;
    // Expo account usernames: letters, digits, "_" and "-".
    if (!Array.isArray(list) || list.length > 20 || list.some((u) => typeof u !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(u))) fail(`approvalUsernames must list Expo account usernames, such as ["acme-releases"] (got ${JSON.stringify(list)})`);
    out.approvalUsernames = [...new Set(list as string[])];
  }
  if (raw.platforms !== undefined) {
    const list = raw.platforms;
    if (!Array.isArray(list) || !list.length || list.some((p) => p !== "ios" && p !== "android") || new Set(list).size !== list.length) fail(`platforms must list "ios", "android" or both (got ${JSON.stringify(list)})`);
    out.platforms = (["ios", "android"] as const).filter((p) => (list as string[]).includes(p));
  }
  for (const key of ["environment", "profile", "channel", "easEnvironment"] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "string" || !RELEASE_NAME.test(raw[key])) fail(`${key} must be a plain name: letters, digits, _ . - (got ${JSON.stringify(raw[key])})`);
    out[key] = raw[key] as string;
  }
  if (raw.paths !== undefined) {
    if (!Array.isArray(raw.paths)) fail(`paths must be a list of folders from the repository root, such as ["packages/shared"]`);
    const paths = (raw.paths as unknown[]).map((p) => (typeof p === "string" ? p.replace(/^\.\//, "").replace(/\/+$/, "") : ""));
    for (const [i, p] of paths.entries()) if (!isPlainFolder(p)) fail(`paths[${i}] must be a folder from the repository root, such as "packages/shared" (got ${JSON.stringify((raw.paths as unknown[])[i])})`);
    out.paths = [...new Set(paths)];
  }
  if (raw.sentry !== undefined) {
    if (typeof raw.sentry !== "boolean") fail(`sentry must be true or false`);
    out.sentry = raw.sentry as boolean;
  }
  if (raw.pushHook !== undefined && raw.pushHook !== null && raw.pushHook !== false) {
    const hook = typeof raw.pushHook === "string" ? { script: raw.pushHook } : raw.pushHook;
    if (!isObject(hook)) return fail(`pushHook must be the script's path in the app ("scripts/release-push.mjs") or { "script": …, "secrets": [...] }`);
    for (const key of Object.keys(hook)) if (key !== "script" && key !== "secrets" && key !== "$comment") fail(`pushHook.${key} isn't a setting (known: script, secrets)`);
    const script = typeof hook.script === "string" ? hook.script.replace(/^\.\//, "") : "";
    if (!RELEASE_HOOK.test(script) || script.split("/").includes("..")) fail(`pushHook.script must be a .mjs, .cjs or .js file in the app, such as "scripts/release-push.mjs" (got ${JSON.stringify(hook.script)})`);
    const secrets = hook.secrets ?? [];
    if (!Array.isArray(secrets) || secrets.some((s) => typeof s !== "string" || !RELEASE_SECRET.test(s) || s.startsWith("GITHUB_"))) {
      fail(`pushHook.secrets must list GitHub secret names in capitals, such as ["RELEASE_PUSH_SECRET"] (got ${JSON.stringify(secrets)})`);
    }
    out.pushHook = { script, secrets: [...new Set(secrets as string[])] };
  }
  if (raw.packageManager !== undefined) {
    if (!["pnpm", "bun", "npm", "yarn"].includes(raw.packageManager as string)) fail(`packageManager must be "pnpm", "bun", "npm" or "yarn" (got ${JSON.stringify(raw.packageManager)})`);
    out.packageManager = raw.packageManager as GenesisRelease["packageManager"];
  }
  if (raw.runtimeVersion !== undefined && raw.runtimeVersion !== "fingerprint") {
    const rv = raw.runtimeVersion;
    const command = isObject(rv) ? rv.command : undefined;
    if (isObject(rv)) for (const key of Object.keys(rv)) if (key !== "command" && key !== "$comment") fail(`runtimeVersion.${key} isn't a setting (known: command)`);
    // One shell line, run in a workflow's script: no new line, and nothing GitHub would expand.
    if (typeof command !== "string" || !command.trim() || command.length > 200 || /[\r\n]/.test(command) || command.includes("${{")) {
      fail(`runtimeVersion must be "fingerprint" or { "command": "<one line that prints the runtime version of $RELEASE_PLATFORM>" } (got ${JSON.stringify(rv)})`);
    }
    out.runtimeVersion = { command: (command as string).trim() };
  } else if (raw.runtimeVersion === "fingerprint") out.runtimeVersion = "fingerprint";
  if (raw.previews !== undefined) {
    const p = raw.previews;
    if (!isObject(p)) fail(`previews must be { "origin": "https://…", "scheme": "myapp" }`);
    else {
      for (const key of Object.keys(p)) if (!["origin", "scheme", "branches", "everyPullRequest", "easEnvironment", "$comment"].includes(key)) fail(`previews.${key} isn't a setting (known: origin, scheme, branches, everyPullRequest, easEnvironment)`);
      const previews: { origin?: string; scheme?: string; branches?: string[]; everyPullRequest?: boolean; easEnvironment?: string } = {};
      if (p.everyPullRequest !== undefined) {
        if (typeof p.everyPullRequest !== "boolean") fail(`previews.everyPullRequest must be true or false`);
        else previews.everyPullRequest = p.everyPullRequest;
      }
      if (p.easEnvironment !== undefined) {
        if (typeof p.easEnvironment !== "string" || !RELEASE_NAME.test(p.easEnvironment)) fail(`previews.easEnvironment must be a plain EAS environment name (got ${JSON.stringify(p.easEnvironment)})`);
        else previews.easEnvironment = p.easEnvironment;
      }
      if (p.branches !== undefined) {
        // Base branches besides main whose pull requests get previews (globs, as EAS reads them).
        if (!Array.isArray(p.branches) || p.branches.some((b) => typeof b !== "string" || !/^[A-Za-z0-9._/*-]{1,100}$/.test(b) || b === "main")) fail(`previews.branches must list base branches besides main, such as ["staging/**"] (got ${JSON.stringify(p.branches)})`);
        else previews.branches = [...new Set(p.branches as string[])];
      }
      if (p.origin !== undefined) {
        if (typeof p.origin !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(p.origin)) fail(`previews.origin must be an https origin with no path, such as "https://example.com" (got ${JSON.stringify(p.origin)})`);
        else previews.origin = p.origin;
      }
      if (p.scheme !== undefined) {
        if (typeof p.scheme !== "string" || !/^[a-z][a-z0-9+.-]*$/.test(p.scheme)) fail(`previews.scheme must be the app's URL scheme, such as "myapp" (got ${JSON.stringify(p.scheme)})`);
        else previews.scheme = p.scheme;
      }
      out.previews = previews;
    }
  }
  return out;
}

/**
 * The `observability` block. `sentry`: the Sentry organization and project the app's errors go
 * to. With both set, readable stack traces are on: the starter wires the `@sentry/react-native/expo`
 * plugin and Metro's Debug IDs (`getSentryExpoConfig`), and the release lane uploads each update's
 * source maps (`release.sentry` defaults to true). Empty strings, or no block, leave it off.
 */
export interface GenesisObservability {
  sentry?: GenesisSentry;
}

/** A Sentry project: its organization and project slugs, and Sentry's URL (default `https://sentry.io/`). */
export interface GenesisSentry {
  organization: string;
  project: string;
  url?: string;
}

const SENTRY_SLUG = /^(?:[a-z0-9][a-z0-9_-]{0,99})?$/;

/** Check the top-level `observability` block: unknown keys and values fail, so a typo can't silently leave source maps off. */
export function validateObservability(raw: unknown, source = "config"): GenesisObservability {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: observability.${msg}`);
  };
  if (!isObject(raw)) throw new GenesisConfigError(`${source}: "observability" must be an object, such as { "sentry": { "organization": "acme", "project": "sample-app" } }`);
  for (const key of Object.keys(raw)) if (key !== "sentry" && key !== "$comment") fail(`${key} isn't a setting (known: sentry)`);
  const out: GenesisObservability = {};
  if (raw.sentry !== undefined) {
    const s = raw.sentry;
    if (!isObject(s)) return fail(`sentry must be { "organization": "<slug>", "project": "<slug>", "url"?: "https://sentry.io/" }`);
    for (const key of Object.keys(s)) if (!["organization", "project", "url", "$comment"].includes(key)) fail(`sentry.${key} isn't a setting (known: organization, project, url)`);
    for (const key of ["organization", "project"] as const) {
      if (typeof s[key] !== "string" || !SENTRY_SLUG.test(s[key])) fail(`sentry.${key} must be a Sentry slug (lower-case letters, digits, _ and -), or "" for none (got ${JSON.stringify(s[key])})`);
    }
    if (s.url !== undefined && (typeof s.url !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(s.url))) fail(`sentry.url must be Sentry's https origin, such as "https://sentry.io/" (got ${JSON.stringify(s.url)})`);
    out.sentry = { organization: s.organization as string, project: s.project as string, ...(typeof s.url === "string" ? { url: s.url } : {}) };
  }
  return out;
}

/** The Sentry project when the app has one configured (organization and project both set), else null. */
export function sentryProject(config: Pick<GenesisConfigFile, "observability"> | null | undefined): GenesisSentry | null {
  const s = config?.observability?.sentry;
  return s && s.organization && s.project ? s : null;
}

/**
 * The `repo` block: what `genesis repo protect` reads
 * (docs/APP-CI.md, "Branch protection"). Every key is optional: the required checks come from the
 * app's workflows, and staging protection is on when the repository already has staging batches.
 */
export interface GenesisRepo {
  /** The default branch's required checks, exactly (instead of the ones read from the workflows). */
  requiredChecks?: string[];
  /** The staging batches' required checks, exactly. */
  stagingChecks?: string[];
  /** Protect `staging/**` batches. Default: on when the repository has a staging branch or ruleset. */
  staging?: boolean;
}

const REPO_KEYS = ["requiredChecks", "stagingChecks", "staging"];

/** Check the top-level `repo` block: unknown keys fail, and every check is a non-empty name. */
export function validateRepo(raw: unknown, source = "config"): GenesisRepo {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: repo.${msg}`);
  };
  if (!isObject(raw)) throw new GenesisConfigError(`${source}: "repo" must be an object (docs/APP-CI.md, "Branch protection")`);
  for (const key of Object.keys(raw)) if (key !== "$comment" && !REPO_KEYS.includes(key)) fail(`${key} isn't a setting (known: ${REPO_KEYS.join(", ")})`);
  const out: GenesisRepo = {};
  for (const key of ["requiredChecks", "stagingChecks"] as const) {
    if (raw[key] === undefined) continue;
    const list = raw[key];
    if (!isStringList(list) || list.some((c) => !c.trim() || c.length > 200)) fail(`${key} must be a list of check names, such as ["app / App checks", "Adversarial review"]`);
    out[key] = [...new Set((list as string[]).map((c) => c.trim()))];
  }
  if (raw.staging !== undefined) {
    if (typeof raw.staging !== "boolean") fail("staging must be true or false");
    out.staging = raw.staging as boolean;
  }
  return out;
}

/** The `client` block: where the app's client layer lives (ADR 0020). */
export interface GenesisClient {
  /** The layer's folder, relative to the app. Default `src/client`. */
  dir: string;
}

/** The app's preview defaults. A variable set where the build runs wins over these; these win over Genesis's defaults. */
export interface GenesisEnvironments {
  /** on-demand (the default), every-pr or off. */
  previews?: "on-demand" | "every-pr" | "off";
  /** The pull request label that asks for a preview; "" turns the label check off. */
  label?: string;
  /** The branch prefix that asks for a preview; "" turns the branch check off. */
  branchPrefix?: string;
}

const ENVIRONMENT_KEYS = new Set(["previews", "label", "branchPrefix", "$comment"]);

/** Check the top-level `environments` block: unknown keys and values fail, so a typo can't silently do nothing. */
export function validateEnvironments(raw: unknown, source = "config"): GenesisEnvironments {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: ${msg}`);
  };
  if (!isObject(raw)) return fail(`"environments" must be an object`);
  for (const key of Object.keys(raw)) if (!ENVIRONMENT_KEYS.has(key)) fail(`environments: unknown setting "${key}" (known: previews, label, branchPrefix)`);
  const out: GenesisEnvironments = {};
  if (raw.previews !== undefined) {
    if (raw.previews !== "on-demand" && raw.previews !== "every-pr" && raw.previews !== "off") fail(`environments.previews must be "on-demand", "every-pr" or "off" (got ${JSON.stringify(raw.previews)})`);
    out.previews = raw.previews as GenesisEnvironments["previews"];
  }
  for (const key of ["label", "branchPrefix"] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "string") fail(`environments.${key} must be a string ("" turns that check off)`);
    out[key] = raw[key] as string;
  }
  return out;
}

/**
 * Check the top-level `preview` block (`genesis preview`, `genesis dev`): unknown keys and values
 * fail, so a typo can't silently do nothing. Its defaults come from the app (preview/config.ts).
 */
export function validatePreview(raw: unknown, source = "config"): GenesisPreview {
  return checkPreview(raw, (msg) => {
    throw new GenesisConfigError(`${source}: preview.${msg}`);
  });
}

export interface LoadedConfig {
  config: DoctorConfig;
  /** The file it came from, or null when no config exists (defaults apply). */
  file: string | null;
  /** Folder that relative plugin paths resolve against. */
  dir: string;
}

const STRING_LISTS = ["src", "extensions", "ignore", "tokenFiles", "ignoreTokenPrefixes", "appBrands", "localPrimitiveDirs", "build", "componentPackages"] as const;
const STRINGS = ["uiPackage", "rulesDoc"] as const;
const KNOWN = new Set<string>([
  "declined",
  ...STRING_LISTS,
  ...STRINGS,
  "themeCss",
  "rawTags",
  "forbiddenImports",
  "rules",
  "allow",
  "extend",
  "patterns",
  "plugins",
  "packs",
  "native",
  "supabase",
  "packages",
  "security",
  "routesDir",
  "packageRules",
  "ratchet",
  "contracts",
  "network",
  "$schema",
  "$comment",
]);
const LEVELS = new Set(["error", "warn", "info", "off"]);
/**
 * Rules config can't lower or allow: `extension-invalid` checks the config's own `extend` entries
 * (an entry for it would switch its own check off). The ratchet rules (`allow-grew`,
 * `rules-weakened`, `ratchet-skipped`) are ordinary rules of the `process` pack.
 */
export const META_RULES: ReadonlySet<string> = new Set(["extension-invalid"]);
/** Rules about the config's own entries: an extension can't cover them. */
const CONFIG_RULES = new Set(["stale-exception", "stale-extension"]);
const EXTENSION_KEYS = new Set(["rule", "file", "buildsOn", "reason", "upstream"]);
const PATTERN_KEYS = new Set(["id", "level", "files", "exclude", "forbid", "require", "path", "message", "newOnly"]);
const PACKAGE_RULE_KEYS = new Set(["level", "files", "exclude", "reason"]);
const CONTRACT_KEYS = new Set(["out", "schemas", "databaseEnv"]);
const PACKS = new Set(["native", "supabase", "packages", "security", ...POLICY_PACKS]);
/** Each pack's settings: key → "string", "path" (app-relative folder, normalized), "list" or "boolean". */
const PACK_KEYS: Record<string, Record<string, "string" | "path" | "list" | "boolean">> = {
  native: { routerRoot: "path" },
  supabase: { migrations: "path", base: "string", exposedSchemas: "list", since: "string", automaticBranching: "boolean" },
  packages: { base: "string" },
  security: { allMigrations: "boolean" },
};

/** An app-relative folder in POSIX form (`./app/` → `app`); absolute paths and paths leaving the app are rejected. */
function appPath(v: unknown, where: string, fail: (msg: string) => never): string {
  if (typeof v !== "string" || !v.trim()) return fail(`${where} must be a non-empty path`);
  if (path.isAbsolute(v) || /^[A-Za-z]:[\\/]/.test(v)) fail(`${where} must be relative to the app, not absolute ("${v}")`);
  const norm = path.posix.normalize(v.replace(/\\/g, "/")).replace(/\/+$/, "");
  if (norm === "." || norm === ".." || norm.startsWith("../")) fail(`${where} must be a folder inside the app ("${v}")`);
  return norm;
}

export function loadConfig(root: string, configPath?: string): LoadedConfig {
  if (configPath) {
    const file = path.resolve(root, configPath);
    if (!existsSync(file)) throw new DoctorConfigError(`Config file not found: ${configPath}`);
    const json = readJson(file);
    // An explicit file may hold the block at the top level or under `doctor`
    // (or, for a package.json, under `genesis.doctor`).
    const block = path.basename(file) === "package.json" ? json?.genesis?.doctor : json?.doctor ?? json;
    return { config: validateConfig(block ?? {}, file), file, dir: path.dirname(file) };
  }
  const own = path.join(root, "genesis.config.json");
  if (existsSync(own)) {
    const block = readGenesisConfig(root)?.raw.doctor;
    return { config: validateConfig(block ?? {}, own), file: own, dir: root };
  }
  const pkg = path.join(root, "package.json");
  if (existsSync(pkg)) {
    const block = readJson(pkg)?.genesis?.doctor;
    // A Genesis package's own `genesis.doctor` is what it enforces in apps (package-rules.ts), not settings.
    if (block !== undefined && !isPackageDeclaration(block)) return { config: validateConfig(block, pkg), file: pkg, dir: root };
  }
  return { config: {}, file: null, dir: root };
}

/**
 * Where a config file keeps the doctor settings, as loadConfig reads it: a package.json under
 * `genesis.doctor`, genesis.config.json under `doctor`, an explicit file under `doctor` or at the top.
 */
export function doctorBlock(json: unknown, file: string, explicit: boolean): unknown {
  const j = json as { doctor?: unknown; genesis?: { doctor?: unknown } } | null;
  if (path.basename(file) === "package.json") return j?.genesis?.doctor;
  return explicit ? (j?.doctor ?? j) : j?.doctor;
}

/**
 * A package's rule declaration (`prefer`, `catalog` or its old name `primitives`, `plugin`, `enforce`), as opposed to an app's
 * doctor settings. A block that also holds an app setting is the app's, so a typo such as `plugin`
 * beside `rules` reaches validateConfig and fails instead of hiding the whole block.
 */
export function isPackageDeclaration(block: unknown): boolean {
  if (typeof block === "string") return true;
  if (!isObject(block)) return false;
  const keys = Object.keys(block).filter((k) => k !== "$comment");
  return keys.some((k) => ["prefer", "catalog", "primitives", "plugin", "enforce"].includes(k)) && !keys.some((k) => KNOWN.has(k));
}

function readJson(file: string) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new DoctorConfigError(`${file} is not valid JSON: ${(err as Error).message}`);
  }
}

/**
 * Reads `<root>/genesis.config.json` and validates its shared blocks (today:
 * `links` and `privacy`). Returns null when the file doesn't exist; throws a
 * GenesisConfigError naming the file when it isn't valid.
 */
export function readGenesisConfig(root: string): GenesisConfigFile | null {
  const file = path.join(root, "genesis.config.json");
  if (!existsSync(file)) return null;
  return parseGenesisConfig(readJson(file), file);
}

/** A genesis.config.json's parsed object, validated as {@link readGenesisConfig} reads the file (a planned edit, say). */
export function parseGenesisConfig(raw: unknown, file = "genesis.config.json"): GenesisConfigFile {
  if (!isObject(raw)) throw new GenesisConfigError(`${file}: the config must be a JSON object`);
  const out: GenesisConfigFile = { raw };
  if (raw.links !== undefined) out.links = validateLinks(raw.links, file);
  if (raw.privacy !== undefined) out.privacy = validatePrivacy(raw.privacy, file);
  if (raw.supabase !== undefined) {
    const supabase = validateSupabase(raw.supabase, file);
    if (supabase !== true) out.supabase = supabase;
  }
  if (raw.appFolder !== undefined) out.appFolder = validateAppFolder(raw.appFolder, file);
  if (raw.environments !== undefined) out.environments = validateEnvironments(raw.environments, file);
  if (raw.preview !== undefined) out.preview = validatePreview(raw.preview, file);
  if (raw.client !== undefined) out.client = validateClient(raw.client, file);
  if (raw.release !== undefined) out.release = validateRelease(raw.release, file);
  if (raw.observability !== undefined) out.observability = validateObservability(raw.observability, file);
  if (raw.repo !== undefined) {
    try {
      out.repo = validateRepo(raw.repo, file);
    } catch (err) {
      out.repoProblem = `${(err as Error).message}; nothing reads it until it is the branch-protection block (or renamed, if it is the app's own)`;
    }
  }
  const legacy = legacySettingsKeys(raw);
  if (legacy.length) out.legacySettingsKeys = legacy;
  if (raw.preset !== undefined && !legacy.some((l) => l.key === "preset")) out.preset = validatePreset(raw.preset, file);
  if (raw.settings !== undefined && !legacy.some((l) => l.key === "settings")) out.settings = validateSettings(raw.settings, file);
  // localPackages is read and validated by blocks/local.ts where it's used (doctor, add, migrate);
  // the Expo config plugin loads this file too and must not pull the CLI's block code in.
  return out;
}

const PLAIN_FOLDER = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,59}(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,59}){0,7}$/;

/** A plain relative folder (`src`, `apps/web`): no `..`, not absolute, and nothing a YAML string would need escaped. */
export function isPlainFolder(value: string): boolean {
  return PLAIN_FOLDER.test(value) && !value.split("/").includes("..");
}

/**
 * Check the top-level `appFolder` setting: the app's folder from the repository root (`"mobile"`).
 * `genesis upgrade` writes the EAS workflows' `paths` from the repository root with it, and leaves
 * `.github/workflows` to the repository (blocks/app-folder.ts).
 */
export function validateAppFolder(raw: unknown, source = "config"): string {
  const norm = typeof raw === "string" ? raw.replace(/^\.\//, "").replace(/\/+$/, "") : "";
  if (!isPlainFolder(norm)) throw new GenesisConfigError(`${source}: "appFolder" must be the app's folder from the repository root, such as "mobile" or "apps/phone" (got ${JSON.stringify(raw)})`);
  return norm;
}

/** Check the top-level `client` setting: `{ "dir": "<folder inside the app>" }` (ADR 0020). */
export function validateClient(raw: unknown, source = "config"): GenesisClient {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: ${msg}`);
  };
  if (!isObject(raw)) return fail(`"client" must be { "dir": "<the client layer's folder, e.g. src/client>" }`);
  for (const key of Object.keys(raw)) if (key !== "dir" && key !== "$comment") fail(`client: unknown setting "${key}" (known: dir)`);
  const dir = typeof raw.dir === "string" ? raw.dir.replace(/^\.\//, "").replace(/\/+$/, "") : "";
  if (!isPlainFolder(dir)) return fail(`client.dir must be a folder inside the app, such as "src/client" (got ${JSON.stringify(raw.dir)})`);
  return { dir };
}

/** Check the top-level `supabase` setting: `true`, `false` or `{ "app": "<relative folder>" }`. */
export function validateSupabase(raw: unknown, source = "config"): GenesisSupabase | true {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: ${msg}`);
  };
  if (typeof raw === "boolean") return raw ? true : false;
  if (!isObject(raw)) return fail(`"supabase" must be false or { "app": "<the folder of the app that holds supabase/>" }`);
  for (const key of Object.keys(raw)) if (key !== "app" && key !== "$comment") fail(`supabase: unknown setting "${key}" (known: app)`);
  const app = raw.app;
  if (typeof app !== "string" || !app.trim()) return fail(`supabase.app must be the folder of the app that holds supabase/, relative to this one (e.g. "../app")`);
  if (path.isAbsolute(app) || /^[A-Za-z]:[\\/]/.test(app) || app.includes("\\")) fail(`supabase.app must be relative to this app, with forward slashes ("${app}")`);
  const norm = path.posix.normalize(app).replace(/\/+$/, "");
  if (norm === "." || norm === "") fail(`supabase.app names this app itself; leave "supabase" out instead`);
  return { app: norm };
}

const PRIVACY_KEYS = new Set(["blocks", "collects", "tracking"]);
const DATA_USE_KEYS = new Set(["type", "purposes", "linked", "tracking"]);

/**
 * Check a `privacy` block (genesis.config.json's, or the plugin's `privacy`
 * option): a misspelt data type or purpose fails the build, since Xcode's
 * privacy report ignores values it doesn't know.
 */
export function validatePrivacy(raw: unknown, source = "config"): GenesisPrivacy {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: ${msg}`);
  };
  if (!isObject(raw)) fail(`"privacy" must be an object`);
  const c = raw as Record<string, unknown>;
  for (const key of Object.keys(c)) if (!PRIVACY_KEYS.has(key)) fail(`privacy: unknown setting "${key}"`);
  const out: GenesisPrivacy = {};
  if (c.blocks !== undefined) {
    if (!isStringList(c.blocks)) fail(`privacy.blocks must be a list of block ids`);
    out.blocks = [...new Set(c.blocks as string[])];
  }
  if (c.tracking !== undefined) {
    if (typeof c.tracking !== "boolean") fail(`privacy.tracking must be true or false`);
    out.tracking = c.tracking as boolean;
  }
  if (c.collects !== undefined) {
    if (!Array.isArray(c.collects)) fail(`privacy.collects must be a list`);
    out.collects = (c.collects as unknown[]).map((entry, i) => {
      const where = `privacy.collects[${i}]`;
      if (!isObject(entry)) return fail(`${where} must be an object`);
      for (const key of Object.keys(entry)) if (!DATA_USE_KEYS.has(key)) fail(`${where}: unknown setting "${key}"`);
      if (typeof entry.type !== "string" || !privacyDataType(entry.type)) {
        fail(`${where}.type "${String(entry.type)}" is not one of ${Object.keys(PRIVACY_DATA_TYPES).join(", ")}`);
      }
      if (!isStringList(entry.purposes) || entry.purposes.length === 0) fail(`${where}.purposes must be a non-empty list`);
      for (const p of entry.purposes as string[]) {
        if (!(p in PRIVACY_PURPOSES)) fail(`${where}.purposes: "${p}" is not one of ${Object.keys(PRIVACY_PURPOSES).join(", ")}`);
      }
      if (typeof entry.linked !== "boolean") fail(`${where}.linked must be true or false`);
      if (typeof entry.tracking !== "boolean") fail(`${where}.tracking must be true or false`);
      return { type: entry.type as string, purposes: [...new Set(entry.purposes as string[])], linked: entry.linked as boolean, tracking: entry.tracking as boolean };
    });
  }
  return out;
}

const LINK_KEYS = new Set(["hosts", "paths", "webcredentials"]);
const HOST = /^(?=.{1,253}$)(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Check the `links` block, so a typo'd host fails the build instead of shipping links that never open. */
export function validateLinks(raw: unknown, source = "config"): GenesisLinks {
  const fail = (msg: string): never => {
    throw new GenesisConfigError(`${source}: ${msg}`);
  };
  if (!isObject(raw)) fail(`"links" must be an object`);
  const c = raw as Record<string, unknown>;
  for (const key of Object.keys(c)) if (!LINK_KEYS.has(key)) fail(`links: unknown setting "${key}"`);
  if (!isStringList(c.hosts) || c.hosts.length === 0) fail(`links.hosts must be a non-empty list of host names`);
  for (const host of c.hosts as string[]) {
    if (!HOST.test(host)) {
      fail(`links.hosts: "${host}" is not a bare lower-case host name (no scheme, path or port), e.g. "example.com"`);
    }
  }
  if (c.paths !== undefined) {
    if (!isStringList(c.paths)) fail(`links.paths must be a list of path prefixes`);
    for (const p of c.paths as string[]) {
      if (!p.startsWith("/") || /[\s?#*]/.test(p)) {
        fail(`links.paths: "${p}" must start with "/" and hold no spaces, "?", "#" or "*"`);
      }
    }
  }
  if (c.webcredentials !== undefined && typeof c.webcredentials !== "boolean") fail(`links.webcredentials must be true or false`);
  const links: GenesisLinks = { hosts: [...new Set(c.hosts as string[])] };
  if (c.paths !== undefined) links.paths = [...new Set(c.paths as string[])];
  if (c.webcredentials !== undefined) links.webcredentials = c.webcredentials as boolean;
  return links;
}

/** Check the shape, so a typo fails loudly instead of silently disabling a check. */
export function validateConfig(raw: unknown, source = "config"): DoctorConfig {
  const fail = (msg: string): never => {
    throw new DoctorConfigError(`${source}: ${msg}`);
  };
  if (!isObject(raw)) fail("the doctor settings must be an object");
  const c = raw as Record<string, unknown>;
  for (const key of Object.keys(c)) if (!KNOWN.has(key)) fail(`unknown setting "${key}"`);
  if (c.declined !== undefined) {
    const d = c.declined;
    if (typeof d !== "object" || d === null || Array.isArray(d) || !Object.values(d).every((v) => typeof v === "string" && v.trim().length > 0)) {
      fail(`"declined" maps a feature id to why it isn't wanted, e.g. { "pr-previews": "previews run in another repository" }`);
    }
  }
  // themeCss takes one stylesheet or several; normalize to a list.
  if (typeof c.themeCss === "string") c.themeCss = [c.themeCss];
  if (c.themeCss !== undefined && !isStringList(c.themeCss)) fail(`"themeCss" must be a path or a list of paths`);
  for (const key of STRING_LISTS) {
    if (c[key] !== undefined && !isStringList(c[key])) fail(`"${key}" must be a list of strings`);
  }
  for (const key of STRINGS) {
    if (c[key] !== undefined && typeof c[key] !== "string") fail(`"${key}" must be a string`);
  }
  if (c.routesDir !== undefined) c.routesDir = appPath(c.routesDir, `"routesDir"`, fail);
  if (c.rawTags !== undefined) {
    if (!isObject(c.rawTags)) fail(`"rawTags" must be an object`);
    for (const [tag, v] of Object.entries(c.rawTags as object)) {
      if (!/^[a-z][a-z0-9-]*$/.test(tag)) fail(`rawTags: "${tag}" is not an HTML tag name`);
      if (v !== false && typeof v !== "string") fail(`rawTags.${tag} must be a component name or false`);
    }
  }
  if (c.forbiddenImports !== undefined) {
    if (!isObject(c.forbiddenImports)) fail(`"forbiddenImports" must be an object of pattern → message`);
    for (const [re, msg] of Object.entries(c.forbiddenImports as object)) {
      if (typeof msg !== "string") fail(`forbiddenImports["${re}"] must be a message string`);
      checkRegExp(re, `forbiddenImports["${re}"]`, fail);
    }
  }
  if (c.rules !== undefined) {
    if (!isObject(c.rules)) fail(`"rules" must be an object of rule → level`);
    for (const [rule, level] of Object.entries(c.rules as object)) {
      if (!LEVELS.has(level as string)) fail(`rules.${rule} must be "error", "warn", "info" or "off"`);
      if (META_RULES.has(rule) || VALIDATION_RULES.has(rule)) fail(`rules can't set ${rule}: it checks the config itself`);
      if (isFullyRequired(rule)) fail(`rules can't set ${rule}: Genesis requires it (${requiredRule(rule)!.harm}). Except one finding with an allow entry and its reason`);
    }
  }
  if (c.allow !== undefined) {
    if (!Array.isArray(c.allow)) fail(`"allow" must be a list`);
    (c.allow as unknown[]).forEach((e, i) => {
      if (!isObject(e)) return fail(`allow[${i}] must be an object`);
      const entry = e as Record<string, unknown>;
      if (typeof entry.rule !== "string" || !entry.rule) fail(`allow[${i}] needs a "rule"`);
      if (typeof entry.reason !== "string" || !entry.reason.trim()) fail(`allow[${i}] (${entry.rule}) needs a "reason"`);
      if (META_RULES.has(entry.rule as string)) fail(`allow[${i}] can't allow ${entry.rule}: it guards the allow list itself`);
      if (VALIDATION_RULES.has(entry.rule as string)) fail(`allow[${i}] can't allow ${entry.rule}: it checks the config itself; fix the config`);
      for (const k of ["file", "match"]) {
        if (entry[k] !== undefined && typeof entry[k] !== "string") fail(`allow[${i}].${k} must be a string`);
      }
      // A required guard is excepted one finding at a time: a subject, or one file, never the whole app.
      if (requiredRule(entry.rule as string) && entry.match === undefined && (typeof entry.file !== "string" || /[*?[\]{}]/.test(entry.file) || entry.file.endsWith("/"))) {
        fail(`allow[${i}] (${entry.rule}): Genesis requires this rule, so its exception names one finding: a "match" or one "file" (not a glob or a folder)`);
      }
    });
  }
  if (c.extend !== undefined) {
    if (!Array.isArray(c.extend)) fail(`"extend" must be a list of { rule, file, buildsOn, reason, upstream? }`);
    const seen = new Set<string>();
    (c.extend as unknown[]).forEach((e, i) => {
      const where = `extend[${i}]`;
      if (!isObject(e)) return fail(`${where} must be an object`);
      for (const k of Object.keys(e)) if (!EXTENSION_KEYS.has(k)) fail(`${where}: unknown key "${k}" (known: ${[...EXTENSION_KEYS].join(", ")})`);
      for (const k of ["rule", "file", "buildsOn", "reason"]) if (typeof e[k] !== "string" || !(e[k] as string).trim()) fail(`${where} needs "${k}"`);
      const { rule, file, buildsOn } = e as Record<string, string>;
      if (META_RULES.has(rule!) || CONFIG_RULES.has(rule!)) fail(`${where} can't extend ${rule}: it is about the config, not the app's code`);
      if (!rule!.includes("/")) fail(`${where} can't extend ${rule}: only package rules declare extension points (a built-in rule's findings are fixed, or recorded as allow debt)`);
      if (/[*?[\]{}]/.test(file!)) fail(`${where}.file must be one file, not a glob: each extension is reviewed on its own`);
      e.file = appPath(file, `${where}.file`, fail);
      if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(buildsOn!)) fail(`${where}.buildsOn must name a Genesis export, or a part of one ("FormBuilder", "ResourceView.slots")`);
      if (e.upstream !== undefined && (typeof e.upstream !== "string" || !e.upstream.trim())) fail(`${where}.upstream must be a link to the gap's write-up`);
      const key = `${rule}\0${e.file as string}`;
      if (seen.has(key)) fail(`${where} extends ${rule} in ${e.file as string} twice`);
      seen.add(key);
    });
  }
  if (c.patterns !== undefined) {
    if (!Array.isArray(c.patterns)) fail(`"patterns" must be a list`);
    (c.patterns as unknown[]).forEach((p, i) => {
      if (!isObject(p)) return fail(`patterns[${i}] must be an object`);
      const rule = p as Record<string, unknown>;
      for (const k of Object.keys(rule)) if (!PATTERN_KEYS.has(k)) fail(`patterns[${i}]: unknown key "${k}"`);
      if (typeof rule.id !== "string" || !rule.id) fail(`patterns[${i}] needs an "id"`);
      for (const k of ["files", "exclude"]) {
        if (rule[k] !== undefined && !isStringList(rule[k])) fail(`patterns[${i}].${k} must be a list of globs`);
      }
      if (rule.newOnly !== undefined && typeof rule.newOnly !== "boolean") fail(`patterns[${i}].newOnly must be true or false`);
    });
  }
  if (c.packageRules !== undefined) {
    if (!isObject(c.packageRules)) fail(`"packageRules" must be an object of package rule id → { level?, files?, exclude?, reason }`);
    for (const [id, v] of Object.entries(c.packageRules as object)) {
      const where = `packageRules["${id}"]`;
      if (!id.includes("/")) fail(`${where}: package rule ids are namespaced by package, e.g. "ui/lists-use-resource-view"`);
      if (!isObject(v)) fail(`${where} must be an object`);
      const setting = v as Record<string, unknown>;
      for (const k of Object.keys(setting)) if (!PACKAGE_RULE_KEYS.has(k)) fail(`${where}: unknown key "${k}" (known: level, files, exclude, reason)`);
      if (typeof setting.reason !== "string" || !setting.reason.trim()) fail(`${where} needs a "reason": a package rule is never changed silently`);
      if (isFullyRequired(id)) fail(`${where}: Genesis requires ${id} (${requiredRule(id)!.harm}); it can't be changed here. Except one finding with an allow entry and its reason`);
      if (setting.level !== undefined && !LEVELS.has(setting.level as string)) fail(`${where}.level must be "error", "warn", "info" or "off"`);
      for (const k of ["files", "exclude"]) if (setting[k] !== undefined && !isStringList(setting[k])) fail(`${where}.${k} must be a list of globs`);
    }
  }
  if (c.ratchet !== undefined && typeof c.ratchet !== "boolean" && !isStringList(c.ratchet)) fail(`"ratchet" must be true, false or a list of rule ids`);
  if (c.network !== undefined && typeof c.network !== "boolean") fail(`"network" must be true or false`);
  if (c.packs !== undefined) {
    if (!isStringList(c.packs)) fail(`"packs" must be a list, e.g. ["native", "supabase"]`);
    for (const p of c.packs as string[]) if (!PACKS.has(p)) fail(`packs: unknown pack "${p}" (known: ${[...PACKS].join(", ")})`);
    if (new Set(c.packs as string[]).size !== (c.packs as string[]).length) fail(`packs: lists a pack twice`);
  }
  // After `packs` is known to be a list of pack names.
  if (c.contracts !== undefined) {
    if (!isObject(c.contracts)) fail(`"contracts" must be an object: { out?, schemas?, databaseEnv? }`);
    const contracts = c.contracts as Record<string, unknown>;
    for (const k of Object.keys(contracts)) if (!CONTRACT_KEYS.has(k)) fail(`contracts: unknown setting "${k}" (known: out, schemas, databaseEnv)`);
    if (!((c.packs as string[] | undefined) ?? []).includes("supabase")) fail(`"contracts" is set but the supabase pack is not in "packs"`);
    if (contracts.out !== undefined) {
      if (typeof contracts.out !== "string" || !contracts.out.trim()) fail(`contracts.out must be a file path`);
      if (path.isAbsolute(contracts.out as string) || (contracts.out as string).replace(/\\/g, "/").split("/").includes("..")) fail(`contracts.out must be a file inside the app`);
    }
    if (contracts.schemas !== undefined && !isStringList(contracts.schemas)) fail(`contracts.schemas must be a list of schema names`);
    if (contracts.databaseEnv !== undefined && (typeof contracts.databaseEnv !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(contracts.databaseEnv))) {
      fail(`contracts.databaseEnv must be an environment variable name`);
    }
  }
  for (const [pack, keys] of Object.entries(PACK_KEYS)) {
    const block = c[pack];
    if (block === undefined) continue;
    if (!isObject(block)) fail(`"${pack}" must be an object`);
    // The security pack reads the supabase pack's settings, so either pack allows them.
    const owners = pack === "supabase" ? ["supabase", "security"] : [pack];
    if (!owners.some((p) => ((c.packs as string[] | undefined) ?? []).includes(p))) {
      fail(pack === "supabase" ? `"supabase" settings are set but neither the supabase nor the security pack is in "packs"` : `"${pack}" settings are set but the ${pack} pack is not in "packs"`);
    }
    for (const [k, v] of Object.entries(block as object)) {
      const want = keys[k];
      if (!want) fail(`${pack}: unknown setting "${k}"`);
      if (want === "string" && typeof v !== "string") fail(`${pack}.${k} must be a string`);
      if (want === "list" && !isStringList(v)) fail(`${pack}.${k} must be a list of strings`);
      if (want === "boolean" && typeof v !== "boolean") fail(`${pack}.${k} must be true or false`);
      if (want === "string" && !(v as string).trim()) fail(`${pack}.${k} must not be empty`);
      if (want === "path") (block as Record<string, unknown>)[k] = appPath(v, `${pack}.${k}`, fail);
    }
  }
  // Schema names compare lowercased, like the SQL they're matched against.
  const supa = c.supabase as Record<string, unknown> | undefined;
  if (Array.isArray(supa?.exposedSchemas)) supa.exposedSchemas = (supa.exposedSchemas as string[]).map((s) => s.toLowerCase());
  if (c.plugins !== undefined) {
    const ok =
      Array.isArray(c.plugins) &&
      c.plugins.every((p) => typeof p === "string" || (Array.isArray(p) && p.length === 2 && typeof p[0] === "string"));
    if (!ok) fail(`"plugins" must be a list of module paths or [path, options] pairs`);
  }
  return c as DoctorConfig;
}

export function checkRegExp(source: string, where: string, fail: (msg: string) => never): void {
  try {
    new RegExp(source);
  } catch (err) {
    fail(`${where} is not a valid regular expression: ${(err as Error).message}`);
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStringList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}
