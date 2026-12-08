import { existsSync, readFileSync } from "node:fs";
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
    expect(routes).toContain('import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";');
    expect(routes).toContain('    index("routes/home.tsx"),\n    route("site-contents", "routes/site-contents.tsx"),\n  ]),');
    const vite = (byPath["vite.config.ts"] as { content: string }).content;
    expect(vite).toContain('import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";');
    expect(vite.match(/genesisRegistry\(\)/g)).toHaveLength(1);
    expect(vite).toContain("plugins: [reactRouter(), genesisDoctor(), genesisRegistry()]");
    expect((byPath["app/genesis-env.d.ts"] as { content: string }).content.match(/reference/g)).toHaveLength(1);
    expect(ops.filter((o) => o.kind === "step")).toEqual([]);
  });

  it("never adds a signed-in screen where anyone could open it", () => {
    for (const config of [{}, { signedIn: "routes/_missing.tsx" }]) {
      const root = reactRouterApp();
      const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), config);
      api.addRoute(SCREEN);
      expect(ops.map((o) => o.kind)).toEqual(["step"]);
      expect((ops[0] as { text: string }).text).toMatch(/wasn't added: say where in genesis.config.json \("install"\) signed-in screens go|yourself: app\/routes.ts it has no layout\("routes\/_missing.tsx"/);
    }
    // No profile at all: it says how to write one.
    const bare = reactRouterApp();
    const n = createInstallContext(bare, "site-contents", detectSetup(bare), null);
    n.api.addRoute(SCREEN);
    expect((n.ops[0] as { text: string }).text).toMatch(/run genesis install init/);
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
    expect(next).toContain("import { index, layout, route } from '@react-router/dev/routes';");
    expect(next).toContain("    index(\"routes/home.tsx\"),\n    route(\"site-contents\", \"routes/site-contents.tsx\"),\n  ]),");
    expect(next.startsWith("// Each route below is the app's.\n")).toBe(true);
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
    expect(next).toContain("  plugins: [react(), genesisRegistry()],");
    expect(next).toContain("// genesisRegistry() goes here one day; plugins: [x]");
    expect(next).toContain("esbuildOptions: { plugins: [shim()] }");
    // The config's own plugins, never a nested one.
    const two = tanstackApp({ "vite.config.ts": `export default defineConfig({ plugins: [a()], build: { x: { plugins: [b()] } } });\n` });
    const t = createInstallContext(two, "x", detectSetup(two), {});
    t.api.addVitePlugin({ from: "p", name: "plug" });
    expect((t.ops[0] as { content: string }).content).toContain("plugins: [a(), plug()], build: { x: { plugins: [b()] } }");
    // A list built by a call isn't one Genesis can add to.
    const built = tanstackApp({ "vite.config.ts": `export default defineConfig({ plugins: makePlugins() });\n` });
    const u = createInstallContext(built, "x", detectSetup(built), {});
    u.api.addVitePlugin({ from: "p", name: "plug" });
    expect(u.ops.map((o) => o.kind)).toEqual(["step"]);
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
    expect(vite.content).toContain("plugins: [genesisRegistry()]");
  });

  it("adds the plugin at a multi-line list's own indentation", () => {
    const root = tanstackApp({ "vite.config.ts": `import { defineConfig } from "vite";\n\nexport default defineConfig({\n  vite: {\n    plugins: [\n      react(),\n    ],\n  },\n});\n` });
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), {});
    api.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
    expect((ops[0] as { content: string }).content).toContain("    plugins: [\n      react(),\n      genesisRegistry(),\n    ],");
  });

  it("turns what it can't do into steps", () => {
    const root = makeApp({ "src/main.ts": "" });
    const { ops, api } = createInstallContext(root, "x", detectSetup(root), {});
    api.addRoute(SCREEN);
    api.addVitePlugin({ from: "p", name: "plug" });
    expect(ops.map((o) => o.kind)).toEqual(["step", "step"]);
    expect(() => api.addRoute({ ...SCREEN, path: "/a/b c" })).toThrow(/plain or :parameter segments/);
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

const ADMIN_PROFILE = {
  signedIn: "_authenticated/_shell",
  guard: {
    admin: {
      imports: [{ from: "~/lib/navigation", names: ["requireAccess"] }],
      route: 'beforeLoad: requireAccess("{feature}")',
      server: { imports: [{ from: "~/lib/access.server", names: ["isAdminRequest"] }], authorize: "isAdminRequest", fetch: { imports: [{ from: "~/lib/authed-fetch", names: ["authedFetch"] }], call: "authedFetch" } },
    },
  },
  menu: { file: "src/lib/navigation.ts", list: "items", adminList: "adminItems", entry: '{ id: "{id}", title: "{title}", path: "{path}" }' },
};
const ADMIN_SCREEN = { ...SCREEN, signedIn: undefined, admin: true };

describe("the install profile: admin screens, server routes and the menu", () => {
  it("guards a TanStack admin screen, un-nests its :id page, and adds the menu entry once", () => {
    const root = tanstackApp({
      "package.json": JSON.stringify({ name: "acme", dependencies: { "@tanstack/react-router": "^1", "@tanstack/react-start": "^1" } }),
      "src/lib/navigation.ts": `export const items = [];\nexport const adminItems = [\n  { id: "people", title: "People", path: "/admin/people" },\n];\n`,
    });
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), ADMIN_PROFILE);
    expect(api.fetch).toEqual(ADMIN_PROFILE.guard.admin.server.fetch);
    api.addRoute(ADMIN_SCREEN);
    api.addRoute({ ...ADMIN_SCREEN, path: "/site-contents/:id", title: "List settings", body: "const { id } = Route.useParams();\nreturn <p>{id}</p>;" });
    api.addMenuItem({ id: "site-contents", title: "Site contents", path: "/site-contents", admin: true });
    api.addMenuItem({ id: "site-contents", title: "Site contents", path: "/site-contents", admin: true });
    const files = Object.fromEntries(ops.filter((o) => o.kind !== "step").map((o) => [(o as { path: string }).path, (o as { content: string }).content]));
    expect(ops.filter((o) => o.kind === "step")).toEqual([]);
    expect(files["src/routes/_authenticated/_shell/site-contents.tsx"]).toContain('export const Route = createFileRoute("/_authenticated/_shell/site-contents")({\n  beforeLoad: requireAccess("site-contents"),\n  component: SiteContentsPage,\n});');
    expect(files["src/routes/_authenticated/_shell/site-contents.tsx"]).toContain('import { requireAccess } from "../../../lib/navigation";');
    expect(files["src/routes/_authenticated/_shell/site-contents_.$id.tsx"]).toContain('createFileRoute("/_authenticated/_shell/site-contents_/$id")');
    expect(files["src/lib/navigation.ts"]).toBe(`export const items = [];\nexport const adminItems = [\n  { id: "people", title: "People", path: "/admin/people" },\n  { id: "site-contents", title: "Site contents", path: "/site-contents" },\n];\n`);
  });

  it("writes a TanStack Start server route that loads its code on the first request", () => {
    const root = tanstackApp({ "package.json": JSON.stringify({ name: "acme", dependencies: { "@tanstack/react-router": "^1", "@tanstack/react-start": "^1" } }) });
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), ADMIN_PROFILE);
    api.addServerRoute({ path: "/api/genesis/site", title: "Site contents' data", admin: true, imports: [{ from: "virtual:genesis/site/server", names: ["serverSite"] }], handler: "createSiteHandler({ site: serverSite, authorize: {authorize} })" });
    const file = ops[0] as { path: string; content: string };
    expect(file.path).toBe("src/routes/api/genesis/site.ts");
    expect(file.content).toContain('const [{ isAdminRequest }, { serverSite }] = await Promise.all([import("../../../lib/access.server"), import("virtual:genesis/site/server")]);');
    expect(file.content).toContain("handler = createSiteHandler({ site: serverSite, authorize: isAdminRequest });");
    expect(file.content).toContain('createFileRoute("/api/genesis/site")({\n  server: { handlers: { GET: ({ request }) => handle(request), HEAD: ({ request }) => handle(request) } },');
    // Nothing static but the router: the server code stays out of the browser.
    expect(file.content.match(/^import /gm)).toHaveLength(1);
  });

  it("adds a React Router resource route at the top level, and refuses one without a server", () => {
    const profile = { ...ADMIN_PROFILE, signedIn: "routes/_layout.tsx", guard: { admin: { ...ADMIN_PROFILE.guard.admin, route: 'export const clientLoader = requireAccess("{feature}");' } } };
    const root = reactRouterApp();
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), profile);
    api.addRoute({ ...ADMIN_SCREEN, path: "/site-contents/:id", title: "List settings" });
    api.addServerRoute({ path: "/api/genesis/site", title: "Site contents' data", admin: true, handler: "createSiteHandler({ site: serverSite, authorize: {authorize} })" });
    const files = Object.fromEntries(ops.filter((o) => o.kind !== "step").map((o) => [(o as { path: string }).path, (o as { content: string }).content]));
    expect(files["app/routes/site-contents.$id.tsx"]).toContain('\nexport const clientLoader = requireAccess("site-contents");\n\nexport default function ListSettingsPage() {');
    expect(files["app/routes.ts"]).toContain('    route("site-contents/:id", "routes/site-contents.$id.tsx"),\n  ]),\n  route("api/genesis/site", "routes/api.genesis.site.ts"),\n] satisfies RouteConfig;');
    expect(files["app/routes/api.genesis.site.ts"]).toContain("export const loader = ({ request }: { request: Request }) => handle(request);");
    const spa = reactRouterApp({ "react-router.config.ts": `export default { ssr: false } satisfies Config;\n` });
    const s = createInstallContext(spa, "site-contents", detectSetup(spa), profile);
    s.api.addServerRoute({ path: "/api/genesis/site", title: "Site contents' data", admin: true, handler: "x" });
    expect(s.ops).toEqual([{ kind: "step", text: expect.stringContaining("built without one (react-router.config: ssr: false)") }]);
  });

  it("writes no admin screen, server route or menu entry the profile doesn't say how to guard or place", () => {
    const root = tanstackApp({ "package.json": JSON.stringify({ name: "acme", dependencies: { "@tanstack/react-router": "^1", "@tanstack/react-start": "^1" } }) });
    const { ops, api } = createInstallContext(root, "site-contents", detectSetup(root), { signedIn: "_authenticated/_shell" });
    api.addRoute(ADMIN_SCREEN);
    api.addServerRoute({ path: "/api/genesis/site", title: "Site contents' data", admin: true, handler: "x" });
    api.addMenuItem({ id: "site-contents", title: "Site contents", path: "/site-contents", admin: true });
    expect(ops.map((o) => o.kind)).toEqual(["step", "step", "step"]);
    expect(ops.map((o) => (o as { text: string }).text).join("\n")).toMatch(/"guard": \{ "admin": … \}[\s\S]*"server": \{ "authorize"[\s\S]*"adminList"/);
  });
});

describe("the site-contents block's own installer", () => {
  const REAL = readFileSync(path.join(__dirname, "../../ui/blocks/site-contents/install.mjs"), "utf8");
  const manifest = { id: "site-contents", package: "@marktiderman/genesis-ui", installer: { package: "@marktiderman/genesis-ui", path: "blocks/site-contents/install.mjs" } } as never;

  it("installs its hook, server route, guarded screens and menu entries into a TanStack Start app", async () => {
    const root = tanstackApp({
      "package.json": JSON.stringify({ name: "acme", dependencies: { "@tanstack/react-router": "^1", "@tanstack/react-start": "^1" } }),
      "src/lib/navigation.ts": `export const items = [];\nexport const adminItems = [];\n`,
    });
    fakePackage(root, "@marktiderman/genesis-ui", {}, { "blocks/site-contents/install.mjs": REAL });
    const plan = await planInstaller(root, manifest, { config: ADMIN_PROFILE });
    if (!plan?.ran) throw new Error(plan ? plan.why : "no plan");
    const files = Object.fromEntries(plan.ops.filter((o) => o.kind !== "step").map((o) => [(o as { path: string }).path, (o as { content: string }).content]));
    expect(Object.keys(files).sort()).toEqual([
      "src/genesis-env.d.ts",
      "src/lib/genesis-site.ts",
      "src/lib/navigation.ts",
      "src/routes/_authenticated/_shell/site-contents.tsx",
      "src/routes/_authenticated/_shell/site-contents_.$id.tsx",
      "src/routes/_authenticated/_shell/site-settings.tsx",
      "src/routes/api/genesis/site.ts",
      "vite.config.ts",
    ]);
    expect(files["src/lib/genesis-site.ts"]).toContain('import { authedFetch } from "./authed-fetch";\n\nexport const useSite = createSiteStore(loadSite, setListsHidden, { fetch: authedFetch });');
    expect(files["src/routes/_authenticated/_shell/site-contents_.$id.tsx"]).toContain("const { id } = Route.useParams();");
    expect(files["src/routes/_authenticated/_shell/site-contents.tsx"]).toContain('beforeLoad: requireAccess("site-contents"),');
    expect(files["src/routes/_authenticated/_shell/site-contents.tsx"]).toContain("const search = new URLSearchParams(useLocation().searchStr);");
    expect(files["src/routes/api/genesis/site.ts"]).toContain("handler = createSiteHandler({ site: serverSite, authorize: isAdminRequest });");
    expect(files["src/lib/navigation.ts"]).toContain('{ id: "site-settings", title: "Site settings", path: "/site-settings" }');
    expect(plan.ops.filter((o) => o.kind === "step")).toHaveLength(1);
  });

  it("installs into a React Router app with its params and search, and steps for what the profile leaves out", async () => {
    const root = reactRouterApp();
    fakePackage(root, "@marktiderman/genesis-ui", {}, { "blocks/site-contents/install.mjs": REAL });
    const plan = await planInstaller(root, manifest, { config: { signedIn: "routes/_layout.tsx" } });
    if (!plan?.ran) throw new Error(plan ? plan.why : "no plan");
    // No admin guard: no screens, no server route, no menu; the plugin, types and hook are safe to add.
    expect(plan.ops.filter((o) => o.kind !== "step").map((o) => (o as { path: string }).path).sort()).toEqual(["app/genesis-env.d.ts", "app/lib/genesis-site.ts", "vite.config.ts"]);
    expect(plan.ops.filter((o) => o.kind === "step").length).toBe(7);
    const guarded = await planInstaller(root, manifest, { config: { signedIn: "routes/_layout.tsx", guard: { admin: { imports: [{ from: "~/lib/access", names: ["requireAdmin"] }], route: 'export const clientLoader = requireAdmin("{feature}");', server: { authorize: "isAdmin", imports: [{ from: "~/lib/access.server", names: ["isAdmin"] }] } } } } });
    if (!guarded?.ran) throw new Error("no plan");
    const files = Object.fromEntries(guarded.ops.filter((o) => o.kind !== "step").map((o) => [(o as { path: string }).path, (o as { content: string }).content]));
    expect(files["app/routes/site-contents.$id.tsx"]).toContain('import { useNavigate, useParams } from "react-router";');
    expect(files["app/routes/site-contents.$id.tsx"]).toContain('const { id = "" } = useParams();');
    expect(files["app/routes/site-contents.tsx"]).toContain("const [search] = useSearchParams();");
    expect(files["app/routes.ts"]).toContain('route("api/genesis/site", "routes/api.genesis.site.ts"),');
  });
});
