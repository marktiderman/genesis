/**
 * NativeSystemMenu off iOS: `MenuView` from `@expo/ui/community/menu` (Compose's dropdown on
 * Android). A lifted preview is iOS's, so `previewCornerRadius` is left out here.
 */
import { MenuView } from "@expo/ui/community/menu";
import type { NativeSystemMenuProps } from "./types";

export function NativeSystemMenu({ previewCornerRadius, shouldOpenOnLongPress = true, ...props }: NativeSystemMenuProps) {
  void previewCornerRadius;
  return <MenuView {...props} style={props.style as never} shouldOpenOnLongPress={shouldOpenOnLongPress} />;
}
