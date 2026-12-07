import { defineConfig } from "tsup";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { buildCatalog } from "./src/blocks/catalog";
import { buildConfigDocs } from "./src/wizard/config-docs";
import { PACKED_GITIGNORE, STARTER_EXCLUDE, walk } from "./src/blocks/walk";

/**
 * What the CLI carries with it, so a published CLI works outside the monorepo:
 * dist/genesis-catalog.json (every Genesis package's version and block
 * manifests), dist/templates (templates/eas, maestro, ci) and dist/starter
 * (the files of apps/genesis-rn-starter an app owns), each the version this
 * CLI is released with.
 */
async function bundleAssets() {
  writeFileSync("dist/genesis-catalog.json", `${JSON.stringify(buildCatalog(".."), null, 2)}\n`);
  // What each genesis.config.json setting means, from the config types' own comments (the wizard's Config view).
  writeFileSync("dist/genesis-config-docs.json", `${JSON.stringify(await buildConfigDocs("."), null, 2)}\n`);
  rmSync("dist/templates", { recursive: true, force: true });
  cpSync("../../templates", "dist/templates", { recursive: true });
  const starter = "../../apps/genesis-rn-starter";
  rmSync("dist/starter", { recursive: true, force: true });
  if (existsSync(starter)) {
    for (const rel of walk(starter, STARTER_EXCLUDE)) {
      const to = `dist/starter/${rel.replace(/(^|\/)\.gitignore$/, `$1${PACKED_GITIGNORE}`)}`;
      mkdirSync(to.replace(/\/[^/]+$/, ""), { recursive: true });
      cpSync(`${starter}/${rel}`, to);
    }
    // The monorepo's pnpm settings (hoisted layout, allowed builds, one React); init drops its workspace list.
    cpSync("../../pnpm-workspace.yaml", "dist/starter/pnpm-workspace.yaml");
  }
  console.log("  assets ✔ catalog, config docs, templates, starter");
}

// Three passes: library code (no shebang), the lint pieces (ESM and CommonJS), the CLI entry (with shebang).
export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
      scaffolder: "src/scaffolder.ts",
      doctor: "src/doctor/index.ts",
      inventory: "src/inventory/index.ts",
      registry: "src/registry/index.ts",
      "registry-opportunities": "src/registry/opportunities/index.ts",
      verify: "src/verify/index.ts",
      vite: "src/vite.ts",
      installer: "src/installer.ts",
      expo: "src/expo.ts",
      // genesis.doctor's plugin and fixes (package.json): loaded by path, like any package's.
      "doctor-sentry": "src/doctor/sentry.ts",
      "fix-sentry": "src/fix/sentry.ts",
    },
    format: ["esm"],
    dts: true,
    splitting: false,
    sourcemap: true,
    // Not tsup's clean: it runs per pass, and its declaration step would delete the other passes' .d.ts files. `build` empties dist first.
    clean: false,
    treeshake: true,
    minify: false,
    target: "es2022",
    outExtension: () => ({ js: ".js" }),
    external: ["commander", "postgres", "jiti", "yaml", /^@marktiderman\//, /^@expo\//, /^@modelcontextprotocol\//, "vite", /^@playwright\//, /^@axe-core\//, "playwright"],
  },
  {
    // The lint pieces apps load from eslint.config.js, which is often CommonJS: built for require and import.
    entry: { eslint: "src/eslint.ts" },
    format: ["esm", "cjs"],
    dts: true,
    shims: true,
    splitting: false,
    sourcemap: true,
    clean: false,
    treeshake: true,
    minify: false,
    target: "es2022",
    outExtension: ({ format }) => ({ js: format === "cjs" ? ".cjs" : ".js" }),
  },
  {
    entry: {
      cli: "src/cli.ts",
    },
    format: ["esm"],
    dts: false,
    splitting: false,
    sourcemap: true,
    clean: false,
    treeshake: true,
    minify: false,
    target: "es2022",
    outExtension: () => ({ js: ".js" }),
    banner: { js: "#!/usr/bin/env node" },
    external: ["commander", "postgres", "jiti", "yaml", /^@marktiderman\//, /^@expo\//, /^@modelcontextprotocol\//, "vite"],
    onSuccess: async () => bundleAssets(),
  },
]);
