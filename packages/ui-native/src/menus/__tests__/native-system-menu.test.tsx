// @feat:row-actions
// NativeSystemMenu: on iOS MenuView's tree with the trigger in a Group that rounds the lifted
// preview; elsewhere MenuView itself. The SwiftUI views are stood in for by DOM elements that
// show their props, so the tree's shape is what's checked (its drawing is the Simulator's).
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { el } = vi.hoisted(() => ({ el: (name: string) =>
  function Stub({ children, modifiers, ...props }: Record<string, unknown> & { children?: ReactNode; modifiers?: unknown }) {
    const attrs: Record<string, string> = { "data-el": name };
    for (const [k, v] of Object.entries(props)) if (typeof v !== "function" && v !== undefined) attrs[`data-${k.toLowerCase()}`] = typeof v === "string" ? v : JSON.stringify(v);
    if (modifiers) attrs["data-modifiers"] = JSON.stringify(modifiers);
    const onPress = (props as { onPress?: () => void }).onPress;
    return (
      <div {...attrs} {...(onPress ? { onClick: onPress } : {})}>
        {children}
      </div>
    );
  } }));

vi.mock("@expo/ui/swift-ui", () => {
  const ContextMenu = Object.assign(el("ContextMenu"), { Trigger: el("Trigger"), Items: el("Items"), Preview: el("Preview") });
  return { Host: el("Host"), ContextMenu, Group: el("Group"), RNHostView: el("RNHostView"), Section: el("Section"), Button: el("Button") };
});
vi.mock("@expo/ui/swift-ui/modifiers", () => ({
  contentShape: (shape: object, kind?: string) => ({ $type: "contentShape", ...shape, kind: kind ? [kind] : undefined }),
  disabled: (d: boolean) => ({ $type: "disabled", disabled: d }),
  shapes: { roundedRectangle: (p: object) => ({ shape: "roundedRectangle", ...p }) },
}));
vi.mock("@expo/ui/community/menu", () => ({ MenuView: el("MenuView") }));

import { NativeSystemMenu as IOSMenu } from "../native-system-menu.ios";
import { NativeSystemMenu as OtherMenu } from "../native-system-menu";

afterEach(cleanup);

const actions = [
  { id: "pin", title: "Pin", image: "pin" },
  { id: "delete", title: "Delete", attributes: { destructive: true } },
  { id: "off", title: "Off", attributes: { disabled: true } },
];

const q = (name: string) => document.querySelector(`[data-el="${name}"]`) as HTMLElement;

describe("NativeSystemMenu", () => {
  it("on iOS builds MenuView's tree, the trigger in a Group that rounds the lifted preview", () => {
    const onPressAction = vi.fn();
    render(
      <IOSMenu title="Sam" actions={actions} onPressAction={onPressAction} shouldOpenOnLongPress previewCornerRadius={12} style={{ width: 300 }} testID="m">
        <span data-testid="row" />
      </IOSMenu>,
    );
    // Host › ContextMenu › Trigger › Group › RNHostView(matchContents, boundedByHost) › the row: MenuView's
    // Host › ContextMenu › Trigger › RNHostView, with only the Group between (it lays nothing out).
    expect(q("Host").dataset.ignoresafearea).toBe("all");
    expect(q("Host").dataset.style).toBe(JSON.stringify({ width: 300 }));
    expect(q("Host").dataset.testid).toBe("m");
    const group = q("Group");
    expect(group.parentElement!.dataset.el).toBe("Trigger");
    expect(q("RNHostView").parentElement).toBe(group);
    expect(q("RNHostView").dataset.matchcontents).toBe("true");
    expect(q("RNHostView").dataset.boundedbyhost).toBe("true");
    expect(q("RNHostView").contains(screen.getByTestId("row"))).toBe(true);
    expect(JSON.parse(group.dataset.modifiers!)).toEqual([{ $type: "contentShape", shape: "roundedRectangle", cornerRadius: 12, kind: ["contextMenuPreview"] }]);
    // The actions: in a titled section, an SF Symbol, destructive in red, a disabled one dimmed; each runs by id.
    const buttons = [...document.querySelectorAll('[data-el="Button"]')] as HTMLElement[];
    expect(buttons.map((b) => b.dataset.label)).toEqual(["Pin", "Delete", "Off"]);
    expect(q("Section").dataset.title).toBe("Sam");
    expect(buttons[0]!.dataset.systemimage).toBe("pin");
    expect(buttons[1]!.dataset.role).toBe("destructive");
    expect(JSON.parse(buttons[2]!.dataset.modifiers!)).toEqual([{ $type: "disabled", disabled: true }]);
    fireEvent.click(buttons[1]!);
    expect(onPressAction).toHaveBeenCalledWith({ nativeEvent: { event: "delete" } });
  });

  it("on iOS without a radius leaves the Group unshaped (the system's own preview)", () => {
    render(
      <IOSMenu actions={actions}>
        <span />
      </IOSMenu>,
    );
    expect(q("Group").dataset.modifiers).toBeUndefined();
    expect(q("Section")).toBeNull();
  });

  it("elsewhere is MenuView, without the iOS-only preview radius", () => {
    render(
      <OtherMenu title="Sam" actions={actions} previewCornerRadius={12} testID="m">
        <span data-testid="row" />
      </OtherMenu>,
    );
    const menu = q("MenuView");
    expect(menu.dataset.previewcornerradius).toBeUndefined();
    expect(menu.dataset.shouldopenonlongpress).toBe("true");
    expect(menu.dataset.title).toBe("Sam");
    expect(menu.contains(screen.getByTestId("row"))).toBe(true);
  });
});
