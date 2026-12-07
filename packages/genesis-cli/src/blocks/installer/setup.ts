/**
 * Which setup an app is: its router and bundler, and where its source and routes live. Genesis
 * installs blocks into the setups it has an adapter for (installer/context.ts); anything else gets
 * the block's printed steps.
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { routerRoot } from "../routes.js";
import type { AppSetup } from "./types.js";

const VITE_CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];

function dependencies(root: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    return { ...pkg.dependencies, ...pkg.devDependencies };
  } catch {
    return {};
  }
}

/** The tanstack router's routes folder: tsr.config.json's routesDirectory, else src/routes or app/routes. */
function tanstackRoutes(root: string): string | null {
  try {
    const dir = (JSON.parse(readFileSync(path.join(root, "tsr.config.json"), "utf8")) as { routesDirectory?: string }).routesDirectory;
    if (dir) return dir.replace(/^\.\//, "").replace(/\/+$/, "");
  } catch {
    // No tsr.config.json: the defaults.
  }
  for (const dir of ["src/routes", "app/routes"]) if (existsSync(path.join(root, dir))) return dir;
  return null;
}

export function detectSetup(root: string): AppSetup {
  const deps = dependencies(root);
  const bundlerConfig = VITE_CONFIGS.find((f) => existsSync(path.join(root, f)));
  const bundler = bundlerConfig ? "vite" : null;
  const withBundler = bundlerConfig ? { bundlerConfig } : {};
  // React Router (framework mode): a route config at app/routes.ts.
  for (const config of ["app/routes.ts", "app/routes.tsx", "src/routes.ts"]) {
    const file = path.join(root, config);
    if (existsSync(file) && readFileSync(file, "utf8").includes("@react-router/dev/routes")) {
      const sourceDir = path.dirname(config);
      return { router: "react-router", bundler, sourceDir, routesDir: `${sourceDir}/routes`, routesConfig: config, ...withBundler };
    }
  }
  if (deps["@tanstack/react-router"]) {
    const routesDir = tanstackRoutes(root);
    if (routesDir) return { router: "tanstack-router", bundler, sourceDir: routesDir.split("/")[0]!, routesDir, ...withBundler };
  }
  const expo = deps["expo-router"] ? routerRoot(root) : null;
  if (expo) return { router: "expo-router", bundler, sourceDir: expo.split("/")[0]!, routesDir: expo, ...withBundler };
  const sourceDir = existsSync(path.join(root, "src")) ? "src" : existsSync(path.join(root, "app")) ? "app" : "src";
  return { router: null, bundler, sourceDir, routesDir: null, ...withBundler };
}
