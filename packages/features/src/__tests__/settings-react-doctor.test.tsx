// @feat:settings-screen
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GenesisSettings } from "../settings-react";
import type { SettingsClient, SettingsPlan, SettingsState } from "../settings-protocol";
import { ALL_CAPS, APP_CAPS, fakeClient, makeState } from "./settings-fixture";

const plan = (fixId: string): SettingsPlan => ({ fixId, summary: `Plan ${fixId}`, hash: `h-${fixId}`, files: [{ path: "genesis.config.json", why: "w", diff: "+x" }], commands: [], secrets: [] });

/** The CLI host: the Doctor and Config views' ops on top of the fake client. */
function wizardClient(state: SettingsState) {
  let changed: () => void = () => {};
  const client = Object.assign(fakeClient(state), {
    planException: vi.fn(async () => plan("doctor.allow-add")),
    planRemoveException: vi.fn(async () => plan("doctor.allow-remove")),
    planConfig: vi.fn(async () => plan("config.set")),
    dismiss: vi.fn(async () => undefined),
    openFile: vi.fn(async () => undefined),
    watch: vi.fn((onChange: () => void) => {
      changed = onChange;
      return () => {};
    }),
  });
  return { client: client as typeof client & SettingsClient, fileChanged: () => changed() };
}

function doctorState(overrides: Partial<SettingsState> = {}): SettingsState {
  const base = makeState({ ...ALL_CAPS, openFiles: true });
  return {
    ...base,
    findings: [
      ...base.findings,
      ...Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, rule: "raw-tag", level: "info" as const, message: `A raw <div> ${i}.`, file: `src/r${i}.tsx`, line: i + 1 })),
      { id: "q1", rule: "migration-rls", level: "error" as const, message: "Table x has no RLS.", file: "supabase/migrations/1.sql", required: true },
    ],
    rules: {
      "raw-tag": { rule: "raw-tag", pack: "design", why: "Raw tags skip the design system." , use: "Button" },
      "migration-rls": { rule: "migration-rls", pack: "security", required: true, why: "Every table needs row security." },
    },
    exceptions: [
      { index: 0, rule: "raw-tag", file: "src/legacy/**", reason: "Legacy screens move later.", stale: false },
      { index: 1, rule: "agents-guide", reason: "Generated elsewhere.", stale: true },
    ],
    doctor: { at: "2026-12-04T12:00:00Z", source: "live", watching: true },
    config: {
      file: "genesis.config.json",
      exists: true,
      entries: [
        { path: "doctor", type: "object", optional: true, description: "What genesis doctor checks.", set: true, editor: "json" },
        { path: "doctor.packs", type: "string[]", optional: true, description: "Rule packs to run.", set: true, value: ["supabase"], editor: "list" },
        { path: "doctor.strict", type: "boolean", optional: true, description: "Fail on warnings.", set: false, editor: "boolean", default: "false" },
        { path: "preview", type: "object", optional: true, description: "Local previews.", set: false, editor: "json" },
        { path: "preview.port", type: "number", optional: true, description: "The proxy's port.", set: false, editor: "json", default: "3999" },
        { path: "name", type: "string", optional: true, description: "The app's name.", set: true, value: "acme", editor: "text" },
        { path: "doctor.allow", type: "AllowEntry[]", optional: true, description: "Exceptions.", set: true, value: [], editor: "json", managedBy: "doctor" },
      ],
      other: [{ path: "client.views", value: "src/views" }],
    },
    ...overrides,
  };
}

async function renderDoctor(client: SettingsClient, defaultTab: "health" | "config" = "health") {
  render(<GenesisSettings client={client} defaultTab={defaultTab} />);
  await screen.findByTestId("genesis-settings-tab-values");
}

describe("GenesisSettings: Doctor", () => {
  it("groups findings by rule, worst first, with what the rule is for", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    const groups = Array.from(document.querySelectorAll("[data-rule]")).map((el) => el.getAttribute("data-rule"));
    // Errors first (the bigger group first), then warnings; recommendations after.
    expect(groups).toEqual(["migration-rls", "secret-missing", "agents-guide", "raw-tag"]);
    expect(screen.getByTestId("genesis-settings-rule-raw-tag-why").textContent).toBe("Raw tags skip the design system.");
    expect(screen.getByTestId("genesis-settings-rule-raw-tag-count").textContent).toBe("8");
    expect(screen.getByTestId("genesis-settings-rule-migration-rls-required")).toBeTruthy();
    expect(screen.getByTestId("genesis-settings-doctor-status").textContent).toContain("checks again when a file changes");
  });

  it("shows five of a big group, then all of it", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    const group = screen.getByTestId("genesis-settings-rule-raw-tag");
    expect(within(group).queryByTestId("genesis-settings-finding-r6")).toBeNull();
    fireEvent.click(within(group).getByTestId("genesis-settings-rule-raw-tag-all"));
    expect(within(group).getByTestId("genesis-settings-finding-r6")).toBeTruthy();
  });

  it("filters by level", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    fireEvent.click(screen.getByTestId("genesis-settings-filter-error"));
    expect(screen.queryByTestId("genesis-settings-rule-agents-guide")).toBeNull();
    expect(screen.getByTestId("genesis-settings-rule-migration-rls")).toBeTruthy();
  });

  it("accepts an exception with a reason, planned as a change the person reviews", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    fireEvent.click(screen.getByTestId("genesis-settings-finding-f1-exception"));
    const sheet = await screen.findByTestId("genesis-settings-exception-sheet");
    expect((within(sheet).getByTestId("genesis-settings-exception-sheet-file") as HTMLInputElement).value).toBe("AGENTS.md");
    const review = within(sheet).getByTestId("genesis-settings-exception-sheet-review") as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    fireEvent.change(within(sheet).getByTestId("genesis-settings-exception-sheet-reason"), { target: { value: "Written by another tool." } });
    expect(review.disabled).toBe(false);
    fireEvent.click(review);
    const planSheet = await screen.findByTestId("genesis-settings-plan-sheet");
    await within(planSheet).findByTestId("genesis-settings-plan-sheet-files");
    expect(client.planException).toHaveBeenCalledWith({ rule: "agents-guide", file: "AGENTS.md", reason: "Written by another tool." });
    fireEvent.click(within(planSheet).getByTestId("genesis-settings-plan-sheet-apply"));
    await act(async () => {
      fireEvent.click(await screen.findByTestId("genesis-settings-plan-sheet-confirm-apply"));
    });
    expect(client.apply).toHaveBeenCalledWith("doctor.allow-add", "h-doctor.allow-add");
  });

  it("offers no exception for a rule that takes none, only for its own findings", async () => {
    const state = doctorState();
    state.rules = { ...state.rules, "agents-guide": { rule: "agents-guide", noException: true } };
    state.findings = [...state.findings, { id: "q2", rule: "migration-rls", level: "warn", message: "A warning of a required rule." }];
    const { client } = wizardClient(state);
    await renderDoctor(client);
    expect(screen.queryByTestId("genesis-settings-finding-f1-exception")).toBeNull();
    // The required error takes none; the same rule's warning still can.
    expect(screen.queryByTestId("genesis-settings-finding-q1-exception")).toBeNull();
    expect(screen.getByTestId("genesis-settings-finding-q2-exception")).toBeTruthy();
  });

  it("offers no exception for a required check or a recommendation", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    expect(screen.queryByTestId("genesis-settings-finding-q1-exception")).toBeNull();
    expect(screen.queryByTestId("genesis-settings-finding-f3-exception")).toBeNull();
    expect(screen.getByTestId("genesis-settings-finding-f3-dismiss")).toBeTruthy();
  });

  it("dismisses a recommendation and reads the state again", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    await act(async () => {
      fireEvent.click(screen.getByTestId("genesis-settings-finding-f3-dismiss"));
    });
    expect(client.dismiss).toHaveBeenCalledWith({ rule: "raw-tag", file: "src/a.tsx", message: "A raw <button>." });
    await waitFor(() => expect(client.state).toHaveBeenCalledTimes(2));
  });

  it("shows dismissed recommendations under their own filter, with Restore", async () => {
    const state = doctorState();
    state.findings = state.findings.map((f) => (f.id === "f3" ? { ...f, dismissed: true } : f));
    const { client } = wizardClient(state);
    await renderDoctor(client);
    expect(screen.queryByTestId("genesis-settings-finding-f3")).toBeNull();
    fireEvent.click(screen.getByTestId("genesis-settings-filter-dismissed"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("genesis-settings-finding-f3-restore"));
    });
    expect(client.dismiss).toHaveBeenCalledWith({ rule: "raw-tag", file: "src/a.tsx", message: "A raw <button>.", undo: true });
  });

  it("opens a finding's file at its line, only where the host can", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    await act(async () => {
      fireEvent.click(screen.getByTestId("genesis-settings-finding-f3-open"));
    });
    expect(client.openFile).toHaveBeenCalledWith({ file: "src/a.tsx", line: 4 });
    // A finding with no file has nothing to open.
    expect(screen.queryByTestId("genesis-settings-finding-f2-open")).toBeNull();
  });

  it("on the app host, shows the doctor's result with none of the wizard's writes", async () => {
    const state = doctorState({ capabilities: APP_CAPS });
    const { client } = wizardClient(state);
    await renderDoctor(client);
    expect(screen.queryByTestId("genesis-settings-finding-f1-exception")).toBeNull();
    expect(screen.queryByTestId("genesis-settings-finding-f3-open")).toBeNull();
    expect(screen.queryByTestId("genesis-settings-exception-0-remove")).toBeNull();
  });

  it("lists the exceptions, marks a stale one, and plans removing it", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client);
    expect(screen.getByTestId("genesis-settings-exception-1-stale")).toBeTruthy();
    expect(screen.queryByTestId("genesis-settings-exception-0-stale")).toBeNull();
    fireEvent.click(screen.getByTestId("genesis-settings-exception-1-remove"));
    await within(await screen.findByTestId("genesis-settings-plan-sheet")).findByTestId("genesis-settings-plan-sheet-files");
    expect(client.planRemoveException).toHaveBeenCalledWith({ index: 1, rule: "agents-guide" });
  });

  it("says why the doctor couldn't run, and goes to the setting that broke it", async () => {
    const state = doctorState({ findings: [], doctor: { at: "2026-12-04T12:00:00Z", source: "live", error: "client.views isn't a setting" } });
    state.config = { ...state.config!, problem: { message: "client.views isn't a setting", path: "name" } };
    const { client } = wizardClient(state);
    await renderDoctor(client);
    expect(screen.getByTestId("genesis-settings-doctor-error").textContent).toContain("client.views isn't a setting");
    expect(screen.queryByText("Nothing needs attention")).toBeNull();
    fireEvent.click(screen.getByTestId("genesis-settings-doctor-open-config"));
    fireEvent.click(await screen.findByTestId("genesis-settings-config-problem-go"));
    expect(screen.getByTestId("genesis-settings-config-row-name-editor")).toBeTruthy();
  });

  it("reads the state again when the host says a file changed", async () => {
    const { client, fileChanged } = wizardClient(doctorState());
    await renderDoctor(client);
    expect(client.watch).toHaveBeenCalledTimes(1);
    await act(async () => fileChanged());
    await waitFor(() => expect(client.state).toHaveBeenCalledTimes(2));
  });
});

describe("GenesisSettings: Config", () => {
  it("shows every setting by block with its value or default, and keys Genesis doesn't know", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client, "config");
    expect(screen.getByTestId("genesis-settings-config-block-general")).toBeTruthy();
    expect(screen.getByTestId("genesis-settings-config-row-doctor.packs-value").textContent).toBe("supabase");
    expect(screen.getByTestId("genesis-settings-config-row-preview.port-value").textContent).toBe("Default: 3999");
    expect(screen.getByTestId("genesis-settings-config-row-doctor.strict").dataset.set).toBe("false");
    // A block's own entry is the block's description, not a row.
    expect(screen.queryByTestId("genesis-settings-config-row-doctor")).toBeNull();
    expect(screen.getByTestId("genesis-settings-config-other")).toBeTruthy();
  });

  it("plans a list, a number and a removal, each as a change to review", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client, "config");
    fireEvent.click(screen.getByTestId("genesis-settings-config-row-doctor.packs-edit"));
    fireEvent.change(screen.getByTestId("genesis-settings-config-row-doctor.packs-input"), { target: { value: "supabase\n packages \n" } });
    fireEvent.click(screen.getByTestId("genesis-settings-config-row-doctor.packs-review"));
    await waitFor(() => expect(client.planConfig).toHaveBeenCalledWith({ path: "doctor.packs", value: ["supabase", "packages"] }));
    await act(async () => {
      fireEvent.keyDown(await screen.findByTestId("genesis-settings-plan-sheet"), { key: "Escape" });
    });

    fireEvent.click(screen.getByTestId("genesis-settings-config-row-preview.port-edit"));
    const input = screen.getByTestId("genesis-settings-config-row-preview.port-input");
    fireEvent.change(input, { target: { value: "40 00" } });
    expect(screen.getByTestId("genesis-settings-config-row-preview.port-problem").textContent).toBe("That isn't valid JSON.");
    fireEvent.change(input, { target: { value: "4000" } });
    fireEvent.click(screen.getByTestId("genesis-settings-config-row-preview.port-review"));
    await waitFor(() => expect(client.planConfig).toHaveBeenCalledWith({ path: "preview.port", value: 4000 }));
    await act(async () => {
      fireEvent.keyDown(await screen.findByTestId("genesis-settings-plan-sheet"), { key: "Escape" });
    });

    fireEvent.click(screen.getByTestId("genesis-settings-config-other-client.views-remove"));
    await waitFor(() => expect(client.planConfig).toHaveBeenCalledWith({ path: "client.views", remove: true }));
  });

  it("marks the problem setting in words, and points at an unknown key it names", async () => {
    const state = doctorState();
    state.config = { ...state.config!, other: [...state.config!.other, { path: "odd key", value: 1 }], problem: { message: "client.views isn't a setting", path: "client.views" } };
    const { client } = wizardClient(state);
    await renderDoctor(client, "config");
    fireEvent.click(screen.getByTestId("genesis-settings-config-problem-go"));
    expect(screen.getByTestId("genesis-settings-config-other-client.views-problem").textContent).toBe("Problem");
    expect(screen.queryByTestId("genesis-settings-config-row-doctor.packs")).toBeNull();
    fireEvent.change(screen.getByTestId("genesis-settings-config-filter"), { target: { value: "" } });
    // A key the host can't address is edited in the file.
    expect(screen.queryByTestId("genesis-settings-config-other-odd-key-remove")).toBeNull();
  });

  it("sends a setting with its own checks to where it changes", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client, "config");
    expect(screen.queryByTestId("genesis-settings-config-row-doctor.allow-edit")).toBeNull();
    expect(screen.getByTestId("genesis-settings-config-row-doctor.allow-managed").textContent).toBe("Changed in Doctor");
  });

  it("moves focus into the editor and back to Edit", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client, "config");
    const edit = screen.getByTestId("genesis-settings-config-row-name-edit");
    fireEvent.click(edit);
    expect(document.activeElement).toBe(screen.getByTestId("genesis-settings-config-row-name-input"));
    fireEvent.click(screen.getByTestId("genesis-settings-config-row-name-cancel"));
    expect(document.activeElement).toBe(edit);
  });

  it("filters by key or description", async () => {
    const { client } = wizardClient(doctorState());
    await renderDoctor(client, "config");
    fireEvent.change(screen.getByTestId("genesis-settings-config-filter"), { target: { value: "proxy" } });
    expect(screen.getByTestId("genesis-settings-config-row-preview.port")).toBeTruthy();
    expect(screen.queryByTestId("genesis-settings-config-row-doctor.packs")).toBeNull();
  });

  it("has no Config tab where the host doesn't serve it", async () => {
    const { client } = wizardClient(doctorState({ config: undefined } as Partial<SettingsState>));
    await renderDoctor(client);
    expect(screen.queryByTestId("genesis-settings-tab-config")).toBeNull();
  });
});
