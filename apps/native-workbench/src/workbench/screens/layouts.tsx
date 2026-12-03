/**
 * Layouts: genesis-ui-native's assembled pages with sample content. SettingsPage (sections of
 * rows with leading icons, switches, drill-in rows, footnotes and a destructive footer) and
 * DetailPage (a record's title block, actions, body and side column).
 */
import { useMemo, useState, type ReactNode } from "react";
import { Platform, PlatformColor, View } from "react-native";
import {
  NativeBadge,
  NativeButton,
  NativeIcon,
  NativeSeparator,
  NativeStatusBadge,
  NativeSwitch,
  NativeText,
  NativeUserAvatar,
  type NativeIconName,
} from "@marktiderman/genesis-ui-native";
import { DetailPage, ScreenContainer, SettingsPage, type SettingsPageSection } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

/** The Settings app's leading tile: a white glyph on a colored rounded square. */
/** The tile colors are iOS system colors, so they follow light and dark mode as Settings' do. */
type SystemColor = "systemBlue" | "systemOrange" | "systemGray" | "systemRed" | "systemGreen" | "systemIndigo" | "systemTeal";

function Tile({ name, color }: { name: NativeIconName; color: SystemColor }) {
  return (
    <View style={{ width: 29, height: 29, borderRadius: 7, backgroundColor: Platform.OS === "ios" ? PlatformColor(color) : PlatformColor("@android:color/holo_blue_dark"), alignItems: "center", justifyContent: "center" }}>
      <NativeIcon name={name} size={17} color={PlatformColor(Platform.OS === "ios" ? "white" : "@android:color/white")} />
    </View>
  );
}

function Value({ children }: { children: ReactNode }) {
  return (
    <NativeText preset="body" className="text-muted-foreground">
      {children}
    </NativeText>
  );
}

// --- Settings page ------------------------------------------------------------------------------

function SettingsPageScreen() {
  const header = useMemo(() => ({ headerTitle: "Settings", large: false }), []);
  const [last, setLast] = useState("");
  const [push, setPush] = useState(true);
  const [email, setEmail] = useState(false);
  const [faceId, setFaceId] = useState(true);
  const open = (what: string) => () => setLast(`Opened ${what}`);

  const sections: SettingsPageSection[] = [
    {
      id: "account",
      title: "Account",
      rows: [
        { id: "profile", title: "Profile", subtitle: "Name, photo and bio", leading: <Tile name="user" color="systemBlue" />, showChevron: true, onPress: open("Profile") },
        { id: "plan", title: "Plan", leading: <Tile name="star" color="systemOrange" />, trailing: <NativeBadge variant="info">Team</NativeBadge>, showChevron: true, onPress: open("Plan") },
        { id: "security", title: "Password & security", leading: <Tile name="lock" color="systemGray" />, showChevron: true, onPress: open("Password & security") },
      ],
    },
    {
      id: "notifications",
      title: "Notifications",
      footnote: "Mentions and direct messages always reach you while you're signed in.",
      rows: [
        {
          id: "push",
          title: "Push notifications",
          leading: <Tile name="bell" color="systemRed" />,
          trailing: <NativeSwitch checked={push} onCheckedChange={setPush} testID="workbench-settings-page-push" />,
        },
        {
          id: "email",
          title: "Email digest",
          subtitle: "A summary every Monday",
          leading: <Tile name="mail" color="systemGreen" />,
          trailing: <NativeSwitch checked={email} onCheckedChange={setEmail} testID="workbench-settings-page-email" />,
        },
        { id: "quiet", title: "Quiet hours", leading: <Tile name="clock" color="systemIndigo" />, trailing: <Value>10 PM – 7 AM</Value>, showChevron: true, onPress: open("Quiet hours") },
      ],
    },
    {
      id: "privacy",
      title: "Privacy",
      rows: [
        {
          id: "face-id",
          title: "Unlock with Face ID",
          leading: <Tile name="eye" color="systemTeal" />,
          trailing: <NativeSwitch checked={faceId} onCheckedChange={setFaceId} testID="workbench-settings-page-face-id" />,
        },
        { id: "blocked", title: "Blocked people", leading: <Tile name="close" color="systemGray" />, trailing: <Value>2</Value>, showChevron: true, onPress: open("Blocked people") },
        { id: "export", title: "Export my data", leading: <Tile name="download" color="systemBlue" />, showChevron: true, onPress: open("Export my data") },
      ],
    },
    {
      id: "about",
      title: "About",
      footnote: "Sample app · build 2026.11.24",
      rows: [
        { id: "version", title: "Version", trailing: <Value>4.2.0</Value> },
        { id: "help", title: "Help & feedback", showChevron: true, onPress: open("Help & feedback") },
        { id: "beta", title: "Beta features", subtitle: "Ask your admin to turn these on", disabled: true },
      ],
    },
  ];

  return (
    <ScreenContainer header={header} testID="workbench-settings-page">
      <SettingsPage
        sections={sections}
        dangerousActions={[
          { label: "Sign out", onPress: () => setLast("Signed out"), testID: "workbench-settings-page-sign-out" },
          { label: "Delete account", onPress: () => setLast("Asked to delete the account"), emphasized: true, testID: "workbench-settings-page-delete" },
        ]}
        testID="workbench-settings-page-layout"
      >
        <View className="flex-row items-center gap-3 py-2">
          <NativeUserAvatar name="Grace Hopper" size="lg" />
          <View className="flex-1">
            <NativeText preset="h4">Grace Hopper</NativeText>
            <NativeText preset="body-sm" className="text-muted-foreground">grace@acme.example</NativeText>
          </View>
        </View>
        {/* Inside the layout's children, which are already 16pt in. */}
        <WorkbenchTry last={last} lastTestID="workbench-settings-page-last" inset={0} />
      </SettingsPage>
    </ScreenContainer>
  );
}

// --- Detail page --------------------------------------------------------------------------------

const LINES = [
  { item: "Design system audit", qty: 1, amount: "$800.00" },
  { item: "Mobile prototype", qty: 2, amount: "$300.00" },
  { item: "Support (hours)", qty: 3, amount: "$150.00" },
];

/** A label and its value: one element for VoiceOver ("Customer, Acme Ltd"), as a Settings row reads. */
function DetailRow({ label, value, children, testID }: { label: string; value: string; children?: ReactNode; testID?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} testID={testID} className="flex-row items-center justify-between py-2.5">
      <NativeText preset="body-sm" className="text-muted-foreground">
        {label}
      </NativeText>
      {children ?? <NativeText preset="body-sm">{value}</NativeText>}
    </View>
  );
}

function DetailPageScreen() {
  const header = useMemo(() => ({ headerTitle: "Invoice", large: false }), []);
  const [paid, setPaid] = useState(false);

  return (
    // A record's detail page hides the tab bar (tabBar="hidden"); the settings page keeps it.
    <ScreenContainer header={header} tabBar="hidden" testID="workbench-detail-page">
      <DetailPage
        breadcrumb="Invoices · Acme Ltd"
        title="Invoice #1042"
        subtitle={paid ? "Issued 18 November 2026 · paid today" : "Issued 18 November 2026 · due in 14 days"}
        actions={
          <>
            <NativeButton size="sm" disabled={paid} onPress={() => setPaid(true)} testID="workbench-detail-page-mark-paid">
              {paid ? "Paid" : "Mark as paid"}
            </NativeButton>
            <NativeButton size="sm" variant="outline">
              Send reminder
            </NativeButton>
          </>
        }
        sidebar={
          <View className="gap-1">
            <NativeText preset="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
              Details
            </NativeText>
            <DetailRow label="Status" value={paid ? "Paid" : "Due soon"} testID="workbench-detail-page-status">
              {paid ? <NativeStatusBadge status="done">Paid</NativeStatusBadge> : <NativeStatusBadge status="atRisk">Due soon</NativeStatusBadge>}
            </DetailRow>
            <NativeSeparator />
            <DetailRow label="Customer" value="Acme Ltd" />
            <NativeSeparator />
            <DetailRow label="Owner" value="Alan Turing">
              <View className="flex-row items-center gap-2">
                <NativeUserAvatar name="Alan Turing" size="sm" />
                <NativeText preset="body-sm">Alan Turing</NativeText>
              </View>
            </DetailRow>
            <NativeSeparator />
            <DetailRow label="Terms" value="Net 14" />
          </View>
        }
        testID="workbench-detail-page-layout"
      >
        {/* DetailPage has no slot above its title, so the line leads the content. */}
        <WorkbenchTry inset={0} />
        <View className="gap-1 rounded-xl border border-border bg-card px-4 py-2">
          {LINES.map((l, i) => (
            <View key={l.item}>
              {i > 0 ? <NativeSeparator /> : null}
              {/* One element per line for VoiceOver: "Mobile prototype, quantity 2, $300.00". */}
              <View accessible accessibilityLabel={`${l.item}, quantity ${l.qty}, ${l.amount}`} testID={`workbench-detail-page-line-${i}`} className="flex-row items-center justify-between py-3">
                <View className="flex-1">
                  <NativeText preset="label">{l.item}</NativeText>
                  <NativeText preset="caption" className="text-muted-foreground">Qty {l.qty}</NativeText>
                </View>
                <NativeText preset="body-sm">{l.amount}</NativeText>
              </View>
            </View>
          ))}
          <NativeSeparator />
          <View accessible accessibilityLabel="Total, $1,250.00" testID="workbench-detail-page-total" className="flex-row items-center justify-between py-3">
            <NativeText preset="label">Total</NativeText>
            <NativeText preset="h4">$1,250.00</NativeText>
          </View>
        </View>
      </DetailPage>
    </ScreenContainer>
  );
}

export const layoutsSettingsPage: WorkbenchScreen = {
  id: "settings-page",
  title: "Settings page",
  summary: "Flip a switch, tap a row to drill in, or try Sign out at the bottom.",
  section: "Layouts",
  package: "genesis-ui-native",
  covers: ["SettingsPage", "NativeSwitch", "NativeSwitchLabel", "NativeIcon", "NativeBadge", "NativeUserAvatar", "NativeText"],
  screen: SettingsPageScreen,
};

export const layoutsDetailPage: WorkbenchScreen = {
  id: "detail-page",
  title: "Detail page",
  summary: "Tap Mark as paid and watch the invoice's status change.",
  section: "Layouts",
  package: "genesis-ui-native",
  covers: ["DetailPage", "NativeButton", "NativeStatusBadge", "NativeUserAvatar", "NativeSeparator"],
  screen: DetailPageScreen,
};
