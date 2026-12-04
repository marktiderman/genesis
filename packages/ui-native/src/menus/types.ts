import type { ReactNode } from "react";
import type { GenesisMenuAction } from "../native-modules";

/** What Genesis passes `GenesisModules.menu`: NativeSystemMenu takes exactly these. */
export interface NativeSystemMenuProps {
  title?: string;
  actions: GenesisMenuAction[];
  onPressAction?: (event: { nativeEvent: { event: string } }) => void;
  shouldOpenOnLongPress?: boolean;
  /** iOS: the corner radius of the row lifted as the menu's preview. */
  previewCornerRadius?: number;
  style?: unknown;
  testID?: string;
  children?: ReactNode;
}
