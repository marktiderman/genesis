import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, ConfirmDialog, useConfirm } from "@marktiderman/genesis-ui";

const meta: Meta<typeof ConfirmDialog> = {
  title: "Foundation/UI/ConfirmDialog",
  component: ConfirmDialog,
};
export default meta;
type Story = StoryObj<typeof ConfirmDialog>;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The button names the action; it stays busy while the action runs and closes when it's done. */
export const Destructive: Story = {
  render: () => {
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button variant="destructive" onClick={() => setOpen(true)}>
            Remove 3 members
          </Button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Remove 3 members from Design?"
            description="Their accounts and their other teams stay."
            confirmLabel="Remove 3 members"
            onConfirm={() => wait(800)}
          />
        </>
      );
    }
    return <Demo />;
  },
};

/** A failure shows in place, and the dialog stays open to try again or cancel. */
export const Failure: Story = {
  render: () => {
    function Demo() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Button variant="outline" onClick={() => setOpen(true)}>
            Make a new API key
          </Button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Make a new API key?"
            description="The old key stops working."
            confirmLabel="New key"
            tone="default"
            onConfirm={() => Promise.reject(new Error("Only an owner can make a new key."))}
          />
        </>
      );
    }
    return <Demo />;
  },
};

/** useConfirm: ask as a promise from any handler. */
export const AsAPromise: Story = {
  render: () => {
    function Demo() {
      const { confirm, dialog } = useConfirm();
      const [answer, setAnswer] = useState("");
      return (
        <>
          {dialog}
          <Button
            onClick={async () => setAnswer((await confirm({ title: "Publish the report?", confirmLabel: "Publish", tone: "default", onConfirm: () => wait(500) })) ? "Published" : "Cancelled")}
          >
            Publish the report
          </Button>
          <p>{answer}</p>
        </>
      );
    }
    return <Demo />;
  },
};
