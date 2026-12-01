import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { genesisBrand } from "@marktiderman/genesis-design-system";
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
      // Starts at the Genesis brand's accent: a brand colour is what this field edits.
      const [accent, setAccent] = useState(genesisBrand.accent.DEFAULT);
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
