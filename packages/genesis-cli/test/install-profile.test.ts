// @feat:cli-add
/**
 * The install profile (genesis.config.json `install`): what `genesis install init` detects and
 * writes, the owner of a block's feature entry, and `genesis add`'s install: dev-only packages
 * with -D, and a second question when the plan changed once the packages are in.
 */
import { describe, expect, it, vi } from "vitest";
import { featureOwner, writeInstallProfile } from "../src/blocks/installer/profile.js";
import { fakePackage, makeApp, read, writeTree } from "./blocks-helpers.js";

const ran: string[][] = [];
let onRun: (root: string) => void = () => {};
vi.mock("../src/blocks/pm.js", async (orig) => ({
  ...(await orig<typeof import("../src/blocks/pm.js")>()),
  run: (root: string, argv: string[]) => {
    ran.push(argv);
    onRun(root);
  },
}));
const { runAdd } = await import("../src/blocks/add.js");

const tanstack = (extra: Record<string, string> = {}) =>
  makeApp({
    "package.json": JSON.stringify({ name: "acme-app", dependencies: { "@tanstack/react-router": "^1" } }),
    "src/routes/__root.tsx": "export {};\n",
    "src/routes/_public.tsx": "export {};\n",
    "src/routes/_public/index.tsx": "export {};\n",
    "src/routes/_authenticated.tsx": "export {};\n",
    "src/routes/_authenticated/_shell/route.tsx": "export {};\n",
    "src/routes/_authenticated/_shell/home.tsx": "export {};\n",
    ...extra,
  });

describe("genesis install init", () => {
  it("finds the signed-in folder chain and the registry's owner, writes them beside the config's other keys, and never over what's set", () => {
    const root = tanstack({
      "genesis.config.json": JSON.stringify({ doctor: { packs: [] } }, null, 2),
      "src/features.ts": `export default defineFeatures({\n  a: { owner: "ops" },\n  b: { owner: "ops" },\n  c: { owner: "growth" },\n});\n`,
    });
    const result = writeInstallProfile(root, { registry: "src/features.ts" });
    expect(result.written).toBe(true);
    const config = JSON.parse(read(root, "genesis.config.json"));
    expect(config).toEqual({ doctor: { packs: [] }, install: { signedIn: "_authenticated/_shell", owner: "ops" } });
    expect(result.lines.join("\n")).toMatch(/guard.admin: not set[\s\S]*beforeLoad: requireAdmin[\s\S]*menu: not set/);
    // Run again: nothing new.
    expect(writeInstallProfile(root, { registry: "src/features.ts" }).written).toBe(false);
  });

  it("finds React Router's signed-in layout, and says so when it can't tell", () => {
    const routes = (body: string) => `import { type RouteConfig, index, layout } from "@react-router/dev/routes";\nexport default [\n${body}\n] satisfies RouteConfig;\n`;
    const one = makeApp({ "app/routes.ts": routes(`  layout("routes/_app.tsx", [index("routes/home.tsx")]),`) });
    expect(writeInstallProfile(one, { write: false }).profile.signedIn).toBe("routes/_app.tsx");
    const two = makeApp({ "app/routes.ts": routes(`  layout("routes/_marketing.tsx", []),\n  layout("routes/_auth.tsx", []),\n  layout("routes/_app.tsx", []),`) });
    const r = writeInstallProfile(two, { write: false });
    expect(r.profile.signedIn).toBeUndefined();
    expect(r.lines[0]).toMatch(/more than one layout .*routes\/_auth.tsx, routes\/_app.tsx/);
  });
});

describe("the feature entry's owner", () => {
  it("is the profile's, else the registry's most common, else the package's name", () => {
    const root = makeApp({ "package.json": JSON.stringify({ name: "acme-app" }), "features.ts": `x: { owner: 'web' }, y: { owner: 'web' }, z: { owner: "ops" }` });
    expect(featureOwner(root, "features.ts", { owner: "platform" })).toBe("platform");
    expect(featureOwner(root, "features.ts", null)).toBe("web");
    expect(featureOwner(root, null, null)).toBe("acme-app");
  });
});

const BLOCK = {
  blocks: {
    widgets: {
      platforms: ["web"],
      packages: ["@marktiderman/genesis-ui"],
      devPackages: ["@marktiderman/genesis-cli"],
      feature: { name: "Widgets", summary: "Widgets." },
      installer: "blocks/widgets/install.mjs",
    },
  },
};
const INSTALLER = (file: string) => `export default { install(app) { app.addFile(${JSON.stringify(file)}, "x\\n"); } };\n`;

describe("genesis add's install", () => {
  it("installs build-only packages with -D, and asks again when the installed packages plan something else", async () => {
    const root = makeApp({ "package.json": JSON.stringify({ name: "acme-app" }), "package-lock.json": "{}", "genesis.config.json": JSON.stringify({ install: {} }) });
    // Before the install, an older installer (in the catalog's place); after it, the installed one plans another file.
    fakePackage(root, "@marktiderman/genesis-ui", { genesis: BLOCK }, { "blocks/widgets/install.mjs": INSTALLER("a.txt") });
    onRun = (r) => {
      writeTree(r, { "node_modules/@marktiderman/genesis-ui/blocks/widgets/install.mjs": INSTALLER("b.txt") });
    };
    ran.length = 0;
    const questions: string[] = [];
    const answers = [true, false];
    await expect(runAdd({ root, block: "widgets", featuresBuild: false, confirm: async (q) => (questions.push(q), answers.shift()!) })).rejects.toThrow(/Packages installed; nothing written/);
    expect(ran).toEqual([
      ["npm", "install", expect.stringMatching(/^@marktiderman\/genesis-ui(@.+)?$/)],
      ["npm", "install", "-D", expect.stringMatching(/^@marktiderman\/genesis-cli(@.+)?$/)],
    ]);
    expect(questions[1]).toMatch(/plan changed/);
    // Accepted the second time: it writes the new plan.
    writeTree(root, { "node_modules/@marktiderman/genesis-ui/blocks/widgets/install.mjs": INSTALLER("a.txt") });
    const report = await runAdd({ root, block: "widgets", featuresBuild: false, confirm: async () => true });
    expect(report.created).toContain("b.txt");
  });

  it("offers to write a missing profile, and only warns in a run that doesn't ask", async () => {
    const root = tanstack({ "package.json": JSON.stringify({ name: "acme-app", dependencies: { "@tanstack/react-router": "^1", "@marktiderman/genesis-ui": "1.0.0", "@marktiderman/genesis-cli": "1.0.0" } }) });
    fakePackage(root, "@marktiderman/genesis-ui", { genesis: BLOCK }, { "blocks/widgets/install.mjs": INSTALLER("a.txt") });
    const quiet = await runAdd({ root, block: "widgets", dryRun: true, featuresBuild: false });
    expect(quiet.warnings.join("\n")).toMatch(/No install profile .*genesis install init/);
    const questions: string[] = [];
    await runAdd({ root, block: "widgets", featuresBuild: false, confirm: async (q) => (questions.push(q), true) });
    expect(questions[0]).toMatch(/no install profile/);
    expect(JSON.parse(read(root, "genesis.config.json")).install.signedIn).toBe("_authenticated/_shell");
  });
});
