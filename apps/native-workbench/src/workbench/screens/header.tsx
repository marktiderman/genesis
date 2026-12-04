/**
 * Standards: the stack's native header from inside the screen (ScreenContainer `header`): a
 * large title that collapses as the list scrolls, the system search field and native header
 * buttons; and a drill-down's standard title.
 */
import { useMemo, useState } from "react";
import { router, type Href } from "expo-router";
import { View } from "react-native";
import { NativeListItem, NativeListItemDivider, NativeText, useThemeRoles } from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";
import { SAMPLE_MESSAGES } from "../sample-data";

function HeaderLarge() {
  const [query, setQuery] = useState("");
  const header = useMemo(
    () => ({
      headerTitle: "Native header",
      search: { placeholder: "Search names", onChangeText: (e: { nativeEvent: { text: string } }) => setQuery(e.nativeEvent.text) },
      headerRightItems: () => [{ type: "button", label: "Drill in", onPress: () => router.push("/standards/header-drilldown" as Href) }],
    }),
    [],
  );
  const roles = useThemeRoles();
  const rows = SAMPLE_MESSAGES.filter((r) => !query || r.from.toLowerCase().includes(query.toLowerCase()));
  const open = () => router.push("/standards/header-drilldown" as Href);
  return (
    <ScreenContainer header={header} scroll testID="workbench-header-large" style={{ backgroundColor: roles.groupedBackground }}>
      <WorkbenchTry inset={32} />
      {/* A real list under the header: an inset grouped card of rows that open the drill-down. */}
      {rows.length ? (
        <View style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 26, overflow: "hidden", backgroundColor: roles.surface }}>
          {rows.map((r, i) => (
            <View key={r.id}>
              {i ? <NativeListItemDivider className="ml-4" /> : null}
              <NativeListItem title={r.from} showChevron onPress={open} className="bg-transparent" testID={`workbench-header-large-row-${r.id}`} />
            </View>
          ))}
        </View>
      ) : (
        <NativeText style={{ padding: 20, textAlign: "center", opacity: 0.7 }}>No names match.</NativeText>
      )}
    </ScreenContainer>
  );
}

function HeaderDrilldown() {
  const header = useMemo(() => ({ headerTitle: "Drill-down", large: false }), []);
  return (
    <ScreenContainer header={header} scroll testID="workbench-header-drilldown">
      <WorkbenchTry />
      <NativeText style={{ padding: 20 }}>A standard title, and the stack’s own back button and edge swipe.</NativeText>
    </ScreenContainer>
  );
}

export const headerLarge: WorkbenchScreen = {
  id: "header-large",
  title: "Native header: large title, search, buttons",
  summary: "Scroll to shrink the title into the bar; pull down to search; tap Drill in.",
  section: "Standards",
  package: "genesis-ui-native",
  covers: ["ScreenContainer", "composeHeaderOptions"],
  screen: HeaderLarge,
};

export const headerDrilldown: WorkbenchScreen = {
  id: "header-drilldown",
  title: "Native header: drill-down",
  summary: "Go back with the back button or a swipe from the left edge.",
  section: "Standards",
  package: "genesis-ui-native",
  covers: ["ScreenContainer"],
  screen: HeaderDrilldown,
};
