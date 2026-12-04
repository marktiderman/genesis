/**
 * Standards: a place that hides the tab bar for its whole stack goes back to where the person
 * came from (createPlaceExit). Here the place is this screen: it remembers the last path outside it.
 */
import { useMemo } from "react";
import { NativeText } from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { workbenchExit } from "../place-exit-path";
import { WorkbenchTry } from "../try-line";
import { workbenchScreen, type WorkbenchScreen, type WorkbenchSection } from "../registry";

const titleOf = (id: string) => workbenchScreen(id)?.title;

/** The tabs' routes and their names: the exit is named as the person knows it, not by its path. */
const TAB_NAMES: Record<string, WorkbenchSection> = { standards: "Standards", components: "Components", layouts: "Layouts", messages: "Messages" };

/** A path's screen name: its tab's name for a tab, else the screen's own title. */
export function exitName(path: string, title: (id: string) => string | undefined): string {
  const [tab, id] = path.split("/").filter(Boolean);
  const section = tab ? TAB_NAMES[tab] : undefined;
  if (!section) return "Standards";
  return (id && title(id)) || section;
}

function PlaceExit() {
  const header = useMemo(() => ({ headerTitle: "Place exit", large: false }), []);
  const path = workbenchExit.exitPath("/");
  return (
    <ScreenContainer header={header} scroll testID="workbench-place-exit">
      <WorkbenchTry />
      <NativeText testID="workbench-place-exit-path" style={{ padding: 20 }}>
        Back goes to {exitName(path, titleOf)}.
      </NativeText>
    </ScreenContainer>
  );
}

export const placeExit: WorkbenchScreen = {
  id: "place-exit",
  title: "Place exit",
  summary: "Open it from any screen, then check where Back will take you.",
  section: "Standards",
  package: "genesis-ui-native",
  covers: ["createPlaceExit"],
  screen: PlaceExit,
};
