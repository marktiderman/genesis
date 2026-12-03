/**
 * Standards: a row's actions, the iOS way from one list (ADR 0028): behind a swipe (leading,
 * trailing, a full swipe for the first of a side), in the system long-press menu, and as
 * VoiceOver's actions. What ran shows in the line under the header, so a flow can read it.
 */
import { Children, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { DataProviderRoot } from "@marktiderman/genesis-core/provider";
import { defineView } from "@marktiderman/genesis-core/resource-view";
import type { RowSwipeAction } from "@marktiderman/genesis-core/row-actions";
import { NativeListItem, NativeListItemDivider, NativeRowActions, NativeText, useThemeRoles } from "@marktiderman/genesis-ui-native";
import { NativeResourceView } from "@marktiderman/genesis-ui-native/data";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";
import { sampleMessages, sampleProvider, type SampleMessage } from "../sample-data";

const MESSAGE_ACTIONS = [
  { name: "read", label: "Read", swipe: { side: "leading", full: true }, icon: "mail-open", tone: "info" },
  { name: "pin", label: "Pin", swipe: "leading", icon: "pin", accent: "orange" },
  { name: "mute", label: "Hide Alerts", swipe: "trailing", icon: "bell-off", accent: "purple" },
  { name: "archive", label: "Archive", swipe: { side: "trailing", full: true }, icon: "archive", tone: "neutral" },
  // No `swipe`: the long-press menu and VoiceOver only.
  { name: "note", label: "Add Note", icon: "edit" },
] as const;

const messagesView = defineView<typeof sampleMessages, SampleMessage>(sampleMessages, {
  columns: { default: ["from", "subject"] },
  actions: MESSAGE_ACTIONS,
});

/** An action's label by its name, for the status line: "Read: Ada Lovelace", not its id. */
const actionLabel = (name: string) => MESSAGE_ACTIONS.find((a) => a.name === name)?.label ?? name;


function RowActionsList() {
  const provider = useMemo(() => sampleProvider(), []);
  const [last, setLast] = useState("");
  const header = useMemo(() => ({ headerTitle: "Row actions" }), []);
  return (
    <ScreenContainer header={header} testID="workbench-row-actions-list">
      <DataProviderRoot provider={provider}>
        {/* The line goes in the list's own header: the list must be the screen's first view, or
            iOS can't find the scroll view to collapse the large title into. */}
        <NativeResourceView
          view={messagesView}
          // What to try and what ran, lined up with the rows' text: the list's rows sit in a card 16pt in, and their text 16pt more.
          header={<WorkbenchTry last={last} lastTestID="workbench-row-actions-list-last" reserve inset={16} />}
          can={() => false}
          title={false}
          searchable={false}
          onAction={(name, row) => setLast(`${actionLabel(name)}: ${(row as SampleMessage).from}`)}
          onRowPress={(row) => setLast(`Opened ${row.from}`)}
          testID="workbench-row-actions-list-view"
        />
      </DataProviderRoot>
    </ScreenContainer>
  );
}

function itemActions(say: (what: string) => void): RowSwipeAction[] {
  return [
    { id: "unread", label: "Unread", icon: "message-unread", accent: "blue", swipe: { side: "leading", full: true }, onPress: () => say("Unread") },
    { id: "pin", label: "Pin", icon: "pin", accent: "orange", swipe: { side: "leading" }, onPress: () => say("Pin") },
    { id: "alerts", label: "Hide Alerts", icon: "bell-off", accent: "purple", onPress: () => say("Hide Alerts") },
    { id: "delete", label: "Delete", icon: "trash", destructive: true, confirms: true, swipe: { side: "trailing", full: true }, onPress: () => say("Delete") },
  ];
}

/** The inset grouped card the rows sit in, as Settings draws a group: rows with a line between each. */
function GroupCard({ children }: { children: ReactNode }) {
  const roles = useThemeRoles();
  const rows = Children.toArray(children);
  return (
    <View style={{ marginHorizontal: 16, borderRadius: 26, overflow: "hidden", backgroundColor: roles.surface }}>
      {rows.map((row, i) => (
        <View key={i}>
          {i ? <NativeListItemDivider className="ml-4" /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

function RowActionsItems() {
  const [last, setLast] = useState("");
  const actions = useMemo(() => itemActions((what) => setLast(`Last action: ${what}`)), []);
  const header = useMemo(() => ({ headerTitle: "List item actions", large: false }), []);
  const roles = useThemeRoles();
  return (
    <ScreenContainer header={header} scroll testID="workbench-row-actions-items" style={{ backgroundColor: roles.groupedBackground }}>
      <WorkbenchTry last={last} lastTestID="workbench-row-actions-items-last" reserve inset={32} />
      <GroupCard>
        <NativeListItem title="Fill (default)" subtitle="Swipe either way; long-press for the menu" actions={actions} onPress={() => setLast("Opened fill")} className="bg-transparent" testID="workbench-row-actions-items-fill" />
        <NativeListItem title="Round" subtitle="Round buttons; the row becomes a pill while open" actions={actions} actionsAppearance="round" onPress={() => setLast("Opened round")} className="bg-transparent" testID="workbench-row-actions-items-round" />
        <NativeRowActions
          actions={actions}
          title="With a peek"
          preview={() => <NativeText testID="workbench-row-actions-items-peek" style={{ padding: 16 }}>A preview of the row above its menu.</NativeText>}
          testID="workbench-row-actions-items-peek-actions"
        >
          <NativeListItem title="With a peek" subtitle="Long-press to see a preview" onPress={() => setLast("Opened peek")} className="bg-transparent" testID="workbench-row-actions-items-peek-row" />
        </NativeRowActions>
      </GroupCard>
      <View style={{ height: 400 }} />
    </ScreenContainer>
  );
}

export const rowActionsList: WorkbenchScreen = {
  id: "row-actions-list",
  title: "Row actions on a list",
  summary: "Swipe a row left or right, all the way to run it; long-press for the menu.",
  section: "Standards",
  package: "genesis-ui-native",
  covers: ["NativeResourceView", "NativeSwipeRow", "NativeSystemMenuRow"],
  screen: RowActionsList,
};

export const rowActionsItems: WorkbenchScreen = {
  id: "row-actions-items",
  title: "Row actions on list items",
  summary: "Swipe each row to compare button styles; long-press the last for a preview.",
  section: "Standards",
  package: "genesis-ui-native",
  covers: ["NativeListItem", "NativeRowActions", "NativeContextMenu"],
  screen: RowActionsItems,
};
