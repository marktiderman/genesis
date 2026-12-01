import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ColorInput, Label } from "@marktiderman/genesis-ui";

const meta: Meta<typeof ColorInput> = {
  title: "Foundation/UI/ColorInput",
  component: ColorInput,
};
export default meta;
type Story = StoryObj<typeof ColorInput>;

/** The system picker behind the swatch, the hex beside it to type or paste. */
export const Default: Story = {
  render: () => {
    function Field() {
      const [accent, setAccent] = useState("#0f766e");
      return (
        <div style={{ display: "grid", gap: 8, maxWidth: 320 }}>
          <Label htmlFor="accent">Accent</Label>
          <ColorInput id="accent" value={accent} onValueChange={setAccent} testID="accent" />
        </div>
      );
    }
    return <Field />;
  },
};
