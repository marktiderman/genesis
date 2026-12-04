/**
 * Layouts: a list the Genesis way on the phone. One `defineView` over a sample `clients` resource
 * (segments with counts, declared filters, a summary per row) rendered by NativeResourceView over
 * genesis-core's in-memory mock provider: search, segments, filters, pull to refresh, swipe and
 * long-press actions, and a tap that opens the record in its peek, where Edit and Delete write
 * to the in-memory rows.
 *
 * The phone's list has no sort control of its own yet, so the screen offers one: each choice is
 * the same view with another `orderBy`, which the list sends to the provider as its sort.
 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { defineResource } from "@marktiderman/genesis-core";
import { DataProviderRoot, createMockProvider } from "@marktiderman/genesis-core/provider";
import { defineView } from "@marktiderman/genesis-core/resource-view";
import { NativeSegmentedControl } from "@marktiderman/genesis-ui-native";
import { NativeResourceView } from "@marktiderman/genesis-ui-native/data";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

type Status = "lead" | "active" | "paused" | "churned";
type Plan = "starter" | "team" | "business";

type Client = {
  id: string;
  name: string;
  contact: string;
  city: string;
  status: Status;
  plan: Plan;
  mrr: number;
  joined: string;
};

const clients = defineResource<Client>()({
  name: "workbench_clients",
  key: "id",
  label: "Clients",
  labelField: "name",
  fields: [
    { name: "id", type: "string", generated: true, hasDefault: true },
    { name: "name", type: "string", label: "Company" },
    { name: "contact", type: "string", label: "Contact" },
    { name: "city", type: "string", label: "City" },
    { name: "status", type: "string", label: "Status", enumValues: ["lead", "active", "paused", "churned"] },
    { name: "plan", type: "string", label: "Plan", enumValues: ["starter", "team", "business"] },
    { name: "mrr", type: "number", label: "Monthly revenue" },
    { name: "joined", type: "datetime", dbType: "date", label: "Joined" },
  ],
});

const STATUS_TONES = { lead: "info", active: "success", paused: "warning", churned: "muted" } as const;
const STATUS_LABELS: Record<Status, string> = { lead: "Lead", active: "Active", paused: "Paused", churned: "Churned" };
const PLAN_LABELS: Record<Plan, string> = { starter: "Starter", team: "Team", business: "Business" };

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The view, with the order the list asks the provider for. */
function clientsView(orderBy: { field: "name" | "joined" | "mrr"; direction: "asc" | "desc" }) {
  return defineView(clients, {
    orderBy,
    columns: { default: ["name", "contact", "city", "status", "plan", "mrr", "joined"] },
    fields: {
      status: { display: "badge", tones: STATUS_TONES, labels: STATUS_LABELS },
      plan: { labels: PLAN_LABELS },
      mrr: { display: "currency" },
      joined: { display: "date" },
    },
    segments: [
      { id: "all", label: "All", count: true },
      { id: "active", label: "Active", where: { status: "active" }, count: true },
      { id: "leads", label: "Leads", where: { status: "lead" }, count: true },
    ],
    filters: [{ field: "plan" }, { field: "status" }, { field: "mrr" }],
    summary: (row) => ({
      title: row.name,
      subtitle: `${row.contact} · ${row.city} · ${row.mrr ? `${money(row.mrr)}/mo` : "No revenue yet"}`,
      chips: [{ label: STATUS_LABELS[row.status], tone: STATUS_TONES[row.status] }],
      image: { name: row.name },
    }),
  });
}

/** One view per sort, made once: a view is a description, so the list keeps its identity. */
const VIEWS = {
  name: clientsView({ field: "name", direction: "asc" }),
  newest: clientsView({ field: "joined", direction: "desc" }),
  revenue: clientsView({ field: "mrr", direction: "desc" }),
} as const;
type SortId = keyof typeof VIEWS;

const SORTS: { value: SortId; label: string }[] = [
  { value: "name", label: "A–Z" },
  { value: "newest", label: "Newest" },
  { value: "revenue", label: "Revenue" },
];

const COMPANIES = [
  "Acme Ltd", "Globex Studio", "Initech", "Umbrella Health", "Hooli Foods", "Stark Logistics", "Wayne Gardens", "Wonka Sweets",
  "Cyberdyne Labs", "Soylent Kitchens", "Tyrell Design", "Gringotts Finance", "Oceanic Travel", "Vandelay Imports", "Pied Piper Data",
  "Dunder Paper", "Prestige Worldwide", "Monarch Bakery", "Bluth Homes", "Sterling Partners", "Nakatomi Trading", "Massive Dynamic",
];
const CONTACTS = ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson", "Edsger Dijkstra", "Barbara Liskov", "Donald Knuth", "Margaret Hamilton", "Claude Shannon", "Frances Allen", "Hedy Lamarr"];
const CITIES = ["Lisbon", "Oslo", "Austin", "Melbourne", "Toronto", "Leeds", "Dublin"];
const STATUSES: Status[] = ["active", "active", "lead", "active", "paused", "lead", "active", "churned"];
const PLANS: Plan[] = ["team", "starter", "business", "team", "starter"];

/** Twenty-two clients, the same on every run. */
const SAMPLE_CLIENTS: Client[] = COMPANIES.map((name, i) => {
  const status = STATUSES[i % STATUSES.length]!;
  const plan = PLANS[i % PLANS.length]!;
  const base = { starter: 49, team: 290, business: 1200 }[plan];
  const month = String(1 + ((i * 5) % 12)).padStart(2, "0");
  const day = String(1 + ((i * 7) % 27)).padStart(2, "0");
  return {
    id: `client-${String(i + 1).padStart(2, "0")}`,
    name,
    contact: CONTACTS[i % CONTACTS.length]!,
    city: CITIES[i % CITIES.length]!,
    status,
    plan,
    mrr: status === "lead" || status === "churned" ? 0 : base * (1 + (i % 3)),
    joined: `${i % 2 ? 2025 : 2026}-${month}-${day}`,
  };
});

function ResourceList() {
  const header = useMemo(() => ({ headerTitle: "Clients" }), []);
  // One store for the screen's life: edits and deletes stay while it's open.
  const [provider] = useState(() => createMockProvider({ workbench_clients: SAMPLE_CLIENTS }, { delay: 250 }));
  const [sort, setSort] = useState<SortId>("name");
  const [last, setLast] = useState("");
  return (
    <ScreenContainer header={header} testID="workbench-resource-list">
      <DataProviderRoot provider={provider}>
        <NativeResourceView
          // A new sort is a new view: the list starts again from its first page in that order.
          key={sort}
          view={VIEWS[sort]}
          title={false}
          header={
            <View style={{ gap: 8 }}>
              <WorkbenchTry last={last} lastTestID="workbench-resource-list-last" reserve inset={0} />
              <NativeSegmentedControl options={SORTS} value={sort} onChange={(next) => { setSort(next as SortId); setLast(`Sorted by ${SORTS.find((s) => s.value === next)?.label ?? next}`); }} testID="workbench-resource-list-sort" />
            </View>
          }
          searchFields={["name", "contact", "city"]}
          testID="workbench-resource-list-view"
        />
      </DataProviderRoot>
    </ScreenContainer>
  );
}

export const layoutsResourceList: WorkbenchScreen = {
  id: "resource-list",
  title: "Resource list",
  summary: "Search, switch tabs, filter and sort; tap a client to open it, then edit it.",
  section: "Layouts",
  package: "genesis-ui-native",
  covers: ["NativeResourceView", "NativeViewSegments", "NativeViewFilterControls", "NativeSearchBar", "NativeDetailPanel", "NativeResourceFormSheet", "NativeSegmentedControl"],
  screen: ResourceList,
};
