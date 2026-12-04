import { describe, expect, it } from "vitest";
import { Pressable, Text } from "react-native";
import { isInteractiveNode, settingsRowSpeech } from "../settings-row";

describe("settings row speech", () => {
  it("sees a control pressed or opened any way as interactive, so a row never swallows it", () => {
    for (const props of [{ onPress: () => {} }, { onLongPress: () => {} }, { onPressIn: () => {} }, { href: "/x" }]) {
      const node = <Pressable {...props}><Text>Team</Text></Pressable>;
      expect(isInteractiveNode(node)).toBe(true);
      expect(settingsRowSpeech("Plan", undefined, node, undefined, false)).toEqual({ label: undefined, group: false });
    }
  });

  it("reads a read-only value with the row, as one element, unless value is empty", () => {
    const node = <Text>4.2.0</Text>;
    expect(settingsRowSpeech("Version", undefined, node, undefined, false)).toEqual({ label: "Version, 4.2.0", group: true });
    // A control whose handlers are inside it: value "" opts out.
    expect(settingsRowSpeech("Version", undefined, node, "", false)).toEqual({ label: undefined, group: false });
    // A pressable row is never grouped.
    expect(settingsRowSpeech("Version", undefined, node, undefined, true).group).toBe(false);
  });
});
