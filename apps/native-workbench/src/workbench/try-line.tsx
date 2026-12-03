/**
 * The line at the top of every workbench screen: what to try there (its registry `summary`, the
 * same words as its row on the section index), and what just happened: on its own reserved line
 * under the hint (`reserve`), or in the hint's place. The route that opens a screen provides its entry, so no screen repeats its own words.
 *
 * Each screen puts it at the top of its own content rather than the route putting it above the
 * screen: a list must stay the screen's first scroll view for iOS to collapse the large title into
 * the bar, and content above a screen would sit under the transparent header.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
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
  /** What just happened ("Opened Ada Lovelace"): under the hint with `reserve`, else in the hint's place once there is something. */
  last?: string;
  /**
   * Keep the status line's room from the first render, empty until something happens, so text
   * appearing never moves what's below it (or half-collapses a large title). For a screen whose
   * point is its actions; elsewhere the line takes no room until it has something to say.
   */
  reserve?: boolean;
  /** The status line's testID, which a flow reads (`workbench-<id>-last`). */
  lastTestID?: string;
  /** Lines it up with the content's text, in points from the screen's edge. Default 20. */
  inset?: number;
  align?: "left" | "center";
}

export function WorkbenchTry({ last, lastTestID, reserve = false, inset = 20, align = "left" }: WorkbenchTryProps) {
  const entry = useContext(WorkbenchEntry);
  const roles = useThemeRoles();
  // The hint's height, so a status shown in its place (without `reserve`) keeps the block's size.
  const [hintHeight, setHintHeight] = useState(0);
  if (!entry && !last && !reserve) return null;
  // Without `reserve`, what happened replaces the hint in the same place, at least as tall as it
  // was: nothing moves, and no blank line is kept on a screen that seldom reports anything.
  const inPlace = !reserve && Boolean(last);
  return (
    <View style={{ paddingHorizontal: inset, paddingTop: 12, paddingBottom: 8, gap: 4 }}>
      {inPlace ? (
        // At least the hint's measured height (kept while this stays mounted), so nothing below moves.
        <View style={{ minHeight: hintHeight }}>
          <NativeText testID={lastTestID} preset="body-sm" style={{ color: roles.label, textAlign: align }}>
            {last}
          </NativeText>
        </View>
      ) : entry ? (
        <NativeText
          testID={`workbench-${entry.id}-try`}
          preset="body-sm"
          onLayout={(e) => setHintHeight(e.nativeEvent.layout.height)}
          style={{ color: roles.secondaryLabel, textAlign: align }}
        >
          {entry.summary}
        </NativeText>
      ) : null}
      {reserve ? (
        // One line, there from the first render, empty until something happens.
        <NativeText
          testID={lastTestID}
          preset="body-sm"
          numberOfLines={1}
          accessibilityElementsHidden={!last}
          importantForAccessibility={last ? "auto" : "no-hide-descendants"}
          style={{ color: roles.label, textAlign: align, lineHeight: STATUS_LINE, minHeight: STATUS_LINE }}
        >
          {last ?? ""}
        </NativeText>
      ) : null}
    </View>
  );
}
