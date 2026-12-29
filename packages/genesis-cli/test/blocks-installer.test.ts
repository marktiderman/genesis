import { existsSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { runAdd } from "../src/blocks/add.js";
import { createInstallContext } from "../src/blocks/installer/context.js";
import { planInstaller } from "../src/blocks/installer/run.js";
import { detectSetup } from "../src/blocks/installer/setup.js";
import { fakePackage, makeApp, read, writeTree } from "./blocks-helpers.js";

const ROUTES = `import { type RouteConfig, index, layout } from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  layout("routes/_layout.tsx", [
    index("routes/home.tsx"),
  ]),
] satisfies RouteConfig;
`;
const VITE = `import { reactRouter } from "@react-router/dev/vite";
import { genesisDoctor } from "@marktiderman/genesis-cli/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [reactRouter(), genesisDoctor()],
  worker: {
    plugins: () => [
      wasm(),
    ],
  },
});
`;
const reactRouterApp = (extra: Record<string, string> = {}) => makeApp({ "app/routes.ts": ROUTES, "vite.config.ts": VITE, ...extra });
const tanstackApp = (extra: Record<string, string> = {}) =>
  makeApp({
    "package.json": JSON.stringify({ name: "acme", dependencies: { "@tanstack/react-router": "^1" } }),
    "src/routes/__root.tsx": "export {};\n",
    "src/routes/_authenticated/_shell.tsx": "export {};\n",
    "vite.config.ts": `import { defineConfig } from "vite";\n\nexport default defineConfig({ plugins: [] });\n`,
    ...extra,
  });

const SCREEN = { path: "/site-contents", title: "Site contents", signedIn: true, imports: [{ from: "@marktiderman/genesis-ui/data", names: ["SiteContents"] }, { from: "~/lib/genesis-site", names: ["useSite"] }], body: "const { site } = useSite();\nreturn <SiteContents site={site} />;" };

describe("detectSetup", () => {
  it("knows React Router, TanStack Router, Expo Router and Vite", () => {
    expect(detectSetup(reactRouterApp())).toMatchObject({ router: "react-router", bundler: "vite", sourceDir: "app", routesDir: "app/routes", routesConfig: "app/routes.ts", bundlerConfig: "vite.config.ts" });
    expect(detectSetup(tanstackApp())).toMatchObject({ router: "tanstack-router", bundler: "vite", sourceDir: "src", routesDir: "src/routes" });
    const expo = makeApp({ "package.json": JSON.stringify({ name: "a", dependencies: { "expo-router": "*" } }), "src/app/_layout.tsx": "export {};\n" });
    expect(detectSetup(expo)).toMatchObject({ router: "expo-router", bundler: null, routesDir: "src/app" });
    expect(detectSetup(makeApp({ "src/main.ts": "" }))).toMatchObject({ router: null, bundler: null, sourceDir: "src" });
  });
});

describe("the install API", () => {
  it("adds a React Router screen inside the signed-in layout, the Vite plugin beside the app's own import, and the types", () => {
    const root = reactRouterApp();
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), { signedIn: "routes/_layout.tsx" });
    api.addRoute(SCREEN);
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    api.addTypes("@marktiderman/genesis-cli/site");
    api.addTypes("@marktiderman/genesis-cli/site");
    const byPath = Object.fromEntries(ops.filter((o) => o.kind !== "step").map((o) => [(o as { path: string }).path, o]));
    expect(Object.keys(byPath).sort()).toEqual(["app/genesis-env.d.ts", "app/routes.ts", "app/routes/site-contents.tsx", "vite.config.ts"]);
    const screen = (byPath["app/routes/site-contents.tsx"] as { content: string }).content;
    expect(screen).toContain('import { useSite } from "../lib/genesis-site";');
    expect(screen).toContain("export default function SiteContentsPage() {\n  const { site } = useSite();");
    const routes = (byPath["app/routes.ts"] as { content: string }).content;
    expect(routes).toContain('import { route, type RouteConfig');
    expect(routes).toContain('layout("routes/_layout.tsx", [\n    route("site-contents", "routes/site-contents.tsx"),');
    const vite = (byPath["vite.config.ts"] as { content: string }).content;
    expect(vite).toContain('import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";');
    expect(vite.match(/genesisRegistry\(\)/g)).toHaveLength(1);
    expect(vite).toContain("plugins: [genesisRegistry(), reactRouter(), genesisDoctor()]");
    expect((byPath["app/genesis-env.d.ts"] as { content: string }).content.match(/reference/g)).toHaveLength(1);
    expect(ops.filter((o) => o.kind === "step")).toEqual([]);
  });

  it("never adds a signed-in screen where anyone could open it", () => {
    for (const config of [{}, { signedIn: "routes/_missing.tsx" }]) {
      const root = reactRouterApp();
      const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), config);
      api.addRoute(SCREEN);
      expect(ops.map((o) => o.kind)).toEqual(["step"]);
      expect((ops[0] as { text: string }).text).toMatch(/wasn't added.*"install": \{ "signedIn"/);
    }
    const tan = tanstackApp();
    const t = createInstallContext(tan, "site-contents", detectSetup(tan), {});
    t.api.addRoute(SCREEN);
    expect(t.ops.map((o) => o.kind)).toEqual(["step"]);
  });

  it("is quiet when the block is already there, and leaves half of it alone with a step", () => {
    const both = reactRouterApp({ "app/routes/site-contents.tsx": "mine\n", "app/routes.ts": ROUTES.replace('index("routes/home.tsx"),', "index('routes/home.tsx'), route('site-contents', './routes/site-contents.tsx'),") });
    const a = createInstallContext(both, "site-contents", detectSetup(both), { signedIn: "routes/_layout.tsx" });
    a.api.addRoute(SCREEN);
    expect(a.ops).toEqual([]);
    const half = reactRouterApp({ "app/routes/site-contents.tsx": "mine\n" });
    const b = createInstallContext(half, "site-contents", detectSetup(half), { signedIn: "routes/_layout.tsx" });
    b.api.addRoute(SCREEN);
    expect(b.ops.map((o) => o.kind)).toEqual(["step"]);
  });

  it("reads routes.ts past comments, other quotes and type-only imports", () => {
    const routes = `// Each route below is the app's.\nimport type { RouteConfig } from "@react-router/dev/routes";\nimport { index, layout } from '@react-router/dev/routes';\n\nexport default [\n  layout('./routes/_layout.tsx', [\n    index("routes/home.tsx"),\n  ]),\n] satisfies RouteConfig;\n`;
    const root = reactRouterApp({ "app/routes.ts": routes });
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), { signedIn: "routes/_layout.tsx" });
    api.addRoute(SCREEN);
    const next = (ops.find((o) => o.kind === "edit") as { content: string }).content;
    expect(next).toContain("import { route, index, layout } from '@react-router/dev/routes';");
    expect(next).toContain("layout('./routes/_layout.tsx', [\n    route(\"site-contents\", \"routes/site-contents.tsx\"),");
    const aliased = reactRouterApp({ "app/routes.ts": ROUTES.replace("index, layout }", "index, layout, route as r }") });
    const c = createInstallContext(aliased, "site-contents", detectSetup(aliased), { signedIn: "routes/_layout.tsx" });
    c.api.addRoute(SCREEN);
    expect(c.ops.map((o) => o.kind)).toEqual(["step"]);
  });

  it("finds the app's own plugins list, past comments and other plugins lists", () => {
    const vite = `import { defineConfig } from "vite";\n// genesisRegistry() goes here one day; plugins: [x]\nexport default defineConfig({\n  worker: { plugins: () => [wasm()] },\n  optimizeDeps: { esbuildOptions: { plugins: [shim()] } },\n  plugins: [react()],\n});\n`;
    const root = tanstackApp({ "vite.config.ts": vite });
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), {});
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    const next = (ops[0] as { content: string }).content;
    expect(next).toContain("  plugins: [genesisRegistry(), react()],");
    expect(next).toContain("esbuildOptions: { plugins: [shim()] }");
    const two = tanstackApp({ "vite.config.ts": `export default defineConfig({ plugins: [a()], build: { x: { plugins: [b()] } } });\n` });
    const t = createInstallContext(two, "x", detectSetup(two), {});
    t.api.addVitePlugin({ from: "p", name: "plug" });
    expect(t.ops.map((o) => o.kind)).toEqual(["step"]);
  });

  it("refuses paths outside the app, and names a screen with a valid identifier", () => {
    const root = tanstackApp();
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), { signedIn: "_authenticated/_shell" });
    expect(() => api.addFile("../outside.ts", "")).toThrow(/plain path inside the app/);
    expect(() => api.source("../../x")).toThrow(/plain path inside the app/);
    expect(() => createInstallContext(root, "x", detectSetup(root), { signedIn: "../elsewhere" })).toThrow(/install.signedIn/);
    api.addRoute({ ...SCREEN, title: "2FA settings", path: "/two-factor" });
    expect((ops[0] as { content: string }).content).toContain("function Screen2FASettingsPage()");
  });

  it("writes a TanStack file route under the signed-in folder, and a first Vite import", () => {
    const root = tanstackApp();
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), { signedIn: "_authenticated/_shell" });
    api.addRoute(SCREEN);
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    const screen = ops.find((o) => o.kind === "create") as { path: string; content: string };
    expect(screen.path).toBe("src/routes/_authenticated/_shell/site-contents.tsx");
    expect(screen.content).toContain('export const Route = createFileRoute("/_authenticated/_shell/site-contents")({ component: SiteContentsPage });');
    expect(screen.content).toContain('import { useSite } from "../../../lib/genesis-site";');
    expect(screen.content.match(/from "@tanstack\/react-router"/g)).toHaveLength(1);
    const vite = ops.find((o) => o.kind === "edit") as { content: string };
    expect(vite.content).toContain('import { defineConfig } from "vite";\nimport { genesisRegistry } from "@marktiderman/genesis-cli/vite";');
    expect(vite.content).toContain("plugins: [genesisRegistry(), ]");
  });

  it("adds the plugin at a multi-line list's own indentation", () => {
    const root = tanstackApp({ "vite.config.ts": `import { defineConfig } from "vite";\n\nexport default defineConfig({\n  vite: {\n    plugins: [\n      react(),\n    ],\n  },\n});\n` });
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), {});
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    expect((ops[0] as { content: string }).content).toContain("    plugins: [\n      genesisRegistry(),\n      react(),");
  });

  it("turns what it can't do into steps", () => {
    const root = makeApp({ "src/main.ts": "" });
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), {});
    api.addRoute(SCREEN);
    api.addVitePlugin({ from: "p", name: "plug" });
    expect(ops.map((o) => o.kind)).toEqual(["step", "step"]);
    expect(() => api.addRoute({ ...SCREEN, path: "/a/:id" })).toThrow(/plain segments/);
  });
});

const INSTALLER = `export default {
  supports: { routers: ["react-router", "tanstack-router"], bundlers: ["vite"] },
  install(app) {
    app.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    app.addTypes("@marktiderman/genesis-cli/site");
    app.addFile(app.source("lib/genesis-site.ts"), "export const useSite = () => null;\\n");
    app.addRoute({ path: "/site-contents", title: "Site contents", signedIn: true, body: "return null;" });
    app.step("Put /site-contents behind your admin rule.");
  },
};
`;
const BLOCK = { blocks: { "site-contents": { platforms: ["web"], feature: { name: "Site contents", summary: "Every list." }, installer: "blocks/site-contents/install.mjs", steps: ["The manual way."] } } };

describe("genesis add with a block's installer", () => {
  it("installs the block into a supported app, then leaves a second add with nothing to write", async () => {
    const root = reactRouterApp({ "genesis.config.json": JSON.stringify({ install: { signedIn: "routes/_layout.tsx" } }) });
    fakePackage(root, "@marktiderman/genesis-ui", { genesis: BLOCK }, { "blocks/site-contents/install.mjs": INSTALLER });
    writeTree(root, { "package.json": JSON.stringify({ name: "acme", dependencies: { "@marktiderman/genesis-ui": "1.0.0" } }) });
    const report = await runAdd({ root, block: "site-contents", yes: true, install: false, featuresBuild: false });
    expect(report.created.sort()).toEqual(["app/genesis-env.d.ts", "app/lib/genesis-site.ts", "app/routes/site-contents.tsx"]);
    expect(report.edited).toEqual(expect.arrayContaining(["app/routes.ts", "vite.config.ts", "genesis.lock.json"]));
    expect(report.steps).toContain("Put /site-contents behind your admin rule.");
    expect(report.steps).not.toContain("The manual way.");
    expect(read(root, "vite.config.ts")).toContain("genesisRegistry()");
    const lock = JSON.parse(read(root, "genesis.lock.json"));
    expect(lock.blocks["site-contents"]).toBeTruthy();
    // The app's own files: upgrade has nothing to refresh, and nothing to refuse.
    expect(Object.keys(lock.files)).toEqual([]);
    const again = await runAdd({ root, block: "site-contents", yes: true, install: false, featuresBuild: false });
    expect(again.created).toEqual([]);
    expect(again.edited.filter((f) => f !== "genesis.lock.json")).toEqual([]);
  });

  it("prints the block's steps in a setup it doesn't support, and writes nothing of its own", async () => {
    const root = makeApp({ "package.json": JSON.stringify({ name: "acme", dependencies: { "@marktiderman/genesis-ui": "1.0.0" } }), "src/main.ts": "" });
    fakePackage(root, "@marktiderman/genesis-ui", { genesis: BLOCK }, { "blocks/site-contents/install.mjs": INSTALLER });
    const report = await runAdd({ root, block: "site-contents", yes: true, install: false, featuresBuild: false });
    expect(report.steps).toContain("The manual way.");
    expect(report.warnings.join("\n")).toMatch(/installer didn't run: it installs into react-router or tanstack-router/);
    expect(existsSync(path.join(root, "src/genesis-env.d.ts"))).toBe(false);
  });

  it("reports a broken installer instead of throwing", async () => {
    const root = reactRouterApp();
    fakePackage(root, "@marktiderman/genesis-ui", { genesis: BLOCK }, { "blocks/site-contents/install.mjs": "export default {};\n" });
    writeTree(root, { "package.json": JSON.stringify({ name: "acme", dependencies: { "@marktiderman/genesis-ui": "1.0.0" } }) });
    const plan = await planInstaller(root, { id: "site-contents", package: "@marktiderman/genesis-ui", installer: { package: "@marktiderman/genesis-ui", path: "blocks/site-contents/install.mjs" } } as never);
    expect(plan).toMatchObject({ ran: false, why: expect.stringContaining("no install()") });
  });
});
