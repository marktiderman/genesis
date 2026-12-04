/**
 * The `native` pack: rules for Expo / React Native apps on
 * `@marktiderman/genesis-ui-native`. Turned on with `doctor.packs: ["native"]`.
 *
 * The screen layouts and replacements are read from the installed native
 * package's declarations, like the core rules read the web package; the
 * wrapped-primitive list is shared with the repo's check-forbidden-imports
 * gate. Literal colors in native code are reported by rules.ts checkColors
 * as `native-literal-color`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { NATIVE_WRAPPED_PRIMITIVES, wrappedPrimitivesIn } from "../../../../scripts/lib/native-primitives.mjs";
import { privacyApisFor } from "../expo.js";
import { EAS_PLACEHOLDERS, findPlaceholders, placeholderKey } from "../eas-placeholders.js";
import { DoctorConfigError } from "./config.js";
import { checkExpoNativeDeps } from "./expo-deps.js";
import { NATIVE_UI_PACKAGE, readPackageExports, type PackageExports } from "./genesis.js";
import { lineAt } from "./scan.js";
import { localImports, readSource } from "./source.js";
import { insideOverlayOf, markedOverlays } from "./overlays.js";
import type { DoctorContext } from "./types.js";
import { appFolderOf } from "../blocks/app-folder.js";
import { parse as parseYaml } from "yaml";
import { competingReleaseWorkflows, EAS_WORKFLOW_MAX_BYTES, githubReleaseWorkflows, hasPushTrigger, hasReleaseJob, LANE_DISPATCH_TARGET, NATIVE_RELEASE_PATH, releaseContext, repositoryRoot, RELEASE_COMMAND, stepRuns } from "../blocks/release.js";

const SCRIPT_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"]);
const JSX_EXTS = new Set([".tsx", ".jsx"]);

/** A Genesis screen layout: an exported component named `…Page`, `…Screen`, `ScreenContainer` or `NativeResourceView`. */
const LAYOUT_NAME = /(?:Page|Screen|ScreenContainer)$|^NativeResourceView$/;
/** Route files Expo Router treats as non-screens. */
const NON_SCREEN_ROUTE = /(?:^|\/)(?:_layout|\+html|\+native-intent|\+middleware)\.[jt]sx?$|\+api\.[jt]sx?$/;
/** Header-named components that head a section of a screen, not the screen. */
const PART_HEADER = /(?:Section|List|Card|Dialog|Table|Group|Column|Row|Cell|Accordion|Sheet|Drawer|Modal|Popover|Menu|Panel|Form)Header$/;
const HIDES_HEADER = /\bheaderShown\s*(?::|=\s*\{)\s*false\b/;

/** The installed native package (also when `uiPackage` points the core rules at the web one). */
function nativePackage(ctx: DoctorContext): PackageExports {
  const pkg = readPackageExports(ctx.root, NATIVE_UI_PACKAGE);
  if (!pkg) throw new DoctorConfigError(`the native pack needs ${NATIVE_UI_PACKAGE}; install it, or remove "native" from doctor.packs`);
  return pkg;
}

/** Genesis screen layouts the installed native package exports, sorted. */
export function nativeLayouts(pkg: Pick<PackageExports, "components">): string[] {
  return pkg.components.filter((n) => LAYOUT_NAME.test(n));
}

export function checkNativePack(ctx: DoctorContext): void {
  const pkg = nativePackage(ctx);
  checkRawPrimitives(ctx, pkg);
  checkCustomHeaders(ctx, pkg);
  checkScreenLayouts(ctx, pkg);
  checkStoreReadiness(ctx);
  checkEasPlaceholders(ctx);
  checkFingerprintConfig(ctx);
  checkReleaseLaneTwice(ctx);
  checkReleaseLaneLive(ctx);
  checkPreviewEnvironment(ctx);
  checkEasWorkflowSize(ctx);
  checkExpoNativeDeps(ctx);
}

const APP_CONFIGS = ["app.json", "app.config.json", "app.config.ts", "app.config.js", "app.config.mjs", "app.config.cjs"];
const FINGERPRINT_CONFIGS = ["fingerprint.config.js", "fingerprint.config.cjs", "fingerprint.config.mjs"];

/** The text inside the bracket that opens at `open` (`{`, `[` or `(`), strings skipped; null when it never closes. */
function bracketed(text: string, open: number): string | null {
  const pairs: Record<string, string> = { "{": "}", "[": "]", "(": ")" };
  const stack: string[] = [];
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
      continue;
    }
    if (pairs[c]) stack.push(pairs[c]!);
    else if (c === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return text.slice(open + 1, i);
    }
  }
  return null;
}

/** The comma-separated items at the top level of a bracket's text. */
function topLevelItems(inner: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < inner.length && inner[i] !== c; i++) if (inner[i] === "\\") i++;
      continue;
    }
    if ("{[(".includes(c)) depth++;
    else if ("}])".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      items.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  items.push(inner.slice(start));
  return items.map((s) => s.trim()).filter(Boolean);
}

/** The text with its JavaScript comments (`//` to the line's end, `/* … *\/`) blanked out; strings kept as they are. */
export function withoutComments(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === "`") {
      const start = i;
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (c === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = (end === -1 ? text.length : end) - 1;
      out += " ";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
      out += " ";
    } else out += c;
  }
  return out;
}

/** True when an options object (`{ … }`) sets `fingerprint: false` at its own top level. */
function fingerprintOff(options: string | undefined): boolean {
  if (!options?.startsWith("{")) return false;
  const inner = bracketed(options, 0);
  return inner !== null && topLevelItems(inner).some((item) => /^["']?fingerprint["']?\s*:\s*false$/.test(item));
}

/**
 * True when the Expo config uses the Genesis plugin with its default fingerprint policy: a
 * `"@marktiderman/genesis-cli"` (or `"@marktiderman/genesis-cli/expo"`) plugin entry (alone, or `[name, options]`), or a `withGenesis(config,
 * options)` call; never when that entry's or call's own options set `fingerprint: false` (another
 * `fingerprint` key, in `extra` say, doesn't count), and never for an import alone.
 */
export function genesisPluginSetsFingerprint(source: string): boolean {
  // Comments are trivia: `{ /* opt out */ fingerprint: false }` still opts out.
  const text = withoutComments(source);
  const uses: (string | undefined)[] = [];
  // The plugin by its package name or its `/expo` export (both are the same plugin).
  for (const m of text.matchAll(/\[\s*["']@marktiderman\/genesis-cli(?:\/expo)?["']\s*(,)?/g)) {
    const entry = bracketed(text, m.index!);
    uses.push(entry === null ? undefined : topLevelItems(entry)[1]);
  }
  // A plain entry in a plugins list: the name alone, not inside a [name, options] pair.
  for (const m of text.matchAll(/(?<!\[\s*)["']@marktiderman\/genesis-cli(?:\/expo)?["'](?=\s*[,\]])/g)) {
    const before = text.slice(0, m.index!);
    if (!/\[\s*$/.test(before)) uses.push(undefined);
  }
  for (const m of text.matchAll(/(?<![\w.$])withGenesis\s*\(/g)) {
    // A declaration (`function withGenesis(`) isn't a call.
    if (/\bfunction\s+$/.test(text.slice(0, m.index!))) continue;
    const args = bracketed(text, m.index! + m[0].length - 1);
    uses.push(args === null ? undefined : topLevelItems(args)[1]);
  }
  return uses.length > 0 && uses.some((options) => !fingerprintOff(options));
}

/**
 * `fingerprint-plugin-files`: the runtime version is the fingerprint (`runtimeVersion: { policy:
 * "fingerprint" }`, which the Genesis plugin sets, as a plugin entry or the `withGenesis()`
 * wrapper, unless given `fingerprint: false`) and the app loads genesis-native's config plugin,
 * but no fingerprint config hashes config plugins by their files. Hashed by package.json, each new
 * version of the plugin's package gives a new runtime version, so a Genesis upgrade makes a store
 * build instead of an update (`genesis add template expo` writes it). Every Expo config file is
 * read together: a dynamic `app.config.js` passes on what `app.json` sets.
 */
export function checkFingerprintConfig(ctx: DoctorContext): void {
  const configs = APP_CONFIGS.filter((f) => existsSync(path.join(ctx.root, f)));
  if (!configs.length) return;
  const text = withoutComments(configs.map((f) => readFileSync(path.join(ctx.root, f), "utf8")).join("\n"));
  // Only `runtimeVersion` sets the policy (a `policy` key elsewhere, in `extra` say, isn't one). An
  // explicit runtimeVersion (a string, or a policy other than fingerprint, at the root or for a
  // platform) wins over the plugin's default: withGenesis keeps it.
  const values = runtimeVersionValues(text);
  const explicit = values.some((v) => !isFingerprintPolicy(v));
  const genesisPlugin = !explicit && genesisPluginSetsFingerprint(text);
  const fingerprint = values.some(isFingerprintPolicy) || genesisPlugin;
  const nativePlugin = /["']@marktiderman\/genesis-native\/rich-push-plugin["']/.test(text);
  if (!fingerprint || !nativePlugin) return;
  const own = FINGERPRINT_CONFIGS.find((f) => existsSync(path.join(ctx.root, f)));
  if (own && /\bconfigPluginSourceType["']?\s*:\s*["']files["']/.test(readFileSync(path.join(ctx.root, own), "utf8"))) return;
  const config = configs.find((f) => /["']@marktiderman\/genesis-native\/rich-push-plugin["']/.test(readFileSync(path.join(ctx.root, f), "utf8"))) ?? configs[0]!;
  ctx.report({
    rule: "fingerprint-plugin-files",
    level: "warn",
    file: own ?? config,
    message: `${configs.join(" and ")} use${configs.length === 1 ? "s" : ""} the fingerprint runtime version and genesis-native's config plugin, but ${own ?? "no fingerprint.config.js"} ${own ? "doesn't hash" : "hashes"} config plugins by their files (configPluginSourceType: "files"): every new Genesis version would make a store build instead of an update. Run \`genesis add template expo\` (docs/NATIVE-RELEASE.md, "Fingerprints")`,
  });
}

/**
 * The keys of the objects and lists around `index`, outermost first (a bracket with no key before
 * it, a function call's or `export default {`, is left out). Strings skipped; comments already out.
 */
function enclosingKeys(text: string, index: number): string[] {
  const stack: (string | null)[] = [];
  for (let i = 0; i < index; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < index && text[i] !== c; i++) if (text[i] === "\\") i++;
      continue;
    }
    if ("{[(".includes(c)) stack.push(/(["']?)([\w$]+)\1\s*:\s*$/.exec(text.slice(Math.max(0, i - 80), i))?.[2] ?? null);
    else if ("}])".includes(c)) stack.pop();
  }
  return stack.filter((k): k is string => k !== null);
}

/**
 * The values of the Expo config's own `runtimeVersion` keys (comments already out): at its root
 * (under `expo` or not) or under `ios` or `android`, never one nested elsewhere (`extra`, a
 * plugin's options). `{ … }` whole, anything else up to the next `,`, `}` or line end.
 */
export function runtimeVersionValues(text: string): string[] {
  const values: string[] = [];
  for (const m of text.matchAll(/\bruntimeVersion["']?\s*:\s*/g)) {
    const keys = enclosingKeys(text, m.index!);
    if (keys[0] === "expo") keys.shift();
    if (keys.length > 1 || (keys.length === 1 && keys[0] !== "ios" && keys[0] !== "android")) continue;
    const at = m.index! + m[0].length;
    if (text[at] === "{") {
      const inner = bracketed(text, at);
      values.push(inner === null ? text.slice(at) : `{${inner}}`);
    } else values.push(/^[^,}\n]*/.exec(text.slice(at))![0].trim());
  }
  return values.filter(Boolean);
}

/** True for a runtimeVersion value `{ policy: "fingerprint" }` (its own top-level `policy`). */
function isFingerprintPolicy(value: string): boolean {
  if (!value.startsWith("{")) return false;
  const inner = bracketed(value, 0);
  return inner !== null && topLevelItems(inner).some((item) => /^["']?policy["']?\s*:\s*["']fingerprint["']$/.test(item));
}

/**
 * `release-lane-twice`: the app's release lane and another workflow that also releases on a push
 * to main. The lane is native-release.yml when the app has it (GitHub's trigger), else a
 * push-triggered deploy-production.yml (EAS's, release.trigger "eas"). A rival is an EAS workflow
 * with a push trigger and an update or build job, or a GitHub workflow running `eas update`, `eas
 * build` or `eas workflow:run` on push. Each release would go out twice.
 */
export function checkReleaseLaneTwice(ctx: DoctorContext): void {
  let appFolder: string | null = null;
  try {
    appFolder = appFolderOf(ctx.root);
  } catch {
    return; // An invalid genesis.config.json is the config's own error.
  }
  const repo = appFolder ? repositoryRoot(ctx.root, appFolder) : ctx.root;
  // GitHub's lane only when its workflow is live: a dispatch-only native-release.yml kept beside
  // EAS's trigger releases nothing.
  const nativeFile = path.join(repo, ".github", "workflows", "native-release.yml");
  const nativeText = existsSync(nativeFile) ? readFileSync(nativeFile, "utf8") : null;
  const github = nativeText !== null && hasPushTrigger(nativeText) && stepRuns(nativeText).some((run) => RELEASE_COMMAND.test(run));
  const deploy = path.join(ctx.root, LANE_DISPATCH_TARGET);
  const easLane = !github && existsSync(deploy) && (() => {
    const text = readFileSync(deploy, "utf8");
    return hasPushTrigger(text) && hasReleaseJob(text);
  })();
  if (!github && !easLane) return;
  const lane = github ? NATIVE_RELEASE_PATH : LANE_DISPATCH_TARGET;
  for (const rival of competingReleaseWorkflows(ctx.root, appFolder)) {
    if (!github && rival === LANE_DISPATCH_TARGET) continue;
    ctx.report({
      rule: "release-lane-twice",
      // An error: both lanes are live, so every release is published twice (or races itself).
      level: "error",
      file: rival.startsWith(".github/") && appFolder ? path.relative(ctx.root, path.join(repo, rival)).split(path.sep).join("/") : rival,
      subject: rival,
      // deploy-production.yml is the file native-release.yml dispatches to: merged, never removed.
      message:
        github && rival === LANE_DISPATCH_TARGET
          ? `${rival} releases on every push beside .github/workflows/native-release.yml, so each release would go out twice. With release.trigger "eas" (the default) EAS starts each release and native-release.yml goes: run genesis add template release --trigger eas, which retires it. To keep releasing from GitHub, set release.trigger to "github" and merge deploy-production.yml's .genesis-next (its dispatch-only version) (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger")`
          : `${rival} also releases (EAS updates or builds) beside ${lane}, so each release would go out twice. Remove it (docs/NATIVE-RELEASE.md, "Adopting the lane"). If it only ships a staging update or a preview build, not production, keep it and except it with a doctor.allow entry for release-lane-twice (match: the file) and its reason`,
    });
  }
}

/**
 * `release-lane-live`: the release lane can't start, or doesn't match genesis.config.json. An app
 * with deploy-production.yml must have exactly one live trigger for it: its own push trigger
 * (release.trigger "eas"), or native-release.yml on GitHub with a push trigger that starts it
 * (release.trigger "github"). Dispatch-only with no live dispatcher means a merge to main starts
 * nothing (an error). Another GitHub workflow of the repository's own that releases on a push to
 * main counts as GitHub's trigger. Files on the other trigger than the config names are drift (a warning):
 * the next genesis add template release or genesis upgrade rewrites them.
 *
 * `release-trigger-github` (a warning): releases start on GitHub Actions (release.trigger
 * "github"), so a blocked Actions account stops them silently; it names the move to EAS's trigger.
 */
export function checkReleaseLaneLive(ctx: DoctorContext): void {
  const deployFile = path.join(ctx.root, LANE_DISPATCH_TARGET);
  if (!existsSync(deployFile)) return;
  let release;
  try {
    release = releaseContext(ctx.root);
  } catch {
    return; // An invalid genesis.config.json is the config's own error.
  }
  const deploy = readFileSync(deployFile, "utf8");
  if (!hasReleaseJob(deploy)) return; // Not a release workflow.
  const repo = release.appFolder ? repositoryRoot(ctx.root, release.appFolder) : ctx.root;
  const nativeFile = path.join(repo, NATIVE_RELEASE_PATH);
  const native = existsSync(nativeFile) ? readFileSync(nativeFile, "utf8") : null;
  const easLive = hasPushTrigger(deploy);
  const nativeLive = native !== null && hasPushTrigger(native) && stepRuns(native).some((run) => RELEASE_COMMAND.test(run));
  // The repository's own starter counts too: any GitHub workflow that releases on a push to main
  // (a consumer app's mobile-ota.yml dispatching deploy-production.yml, say) means a merge ships.
  // Only one that starts this lane (workflow:run of deploy-production.yml) or publishes itself
  // (eas update / build): one that runs another EAS workflow (a preview) ships nothing to production.
  const lane = path.basename(LANE_DISPATCH_TARGET);
  const ownStarter = nativeLive
    ? undefined
    : githubReleaseWorkflows(ctx.root, release.appFolder).find((rel) =>
        stepRuns(readFileSync(path.join(repo, rel), "utf8"))
          // Each command of a step on its own: `eas update … && eas workflow:run preview.yml` still publishes.
          // Joining `\`-newline continuations first, so one command written over two lines stays one.
          .flatMap((run) => run.replace(/\\\r?\n/g, " ").split(/\n|&&|\|\||;/))
          .some((cmd) => RELEASE_COMMAND.test(cmd) && (!/workflow:run/.test(cmd) || cmd.includes(lane))),
      );
  const githubLive = nativeLive || ownStarter !== undefined;
  const starterFile = ownStarter ? path.join(repo, ownStarter) : nativeFile;
  const shownNative = release.appFolder ? path.relative(ctx.root, starterFile).split(path.sep).join("/") : (ownStarter ?? NATIVE_RELEASE_PATH);
  if (!easLive && !githubLive) {
    ctx.report({
      rule: "release-lane-live",
      level: "error",
      file: LANE_DISPATCH_TARGET,
      subject: LANE_DISPATCH_TARGET,
      message: `nothing starts a release: ${LANE_DISPATCH_TARGET} runs only when started, and ${native === null ? `there is no ${shownNative}` : `${shownNative} has no push trigger to start it`}, so a merge to main ships nothing. Run genesis add template release --trigger eas, which gives deploy-production.yml EAS's own push trigger, or --trigger github, which writes the GitHub workflow that starts it (docs/NATIVE-RELEASE.md, "The release path")`,
    });
    return;
  }
  const trigger = release.release.trigger;
  if (trigger === "eas" && !easLive) {
    ctx.report({
      rule: "release-lane-live",
      level: "warn",
      file: shownNative,
      subject: "release.trigger",
      message: ownStarter
        ? `genesis.config.json release.trigger is "eas", but releases still start from GitHub Actions (${shownNative}, the repository's own workflow), so a merge ships only while GitHub Actions runs. Run genesis add template release --trigger eas, which gives deploy-production.yml its push trigger, and remove ${shownNative} in the same change (it isn't Genesis's, so nothing removes it, and kept beside EAS's trigger every release would go out twice); or set release.trigger to "github" to keep it (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger")`
        : `genesis.config.json release.trigger is "eas", but releases still start from GitHub Actions (${shownNative}), so a merge ships only while GitHub Actions runs. Run genesis add template release --trigger eas, which gives deploy-production.yml its push trigger and retires ${shownNative} once the EAS project's GitHub link is confirmed; or genesis add template release --trigger github to keep GitHub's (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger")`,
    });
  } else if (trigger === "github" && githubLive && !easLive) {
    ctx.report({
      rule: "release-trigger-github",
      level: "warn",
      file: shownNative,
      subject: "release.trigger",
      message: `releases start on GitHub Actions (${shownNative}), so when GitHub Actions can't run (billing, an outage) a merge to main ships nothing and nothing says so. Genesis's default is EAS Workflows' own trigger (ADR 0026): link the repository to the EAS project on expo.dev, then run genesis add template release --trigger eas (docs/NATIVE-RELEASE.md, "Moving to EAS's trigger"). To keep GitHub's on purpose, set "release-trigger-github": "off" under doctor.rules`,
    });
  } else if (trigger === "github" && !githubLive) {
    ctx.report({
      rule: "release-lane-live",
      level: "warn",
      file: LANE_DISPATCH_TARGET,
      subject: "release.trigger",
      message: `genesis.config.json release.trigger is "github", but ${LANE_DISPATCH_TARGET} starts each release on EAS itself. Run genesis add template release to write the GitHub lane, or set release.trigger to "eas" (or remove it)`,
    });
  }
}

/**
 * `eas-workflow-size` (an error): a `.eas/workflows/*.yml` over 16 KiB, which EAS Workflows refuses
 * (docs.expo.dev/eas/workflows/syntax, "Workflow files"), so it never runs.
 */
export function checkEasWorkflowSize(ctx: DoctorContext): void {
  const dir = path.join(ctx.root, ".eas", "workflows");
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    if (!/\.ya?ml$/.test(name)) continue;
    const bytes = statSync(path.join(dir, name)).size;
    if (bytes <= EAS_WORKFLOW_MAX_BYTES) continue;
    ctx.report({ rule: "eas-workflow-size", level: "error", file: `.eas/workflows/${name}`, subject: name, message: `is ${bytes} bytes, over EAS's 16 KiB limit for a workflow file, so EAS refuses it and it never runs. A Genesis template: run genesis upgrade (or genesis add template release) for the current, smaller one; your own: move its scripts into a file it runs` });
  }
}

/**
 * `preview-environment` (a warning): a job in `.eas/workflows/pr-preview.yml` reads the release's
 * EAS environment. A preview runs the pull request's own code before review, so whatever that
 * environment holds (EXPO_TOKEN with the release's rights, Sentry's token, the release hook's
 * secrets) is the pull request's to read. Previews read an environment of their own
 * (release.previews.easEnvironment, default preview-release).
 */
export function checkPreviewEnvironment(ctx: DoctorContext): void {
  const file = ".eas/workflows/pr-preview.yml";
  const at = path.join(ctx.root, file);
  if (!existsSync(at)) return;
  let release;
  try {
    release = releaseContext(ctx.root).release;
  } catch {
    return; // An invalid genesis.config.json is the config's own error.
  }
  let jobs: Record<string, { environment?: unknown }> = {};
  try {
    jobs = ((parseYaml(readFileSync(at, "utf8")) as { jobs?: typeof jobs } | null)?.jobs ?? {}) as typeof jobs;
  } catch {
    return; // Not YAML EAS would run either.
  }
  const reading = Object.entries(jobs).filter(([, job]) => job && typeof job === "object" && job.environment === release.easEnvironment).map(([id]) => id);
  if (!reading.length) return;
  ctx.report({
    rule: "preview-environment",
    level: "warn",
    file,
    subject: release.easEnvironment,
    message: `${reading.join(", ")} read${reading.length === 1 ? "s" : ""} the release's EAS environment "${release.easEnvironment}". A preview runs the pull request's own code before review, so it could read the release's secrets (EXPO_TOKEN, SENTRY_AUTH_TOKEN, the release hook's). Run genesis add template previews (or release) to move them to "${release.previews.easEnvironment}", an environment with only the release's plain values and a preview EXPO_TOKEN (docs/NATIVE-RELEASE.md, "Previews")`,
  });
}

/**
 * `eas-placeholder`: a `REPLACE_WITH_…` placeholder left in eas.json or `.eas/workflows/*.yml`.
 * Left in, it fails quietly: a submit job that can't find the app, or pr-preview paths that match
 * nothing, so code changes never start a preview. YAML comment lines are skipped (a template's
 * commented-out trigger may name one). Each says what replaces it (eas-placeholders.ts, the same
 * list `genesis init --template native` prints).
 */
export function checkEasPlaceholders(ctx: DoctorContext): void {
  const files: string[] = [];
  if (existsSync(path.join(ctx.root, "eas.json"))) files.push("eas.json");
  const workflows = path.join(ctx.root, ".eas", "workflows");
  if (existsSync(workflows)) {
    for (const name of readdirSync(workflows).sort()) if (/\.ya?ml$/.test(name)) files.push(`.eas/workflows/${name}`);
  }
  for (const file of files) {
    for (const hit of findPlaceholders(file, readFileSync(path.join(ctx.root, file), "utf8"))) {
      const key = placeholderKey(hit.text, hit.placeholder);
      const what = EAS_PLACEHOLDERS[hit.placeholder];
      ctx.report({
        rule: "eas-placeholder",
        level: "warn",
        file,
        line: hit.line,
        subject: hit.placeholder,
        message:
          hit.placeholder === "REPLACE_WITH_APP_FOLDER"
            ? `still names REPLACE_WITH_APP_FOLDER, so only config changes start a preview; replace it with ${what}`
            : `${key ? `${key} is` : "still has"} the template placeholder ${hit.placeholder}; replace it with ${what ?? "its value (see docs/NATIVE-RELEASE.md in the Genesis repository)"} before the job that reads it runs`,
      });
    }
  }
}

const RN = String.raw`["']react-native["']`;

/** `native-raw-primitive`: a React Native primitive Genesis wraps, taken from react-native at runtime. */
function checkRawPrimitives(ctx: DoctorContext, pkg: PackageExports): void {
  // The app's overlay of the native component package is the wrapper: it takes the primitives from react-native.
  const overlays = markedOverlays(ctx);
  const wrapped = Object.keys(NATIVE_WRAPPED_PRIMITIVES);
  const named = [
    // import { Modal } / import RN, { Modal }; `import type { … }` doesn't match.
    new RegExp(String.raw`\bimport\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*${RN}`, "g"),
    new RegExp(String.raw`\bexport\s+\{([^}]*)\}\s*from\s*${RN}`, "g"),
    new RegExp(String.raw`\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*${RN}\s*\)`, "g"),
  ];
  const namespaces = [
    new RegExp(String.raw`\bimport\s+\*\s+as\s+([\w$]+)\s+from\s*${RN}`, "g"),
    new RegExp(String.raw`\b(?:const|let|var)\s+([\w$]+)\s*=\s*require\(\s*${RN}\s*\)`, "g"),
  ];
  const member = new RegExp(String.raw`\brequire\(\s*${RN}\s*\)\.(${wrapped.join("|")})\b`, "g");
  for (const file of ctx.files) {
    if (!SCRIPT_EXTS.has(file.ext) || insideOverlayOf(overlays, file, NATIVE_UI_PACKAGE)) continue;
    const code = file.code;
    const report = (name: string, at: number) => {
      const use = NATIVE_WRAPPED_PRIMITIVES[name].filter((c) => pkg.values.has(c));
      ctx.report({
        rule: "native-raw-primitive",
        file: file.path,
        line: lineAt(code, at),
        subject: name,
        message: `uses ${name} from react-native, which Genesis wraps; use ${use.length ? use.join(" or ") : "the Genesis wrapper"} from ${NATIVE_UI_PACKAGE}`,
      });
    };
    for (const re of named) {
      for (const m of code.matchAll(re)) {
        for (const name of wrappedPrimitivesIn(m[1].replace(/:/g, " as "))) report(name, m.index! + m[0].indexOf(name));
      }
    }
    for (const re of namespaces) {
      for (const m of code.matchAll(re)) {
        for (const use of code.matchAll(new RegExp(String.raw`\b${m[1].replace(/\$/g, "\\$")}\.(${wrapped.join("|")})\b`, "g"))) report(use[1], use.index!);
      }
    }
    for (const m of code.matchAll(member)) report(m[1], m.index!);
  }
}

/** A JSX element matching `re` that Genesis doesn't export and that isn't a section header: the app's own header or bar. */
function customElement(code: string, re: RegExp, pkg: PackageExports): { name: string; index: number } | null {
  for (const m of code.matchAll(re)) {
    const name = m[1];
    if (!pkg.values.has(name.split(".")[0]) && !PART_HEADER.test(name)) return { name, index: m.index! };
  }
  return null;
}

/** The screen's own header: a `<…Header>` of the app's own, or `style={styles.header}`. */
function ownHeader(code: string, pkg: PackageExports): { name: string; index: number } | null {
  const el = customElement(code, /<([A-Z][\w$]*Header)\b/g, pkg);
  if (el) return el;
  const style = /\bstyle=\{\s*styles\.header\s*\}/.exec(code);
  return style ? { name: "styles.header", index: style.index } : null;
}

/** `native-custom-header`: the navigator header turned off and a hand-drawn one rendered, or a hand-built tab bar. */
function checkCustomHeaders(ctx: DoctorContext, pkg: PackageExports): void {
  const layouts = nativeLayouts(pkg);
  if (layouts.length === 0) return;
  const headerWay = pkg.values.has("ScreenContainer")
    ? `ScreenContainer's header props${pkg.values.has("composeHeaderOptions") ? " (composeHeaderOptions)" : ""}`
    : `a Genesis layout's header (${layouts.join(", ")})`;
  const rootDir = routerRoot(ctx);
  const reported = new Set<string>();
  /** Folders whose _layout hides the header for the screens beside it. */
  const hidingLayouts = new Map<string, string>();
  for (const file of ctx.files) {
    if (!JSX_EXTS.has(file.ext)) continue;
    const code = file.code;
    const hidden = HIDES_HEADER.exec(code);
    if (hidden && /(?:^|\/)_layout\.[jt]sx$/.test(file.path)) hidingLayouts.set(path.posix.dirname(file.path), file.path);
    const own = hidden ? ownHeader(code, pkg) : null;
    if (hidden && own) {
      reported.add(file.path);
      ctx.report({
        rule: "native-custom-header",
        level: "warn",
        file: file.path,
        line: lineAt(code, hidden.index),
        subject: own.name,
        message: `hides the navigator header and draws its own (${own.name}); use ${headerWay} so the title, back button and large-title behavior stay native`,
      });
    }
    const tabBarProp = /<Tabs\b/.test(code) ? /\btabBar\s*=\s*\{/.exec(code) : null;
    const tabBar = tabBarProp ? { name: "tabBar prop", index: tabBarProp.index } : customElement(code, /<([A-Z][\w$]*TabBar)\b/g, pkg);
    if (tabBar) {
      ctx.report({
        rule: "native-custom-header",
        level: "warn",
        file: file.path,
        line: lineAt(code, tabBar.index),
        subject: tabBar.name,
        message: `builds a tab bar by hand (${tabBar.name}); use the router's native <Tabs> bar, themed through Genesis screenOptions`,
      });
    }
  }
  // A layout that hides the header for its stack, and a screen in it that draws one.
  for (const file of ctx.files) {
    if (!JSX_EXTS.has(file.ext) || reported.has(file.path) || !file.path.startsWith(`${rootDir}/`) || NON_SCREEN_ROUTE.test(file.path)) continue;
    const layout = hidingLayouts.get(path.posix.dirname(file.path));
    const own = layout ? ownHeader(file.code, pkg) : null;
    if (!layout || !own) continue;
    ctx.report({
      rule: "native-custom-header",
      level: "warn",
      file: file.path,
      line: lineAt(file.code, own.index),
      subject: own.name,
      message: `draws its own header (${own.name}) while ${layout} hides the navigator's; use ${headerWay} so the title, back button and large-title behavior stay native`,
    });
  }
}

/** Tags a route that is only a loading state may render next to it: its header options and fragments. */
const LOADING_ROUTE_COMPANIONS = new Set(["NativeLoadingState", "Stack.Screen", "Fragment", "React.Fragment"]);

/** A route whose only screen is a full-screen NativeLoadingState (a redirect or loading bridge). */
export function isLoadingOnlyRoute(code: string): boolean {
  const loading = [...code.matchAll(/<NativeLoadingState\b([^>]*)>/g)];
  if (loading.length === 0 || loading.some((m) => /\bfullScreen\s*=\s*\{\s*false\s*\}/.test(m[1] ?? ""))) return false;
  const tags = [...code.matchAll(/<([A-Z][\w.]*)/g)].map((m) => m[1] ?? "");
  return tags.every((t) => LOADING_ROUTE_COMPANIONS.has(t));
}

/** The Expo Router root: `native.routerRoot`, else `src/app`, else `app`. */
export function routerRoot(ctx: Pick<DoctorContext, "root" | "config">): string {
  if (ctx.config.native?.routerRoot) return ctx.config.native.routerRoot.replace(/\/+$/, "");
  return existsSync(path.join(ctx.root, "src", "app")) ? "src/app" : "app";
}

/** `native-screen-layout`: a route screen that doesn't render a Genesis screen layout (directly or through one local import). */
function checkScreenLayouts(ctx: DoctorContext, pkg: PackageExports): void {
  const layouts = nativeLayouts(pkg);
  if (layouts.length === 0) return;
  const rootDir = routerRoot(ctx);
  if (!existsSync(path.join(ctx.root, rootDir))) {
    ctx.report({ rule: "native-screen-layout", level: "warn", file: rootDir, message: `no Expo Router root at ${rootDir}; set doctor.native.routerRoot` });
    return;
  }
  const routes = ctx.files.filter((f) => f.path.startsWith(`${rootDir}/`));
  if (routes.length === 0) {
    ctx.report({
      rule: "native-screen-layout",
      level: "warn",
      file: rootDir,
      message: `no scanned file is under the router root ${rootDir}, so no screen was checked; add it to doctor.src`,
    });
    return;
  }
  // A redirect is a screen too, here or through an import.
  const renders = new RegExp(`<(?:${[...layouts, "Redirect"].join("|")})\\b`);
  // So is a route that is only a whole-screen loading state (it brings its own safe area): counted
  // in the route itself, never through an import, and not when it's a block (fullScreen={false}).
  const loadingOnly = pkg.values.has("NativeLoadingState") ? isLoadingOnlyRoute : () => false;
  const byPath = new Map(ctx.files.map((f) => [f.absolutePath, f]));
  for (const file of routes) {
    if (!JSX_EXTS.has(file.ext) || NON_SCREEN_ROUTE.test(file.path)) continue;
    // A route that only re-exports a screen, or renders no JSX, is judged where the screen lives.
    if (!/\bexport\s+default\b/.test(file.code) || !/<[A-Za-z]/.test(file.code)) continue;
    if (renders.test(file.code) || loadingOnly(file.code)) continue;
    const viaImport = localImports(ctx.root, file).some((abs) => {
      const target = byPath.get(abs) ?? readSource(abs);
      return target !== null && renders.test(target.code);
    });
    if (viaImport) continue;
    ctx.report({
      rule: "native-screen-layout",
      level: "warn",
      file: file.path,
      message: `doesn't render a Genesis screen layout (${layouts.join(", ")}); wrap the screen in one so the header, safe area and scrolling match every other screen`,
    });
  }
}

// ---- store-readiness ----

/**
 * Modules that need an iOS usage string: the Info.plist key, and the config-plugin
 * option that sets it (`false` opts out). `maybe`: the module works without that
 * permission (playback only, picking from the library), so the string may not be needed.
 */
const PERMISSIONS: ReadonlyArray<{ module: string; key: string; option: string; maybe?: string }> = [
  { module: "expo-camera", key: "NSCameraUsageDescription", option: "cameraPermission" },
  { module: "expo-image-picker", key: "NSPhotoLibraryUsageDescription", option: "photosPermission" },
  { module: "expo-image-picker", key: "NSCameraUsageDescription", option: "cameraPermission", maybe: "takes photos with the camera" },
  { module: "expo-media-library", key: "NSPhotoLibraryUsageDescription", option: "photosPermission" },
  { module: "expo-location", key: "NSLocationWhenInUseUsageDescription", option: "locationWhenInUsePermission" },
  { module: "expo-av", key: "NSMicrophoneUsageDescription", option: "microphonePermission", maybe: "records audio" },
  { module: "expo-audio", key: "NSMicrophoneUsageDescription", option: "microphonePermission", maybe: "records audio" },
  { module: "expo-contacts", key: "NSContactsUsageDescription", option: "contactsPermission" },
  { module: "expo-local-authentication", key: "NSFaceIDUsageDescription", option: "faceIDPermission" },
];
/** Packages that are a third-party sign-in (App Store guideline 4.8). */
const SOCIAL_SIGN_IN = ["@react-native-google-signin/google-signin", "react-native-fbsdk-next"];
/** Used for sign-in and for other OAuth flows alike: mentioned, never enough on its own. */
const WEAK_SOCIAL_SIGN_IN = ["expo-auth-session"];
const APPLE_SIGN_IN = ["expo-apple-authentication", "@invertase/react-native-apple-authentication"];
const EXPO_CONFIGS = ["app.json", "app.config.json", "app.config.ts", "app.config.js", "app.config.mjs", "app.config.cjs"];
const SUPABASE_SIGN_IN = /\bsignInWith(?:OAuth|IdToken)\s*\(\s*\{\s*provider\s*:\s*["']([\w-]+)["']/g;
/** This package's Expo config plugin, as `plugins` lists it. */
const GENESIS_PLUGIN = "@marktiderman/genesis-cli";
const GENESIS_PLUGIN_TEXT = /["']@marktiderman\/genesis-cli(?:\/expo)?["']|\bwithGenesis\s*\(/;
/** `from "…genesis-cli…"`, `require("…")` and `import("…")` of the package: naming it there isn't listing the plugin. */
const GENESIS_PLUGIN_IMPORT = /\bfrom\s*["']@marktiderman\/genesis-cli[^"']*["']|\b(?:require|import)\s*\(\s*["']@marktiderman\/genesis-cli[^"']*["']\s*\)/g;

/** The app's Expo config as data (JSON files) plus text (dynamic configs, scanned best-effort). */
interface ExpoConfig {
  file: string;
  json: Record<string, unknown> | null;
  text: string;
}

function readExpoConfigs(root: string): ExpoConfig[] {
  const out: ExpoConfig[] = [];
  for (const name of EXPO_CONFIGS) {
    const abs = path.join(root, name);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, "utf8");
    let json: Record<string, unknown> | null = null;
    if (name.endsWith(".json")) {
      try {
        const raw = JSON.parse(text) as Record<string, unknown>;
        json = (raw.expo as Record<string, unknown> | undefined) ?? raw;
      } catch (err) {
        throw new DoctorConfigError(`${name} is not valid JSON: ${(err as Error).message}`);
      }
    }
    out.push({ file: name, json, text });
  }
  return out;
}

function get(obj: unknown, keys: string[]): unknown {
  let cur = obj;
  for (const k of keys) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** A config plugin's entry in `plugins`: its options (`{}` when listed without any), or null when it isn't listed. */
function pluginOptions(json: Record<string, unknown> | null, module: string): Record<string, unknown> | null {
  const plugins = json?.plugins;
  if (!Array.isArray(plugins)) return null;
  for (const p of plugins) {
    if (p === module) return {};
    if (Array.isArray(p) && p[0] === module) return p[1] && typeof p[1] === "object" ? (p[1] as Record<string, unknown>) : {};
  }
  return null;
}

function dependencies(root: string): Set<string> {
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return new Set();
  const pkg = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string> | undefined>;
  return new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
}

/** `dependencies` only, as the config plugin reads them (dev tools ship nothing). */
function runtimeDependencies(root: string): Record<string, unknown> {
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return {};
  return (JSON.parse(readFileSync(file, "utf8")) as { dependencies?: Record<string, unknown> }).dependencies ?? {};
}

/** `store-readiness`: static App Store checks against app.json / app.config.*. */
export function checkStoreReadiness(ctx: DoctorContext): void {
  const configs = readExpoConfigs(ctx.root);
  if (configs.length === 0) {
    ctx.report({ rule: "store-readiness", level: "warn", file: "app.json", message: "no app.json or app.config.* found; the store checks read the Expo config" });
    return;
  }
  const file = configs[0].file;
  const deps = dependencies(ctx.root);
  /** A setting is present in any config: the JSON path is set, or a dynamic config's text names it. */
  const has = (keys: string[], word: string) =>
    configs.some((c) => (c.json ? get(c.json, keys) !== undefined : new RegExp(`\\b${word}\\b`).test(c.text)));
  /**
   * This package's own config plugin (`withGenesis()`) is listed and its `option` isn't `false`, so
   * it sets that step when the config is evaluated. A dynamic config is read as text: the plugin's
   * name or `withGenesis(`, and no `option: false`.
   */
  const genesisPluginDoes = (option: string) =>
    configs.some((c) => {
      if (c.json) {
        const options = pluginOptions(c.json, GENESIS_PLUGIN) ?? pluginOptions(c.json, `${GENESIS_PLUGIN}/expo`);
        return options !== null && options[option] !== false;
      }
      // An import of the package (`import { withGenesis } from "@marktiderman/genesis-cli/expo"`)
      // doesn't list the plugin; calling `withGenesis(` or naming it in `plugins` does.
      const listed = c.text.replace(GENESIS_PLUGIN_IMPORT, "");
      return GENESIS_PLUGIN_TEXT.test(listed) && !new RegExp(`\\b${option}\\s*:\\s*false\\b`).test(c.text);
    });

  const exportCompliance =
    has(["ios", "config", "usesNonExemptEncryption"], "usesNonExemptEncryption") ||
    has(["ios", "infoPlist", "ITSAppUsesNonExemptEncryption"], "ITSAppUsesNonExemptEncryption") ||
    genesisPluginDoes("exportCompliance");
  if (!exportCompliance) {
    ctx.report({
      rule: "store-readiness",
      level: "warn",
      file,
      subject: "usesNonExemptEncryption",
      message: "sets neither ios.config.usesNonExemptEncryption nor ios.infoPlist.ITSAppUsesNonExemptEncryption; set it (false for HTTPS-only apps) so App Store Connect doesn't hold every build for the export-compliance question",
    });
  }

  // Sign in with Apple, or an equivalent privacy-focused login, beside third-party sign-in (guideline 4.8).
  const social = SOCIAL_SIGN_IN.filter((d) => deps.has(d));
  let apple = APPLE_SIGN_IN.some((d) => deps.has(d));
  for (const f of ctx.files) {
    for (const m of f.code.matchAll(SUPABASE_SIGN_IN)) {
      if (m[1] === "apple") apple = true;
      else if (!social.includes(`Supabase ${m[1]} sign-in`)) social.push(`Supabase ${m[1]} sign-in`);
    }
  }
  if (social.length > 0 && !apple) {
    const weak = WEAK_SOCIAL_SIGN_IN.filter((d) => deps.has(d));
    ctx.report({
      rule: "store-readiness",
      level: "warn",
      file: "package.json",
      subject: "sign-in-with-apple",
      message:
        `offers third-party sign-in (${[...social, ...weak].join(", ")}) and no Sign in with Apple. App Store guideline 4.8 asks for an equivalent login ` +
        "that limits data collection to name and email, lets people keep their email private and doesn't track them; Sign in with Apple " +
        "(expo-apple-authentication, or Supabase's apple provider) is the usual one. If another option qualifies, allow this with the reason.",
    });
  }

  const generic = new Map<string, string[]>();
  for (const p of PERMISSIONS) {
    if (!deps.has(p.module)) continue;
    const set = configs.some((c) => {
      if (!c.json) return new RegExp(`\\b(?:${p.key}|${p.option})\\b`).test(c.text);
      const plist = get(c.json, ["ios", "infoPlist", p.key]);
      const option = pluginOptions(c.json, p.module)?.[p.option];
      // A sentence, or `false`: Expo's documented opt-out for a permission the app doesn't use.
      return (typeof plist === "string" && plist.trim() !== "") || (typeof option === "string" && option.trim() !== "") || option === false;
    });
    if (!set) generic.set(p.key, [...(generic.get(p.key) ?? []), `${p.module}${p.maybe ? `, if the app ${p.maybe}` : ""}`]);
  }
  for (const [key, modules] of generic) {
    const opt = PERMISSIONS.find((p) => p.key === key)!.option;
    ctx.report({
      rule: "store-readiness",
      level: "warn",
      file,
      subject: key,
      message: `leaves ${key} to Expo's generic default string (${modules.join("; ")}), and App Review rejects generic purpose strings; set the plugin's ${opt} (or ios.infoPlist.${key}) to a sentence saying why the app needs it, or ${opt}: false if it doesn't`,
    });
  }

  // The plugin writes a manifest only for packages it knows need one (`privacyApisFor`).
  const pluginManifest = genesisPluginDoes("privacyManifest") && privacyApisFor(runtimeDependencies(ctx.root)).length > 0;
  if (!has(["ios", "privacyManifests"], "privacyManifests") && !pluginManifest) {
    ctx.report({
      rule: "store-readiness",
      level: "warn",
      file,
      subject: "privacyManifests",
      message: "has no ios.privacyManifests; declare the required-reason APIs the app uses (NSPrivacyAccessedAPITypes) so uploads aren't rejected for a missing privacy manifest",
    });
  }
}
