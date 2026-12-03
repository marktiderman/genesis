/**
 * NativeSystemMenu on iOS: the system context menu (SwiftUI's `contextMenu`, through @expo/ui's
 * `ContextMenu`) around a row, the same tree `MenuView` from `@expo/ui/community/menu` builds
 * (`Host` › `ContextMenu` › `Trigger` › `RNHostView matchContents boundedByHost`), with one
 * addition: the trigger sits in a SwiftUI `Group` carrying
 * `contentShape(roundedRectangle(previewCornerRadius), "contextMenuPreview")`, so the row lifts as
 * a rounded preview, as iOS lifts a list cell. `Group` lays nothing out (@expo/ui's `GroupView`:
 * "Group does not size its children"), so the row is sized exactly as under `MenuView`. The
 * modifier is on the trigger, inside `.contextMenu`, where SwiftUI reads a preview's shape.
 */
import { Button, ContextMenu, Group, Host, RNHostView, Section } from "@expo/ui/swift-ui";
import { contentShape, disabled, shapes } from "@expo/ui/swift-ui/modifiers";
import type { NativeSystemMenuProps } from "./types";

export function NativeSystemMenu({ title, actions, onPressAction, previewCornerRadius, shouldOpenOnLongPress = true, style, testID, children }: NativeSystemMenuProps) {
  void shouldOpenOnLongPress; // A row's menu always opens on long press, as MenuView's `shouldOpenOnLongPress` does.
  const items = actions.map((action) => (
    <Button
      key={action.id}
      label={action.title}
      {...(action.image ? { systemImage: action.image as never } : {})}
      {...(action.attributes?.destructive ? { role: "destructive" as const } : {})}
      {...(action.attributes?.disabled ? { modifiers: [disabled(true)] } : {})}
      onPress={() => onPressAction?.({ nativeEvent: { event: action.id } })}
    />
  ));
  const shape = previewCornerRadius ? [contentShape(shapes.roundedRectangle({ cornerRadius: previewCornerRadius }), "contextMenuPreview")] : undefined;
  return (
    <Host style={style as never} {...(testID ? { testID } : {})} ignoreSafeArea="all">
      <ContextMenu>
        <ContextMenu.Trigger>
          <Group {...(shape ? { modifiers: shape } : {})}>
            <RNHostView matchContents boundedByHost>
              <>{children}</>
            </RNHostView>
          </Group>
        </ContextMenu.Trigger>
        <ContextMenu.Items>{title ? <Section title={title}>{items}</Section> : items}</ContextMenu.Items>
      </ContextMenu>
    </Host>
  );
}
