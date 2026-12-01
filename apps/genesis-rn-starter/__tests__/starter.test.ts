// @feat:native-starter @feat:app-updates @feat:push @feat:observability @feat:devtools-overlay @feat:support-feedback @feat:chat
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import starter from "../starter.config";
import { defineStarter, easConfig, nativePlatforms, privacyBlocks, sentryProject, type StarterConfig } from "../src/lib/define-starter";
import { copy, format } from "../src/copy";
import { linkHosts } from "../src/lib/link-hosts";
import { findInlineCopy } from "./inline-copy";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
// Wherever the package manager put it (hoisted to the workspace root here).
const supabasePackage = dirname(createRequire(join(root, "package.json")).resolve("@marktiderman/genesis-supabase/package.json"));
const notificationsPackage = dirname(createRequire(join(root, "package.json")).resolve("@marktiderman/genesis-notifications/package.json"));
const shippedSql = (path: string) => readFileSync(join(supabasePackage, "migrations", path), "utf8");
const chatPackage = dirname(createRequire(join(root, "package.json")).resolve("@marktiderman/genesis-chat/package.json"));
const chatSql = (path: string) => readFileSync(join(chatPackage, "migrations", path), "utf8");
// A switch that carries a block (genesis.config.json `starter.blocks`): an app made with
// `genesis init --without <switch>` has none of that block's migrations, tests or functions, so
// the checks of those files run only while it's on.
const { updates, push, notifications, support, chat } = starter.features;
// An app made with `genesis init --beside <web-app>` has no supabase/ folder: its database files
// are the web app's, so the checks of them run only where the folder is.
const database = existsSync(join(root, "supabase"));

function filesUnder(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    return statSync(join(root, path)).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("root layout", () => {
  it("stays within 30 lines: GenesisNativeApp owns everything above the screens", () => {
    const lines = read("src/app/_layout.tsx").trimEnd().split("\n");
    expect(lines.length).toBeLessThanOrEqual(30);
    expect(lines.join("\n")).toContain("<GenesisNativeApp");
  });
});

describe.runIf(database)("migrations", () => {
  it("each has its own version, so a new app's database applies every one", () => {
    const versions = filesUnder("supabase/migrations").map((f) => f.split("/").pop()!.split("_")[0]!);
    expect(new Set(versions).size).toBe(versions.length);
  });
});

describe("starter.config.ts", () => {
  it("refuses a config with no way to sign in", () => {
    const none: StarterConfig = { ...starter, features: { ...starter.features, emailSignIn: false, appleSignIn: false } };
    expect(() => defineStarter(none)).toThrow(/nobody can sign in/);
  });

  it("builds for iOS only when email sign-in is off (Apple's button shows only on iOS)", () => {
    expect(nativePlatforms({ emailSignIn: true })).toEqual(["ios", "android"]);
    expect(nativePlatforms({ emailSignIn: false })).toEqual(["ios"]);
    expect(nativePlatforms({ emailSignIn: false, googleSignIn: true })).toEqual(["ios", "android"]);
  });

  it("ships Google sign-in off, and refuses it without Apple (Guideline 4.8)", () => {
    expect(starter.features.googleSignIn).toBe(false);
    const googleOnly: StarterConfig = { ...starter, features: { ...starter.features, appleSignIn: false, googleSignIn: true } };
    expect(() => defineStarter(googleOnly)).toThrow(/Guideline 4.8/);
    expect(() => defineStarter({ ...starter, features: { ...starter.features, googleSignIn: true } })).not.toThrow();
  });

  it("declares in the privacy manifest only the blocks that are on", () => {
    expect(privacyBlocks({ observability: true, push: true, support: true })).toEqual(["account", "observability", "push", "support"]);
    expect(privacyBlocks({ observability: false, push: false, support: false })).toEqual(["account"]);
  });

  it("leaves the Apple nonce to the package default (32 random bytes), not a UUID", () => {
    const auth = read("src/lib/auth.ts");
    expect(auth).not.toMatch(/randomUUID/);
    expect(auth).not.toMatch(/randomNonce/);
  });

  it("refuses a scheme written as a URL", () => {
    expect(() => defineStarter({ ...starter, app: { ...starter.app, scheme: "myapp://" } })).toThrow(/app\.scheme/);
  });

  it("refuses an EAS project id that isn't a UUID", () => {
    expect(() => defineStarter({ ...starter, app: { ...starter.app, easProjectId: "my-project" } })).toThrow(/easProjectId/);
    expect(() => defineStarter({ ...starter, app: { ...starter.app, easProjectId: "" } })).not.toThrow();
  });

  it("ships with no EAS project (a placeholder for `eas init`)", () => {
    expect(starter.app.easProjectId).toBe("");
  });
});

describe("deep links", () => {
  it("opens the hosts in genesis.config.json's links block", () => {
    expect(linkHosts({ links: { hosts: ["example.com", "app.example.com"] } })).toEqual(["example.com", "app.example.com"]);
    expect(read("src/lib/links.ts")).toContain("hosts: linkHosts(genesisConfig)");
  });

  it("has no app links, and doesn't throw, when no domain is configured", () => {
    expect(linkHosts({})).toEqual([]);
    expect(linkHosts({ links: null })).toEqual([]);
    expect(linkHosts({ links: {} })).toEqual([]);
  });

  it("accepts a genesis.config.json with other keys and no links block (it typechecks)", () => {
    // What a JSON import infers once `links` is removed: no key in common with `links`.
    const noLinks = { doctor: { packs: ["native"] }, starter: { blocks: { push: ["push"] } } };
    expect(linkHosts(noLinks)).toEqual([]);
  });
});

describe("EAS config", () => {
  it("turns expo-updates off in builds until there is an EAS project", () => {
    expect(easConfig({ easProjectId: "" })).toEqual({ updates: { enabled: false } });
  });

  it("points updates at the project and links it", () => {
    const id = "0b5a2c7e-1d3f-4a6b-9c8d-7e6f5a4b3c2d";
    expect(easConfig({ easProjectId: id })).toEqual({
      updates: { enabled: true, url: `https://u.expo.dev/${id}` },
      extra: { eas: { projectId: id } },
    });
  });
});

describe("fingerprint", () => {
  // app.config.ts imports starter.config.ts and define-starter.ts, so the fingerprint would hash
  // them as files and a JavaScript-only switch (updates, queryPersistence…) would change the
  // runtime version: installed builds would stop getting updates. .fingerprintignore leaves them
  // out; what they mean for the native build is in the evaluated config, which is hashed.
  it("leaves the files app.config.ts imports out, and app.config.ts imports nothing else", () => {
    const ignored = read(".fingerprintignore").split("\n").filter((l) => l && !l.startsWith("#"));
    expect(ignored).toEqual(["starter.config.ts", "src/lib/define-starter.ts"]);
    const imports = [...read("app.config.ts").matchAll(/^import .*from "(.+)";$/gm)].map((m) => m[1]);
    // node:fs reads genesis.config.json (observability.sentry) rather than importing it.
    expect(imports).toEqual(["expo/config", "./starter.config", "./src/lib/define-starter", "node:fs"]);
  });

  // Hashed by package.json, a config plugin's package changes the runtime version on every
  // release (a version bump), so an app on npm Genesis would build on every Genesis upgrade.
  it("hashes config plugins by the files they load, plus the rich push Swift wherever it's installed", async () => {
    const config = (await import("../fingerprint.config.js")).default as {
      configPluginSourceType: string;
      extraSources: { type: string; filePath: string; overrideHashKey?: string }[];
    };
    expect(config.configPluginSourceType).toBe("files");
    // Each Swift file the plugin copies, at the path the config names (resolved from the
    // installed package), under a key without the install folder (which carries the version in
    // an isolated layout).
    const swift = config.extraSources.filter((s) => s.filePath.endsWith(".swift"));
    expect(swift.length).toBeGreaterThan(0);
    for (const s of swift) {
      expect(s.type).toBe("file");
      expect(existsSync(join(root, s.filePath)), s.filePath).toBe(true);
      expect(s.overrideHashKey).toMatch(/^genesis-native\/ios\/.+\.swift$/);
    }
  });

  it("app.config.ts reads no JavaScript-only switch", () => {
    expect(read("app.config.ts")).not.toMatch(/features\.(updates|queryPersistence|queryLifecycle|keyboardScroll|deepLinks|notifications|accountDeletion|wipeSessionOnReinstall|refreshWhileActive|observability|devtools)/);
  });
});

describe("devtools overlay", () => {
  // Metro folds `__DEV__` and `process.env.EXPO_PUBLIC_*` at build time and drops the dead branch
  // before it collects dependencies, so the overlay is in a bundle only behind this condition.
  it("is imported only from devtools-overlay.ts, which only devtools.ts requires, behind the build-time condition", () => {
    const importers = filesUnder("src").filter((f) => /\.tsx?$/.test(f) && /from "@marktiderman\/genesis-native\/devtools"/.test(read(f)));
    // devtools.ts imports a type only, which the compiler erases.
    expect(importers.sort()).toEqual([join("src", "lib", "devtools-overlay.ts"), join("src", "lib", "devtools.ts")]);
    expect(read("src/lib/devtools.ts")).toMatch(/^import type \{ DevtoolsBlock \} from "@marktiderman\/genesis-native\/devtools";$/m);
    const requirers = filesUnder("src").filter((f) => /devtools-overlay/.test(read(f)) && !f.endsWith("devtools-overlay.ts"));
    expect(requirers).toEqual([join("src", "lib", "devtools.ts")]);
    const gate = read("src/lib/devtools.ts");
    expect(gate).toContain(
      '__DEV__ || process.env.EXPO_PUBLIC_APP_VARIANT === "development" || process.env.EXPO_PUBLIC_APP_VARIANT === "preview"\n    ? starter.features.devtools',
    );
    expect(gate).not.toMatch(/^import .*devtools-overlay/m);
  });

  it("every EAS build profile sets EXPO_PUBLIC_APP_VARIANT to its APP_VARIANT", () => {
    const eas = JSON.parse(read("eas.json")) as { build: Record<string, { env?: Record<string, string> }> };
    for (const [name, profile] of Object.entries(eas.build)) {
      if (profile.env?.APP_VARIANT) expect(profile.env.EXPO_PUBLIC_APP_VARIANT, name).toBe(profile.env.APP_VARIANT);
    }
  });
});

describe("copy catalog", () => {
  it("has no empty strings", () => {
    const empty: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (typeof node === "string") {
        if (!node.trim()) empty.push(path);
      } else for (const [key, value] of Object.entries(node as object)) walk(value, path ? `${path}.${key}` : key);
    };
    walk(copy, "");
    expect(empty).toEqual([]);
  });

  it("fills placeholders and leaves unknown ones", () => {
    expect(format("Sent to {email} {other}", { email: "a@b.c" })).toBe("Sent to a@b.c {other}");
  });

  // Every user-facing string comes from src/copy.ts, so a translation covers the whole app.
  it("is the only source of user-facing text in src", () => {
    const files = filesUnder("src").filter((f) => /\.tsx?$/.test(f) && f !== join("src", "copy.ts"));
    const offenders = files.flatMap((file) => findInlineCopy(read(file), file));
    expect(offenders).toEqual([]);
  });

  it("the check finds inline copy and ignores code that only looks like it", () => {
    const flagged = findInlineCopy(
      [
        "const a = <Text>Signed in as {email}</Text>;",
        'const b = <Text>{"Hello"}</Text>;',
        "const c = <Text>{`Hi ${name}`}</Text>;",
        'const d = <Screen title="Hi" subtitle={"There"} />;',
        'Alert.alert("Oops", "It broke");',
        'const e = { text: "Cancel", label: `Ünïcode` };',
        'const f = <Text>3 items</Text>; const u = "https://x"; const g = <Text>Hi</Text>;',
      ].join("\n"),
      "probe.tsx",
    );
    expect(flagged.map((h) => h.slice(h.indexOf(": ") + 2))).toEqual([
      "Signed in as",
      '{"Hello"}',
      "{`Hi ${name}`}",
      'title="Hi"',
      'subtitle={"There"}',
      '"Oops"',
      '"It broke"',
      'text: "Cancel"',
      "label: `Ünïcode`",
      "3 items",
      "Hi",
    ]);
    const clean = findInlineCopy(
      [
        "const a = x > y && z < w;",
        "const b = () => useSession<Session>();",
        "const c: Promise<Item[]> = load();",
        'const d = <Redirect href="/sign-in" />;',
        'const e = <Tab name="(home)" testID="home" md="home" variant="ghost" />;',
        "const f = <Text>{copy.home.title}</Text>;",
        "Alert.alert(t.title, t.body, [{ text: t.cancel }]);",
        '// <Text>a comment</Text> and a "quoted" word',
      ].join("\n"),
      "probe.tsx",
    );
    expect(clean).toEqual([]);
  });
});

describe.runIf(database)("supabase/migrations", () => {
  it("carries @marktiderman/genesis-supabase's account-deletion migration unchanged", () => {
    const shipped = shippedSql("0001_genesis_account_deletion.sql");
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_account_deletion.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shipped);
  });

  it("carries its pgTAP test unchanged", () => {
    const shipped = shippedSql("tests/0001_genesis_account_deletion.test.sql");
    expect(read("supabase/tests/database/genesis_account_deletion.test.sql")).toBe(shipped);
  });

  it.runIf(updates)("carries the app-release-policy migration unchanged (the updates block reads it)", () => {
    const shipped = shippedSql("0002_genesis_app_release_policy.sql");
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_app_release_policy.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shipped);
  });

  it.runIf(updates)("carries the app-release-policy pgTAP test unchanged", () => {
    const shipped = shippedSql("tests/0002_genesis_app_release_policy.test.sql");
    expect(read("supabase/tests/database/genesis_app_release_policy.test.sql")).toBe(shipped);
  });

  it.runIf(updates)("applies account deletion before the release policy", () => {
    const order = filesUnder("supabase/migrations").sort();
    expect(order.findIndex((f) => f.endsWith("_genesis_account_deletion.sql"))).toBeLessThan(order.findIndex((f) => f.endsWith("_genesis_app_release_policy.sql")));
  });

  it("carries the Apple token revocation migration and its pgTAP test unchanged", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_apple_token_revocation.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shippedSql("0003_genesis_apple_token_revocation.sql"));
    expect(read("supabase/tests/database/genesis_apple_token_revocation.test.sql")).toBe(shippedSql("tests/0003_genesis_apple_token_revocation.test.sql"));
  });

  it.runIf(push)("carries the push migration unchanged, after the Apple one, without its pgTAP test (superseded by the notifications migration)", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_push.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shippedSql("0005_genesis_push.sql"));
    // Two of its assertions describe the token move and forget answer the notifications migration replaces.
    expect(filesUnder("supabase/tests/database").some((f) => f.endsWith("genesis_push.test.sql"))).toBe(false);
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_apple_token_revocation.sql")));
  });

  it.runIf(notifications)("carries @marktiderman/genesis-notifications' migration and its pgTAP test unchanged, after every other package's (it adopts the push tables)", () => {
    const shipped = (rel: string) => readFileSync(join(notificationsPackage, "migrations", rel), "utf8");
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_notifications.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shipped("0001_genesis_notifications.sql"));
    expect(read("supabase/tests/database/genesis_notifications.test.sql")).toBe(shipped("tests/0001_genesis_notifications.test.sql"));
    const order = filesUnder("supabase/migrations").sort();
    // Every package copy dated before the starter's chat_people comes first. Copies added after it
    // (support's later migrations) are dated after it, and touch no push table.
    const chatPeople = order.findIndex((f) => f.endsWith("_chat_people.sql"));
    const packaged = (chatPeople < 0 ? order : order.slice(0, chatPeople)).filter((f) => /_genesis_[a-z_]+\.sql$/.test(f));
    expect(packaged.at(-1)).toBe(copies[0]);
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_push.sql")));
  });

  it.runIf(support)("carries the support migration and its pgTAP test unchanged (the support block reads it), after the push one", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_support.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shippedSql("0006_genesis_support.sql"));
    expect(read("supabase/tests/database/genesis_support.test.sql")).toBe(shippedSql("tests/0006_genesis_support.test.sql"));
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_push.sql")));
  });

  it.runIf(support)("carries genesis-support's findings migration and its pgTAP test unchanged, after the support one", () => {
    const supportPackage = dirname(createRequire(join(root, "package.json")).resolve("@marktiderman/genesis-support/package.json"));
    const shipped = (rel: string) => readFileSync(join(supportPackage, "migrations", rel), "utf8");
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_support_findings.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(shipped("0003_genesis_support_findings.sql"));
    expect(read("supabase/tests/database/genesis_support_findings.test.sql")).toBe(shipped("tests/0003_genesis_support_findings.test.sql"));
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_support.sql")));
  });
});

describe.runIf(database)("supabase/functions", () => {
  it("carries @marktiderman/genesis-supabase's genesis-apple-revoke function unchanged", () => {
    const shipped = join(supabasePackage, "functions", "genesis-apple-revoke");
    const names = readdirSync(shipped).sort();
    expect(names).toEqual(["apple.ts", "handler.ts", "index.ts"]);
    expect(readdirSync(join(root, "supabase/functions/genesis-apple-revoke")).sort()).toEqual(names);
    for (const name of names) {
      expect(read(`supabase/functions/genesis-apple-revoke/${name}`), name).toBe(readFileSync(join(shipped, name), "utf8"));
    }
  });

  it("deploys it without the gateway's JWT check (the function checks the caller itself)", () => {
    expect(read("supabase/config.toml")).toMatch(/\[functions\.genesis-apple-revoke\]\s*\nverify_jwt = false/);
  });

  it.runIf(push)("carries the genesis-push-send function unchanged, deployed without the gateway's JWT check (it checks GENESIS_PUSH_SECRET)", () => {
    const shipped = join(supabasePackage, "functions", "genesis-push-send");
    const names = readdirSync(shipped).sort();
    expect(names).toEqual(["expo.ts", "handler.ts", "index.ts"]);
    expect(readdirSync(join(root, "supabase/functions/genesis-push-send")).sort()).toEqual(names);
    for (const name of names) {
      expect(read(`supabase/functions/genesis-push-send/${name}`), name).toBe(readFileSync(join(shipped, name), "utf8"));
    }
    expect(read("supabase/config.toml")).toMatch(/\[functions\.genesis-push-send\]\s*\nverify_jwt = false/);
  });
});

describe("push", () => {
  it("puts the push block behind the one `push` switch", () => {
    expect(read("src/lib/app.ts")).toContain("features.push ? createStarterPush() : undefined");
  });

  it("keeps expo-notifications in the build whichever way the switch is, so turning push off is JavaScript only", () => {
    expect(read("app.config.ts")).toMatch(/plugins: \[[^\]]*"expo-notifications"/);
    expect(read("app.config.ts")).not.toContain("features.push");
  });

  it("asks for permission only through the soft prompt, never from the root layout", () => {
    expect(read("src/app/_layout.tsx")).not.toMatch(/requestPermissions|offer\(/);
    const asking = filesUnder("src").filter((f) => /requestPermissionsAsync/.test(read(f)));
    expect(asking).toEqual([]);
  });
});

describe("support", () => {
  it("puts the support block behind the one `support` switch, needing a signed-in person", () => {
    expect(read("src/lib/app.ts")).toMatch(/blocks: \[[^\]]*\bsupport\b/);
    expect(read("src/lib/support.ts")).toContain("starter.features.support ? createStarterSupport() : undefined");
    expect(read("src/lib/app.ts")).toContain('appFeatures: ["account"]');
  });

  it("serves every support screen from two one-line route files", () => {
    for (const name of ["index", "[...route]"]) {
      expect(read(join("src/app/(app)/settings/support", `${name}.tsx`)).trim(), name).toBe('export { SupportRoute as default } from "@marktiderman/genesis-support/native";');
    }
    expect(read("src/lib/support.ts")).toContain('supportBasePath = "/settings/support"');
  });

  it("keeps view-shot and expo-sensors in the build whichever way the switch is, so turning support off is JavaScript only", () => {
    expect(read("app.config.ts")).not.toContain("features.support");
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toEqual(expect.arrayContaining(["react-native-view-shot", "expo-sensors", "@marktiderman/genesis-support"]));
  });
});

describe("chat", () => {
  it.runIf(chat && database)("carries chat's migration and pgTAP test unchanged after the support one, and serves genesis_chat through the API", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_chat.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(chatSql("0001_genesis_chat.sql"));
    expect(read("supabase/tests/database/genesis_chat.test.sql")).toBe(chatSql("tests/0001_genesis_chat.test.sql"));
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_support.sql")));
    // Every chat migration the package ships, in order: without one, the starter's database lacks
    // what the client calls, and `genesis init` leaves the chat block out.
    const shipped = readdirSync(join(chatPackage, "migrations")).filter((f) => f.endsWith(".sql")).sort();
    for (const file of shipped) {
      const stem = file.replace(/^\d{4}_/, "");
      const copy = filesUnder("supabase/migrations").filter((f) => f.endsWith(`_${stem}`));
      expect(copy, file).toHaveLength(1);
      expect(read(copy[0]!)).toBe(chatSql(file));
      expect(read(`supabase/tests/database/${stem.replace(/\.sql$/, ".test.sql")}`)).toBe(chatSql(`tests/${file.replace(/\.sql$/, ".test.sql")}`));
    }
    expect(read("supabase/config.toml")).toMatch(/schemas = \[[^\]]*"genesis_chat"/);
    expect(JSON.parse(read("genesis.config.json")).doctor.supabase.exposedSchemas).toContain("genesis_chat");
  });

  it.runIf(chat && database)("carries chat's 0002 migration (topics, scheduled send, availability, broadcast, search) and its pgTAP test unchanged, after 0001", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_genesis_chat_coaching.sql"));
    expect(copies).toHaveLength(1);
    expect(read(copies[0]!)).toBe(chatSql("0002_genesis_chat_coaching.sql"));
    expect(read("supabase/tests/database/genesis_chat_coaching.test.sql")).toBe(chatSql("tests/0002_genesis_chat_coaching.test.sql"));
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBe(order.findIndex((f) => f.endsWith("_genesis_chat.sql")) + 1);
  });

  it.runIf(chat && database)("carries chat's 0005 migration and its pgTAP test unchanged, after 0004", () => {
    const order = filesUnder("supabase/migrations").sort();
    const paths = order.filter((f) => f.endsWith("_genesis_chat_attachment_paths.sql"));
    expect(paths).toHaveLength(1);
    expect(read(paths[0]!)).toBe(chatSql("0005_genesis_chat_attachment_paths.sql"));
    expect(read("supabase/tests/database/genesis_chat_attachment_paths.test.sql")).toBe(chatSql("tests/0005_genesis_chat_attachment_paths.test.sql"));
    expect(order.indexOf(paths[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat_tenants.sql")));
  });

  it.runIf(chat && database)("carries chat's 0006 migration and its pgTAP test unchanged, after 0005", () => {
    const order = filesUnder("supabase/migrations").sort();
    const receipts = order.filter((f) => f.endsWith("_genesis_chat_read_receipts.sql"));
    expect(receipts).toHaveLength(1);
    expect(read(receipts[0]!)).toBe(chatSql("0006_genesis_chat_read_receipts.sql"));
    expect(read("supabase/tests/database/genesis_chat_read_receipts.test.sql")).toBe(chatSql("tests/0006_genesis_chat_read_receipts.test.sql"));
    expect(order.indexOf(receipts[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat_attachment_paths.sql")));
    // After every migration the starter shipped before it, or `supabase db push` refuses it on a
    // project that has pushed those ("inserted before the last migration on remote").
    const shippedBefore = order.filter((f) => f.endsWith("_genesis_settings_pattern.sql"));
    expect(shippedBefore).toHaveLength(1);
    expect(order.indexOf(receipts[0]!)).toBeGreaterThan(order.indexOf(shippedBefore[0]!));
  });

  it.runIf(chat && database)("carries chat's 0007 migration and its pgTAP test unchanged, after 0006", () => {
    const order = filesUnder("supabase/migrations").sort();
    const unread = order.filter((f) => f.endsWith("_genesis_chat_unread_and_delete_for_me.sql"));
    expect(unread).toHaveLength(1);
    expect(read(unread[0]!)).toBe(chatSql("0007_genesis_chat_unread_and_delete_for_me.sql"));
    expect(read("supabase/tests/database/genesis_chat_unread_and_delete_for_me.test.sql")).toBe(chatSql("tests/0007_genesis_chat_unread_and_delete_for_me.test.sql"));
    // After 0006, and after every migration the starter shipped before it (`supabase db push`).
    expect(order.indexOf(unread[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat_read_receipts.sql")));
    expect(order.indexOf(unread[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_settings_pattern.sql")));
  });

  it.runIf(chat && database)("carries chat's 0008 migration and its pgTAP test unchanged, after 0007", () => {
    const order = filesUnder("supabase/migrations").sort();
    const cleared = order.filter((f) => f.endsWith("_genesis_chat_cleared_history.sql"));
    expect(cleared).toHaveLength(1);
    expect(read(cleared[0]!)).toBe(chatSql("0008_genesis_chat_cleared_history.sql"));
    expect(read("supabase/tests/database/genesis_chat_cleared_history.test.sql")).toBe(chatSql("tests/0008_genesis_chat_cleared_history.test.sql"));
    // After 0007, and after every migration the starter shipped before it (`supabase db push`).
    expect(order.indexOf(cleared[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat_unread_and_delete_for_me.sql")));
    expect(order.indexOf(cleared[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat_read_receipts.sql")));
    expect(order.indexOf(cleared[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_settings_pattern.sql")));
  });

  it.runIf(chat && database)("carries chat's 0003 and 0004 migrations and their pgTAP tests unchanged, with a single-tenant hook before 0004", () => {
    const order = filesUnder("supabase/migrations").sort();
    const search = order.filter((f) => f.endsWith("_genesis_chat_search_threads.sql"));
    const tenants = order.filter((f) => f.endsWith("_genesis_chat_tenants.sql"));
    const hook = order.filter((f) => f.endsWith("_starter_tenancy.sql"));
    expect(search).toHaveLength(1);
    expect(tenants).toHaveLength(1);
    expect(hook).toHaveLength(1);
    expect(read(search[0]!)).toBe(chatSql("0003_genesis_chat_search_threads.sql"));
    expect(read("supabase/tests/database/genesis_chat_search_threads.test.sql")).toBe(chatSql("tests/0003_genesis_chat_search_threads.test.sql"));
    expect(read(tenants[0]!)).toBe(chatSql("0004_genesis_chat_tenants.sql"));
    expect(read("supabase/tests/database/genesis_chat_tenants.test.sql")).toBe(chatSql("tests/0004_genesis_chat_tenants.test.sql"));
    // 0004 places every conversation in a tenant through the hook, so the hook comes first.
    expect(order.indexOf(hook[0]!)).toBeLessThan(order.indexOf(tenants[0]!));
    expect(order.indexOf(search[0]!)).toBeLessThan(order.indexOf(tenants[0]!));
    expect(read(hook[0]!)).toContain("create or replace function private.genesis_viewer_people(viewer uuid)");
    expect(read("supabase/tests/database/starter_tenancy.test.sql")).toContain("select plan(");
  });

  it("puts one chat over every signed-in tab, with Availability under Settings and search and broadcast in Messages", () => {
    expect(read("src/app/(app)/_layout.tsx")).toContain("starter.features.chat ? <ChatRoot>{app}</ChatRoot> : app");
    expect(read("src/app/(app)/messages/_layout.tsx")).not.toContain("<ChatRoot");
    expect(read("src/app/(app)/settings/availability.tsx")).toContain('if (!starter.features.chat) return <Redirect href="/settings" />');
    expect(read("src/app/(app)/settings/index.tsx")).toContain('router.push("/settings/availability" as Href)');
    expect(read("src/app/(app)/messages/index.tsx")).toContain("<ChatBroadcastSheet");
    expect(read("src/app/(app)/messages/[id].tsx")).toMatch(/<ChatThreadScreen key=\{id\} conversationId=\{id\} jumpTo=\{jumpTo\}/);
  });

  it("has the Messages tab and its routes, each sending you home when chat is off", () => {
    expect(read("src/app/(app)/_layout.tsx")).toContain('name="messages" hidden={!starter.features.chat}');
    for (const route of ["_layout", "index", "[id]", "search"]) {
      expect(read(join("src/app/(app)/messages", `${route}.tsx`)), route).toContain("if (!starter.features.chat) return <Redirect");
    }
  });

  it("gives every tab a reported screen boundary, and sends trace headers to its own Supabase only", () => {
    for (const tab of ["(home)", "notifications", "messages", "settings"]) {
      expect(read(join("src/app/(app)", tab, "_layout.tsx")), tab).toContain('export { ScreenErrorBoundary as ErrorBoundary } from "@/lib/errors";');
    }
    const observability = read("src/lib/observability.ts");
    expect(read("src/lib/errors.ts")).toContain("observability.screenBoundary(ScreenFallback)");
    expect(observability).toMatch(/tracePropagationTargets: \[env\.supabaseUrl/);
  });

  it("starts each conversation's thread fresh: the screen is keyed by the conversation id", () => {
    expect(read("src/app/(app)/messages/[id].tsx")).toMatch(/<ChatThreadScreen key=\{id\} conversationId=\{id\}/);
  });

  it("opens a message's push in its thread, and adds the messages category with Reply and Mark read when push is on", () => {
    expect(read("src/lib/links.ts")).toContain('"/messages/:id": "/messages/:id"');
    expect(read("src/lib/push.ts")).toContain("starter.features.chat ? [chatPushCategory()] : []");
    expect(read("src/lib/push.ts")).toContain("onResponse: onChatPushResponse");
    expect(read("src/lib/chat.tsx")).toContain("starter.features.chat && starter.features.push");
  });

  it.runIf(chat && database)("names people from their auth metadata through chat_people, after the chat migration, with its pgTAP test", () => {
    const copies = filesUnder("supabase/migrations").filter((f) => f.endsWith("_chat_people.sql"));
    expect(copies).toHaveLength(1);
    const order = filesUnder("supabase/migrations").sort();
    expect(order.indexOf(copies[0]!)).toBeGreaterThan(order.findIndex((f) => f.endsWith("_genesis_chat.sql")));
    const sql = read(copies[0]!);
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toMatch(/revoke execute on function public\.chat_people\(uuid\[\]\) from public, anon;/);
    expect(read("supabase/tests/database/chat_people.test.sql")).toContain("select plan(");
    const chat = read("src/lib/chat.tsx");
    expect(chat).toContain('supabase.rpc("chat_people"');
    expect(chat).toContain("loadPeople = loadChatPeople");
    // An untitled two-person thread is called by the other person's name.
    expect(read("src/app/(app)/messages/[id].tsx")).toContain("conversation?.title ?? otherName ?? copy.messages.threadTitle");
  });

  it("forgets unsent messages on sign-out and retries them on return and reconnect", () => {
    const chat = read("src/lib/chat.tsx");
    expect(chat).not.toContain("TODO(chat clearOutbox)");
    expect(chat).toContain("void outboxes.clear(who)");
    expect(chat).toContain("<ChatAutoRetry />");
    expect(chat).toMatch(/netInfo: NetInfo/);
  });

  it("keeps expo-audio, expo-image-picker and expo-clipboard in the build whichever way the switch is", () => {
    expect(read("app.config.ts")).not.toContain("features.chat");
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toEqual(expect.arrayContaining(["expo-audio", "expo-image-picker", "expo-clipboard", "@marktiderman/genesis-chat"]));
  });
});

describe("Sentry source maps: one switch, genesis.config.json observability.sentry", () => {
  it("is on only with an organization and a project", () => {
    expect(sentryProject(undefined)).toBeNull();
    expect(sentryProject({ sentry: { organization: "", project: "" } })).toBeNull();
    expect(sentryProject({ sentry: { organization: "acme", project: "" } })).toBeNull();
    expect(sentryProject({ sentry: { organization: "acme", project: "sample-app" } })).toEqual({ organization: "acme", project: "sample-app", url: "https://sentry.io/" });
  });

  it("ships off, and app.config.ts and metro.config.js both read it", () => {
    const config = JSON.parse(read("genesis.config.json")) as { observability?: { sentry?: { organization: string; project: string } } };
    expect(sentryProject(config.observability)).toBeNull();
    expect(read("app.config.ts")).toMatch(/\.\.\.\(sentry \? \[\["@sentry\/react-native\/expo", sentry\]/);
    expect(read("metro.config.js")).toMatch(/require\("\.\/genesis\.config\.json"\)\.observability\?\.sentry/);
    // Development builds (and the e2e profile on them) skip the upload, so a laptop needs no token.
    const eas = JSON.parse(read("eas.json")) as { build: Record<string, { env?: Record<string, string> }> };
    expect(eas.build.development!.env?.SENTRY_DISABLE_AUTO_UPLOAD).toBe("true");
    expect(eas.build.production!.env?.SENTRY_DISABLE_AUTO_UPLOAD).toBeUndefined();
  });
});

describe("metro", () => {
  // Only the starter inside the Genesis monorepo watches the workspace packages. An app made with
  // `genesis init` gets its own Metro config, which installs those packages and watches nothing else.
  const inMonorepo = read("metro.config.js").includes("monorepoRoot");

  it.runIf(inMonorepo)("watches every Genesis workspace package the app depends on, so an edit to one reloads the app", () => {
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    const watched = /\.\.\.\[([^\]]+)\]\.map\(\(name\) => path\.resolve\(monorepoRoot, "packages", name\)\)/.exec(read("metro.config.js"))?.[1] ?? "";
    const names = [...watched.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    // A package's folder isn't always its name (genesis-config is packages/features).
    const packages = join(root, "..", "..", "packages");
    const folderOf = new Map(
      readdirSync(packages)
        .filter((dir) => existsSync(join(packages, dir, "package.json")))
        .map((dir) => [(JSON.parse(readFileSync(join(packages, dir, "package.json"), "utf8")) as { name: string }).name, dir] as const),
    );
    const genesis = Object.keys(pkg.dependencies).filter((d) => d.startsWith("@marktiderman/genesis-"));
    for (const name of genesis) expect(names, name).toContain(folderOf.get(name));
  });
});

describe("the sample check-in", () => {
  // Answers are stored by field id and carried between versions by key: a renamed
  // question gets a new id and key, so old answers never read as the new question.
  it("names each question's id and key after what it asks", () => {
    const form = JSON.parse(read("src/forms/check-in.json")) as { definition: { blocks: { kind: string; id: string; key?: string; label?: string }[] } };
    const fields = form.definition.blocks.filter((b) => b.kind === "field");
    for (const f of fields) expect(f.key, f.id).toBe(f.id);
    const ids = fields.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["location", "member", "mood", "daysOnPlan", "tookBreaks"]));
    for (const old of ["gym", "coach", "sessions", "slept", "energy", "class"]) expect(ids).not.toContain(old);
  });
});
