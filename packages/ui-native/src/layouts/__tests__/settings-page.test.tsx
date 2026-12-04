// @feat:native-layouts
import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  SettingsPage,
  getSettingsPageStackOptions,
} from "../settings-page";
import { NativeSwitch } from "../../components/switch";
import { NativeSettingsRow, NativeToggleRow } from "../../components/settings-row";

describe("SettingsPage", () => {
  it("renders sectioned rows", () => {
    render(
      <SettingsPage
        testID="settings"
        sections={[
          {
            id: "account",
            title: "Account",
            rows: [
              { id: "name", title: "Name", subtitle: "Mark" },
              { id: "email", title: "Email", subtitle: "mark@x.com" },
            ],
          },
          {
            id: "prefs",
            title: "Preferences",
            rows: [{ id: "theme", title: "Theme", showChevron: true }],
          },
        ]}
      />,
    );
    expect(screen.getByTestId("settings-section-account")).toBeTruthy();
    expect(screen.getByTestId("settings-section-prefs")).toBeTruthy();
    expect(screen.getByTestId("settings-row-name")).toBeTruthy();
    expect(screen.getByTestId("settings-row-email")).toBeTruthy();
    expect(screen.getByTestId("settings-row-theme")).toBeTruthy();
  });

  it("invokes row onPress when pressed", () => {
    const onPress = vi.fn();
    render(
      <SettingsPage
        testID="settings"
        sections={[
          {
            id: "s1",
            rows: [{ id: "r1", title: "Logout", onPress }],
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByTestId("settings-row-r1"));
    expect(onPress).toHaveBeenCalled();
  });

  it("renders dangerousActions footer with destructive buttons", () => {
    const signOut = vi.fn();
    const deleteAcct = vi.fn();
    render(
      <SettingsPage
        testID="settings"
        sections={[
          { id: "s1", rows: [{ id: "r1", title: "Item" }] },
        ]}
        dangerousActions={[
          { label: "Sign out", onPress: signOut },
          {
            label: "Delete account",
            onPress: deleteAcct,
            emphasized: true,
          },
        ]}
      />,
    );
    expect(screen.getByTestId("settings-dangerous-actions")).toBeTruthy();
    fireEvent.click(screen.getByTestId("settings-danger-sign-out"));
    expect(signOut).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("settings-danger-delete-account"));
    expect(deleteAcct).toHaveBeenCalled();
  });

  it("section title is omitted when not provided", () => {
    render(
      <SettingsPage
        testID="settings"
        sections={[
          {
            id: "untitled",
            rows: [{ id: "r1", title: "Item" }],
          },
        ]}
      />,
    );
    expect(screen.queryByTestId("settings-section-untitled-header")).toBeNull();
  });
});

describe("getSettingsPageStackOptions", () => {
  it("defaults to large=true and scrollEdgeBehavior=match", () => {
    const opts = getSettingsPageStackOptions({});
    expect(opts.headerLargeTitle).toBe(true);
    expect(opts.title).toBe("Settings");
  });

  it("overrides default title via headerTitle prop", () => {
    const opts = getSettingsPageStackOptions({ headerTitle: "Profile" });
    expect(opts.title).toBe("Profile");
  });
});

describe("SettingsPage switches", () => {
  it("names a switch in a row with the row's title, as a switch with its state", () => {
    render(
      <SettingsPage
        sections={[
          {
            id: "n",
            rows: [
              { id: "email", title: "Email digest", trailing: <NativeSwitch testID="sw" checked={false} onCheckedChange={() => {}} /> },
              { id: "own", title: "Push", trailing: <NativeSwitch testID="own" accessibilityLabel="Push alerts" checked onCheckedChange={() => {}} /> },
            ],
          },
        ]}
      />,
    );
    const sw = screen.getByTestId("sw");
    expect(sw.getAttribute("role")).toBe("switch");
    expect(sw.getAttribute("aria-label")).toBe("Email digest");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    // The switch's own name wins over the row's.
    expect(screen.getByTestId("own").getAttribute("aria-label")).toBe("Push alerts");
  });

  it("NativeSettingsRow names its switch too", () => {
    render(
      <NativeSettingsRow label="Hide alerts">
        <NativeSwitch testID="sw" checked onCheckedChange={() => {}} />
      </NativeSettingsRow>,
    );
    expect(screen.getByTestId("sw").getAttribute("aria-label")).toBe("Hide alerts");
  });
});

describe("NativeToggleRow is one switch", () => {
  it("names the row and hides the switch inside it, so VoiceOver stops once", () => {
    render(<NativeToggleRow label="Weekly digest" description="Mondays" checked={false} onCheckedChange={() => {}} />);
    const row = screen.getByTestId("toggle-row");
    expect(row.getAttribute("role")).toBe("switch");
    expect(row.getAttribute("aria-label")).toBe("Weekly digest, Mondays");
    expect(row.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("toggle-row-switch").getAttribute("aria-hidden")).toBe("true");
  });

  it("a switch outside a row that owns it stays visible to VoiceOver", () => {
    render(<NativeSwitch testID="sw" accessibilityLabel="Work offline" checked={false} onCheckedChange={() => {}} />);
    expect(screen.getByTestId("sw").getAttribute("aria-hidden")).toBeNull();
    expect(screen.getByTestId("sw").getAttribute("aria-label")).toBe("Work offline");
  });
});

describe("a settings row with a switch is the switch", () => {
  it("SettingsPage: the row is one switch (name, state), flips on a tap, and hides the switch inside", () => {
    const onChange = vi.fn();
    render(
      <SettingsPage
        testID="p"
        sections={[{ id: "n", rows: [{ id: "email", title: "Email digest", subtitle: "Mondays", trailing: <NativeSwitch testID="sw" checked={false} onCheckedChange={onChange} /> }] }]}
      />,
    );
    const row = screen.getByTestId("p-row-email");
    expect(row.getAttribute("role")).toBe("switch");
    expect(row.getAttribute("aria-label")).toBe("Email digest, Mondays");
    expect(row.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("sw").getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(row);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("NativeSettingsRow: the same, and a disabled switch makes a disabled row", () => {
    const onChange = vi.fn();
    render(
      <>
        <NativeSettingsRow label="Hide alerts" testID="row">
          <NativeSwitch testID="sw" checked onCheckedChange={onChange} />
        </NativeSettingsRow>
        <NativeSettingsRow label="Version" testID="plain">
          <NativeSwitch testID="other" checked disabled />
        </NativeSettingsRow>
      </>,
    );
    const row = screen.getByTestId("row");
    expect(row.getAttribute("role")).toBe("switch");
    expect(row.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(row);
    expect(onChange).toHaveBeenCalledWith(false);
    // A disabled switch's row is a disabled switch.
    expect(screen.getByTestId("plain").getAttribute("aria-disabled")).toBe("true");
  });
});

describe("a settings row reads its value", () => {
  function Value({ children }: { children: React.ReactNode }) {
    return <span>{children}</span>;
  }
  function Btn({ children }: { onPress: () => void; children: React.ReactNode }) {
    return <span>{children}</span>;
  }

  it("joins the trailing value to the row's name, and makes a read-only row one element", () => {
    render(
      <SettingsPage
        testID="p"
        sections={[
          {
            id: "s",
            rows: [
              { id: "quiet", title: "Quiet hours", trailing: <Value>10 PM – 7 AM</Value>, showChevron: true, onPress: () => {} },
              { id: "version", title: "Version", trailing: <Value>4.2.0</Value> },
              { id: "plan", title: "Plan", trailing: <Value>Team</Value>, value: "Team plan", onPress: () => {} },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByTestId("p-row-quiet").getAttribute("aria-label")).toBe("Quiet hours, 10 PM – 7 AM");
    expect(screen.getByTestId("p-row-plan").getAttribute("aria-label")).toBe("Plan, Team plan");
    const version = screen.getByTestId("p-row-version");
    expect(version.getAttribute("aria-label")).toBe("Version, 4.2.0");
    expect(version.parentElement?.getAttribute("aria-label")).toBe("Version, 4.2.0");
  });

  it("NativeSettingsRow: a value joins the name; a button control is left to be pressed", () => {
    render(
      <>
        <NativeSettingsRow label="Plan" testID="plan">
          <Value>Team</Value>
        </NativeSettingsRow>
        <NativeSettingsRow label="Sign out" testID="out">
          <Btn onPress={() => {}}>Go</Btn>
        </NativeSettingsRow>
      </>,
    );
    expect(screen.getByTestId("plan").getAttribute("aria-label")).toBe("Plan, Team");
    expect(screen.getByTestId("out").getAttribute("aria-label")).toBe("Sign out");
  });
});
