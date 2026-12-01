import type { Meta, StoryObj } from "@storybook/react-vite";
import { OutcomeList } from "@marktiderman/genesis-ui";

const meta: Meta<typeof OutcomeList> = {
  title: "Foundation/UI/OutcomeList",
  component: OutcomeList,
  args: {
    verb: "moved",
    items: [
      { name: "Ada Lovelace", ok: true },
      { name: "Grace Hopper", ok: false, committed: true, note: "Moved; still in a nested team." },
      { name: "Alan Turing", ok: false, note: "Already in Platform." },
      { name: "Katherine Johnson", ok: true },
    ],
  },
};
export default meta;
type Story = StoryObj<typeof OutcomeList>;

/** What a bulk action did, item by item, under a counted summary. */
export const Mixed: Story = {};

export const AllDone: Story = { args: { verb: "removed", items: [{ name: "Ada Lovelace", ok: true }, { name: "Alan Turing", ok: true }] } };
