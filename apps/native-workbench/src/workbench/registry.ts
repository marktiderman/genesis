/**
 * The workbench's registry: every screen that shows a Genesis native feature, by section. A
 * package with a native surface adds its screens here (a file in `screens/`, one line below), and
 * `covers` names the exports each screen shows, so `check:workbench-coverage` can tell which
 * exported native components and layouts still have no screen.
 *
 * Each screen has a Maestro flow in `.maestro/workbench/<id>.yaml` that proves it on a device
 * (`pnpm workbench:prove`); the screen's testIDs are `workbench-<id>-…`.
 */
import type { ComponentType } from "react";
import { componentsBoard } from "./screens/board";
import { componentsCards, componentsControls, componentsFeedback } from "./screens/components";
import { headerDrilldown, headerLarge } from "./screens/header";
import { layoutsDetailPage, layoutsSettingsPage } from "./screens/layouts";
import { messagesChatTour } from "./screens/chat-tour";
import { componentsForms } from "./screens/forms";
import { layoutsResourceList } from "./screens/lists";
import { componentsNotifications } from "./screens/notifications";
import { componentsPush } from "./screens/push";
import { standardsTheme } from "./screens/theme";
import { messagesBubbles, messagesChatDetails, messagesChatInbox, messagesInbox, messagesLook } from "./screens/messages";
import { placeExit } from "./screens/place-exit";
import { previewScreen } from "./screens/preview-screen";
import { rowActionsItems, rowActionsList } from "./screens/row-actions";
import { tabBarHidden } from "./screens/tab-bar";

export type WorkbenchSection = "Standards" | "Components" | "Layouts" | "Messages";

export interface WorkbenchScreen {
  /** URL-safe, unique: the route is `/<section>/<id>` (section-index.tsx, SECTION_ROUTE). */
  id: string;
  title: string;
  /**
   * What to try, in one short plain line (under about 80 characters): "Swipe a row left or right;
   * long-press for the menu". No component or prop names: those go in `covers`. It shows on the
   * section index and at the top of the screen (`WorkbenchTry`, try-line.tsx).
   */
  summary: string;
  section: WorkbenchSection;
  /** The Genesis package the screen exercises. */
  package: string;
  /** The exports it shows (`NativeSwipeRow`, `ScreenContainer`…): the coverage check reads these. */
  covers: readonly string[];
  /** The screen. It sets its own header (ScreenContainer `header`). */
  screen: ComponentType;
}

export const workbenchScreens: readonly WorkbenchScreen[] = [
  rowActionsList,
  rowActionsItems,
  headerLarge,
  headerDrilldown,
  tabBarHidden,
  placeExit,
  previewScreen,
  standardsTheme,
  componentsControls,
  componentsFeedback,
  componentsCards,
  componentsBoard,
  componentsForms,
  componentsNotifications,
  componentsPush,
  layoutsSettingsPage,
  layoutsDetailPage,
  layoutsResourceList,
  messagesChatTour,
  messagesInbox,
  messagesBubbles,
  messagesChatInbox,
  messagesLook,
  messagesChatDetails,
];

export const WORKBENCH_SECTIONS: readonly WorkbenchSection[] = ["Standards", "Components", "Layouts", "Messages"];

export function workbenchScreen(id: string): WorkbenchScreen | undefined {
  return workbenchScreens.find((s) => s.id === id);
}
