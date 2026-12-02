/**
 * Components: a view as a board on the phone (NativeResourceView `type="board"`): sixteen columns
 * side by side, scrolled across. A long press on a card opens its "Move to" choices, one for every
 * other column, in NativeContextMenu's sheet: fifteen of them, more than the sheet's 90% holds, so
 * they scroll with Cancel under them. A move writes through the provider's update; what moved
 * shows in the line under the header, so a flow can read it.
 */
import { useMemo, useState } from "react";
import { defineResource } from "@marktiderman/genesis-core";
import { DataProviderRoot, type BaseRecord, type DataProvider } from "@marktiderman/genesis-core/provider";
import { defineView } from "@marktiderman/genesis-core/resource-view";
import { NativeText } from "@marktiderman/genesis-ui-native";
import { NativeResourceView } from "@marktiderman/genesis-ui-native/data";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import type { WorkbenchScreen } from "../registry";

/** Sixteen stages: more columns than Android's alert held moves for, and more moves than fit the sheet on any phone. */
const STAGES = ["idea", "backlog", "triage", "planned", "ready", "doing", "building", "review", "testing", "staging", "beta", "shipped", "measured", "learned", "done", "archived"] as const;
type Stage = (typeof STAGES)[number];

type Card = { id: string; title: string; stage: Stage };

const cards = defineResource<Card>()({
  name: "workbench_cards",
  key: "id",
  label: "Cards",
  labelField: "title",
  fields: [
    { name: "id", type: "string", generated: true, hasDefault: true },
    { name: "title", type: "string", label: "Title" },
    { name: "stage", type: "string", label: "Stage", enumValues: [...STAGES] },
  ],
});

const boardView = defineView(cards, { types: ["board"], board: { field: "stage" } });

const SAMPLE_CARDS: readonly Card[] = [
  { id: "1", title: "Launch checklist", stage: "idea" },
  { id: "2", title: "Login loop fix", stage: "idea" },
  { id: "3", title: "Onboarding draft", stage: "backlog" },
  { id: "4", title: "Q4 numbers", stage: "triage" },
  { id: "5", title: "Design review", stage: "doing" },
  { id: "6", title: "Contract renewal", stage: "review" },
];

/** An in-memory provider over the cards: the board reads a column with an `eq` filter, and a move is an update. */
function cardsProvider(onMoved: (card: Card) => void): DataProvider {
  let rows: Card[] = SAMPLE_CARDS.map((c) => ({ ...c }));
  const readOnly = () => Promise.reject(new Error("The workbench's sample cards only move."));
  return {
    async getList<T extends BaseRecord>(_resource: string, params: { filters?: readonly { field: string; operator: string; value?: unknown }[] }) {
      const data = rows.filter((row) => (params.filters ?? []).every((f) => f.operator !== "eq" || row[f.field as keyof Card] === f.value));
      return { data: data as unknown as T[], total: data.length };
    },
    getOne: async <T extends BaseRecord>(_r: string, { id }: { id: string | number }) => ({ data: rows.find((r) => r.id === String(id)) as unknown as T }),
    getMany: async <T extends BaseRecord>() => ({ data: [] as T[] }),
    async update<T extends BaseRecord>(_r: string, { id, data }: { id: string | number; data: Partial<Card> }) {
      const moved = { ...rows.find((r) => r.id === String(id))!, ...data };
      rows = rows.map((r) => (r.id === moved.id ? moved : r));
      onMoved(moved);
      return { data: moved as unknown as T };
    },
    create: readOnly,
    deleteOne: readOnly,
  } as DataProvider;
}

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function Board() {
  const [last, setLast] = useState("");
  // Made once: a state setter never changes, so the provider can keep it.
  const provider = useMemo(() => cardsProvider((card) => setLast(`Moved ${card.title} to ${titleCase(card.stage)}`)), []);
  const header = useMemo(() => ({ headerTitle: "Board", large: false }), []);
  return (
    <ScreenContainer header={header} testID="workbench-board">
      <DataProviderRoot provider={provider}>
        <NativeResourceView
          view={boardView}
          type="board"
          header={
            <NativeText testID="workbench-board-last" style={{ paddingHorizontal: 20, paddingVertical: 8, opacity: 0.7 }}>
              {last || "Long press a card to move it; scroll across for every column."}
            </NativeText>
          }
          // Cards move (update); nothing is added or removed here.
          can={(action) => action === "update"}
          onRowPress={(row) => setLast(`Opened ${row.title}`)}
          testID="workbench-board-view"
        />
      </DataProviderRoot>
    </ScreenContainer>
  );
}

export const componentsBoard: WorkbenchScreen = {
  id: "board",
  title: "Board",
  summary:
    "A view as a board: sixteen columns scrolled across; long press a card for its fifteen Move to choices in a sheet that scrolls, with Cancel always in reach; a move writes through the provider.",
  section: "Components",
  package: "genesis-ui-native",
  covers: ["NativeResourceView", "NativeResourceBoard", "NativeContextMenu"],
  screen: Board,
};
