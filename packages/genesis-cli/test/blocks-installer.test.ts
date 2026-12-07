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

  it("asks where signed-in screens go when the app hasn't said, and leaves an existing screen alone", () => {
    const root = reactRouterApp({ "app/routes/site-contents.tsx": "mine\n" });
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), {});
    api.addRoute(SCREEN);
    expect(ops.map((o) => o.kind)).toEqual(["step", "step"]);
    expect((ops[0] as { text: string }).text).toContain('"install": { "signedIn"');
    expect((ops[1] as { text: string }).text).toContain("already there");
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
    expect(ops.map((o) => o.kind)).toEqual(["step", "step", "step"]);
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
