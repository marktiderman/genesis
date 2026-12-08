// @feat:cli-add
/**
 * The installer's parsed edits: a plugin into a Vite config, a route into React Router's config,
 * an entry into a menu list, an import. Each keeps the rest of the file as the app wrote it.
 */
import { describe, expect, it } from "vitest";
import { addNamedImport, addReactRoute, addToList, addVitePlugin, type EditResult } from "../src/blocks/installer/edit.js";

const plugin = { from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry", call: "genesisRegistry()" };
const ok = (r: EditResult) => {
  if ("why" in r) throw new Error(r.why);
  return r.text;
};

describe("addVitePlugin", () => {
  it("adds a line after a commented last plugin, and merges a multi-line import with a trailing comma", () => {
    const text = `import { defineConfig } from "vite";
import {
  genesisDoctor,
} from "@marktiderman/genesis-cli/vite";

export default defineConfig({
  plugins: [
    reactRouter(), // keep
  ],
  worker: { plugins: () => [other()] },
});
`;
    expect(ok(addVitePlugin(text, plugin))).toBe(`import { defineConfig } from "vite";
import {
  genesisDoctor, genesisRegistry,
} from "@marktiderman/genesis-cli/vite";

export default defineConfig({
  plugins: [
    reactRouter(), // keep
    genesisRegistry(),
  ],
  worker: { plugins: () => [other()] },
});
`);
  });

  it("reaches a nested vite.plugins, a function config and a named constant", () => {
    expect(ok(addVitePlugin(`export default defineConfig({\n  vite: { plugins: [a()] },\n});\n`, plugin))).toContain("plugins: [a(), genesisRegistry()]");
    expect(ok(addVitePlugin(`export default defineConfig(({ mode }) => {\n  return { plugins: [] };\n});\n`, plugin))).toContain("plugins: [genesisRegistry()]");
    const named = ok(addVitePlugin(`const plugins = [a()];\nconst config = { plugins };\nexport default config;\n`, plugin));
    expect(named).toContain("const plugins = [a(), genesisRegistry()];");
    expect(named.startsWith(`import { genesisRegistry } from "@marktiderman/genesis-cli/vite";\n\nconst plugins`)).toBe(true);
  });

  it("leaves a config that already has it, and uses the app's own name for it", () => {
    const text = `import { genesisRegistry as registry } from "@marktiderman/genesis-cli/vite";\nexport default { plugins: [registry({ publicSite: true })] };\n`;
    expect(addVitePlugin(text, plugin)).toEqual({ text, changed: false });
    // A comment that mentions it doesn't count.
    expect(ok(addVitePlugin(`// genesisRegistry() goes here\nexport default { plugins: [] };\n`, plugin))).toContain("plugins: [genesisRegistry()]");
  });

  it("says why when it can't", () => {
    expect(addVitePlugin(`export default { build: {} };`, plugin)).toEqual({ why: "it has no plugins list" });
    expect(addVitePlugin(`export default { plugins: makePlugins() };`, plugin)).toEqual({ why: "its plugins aren't a list Genesis can add to" });
    expect("why" in addVitePlugin(`export default {{`, plugin)).toBe(true);
  });
});

const ROUTES = `import { type RouteConfig, index, layout } from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  // Signed in
  layout("routes/_layout.tsx", [
    index("routes/home.tsx"),
  ]),
] satisfies RouteConfig;
`;

describe("addReactRoute", () => {
  it("adds into a layout's children, and imports route into the existing import", () => {
    const next = ok(addReactRoute(ROUTES, { path: "site-contents/:id", file: "routes/site-contents.$id.tsx", layout: "routes/_layout.tsx" }));
    expect(next).toContain(`import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";`);
    expect(next).toContain(`    index("routes/home.tsx"),\n    route("site-contents/:id", "routes/site-contents.$id.tsx"),\n  ]),`);
    expect(addReactRoute(next, { path: "site-contents/:id", file: "./routes/site-contents.$id.tsx" })).toEqual({ text: next, changed: false });
  });

  it("adds at the top level, and refuses a missing layout or a renamed route", () => {
    expect(ok(addReactRoute(ROUTES, { path: "x", file: "routes/x.tsx" }))).toContain(`  ]),\n  route("x", "routes/x.tsx"),\n] satisfies RouteConfig;`);
    expect(addReactRoute(ROUTES, { path: "x", file: "routes/x.tsx", layout: "routes/nope.tsx" })).toEqual({ why: `it has no layout("routes/nope.tsx", [...])` });
    expect(addReactRoute(`import { route as r } from "@react-router/dev/routes";\nexport default [];\n`, { path: "x", file: "routes/x.tsx" })).toEqual({ why: "it imports route as r" });
  });
});

describe("addToList", () => {
  const NAV = `export const adminItems: NavItem[] = [
  { id: "people", title: "People", path: "/admin/people" },
];
`;
  it("adds a menu entry once", () => {
    const entry = `{ id: "site-contents", title: "Site contents", path: "/site-contents" }`;
    const next = ok(addToList(NAV, "adminItems", entry, "site-contents"));
    expect(next).toContain(`  { id: "people", title: "People", path: "/admin/people" },\n  ${entry},\n];`);
    expect(addToList(next, "adminItems", entry, "site-contents")).toEqual({ text: next, changed: false });
    expect(addToList(NAV, "menu", entry, "x")).toEqual({ why: "it has no menu" });
  });
});

describe("addNamedImport", () => {
  it("adds after a file header when there are no imports, and leaves one that's there", () => {
    expect(addNamedImport(`// Header\nexport const a = 1;\n`, "m", "x")).toBe(`// Header\nimport { x } from "m";\nexport const a = 1;\n`);
    expect(addNamedImport(`import d from "m";\n`, "m", "x")).toBe(`import d, { x } from "m";\n`);
    expect(addNamedImport(`import { x } from "m";\n`, "m", "x")).toBe(`import { x } from "m";\n`);
  });
});
