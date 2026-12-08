/**
 * `@marktiderman/genesis-cli/installer`: the contract a block's installer is written against
 * (blocks/installer/types.ts). A package's block names its installer in `genesis.blocks.<id>.installer`.
 */
export { defineBlockInstaller } from "./blocks/installer/types.js";
export type { AppSetup, BlockInstaller, InstallApp, InstallBundler, InstallFetch, InstallImport, InstallMenuItem, InstallRoute, InstallRouter, InstallServerRoute, InstallSupports, InstallVitePlugin } from "./blocks/installer/types.js";
export type { InstallConfig, InstallGuard, InstallOp } from "./blocks/installer/context.js";
