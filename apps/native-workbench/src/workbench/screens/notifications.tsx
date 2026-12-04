/**
 * Components: notifications on the phone from genesis-notifications. The feed (NotificationsFeed on
 * genesis-ui-native's NotificationsPage: grouped by day, unread dots, pull to refresh, a tap marks
 * read) and the person's category × channel switches (ChannelPreferences), over a sample registry
 * and an in-memory NotificationsClient: no Supabase. "Send one" adds a notification and tells the
 * provider through `subscribe`, as the realtime broadcast would.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { defineNotifications, type Channel, type ChannelChoices, type NotificationRow } from "@marktiderman/genesis-notifications";
import { ChannelPreferences, NotificationsFeed } from "@marktiderman/genesis-notifications/native";
import { NotificationsProvider, useNotifications, useUnreadCount, type NotificationsClient } from "@marktiderman/genesis-notifications/react";
import { NativeButton, NativeSegmentedControl, NativeText } from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

const USER = "workbench-sample-user";

/** The sample registry: what each type says, and which channels it offers. */
const registry = defineNotifications({
  categories: {
    messages: { label: "Messages", description: "Replies and direct messages" },
    tasks: { label: "Tasks", description: "Assigned to you, due soon" },
    billing: { label: "Billing", description: "Invoices and payments" },
    security: { label: "Security", description: "Sign-ins and password changes", critical: true },
  },
  types: {
    "chat.message": {
      category: "messages",
      channels: { in_app: true, push: true, email: false },
      render: (d) => ({ title: `${String(d.from)} sent a message`, body: String(d.preview) }),
    },
    "task.assigned": {
      category: "tasks",
      channels: { in_app: true, push: true, email: true },
      render: (d) => ({ title: `${String(d.by)} assigned you “${String(d.task)}”`, ...(d.due ? { body: `Due ${String(d.due)}` } : {}) }),
    },
    "invoice.paid": {
      category: "billing",
      channels: { in_app: true, email: true },
      render: (d) => ({ title: `${String(d.client)} paid invoice #${String(d.number)}`, body: String(d.amount) }),
    },
    "security.sign_in": {
      category: "security",
      channels: { in_app: true, push: true, email: true },
      render: (d) => ({ title: "New sign-in to your account", body: `${String(d.device)} in ${String(d.city)}` }),
    },
  },
});

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function row(id: string, type: keyof typeof registry.types, data: Record<string, string>, minutes: number, read = false): NotificationRow {
  return {
    id,
    type,
    category: registry.type(type).category,
    tenant_id: null,
    data,
    thread_key: null,
    created_at: ago(minutes),
    seen_at: read ? ago(minutes - 1) : null,
    read_at: read ? ago(minutes - 1) : null,
    archived_at: null,
  };
}

function sampleRows(): NotificationRow[] {
  return [
    row("n1", "chat.message", { from: "Ada Lovelace", preview: "Can we move Thursday's review to 3pm?" }, 4),
    row("n2", "task.assigned", { by: "Grace Hopper", task: "Draft the Acme proposal", due: "Friday" }, 38),
    row("n3", "invoice.paid", { client: "Acme Ltd", number: "1042", amount: "$1,250.00" }, 95, true),
    row("n4", "chat.message", { from: "Alan Turing", preview: "The numbers look right to me." }, 60 * 5),
    row("n5", "security.sign_in", { device: "iPhone", city: "Lisbon" }, 60 * 26, true),
    row("n6", "task.assigned", { by: "Katherine Johnson", task: "Check the Q4 forecast" }, 60 * 30),
    row("n7", "invoice.paid", { client: "Globex Studio", number: "1039", amount: "$480.00" }, 60 * 52, true),
    row("n8", "chat.message", { from: "Barbara Liskov", preview: "Sent you the new layouts." }, 60 * 24 * 4, true),
  ];
}

/** What "Send one" adds, in turn. */
const INCOMING: [keyof typeof registry.types, Record<string, string>][] = [
  ["chat.message", { from: "Edsger Dijkstra", preview: "Quick question about the release." }],
  ["task.assigned", { by: "Margaret Hamilton", task: "Review the launch checklist", due: "tomorrow" }],
  ["invoice.paid", { client: "Initech", number: "1051", amount: "$2,900.00" }],
];

/**
 * A NotificationsClient over rows in memory, as the Supabase one answers: the feed newest first,
 * marks that change read and archived times, and choices per category and channel.
 */
function memoryClient(): NotificationsClient & { send(): string } {
  let rows = sampleRows();
  let choices: ChannelChoices = {};
  let sent = 0;
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());
  const now = () => new Date().toISOString();
  const wait = () => new Promise((resolve) => setTimeout(resolve, 150));
  return {
    async feed({ filter = "all", limit = 50 } = {}) {
      await wait();
      return rows
        .filter((r) => (filter === "archived" ? r.archived_at !== null : r.archived_at === null))
        .filter((r) => filter !== "unread" || r.read_at === null)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit)
        .map((r) => ({ ...r }));
    },
    async unreadCount() {
      return rows.filter((r) => r.read_at === null && r.archived_at === null).length;
    },
    async mark(ids, state) {
      const at = now();
      let n = 0;
      rows = rows.map((r) => {
        if (!ids.includes(r.id)) return r;
        n += 1;
        if (state === "read") return { ...r, read_at: r.read_at ?? at, seen_at: r.seen_at ?? at };
        if (state === "unread") return { ...r, read_at: null };
        if (state === "seen") return { ...r, seen_at: r.seen_at ?? at };
        if (state === "archived") return { ...r, archived_at: at };
        return { ...r, archived_at: null };
      });
      return n;
    },
    async markAll(state) {
      const at = now();
      const before = rows.filter((r) => (state === "read" ? r.read_at : r.seen_at) === null).length;
      rows = rows.map((r) => (state === "read" ? { ...r, read_at: r.read_at ?? at, seen_at: r.seen_at ?? at } : { ...r, seen_at: r.seen_at ?? at }));
      return before;
    },
    async choices() {
      await wait();
      return structuredClone(choices);
    },
    async setChoice(category: string, channel: Channel, on: boolean | null) {
      await wait();
      const cell = { ...choices[category] };
      if (on === null) delete cell[channel];
      else cell[channel] = on;
      choices = { ...choices, [category]: cell };
      return structuredClone(choices);
    },
    subscribe(_userId, onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    deliveryLog: async () => [],
    suppressions: async () => [],
    removeSuppression: async () => false,
    sendTest: async () => null,
    send() {
      const [type, data] = INCOMING[sent % INCOMING.length]!;
      sent += 1;
      const next = row(`new-${sent}`, type, data, 0);
      rows = [next, ...rows];
      changed();
      return registry.render(type, data).title;
    },
  };
}

const TABS = [
  { value: "feed", label: "Feed" },
  { value: "preferences", label: "Preferences" },
];

function Toolbar({ onSend, say }: { onSend: () => void; say: (what: string) => void }) {
  const { markAllRead } = useNotifications({ limit: 100 });
  const unread = useUnreadCount();
  return (
    <View className="flex-row items-center justify-between gap-2 px-5 pb-2">
      <NativeText preset="body-sm" className="text-muted-foreground" testID="workbench-notifications-unread">
        {unread ? `${unread} unread` : "All caught up"}
      </NativeText>
      <View className="flex-row gap-2">
        <NativeButton size="sm" variant="outline" onPress={onSend} testID="workbench-notifications-send">
          Send one
        </NativeButton>
        <NativeButton
          size="sm"
          variant="secondary"
          disabled={!unread}
          onPress={async () => {
            await markAllRead();
            say("Marked all read");
          }}
          testID="workbench-notifications-mark-all"
        >
          Mark all read
        </NativeButton>
      </View>
    </View>
  );
}

function Section({ title, footnote, children }: { title: string; footnote?: string; children: ReactNode }) {
  return (
    <View className="gap-3 px-5 pt-5">
      <NativeText preset="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </NativeText>
      <View className="overflow-hidden rounded-xl border border-border bg-card">{children}</View>
      {footnote ? (
        <NativeText preset="caption" className="text-muted-foreground">
          {footnote}
        </NativeText>
      ) : null}
    </View>
  );
}

function Notifications() {
  const header = useMemo(() => ({ headerTitle: "Notifications", large: false }), []);
  // One client for the screen's life: what's read stays read while it's open.
  const [client] = useState(memoryClient);
  const [tab, setTab] = useState("feed");
  const [last, setLast] = useState("");
  return (
    <ScreenContainer header={header} testID="workbench-notifications">
      <NotificationsProvider client={client} registry={registry} userId={USER}>
        <WorkbenchTry last={last} lastTestID="workbench-notifications-last" reserve />
        <View className="px-5 pb-3">
          <NativeSegmentedControl options={TABS} value={tab} onChange={setTab} testID="workbench-notifications-tab" />
        </View>
        {tab === "feed" ? (
          <>
            <Toolbar onSend={() => setLast(`New: ${client.send()}`)} say={setLast} />
            <View style={{ flex: 1 }}>
              <NotificationsFeed onOpen={(item) => setLast(`Opened “${item.title}”`)} testID="workbench-notifications-feed" />
            </View>
          </>
        ) : (
          <ScrollView contentInsetAdjustmentBehavior="automatic" testID="workbench-notifications-preferences">
            <Section title="Notify me about" footnote="Security can't be turned off: it's how we tell you someone signed in.">
              <ChannelPreferences />
            </Section>
            <View style={{ height: 48 }} />
          </ScrollView>
        )}
      </NotificationsProvider>
    </ScreenContainer>
  );
}

export const componentsNotifications: WorkbenchScreen = {
  id: "notifications",
  title: "Notifications",
  summary: "Tap one to read it, send a new one, mark all read; then set your channels.",
  section: "Components",
  package: "genesis-notifications",
  covers: ["NotificationsFeed", "ChannelPreferences", "NotificationsPage", "NativeSegmentedControl"],
  screen: Notifications,
};
