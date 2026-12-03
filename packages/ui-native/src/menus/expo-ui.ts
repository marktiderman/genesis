/**
 * `NativeSystemMenu` — the system long-press menu for `GenesisModules.menu`, on @expo/ui: on iOS
 * SwiftUI's context menu with the row lifted as a rounded preview (`previewCornerRadius`, as iOS
 * lifts a list cell; `MenuView` can't shape it), elsewhere `MenuView` from
 * `@expo/ui/community/menu`. Opt in by importing this subpath and passing it as `modules.menu`;
 * the rest of the package never imports @expo/ui.
 *
 * Needs @expo/ui 58 or later (SwiftUI `ContextMenu`, `Group`, and `contentShape`'s
 * `contextMenuPreview` kind).
 *
 * @stability Beta
 */
export { NativeSystemMenu } from "./native-system-menu";
export type { NativeSystemMenuProps } from "./types";
