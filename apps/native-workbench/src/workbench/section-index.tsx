import { useMemo } from "react";
import { router, type Href } from "expo-router";
import { View } from "react-native";
import { NativeListItem, NativeListItemDivider, NativeText, useThemeRoles } from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { workbenchScreens, type WorkbenchSection } from "./registry";

/** The route segment of each section's tab. */
export const SECTION_ROUTE: Record<WorkbenchSection, string> = {
  Standards: "standards",
  Components: "components",
  Layouts: "layouts",
  Messages: "messages",
};

const SECTION_INTRO: Record<WorkbenchSection, string> = {
  Standards: "How every Genesis app behaves on iOS: the header, the tab bar, a row's actions and the way back.",
  Components: "The pieces screens are made of, with sample data you can touch.",
  Layouts: "Whole pages built from the pieces.",
  Messages: "The inbox and the conversation.",
};

/** A group's heading: what the package is to a person, not its npm name. */
export const PACKAGE_NAMES: Record<string, string> = {
  "genesis-ui-native": "Interface",
  "genesis-native": "App",
  "genesis-chat": "Chat",
};

/** UIKit's inset grouped margin and, from iOS 26, its corner radius. */
const GROUP_MARGIN = 16;
const GROUP_RADIUS = 26;

/**
 * A section's tab: its screens, grouped by the package that ships them, each group an inset
 * grouped card as Settings draws one, with a line between rows and none after the last.
 */
export function SectionIndex({ section }: { section: WorkbenchSection }) {
  const roles = useThemeRoles();
  const header = useMemo(() => ({ headerTitle: section }), [section]);
  const screens = workbenchScreens.filter((s) => s.section === section);
  const packages = [...new Set(screens.map((s) => s.package))];
  const route = SECTION_ROUTE[section];
  return (
    <ScreenContainer header={header} scroll testID={`workbench-${route}`} style={{ backgroundColor: roles.groupedBackground }}>
      <View style={{ flexGrow: 1, backgroundColor: roles.groupedBackground, paddingBottom: 24 }}>
        <NativeText style={{ paddingHorizontal: GROUP_MARGIN * 2, paddingTop: 8, color: roles.secondaryLabel }}>{SECTION_INTRO[section]}</NativeText>
        {packages.map((pkg) => {
          const rows = screens.filter((s) => s.package === pkg);
          return (
            <View key={pkg} testID={`workbench-${route}-${pkg}`} style={{ marginTop: 24 }}>
              {/* One group needs no heading. */}
              {packages.length > 1 ? (
                <NativeText
                  accessibilityRole="header"
                  style={{ paddingHorizontal: GROUP_MARGIN * 2, paddingBottom: 6, fontSize: 13, lineHeight: 18, color: roles.secondaryLabel, textTransform: "uppercase" }}
                >
                  {PACKAGE_NAMES[pkg] ?? pkg}
                </NativeText>
              ) : null}
              <View style={{ marginHorizontal: GROUP_MARGIN, borderRadius: GROUP_RADIUS, overflow: "hidden", backgroundColor: roles.surface }}>
                {rows.map((s, i) => (
                  <View key={s.id}>
                    {i ? <NativeListItemDivider className="ml-4" /> : null}
                    <NativeListItem
                      title={s.title}
                      subtitle={s.summary}
                      subtitleLines={null}
                      showChevron
                      className="bg-transparent"
                      onPress={() => router.push(`/${route}/${s.id}` as Href)}
                      testID={`workbench-open-${s.id}`}
                    />
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </ScreenContainer>
  );
}
