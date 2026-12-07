/**
 * A block's installer: what `genesis add <block>` runs to put the block into an app, the way a
 * WordPress plugin's activation sets itself up. The block says which setups it installs into
 * (`supports`) and what to do (`install`); Genesis detects the app's setup and gives it an install
 * API whose writes go through an adapter for that setup (a router, a bundler). Nothing is written
 * while it runs: every call is a planned change, shown by `--dry-run` and written after the plan
 * is accepted. In a setup the block doesn't support, Genesis prints the block's `steps` instead.
 *
 * An installer is a plain ES module in the block's package, named by the manifest
 * (`genesis.blocks.<id>.installer`), whose default export is a `BlockInstaller`:
 *
 *   export default {
 *     supports: { routers: ["react-router", "tanstack-router"], bundlers: ["vite"] },
 *     install(app) {
 *       app.addVitePlugin({ from: "@marktiderman/genesis-cli/vite", name: "genesisRegistry" });
 *       app.addRoute({ path: "/site-contents", title: "Site contents", signedIn: true, imports: [...], body: "..." });
 *     },
 *   };
 */

/** The web and native routers Genesis installs screens into. */
export type InstallRouter = "react-router" | "tanstack-router" | "expo-router";
/** The bundlers Genesis edits the config of. */
export type InstallBundler = "vite";

/** What Genesis found in the app. */
export interface AppSetup {
  router: InstallRouter | null;
  bundler: InstallBundler | null;
  /** App-relative folder the app's source lives in (`app`, `src`). */
  sourceDir: string;
  /** App-relative folder of route files (`app/routes`, `src/routes`, `app`). */
  routesDir: string | null;
  /** React Router's route config (`app/routes.ts`). */
  routesConfig?: string;
  /** The bundler's config file (`vite.config.ts`). */
  bundlerConfig?: string;
}

export interface InstallSupports {
  routers?: InstallRouter[];
  bundlers?: InstallBundler[];
}

/** One import line a screen needs: `import { a, b } from "from"`, or `import x from "from"` with `default`. */
export interface InstallImport {
  from: string;
  names?: string[];
  default?: string;
}

export interface InstallRoute {
  /** The URL path, e.g. `/site-contents`. Static segments only. */
  path: string;
  /** Shown in the plan and in the steps. */
  title: string;
  /** Under the app's signed-in layout (genesis.config.json `install.signedIn`). */
  signedIn?: boolean;
  /** What the screen file imports; module ids starting `~/` are under the app's source folder. */
  imports?: InstallImport[];
  /** The screen component's body: statements ending in a `return` of JSX. */
  body: string;
}

export interface InstallVitePlugin {
  /** The module it's imported from. */
  from: string;
  /** The named export. */
  name: string;
  /** How it's called in `plugins`: default `name()`. */
  call?: string;
}

/** The install API a block's installer gets. Every method plans a change; nothing is written while it runs. */
export interface InstallApp {
  readonly setup: AppSetup;
  /** The block being installed. */
  readonly block: string;
  /** Add a screen at a URL, written as the app's router expects. */
  addRoute(route: InstallRoute): void;
  /** Add a plugin to the bundler's config (an import, and a call in `plugins`). */
  addVitePlugin(plugin: InstallVitePlugin): void;
  /** Add a `/// <reference types>` line to the app's Genesis types file. */
  addTypes(reference: string): void;
  /** Add a file (app-relative), owned by the block: upgrade keeps it current unless the app changed it. */
  addFile(path: string, content: string): void;
  /** A file under the app's source folder: `source("lib/site.ts")` is `app/lib/site.ts` or `src/lib/site.ts`. */
  source(path: string): string;
  /** Something only the person can do. */
  step(text: string): void;
}

export interface BlockInstaller {
  supports?: InstallSupports;
  install(app: InstallApp): void | Promise<void>;
}

/** Types an installer written in TypeScript; plain JS installers export the object as it is. */
export function defineBlockInstaller(installer: BlockInstaller): BlockInstaller {
  return installer;
}
