/**
 * The line at the top of every workbench screen: what to try there (its registry `summary`, the
 * same words as its row on the section index), and under it what just happened, once something
 * has. The route that opens a screen provides its entry, so no screen repeats its own words.
 *
 * Each screen puts it at the top of its own content rather than the route putting it above the
 * screen: a list must stay the screen's first scroll view for iOS to collapse the large title into
 * the bar, and content above a screen would sit under the transparent header.
 */
import { createContext, useContext, type ReactNode } from "react";
import { View } from "react-native";
import { NativeText, useThemeRoles } from "@marktiderman/genesis-ui-native";
import type { WorkbenchScreen } from "./registry";

const WorkbenchEntry = createContext<WorkbenchScreen | null>(null);

/** Gives a screen its registry entry: the route wraps every screen in it. */
export function WorkbenchEntryProvider({ entry, children }: { entry: WorkbenchScreen; children: ReactNode }) {
  return <WorkbenchEntry.Provider value={entry}>{children}</WorkbenchEntry.Provider>;
}

/** The status line's one line of height, in points. */
const STATUS_LINE = 20;

export interface WorkbenchTryProps {
  /** What just happened ("Opened Ada Lovelace"). With `lastTestID` its line is kept from the start, empty until then. */
  last?: string;
  /** The status line's testID, which a flow reads (`workbench-<id>-last`). */
  lastTestID?: string;
  /** Lines it up with the content's text, in points from the screen's edge. Default 20. */
  inset?: number;
  align?: "left" | "center";
}

export function WorkbenchTry({ last, lastTestID, inset = 20, align = "left" }: WorkbenchTryProps) {
  const entry = useContext(WorkbenchEntry);
  const roles = useThemeRoles();
  if (!entry && !lastTestID) return null;
  return (
    <View style={{ paddingHorizontal: inset, paddingTop: 12, paddingBottom: 8, gap: 4 }}>
      {entry ? (
        <NativeText testID={`workbench-${entry.id}-try`} preset="body-sm" style={{ color: roles.secondaryLabel, textAlign: align }}>
          {entry.summary}
        </NativeText>
      ) : null}
      {lastTestID ? (
        // Its line is there from the first render, empty until something happens, and holds one
        // line: text appearing never moves what's below it (or half-collapses a large title).
        <NativeText
          testID={lastTestID}
          preset="body-sm"
          numberOfLines={1}
          accessibilityElementsHidden={!last}
          importantForAccessibility={last ? "auto" : "no-hide-descendants"}
          style={{ color: roles.label, textAlign: align, lineHeight: STATUS_LINE, height: STATUS_LINE }}
        >
          {last ?? ""}
        </NativeText>
      ) : null}
    </View>
  );
}
