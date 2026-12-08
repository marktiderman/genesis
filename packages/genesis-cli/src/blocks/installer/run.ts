/**
 * Runs a block's installer (manifest `installer`) against the app's setup and returns the planned
 * changes, or why it can't (the package isn't installed yet, the setup isn't one it supports, the
 * module is broken): then `genesis add` prints the block's steps instead.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { packageDir } from "../discover.js";
import type { BlockManifest } from "../manifest.js";
import { createInstallContext, type InstallConfig, type InstallOp } from "./context.js";
import { detectSetup } from "./setup.js";
import type { AppSetup, BlockInstaller } from "./types.js";

export type InstallerPlan = { ran: true; setup: AppSetup; ops: InstallOp[] } | { ran: false; setup: AppSetup; why: string };

const describe = (setup: AppSetup) => [setup.router ?? "no router Genesis knows", setup.bundler ?? "no bundler Genesis knows"].join(", ");

export async function planInstaller(root: string, manifest: BlockManifest, options: { config?: InstallConfig | null; load?: (file: string) => Promise<unknown> } = {}): Promise<InstallerPlan | null> {
  if (!manifest.installer) return null;
  const setup = detectSetup(root);
  const dir = packageDir(root, manifest.installer.package);
  const file = dir ? path.join(dir, manifest.installer.path) : null;
  if (!file || !existsSync(file)) return { ran: false, setup, why: `${manifest.installer.package} isn't installed yet, so its installer can't run` };
  let installer: BlockInstaller;
  try {
    // Node keeps a module by its URL: the file's hash in it loads the installer an install just put there, not the one before it.
    const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
    const mod = (await (options.load ?? ((f: string) => import(`${pathToFileURL(f).href}?v=${version}`)))(file)) as { default?: BlockInstaller };
    if (!mod.default || typeof mod.default.install !== "function") throw new Error("its default export has no install()");
    installer = mod.default;
  } catch (err) {
    return { ran: false, setup, why: `its installer (${manifest.installer.path}) didn't load: ${(err as Error).message}` };
  }
  const { routers, bundlers } = installer.supports ?? {};
  if (routers && (!setup.router || !routers.includes(setup.router))) return { ran: false, setup, why: `it installs into ${routers.join(" or ")}, and this app is ${describe(setup)}` };
  if (bundlers && (!setup.bundler || !bundlers.includes(setup.bundler))) return { ran: false, setup, why: `it installs into ${bundlers.join(" or ")} apps, and this app is ${describe(setup)}` };
  const { ops, api } = createInstallContext(root, manifest.id, setup, options.config);
  try {
    await installer.install(api);
  } catch (err) {
    return { ran: false, setup, why: `its installer stopped: ${(err as Error).message}` };
  }
  return { ran: true, setup, ops };
}
