import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyButton } from "@marktiderman/genesis-ui";

const meta: Meta<typeof CopyButton> = {
  title: "Foundation/UI/CopyButton",
  component: CopyButton,
  args: { value: "https://acme.example/invite/7KQ2" },
};
export default meta;
type Story = StoryObj<typeof CopyButton>;

/** Says "Copied" for a moment, or that the copy failed: never a copy that silently did nothing. */
export const Default: Story = {};

export const IconOnly: Story = { args: { iconOnly: true, label: "Copy the invite link", variant: "ghost" } };
