/**
 * `@marktiderman/genesis-config/settings/react`: the Settings screen, one UI for two hosts (the
 * localhost wizard and the app's platform-admin screen, config-layer §4). It talks to its host
 * only through a {@link SettingsClient}, and shows a write only when the host's capabilities (and
 * the `capabilities` prop, which can only narrow them) allow it.
 *
 * Tabs: Values (every key with its value, the layer it came from and its lock), Health (the
 * doctor's findings with their fixes), Secrets (set or missing, never a value), Upgrades and Audit.
 *
 * Who is looking decides the slice ({@link SettingsViewer}, from the host): a platform admin sees
 * all of it and decides the pending proposals; a tenant admin sees and writes only their tenant's
 * `scope: "tenant"` keys, and a person only their own `scope: "person"` keys, each with Values and
 * Audit, and a Propose button for a key the app locked.
 *
 * Beta: it ships before the maintainer's design review, so its look and props may change in a minor.
 *
 * @stability Beta
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Checkbox,
  Chip,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  InlineAlert,
  Input,
  Label,
  PageLoading,
  RadioGroup,
  RadioGroupItem,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsRow,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@marktiderman/genesis-ui";
import { PageHeader } from "@marktiderman/genesis-ui/layout";
import { SETTINGS_LAYERS, settingValueProblem, type SettingDef, type SettingSource, type SettingsLayer } from "./settings";
import {
  auditValuesVisible,
  canSetSecret,
  intersectCapabilities,
  preferredWriteLayer,
  safeHref,
  secretNames,
  settingFileSnippet,
  settingWritability,
  SettingsProtocolError,
  type SettingsApplyResult,
  type SettingsConfigEntry,
  type SettingsConfigView,
  type SettingsException,
  type SettingsAuditEntry,
  type SettingsCapabilities,
  type SettingsClient,
  type SettingsFinding,
  type SettingsFindingLevel,
  type SettingsFixRef,
  type SettingsPlan,
  type SettingsProposalEntry,
  type SettingsRuleInfo,
  type SettingsSecretStatus,
  type SettingsState,
  type SettingsUpgrades,
  type SettingsViewer,
  type SettingsWriteLayer,
  type UpgradeDistance,
} from "./settings-protocol";

/** The screen's tabs. @stability Beta */
/** `config` shows only where the host serves genesis.config.json (the CLI wizard). */
export type GenesisSettingsTab = "values" | "health" | "config" | "secrets" | "upgrades" | "audit";

/**
 * Every word the screen shows. Pass a partial `copy` to change any of them (a translation, the
 * app's own voice).
 *
 * @stability Beta
 */
export interface GenesisSettingsCopy {
  title: string;
  description: string;
  refresh: string;
  loading: string;
  loadFailed: string;
  retry: string;
  tabs: Record<GenesisSettingsTab, string>;
  layers: Record<SettingsLayer, string>;
  filterLabel: string;
  filterPlaceholder: string;
  noMatches: string;
  notSet: string;
  on: string;
  off: string;
  lockedBy: (layer: string) => string;
  buildOnly: string;
  edit: string;
  /** The Edit button's accessible name. */
  editLabel: (key: string) => string;
  editTitle: (key: string) => string;
  /** Shown when the layer being written sits below the one the value comes from. */
  overriddenBy: (layer: string) => string;
  editDescription: string;
  writeLayer: string;
  lock: string;
  lockHint: string;
  save: string;
  cancel: string;
  clearLayer: (layer: string) => string;
  invalidJson: string;
  changeInRepo: string;
  /** The "Change in repo" button's name: it must contain `changeInRepo`, the text the button shows (WCAG 2.5.3). */
  changeInRepoLabel: (key: string) => string;
  changeInRepoTitle: (key: string) => string;
  changeInRepoDescription: string;
  openPullRequest: string;
  pullRequestOpened: string;
  /** The host returned the change to commit, but opened no pull request. */
  proposalSnippet: string;
  /** The subtitle for a tenant admin's slice. */
  tenantSlice: string;
  /** The subtitle for a person's own slice. */
  personSlice: string;
  propose: string;
  proposeLabel: (key: string) => string;
  proposeTitle: (key: string) => string;
  proposeDescription: string;
  proposeReason: string;
  sendProposal: string;
  proposalSent: string;
  proposalsTitle: string;
  myProposalsTitle: string;
  proposalBy: (who: string, when: string) => string;
  /** Whose request a proposal is: a tenant's (its id) or the person's own. */
  proposalFor: (tenant: string | undefined) => string;
  /** Said on every pending proposal a platform admin decides. */
  approveWritesAppWide: string;
  approveForTenant: string;
  approveForTenantLabel: (key: string) => string;
  proposalStatus: Record<SettingsProposalEntry["status"], string>;
  approve: string;
  approveLabel: (key: string) => string;
  decline: string;
  declineLabel: (key: string) => string;
  readOnly: string;
  healthEmpty: string;
  healthEmptyDescription: string;
  levels: Record<SettingsFindingLevel, string>;
  fix: string;
  fixLabel: (rule: string) => string;
  /** The Health tab's count, for a screen reader. */
  findingsCount: (n: number) => string;
  howToFix: string;
  openStep: string;
  runInTerminal: string;
  planTitle: (fixId: string) => string;
  planLoading: string;
  planFiles: string;
  planCommands: string;
  planSecrets: string;
  planManual: string;
  planNeeds: string;
  apply: string;
  confirmTitle: string;
  confirmBody: (files: number, commands: number) => string;
  confirmApply: string;
  applied: string;
  appliedUnverified: string;
  stalePlan: string;
  planAgain: string;
  secretsEmpty: string;
  secretStatus: Record<SettingsSecretStatus["status"], string>;
  secretStores: Record<SettingsSecretStatus["store"], string>;
  neededBy: (keys: string) => string;
  lastRotated: (when: string) => string;
  secretHint: string;
  setSecret: string;
  rotateSecret: string;
  secretLabel: (name: string) => string;
  setSecretTitle: (name: string) => string;
  setSecretDescription: string;
  secretValue: string;
  upgradesEmpty: string;
  checkAgain: string;
  checkedAt: (when: string) => string;
  offline: string;
  distance: Record<UpgradeDistance, string>;
  advisory: string;
  releaseNotes: string;
  openUpgradePr: string;
  auditEmpty: string;
  loadMore: string;
  auditActions: Record<SettingsAuditEntry["action"], string>;
  /** How a time is shown. Default: the browser's locale. */
  formatTime: (iso: string) => string;
  // The Doctor view (the Health tab, grouped by rule).
  doctorCheckedAt: (when: string, watching: boolean) => string;
  doctorRechecking: string;
  doctorFailed: string;
  openConfig: string;
  filterAll: string;
  filterDismissed: string;
  attentionTitle: string;
  recommendationsTitle: string;
  recommendationsDescription: string;
  requiredRule: string;
  requiredRuleHint: string;
  ruleUse: string;
  ruleDocs: string;
  showAll: (n: number) => string;
  openFile: string;
  openFileLabel: (where: string) => string;
  acceptException: string;
  acceptExceptionLabel: (rule: string) => string;
  exceptionTitle: (rule: string) => string;
  exceptionDescription: string;
  exceptionFile: string;
  exceptionFileHint: string;
  exceptionMatch: string;
  exceptionMatchHint: string;
  exceptionReason: string;
  exceptionReasonHint: string;
  reviewChange: string;
  exceptionsTitle: string;
  exceptionsDescription: string;
  exceptionStale: string;
  removeException: string;
  removeExceptionLabel: (rule: string) => string;
  dismiss: string;
  dismissLabel: (rule: string) => string;
  restore: string;
  restoreLabel: (rule: string) => string;
  dismissedHint: string;
  dismissAll: (n: number) => string;
  restoreAll: string;
  more: string;
  exceptionPlanTitle: (rule: string) => string;
  removeExceptionPlanTitle: (rule: string) => string;
  // The Config view (genesis.config.json).
  configDescription: (file: string) => string;
  configMissing: string;
  configProblem: string;
  configGoTo: (path: string) => string;
  configFilterLabel: string;
  configFilterPlaceholder: string;
  configGeneral: string;
  configDefault: (value: string) => string;
  configNotSet: string;
  configEditLabel: (path: string) => string;
  configRemove: string;
  configRemoveLabel: (path: string) => string;
  configListHint: string;
  configJsonHint: string;
  configOther: string;
  configProblemBadge: string;
  configManagedBy: Record<"values" | "doctor", string>;
  configEditInFile: string;
  configOtherDescription: string;
  configPlanTitle: (path: string) => string;
  configRemovePlanTitle: (path: string) => string;
}

/** The default copy. @stability Beta */
export const GENESIS_SETTINGS_COPY: GenesisSettingsCopy = {
  title: "Genesis settings",
  description: "Every setting, where its value comes from, and what needs attention.",
  refresh: "Refresh",
  loading: "Loading settings…",
  loadFailed: "The settings couldn't be loaded.",
  retry: "Try again",
  tabs: { values: "Values", health: "Doctor", config: "Config", secrets: "Secrets", upgrades: "Upgrades", audit: "Audit" },
  layers: { default: "Default", preset: "Preset", file: "File", database: "Database", tenant: "Tenant", person: "Person" },
  filterLabel: "Filter settings",
  filterPlaceholder: "Filter by key or description",
  noMatches: "No settings match.",
  notSet: "Not set",
  on: "On",
  off: "Off",
  lockedBy: (layer) => `Locked by ${layer}`,
  buildOnly: "Build",
  edit: "Edit",
  editLabel: (key) => `Edit ${key}`,
  editTitle: (key) => `Edit ${key}`,
  editDescription: "A later layer wins unless an earlier one locked the value.",
  overriddenBy: (layer) => `${layer} overrides this layer, so the change won't show until that value is cleared.`,
  writeLayer: "Save in",
  lock: "Lock",
  lockHint: "Later layers can't change a locked value.",
  save: "Save",
  cancel: "Cancel",
  clearLayer: (layer) => `Clear the ${layer} value`,
  invalidJson: "That isn't valid JSON.",
  changeInRepo: "Change in repo",
  // Starts with the button's visible text, so the name contains it (WCAG 2.5.3), as `Edit ${key}` does.
  changeInRepoLabel: (key) => `Change in repo: ${key}`,
  changeInRepoTitle: (key) => `Change ${key} in the repo`,
  changeInRepoDescription: "This key is set in genesis.config.json and reviewed like code. Commit this change:",
  openPullRequest: "Open pull request",
  pullRequestOpened: "Pull request opened.",
  proposalSnippet: "No pull request was opened. Commit this change:",
  tenantSlice: "Your organization's settings.",
  personSlice: "Your own settings.",
  propose: "Propose…",
  proposeLabel: (key) => `Propose a change to ${key}`,
  proposeTitle: (key) => `Propose a change to ${key}`,
  proposeDescription: "The app has locked this value. A platform admin will approve or decline your proposal.",
  proposeReason: "Why",
  sendProposal: "Send proposal",
  proposalSent: "Proposal sent. A platform admin will decide.",
  proposalsTitle: "Proposals waiting for a decision",
  myProposalsTitle: "Your proposals",
  proposalBy: (who, when) => `${who} · ${when}`,
  proposalFor: (tenant) => (tenant ? `Asked for tenant ${tenant}` : "Asked for themselves"),
  approveWritesAppWide: "Approve for everyone writes the app-wide value: every tenant and person gets it unless they set their own.",
  approveForTenant: "Approve for this tenant only",
  approveForTenantLabel: (key) => `Approve the proposal for ${key} for the asking tenant only`,
  proposalStatus: { pending: "Waiting", approved: "Approved", declined: "Declined" },
  approve: "Approve for everyone",
  approveLabel: (key) => `Approve the proposal for ${key}`,
  decline: "Decline",
  declineLabel: (key) => `Decline the proposal for ${key}`,
  readOnly: "Read-only here",
  healthEmpty: "Nothing needs attention",
  healthEmptyDescription: "The doctor found no problems.",
  levels: { error: "Error", warn: "Warning", info: "Info" },
  fix: "Fix…",
  fixLabel: (rule) => `Fix ${rule}`,
  findingsCount: (n) => ` (${n} ${n === 1 ? "finding" : "findings"})`,
  howToFix: "How to fix",
  openStep: "Open step",
  runInTerminal: "Run in a terminal:",
  planTitle: (fixId) => `Fix ${fixId}`,
  planLoading: "Planning…",
  planFiles: "Files it writes",
  planCommands: "Commands it runs",
  planSecrets: "Secrets it needs",
  planManual: "Then, by hand",
  planNeeds: "This host can't apply this fix. Run it from the CLI instead:",
  apply: "Apply…",
  confirmTitle: "Apply this fix?",
  confirmBody: (files, commands) =>
    `It writes ${files} ${files === 1 ? "file" : "files"} and runs ${commands} ${commands === 1 ? "command" : "commands"}.`,
  confirmApply: "Apply",
  applied: "Applied and verified.",
  appliedUnverified: "Applied, but its check hasn't passed yet.",
  stalePlan: "Something changed since this plan was made.",
  planAgain: "Plan again",
  secretsEmpty: "No setting needs a secret.",
  secretStatus: { set: "Set", missing: "Missing", unknown: "Unknown" },
  secretStores: { vault: "Vault", edge: "Edge Function secret", "server-env": "Server environment", ci: "CI secret" },
  neededBy: (keys) => `Needed by ${keys}`,
  lastRotated: (when) => `Last set ${when}`,
  secretHint: "Set secrets from a terminal with genesis fix secrets.set. Their values never reach this screen.",
  setSecret: "Set…",
  rotateSecret: "Rotate…",
  secretLabel: (name) => `Set ${name}`,
  setSecretTitle: (name) => `Set ${name}`,
  setSecretDescription: "The value goes straight to the Vault. It is never shown again, here or anywhere.",
  secretValue: "Value",
  upgradesEmpty: "No release information yet.",
  checkAgain: "Check again",
  checkedAt: (when) => `Checked ${when}`,
  offline: "Offline: showing the last check.",
  distance: { current: "Up to date", patch: "Patch behind", minor: "Minor behind", major: "Major behind", unknown: "Unknown" },
  advisory: "Advisory",
  releaseNotes: "Release notes",
  openUpgradePr: "Open upgrade PR…",
  auditEmpty: "No changes yet.",
  loadMore: "Load more",
  auditActions: { set: "Set", clear: "Cleared", fix: "Fixed", upgrade: "Upgraded", secret: "Secret changed" },
  formatTime: (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  },
  doctorCheckedAt: (when, watching) => (watching ? `Checked ${when} · checks again when a file changes` : `Checked ${when}`),
  doctorRechecking: "Checking again…",
  doctorFailed: "The doctor couldn't run",
  openConfig: "Open Config",
  filterAll: "All",
  filterDismissed: "Dismissed",
  attentionTitle: "Needs attention",
  recommendationsTitle: "Recommendations",
  recommendationsDescription: "These never fail a run. Dismiss one that doesn't apply.",
  requiredRule: "Required",
  requiredRuleHint: "A required check: fix it, it takes no exception.",
  ruleUse: "Use instead:",
  ruleDocs: "Docs",
  showAll: (n) => `Show all ${n}`,
  openFile: "Open",
  openFileLabel: (where) => `Open ${where} in your editor`,
  acceptException: "Accept exception…",
  acceptExceptionLabel: (rule) => `Accept an exception to ${rule}`,
  exceptionTitle: (rule) => `Accept an exception to ${rule}`,
  exceptionDescription: "It goes in doctor.allow in genesis.config.json, with your reason, and is reviewed like code. The doctor stops reporting what it matches.",
  exceptionFile: "Files",
  exceptionFileHint: "A path or a glob inside the app. Empty: everywhere.",
  exceptionMatch: "Only findings that mention",
  exceptionMatchHint: "Optional: text from the finding, to keep the exception narrow.",
  exceptionReason: "Reason",
  exceptionReasonHint: "Why this is right here, in at least 8 characters.",
  reviewChange: "Review change…",
  exceptionsTitle: "Exceptions",
  exceptionsDescription: "Accepted in doctor.allow, each with its reason.",
  exceptionStale: "Matches nothing",
  removeException: "Remove…",
  removeExceptionLabel: (rule) => `Remove the exception to ${rule}`,
  dismiss: "Dismiss",
  dismissLabel: (rule) => `Dismiss this ${rule} recommendation`,
  restore: "Restore",
  restoreLabel: (rule) => `Restore this ${rule} recommendation`,
  dismissedHint: "Hidden on this computer only: the doctor still reports it.",
  dismissAll: (n) => `Dismiss all ${n}`,
  restoreAll: "Restore all",
  more: "More",
  exceptionPlanTitle: (rule) => `Exception to ${rule}`,
  removeExceptionPlanTitle: (rule) => `Remove the exception to ${rule}`,
  configDescription: (file) => `Every setting ${file} takes, with its value and what it does.`,
  configMissing: "There's no genesis.config.json yet: the first change creates it.",
  configProblem: "The doctor can't read genesis.config.json",
  configGoTo: (path) => `Edit ${path}`,
  configFilterLabel: "Filter config",
  configFilterPlaceholder: "Filter by key or description",
  configGeneral: "General",
  configDefault: (value) => `Default: ${value}`,
  configNotSet: "Not set",
  configEditLabel: (path) => `Edit ${path}`,
  configRemove: "Remove…",
  configRemoveLabel: (path) => `Remove ${path}`,
  configListHint: "One per line.",
  configJsonHint: "JSON.",
  configOther: "Other keys",
  configProblemBadge: "Problem",
  configManagedBy: { values: "Changed in Values", doctor: "Changed in Doctor" },
  configEditInFile: "Edit this one in the file: its name isn't a plain key.",
  configOtherDescription: "Keys Genesis doesn't describe: the app's own, or a typo.",
  configPlanTitle: (path) => `Change ${path}`,
  configRemovePlanTitle: (path) => `Remove ${path}`,
};

/** @stability Beta */
export interface GenesisSettingsProps {
  client: SettingsClient;
  /**
   * What this mount may do. It narrows what the host reports and can never widen it: the app's
   * platform screen passes `APP_HOST_CAPABILITIES` so a misconfigured host still shows database
   * writes only. Default: the host's own.
   */
  capabilities?: Partial<SettingsCapabilities>;
  copy?: Partial<GenesisSettingsCopy>;
  /**
   * The tenant whose settings to show, for a tenant admin: the host answers with that tenant's
   * slice when the signed-in person administers it. Without it, a platform admin sees everything
   * and anyone else their own person settings.
   */
  tenant?: string;
  defaultTab?: GenesisSettingsTab;
  /** Opens a guided fix's setup step (the wizard routes to it). Without it, a step shows its CLI command. */
  onOpenStep?: (step: string) => void;
  /** Audit entries per page. Default 25. */
  auditPageSize?: number;
  /**
   * Draw the page header (title, description, Refresh). Default true; pass false when the host page
   * owns the title (under `AppShellPageHeader`, say).
   */
  header?: boolean;
  /** Prefix of every test id. Default `genesis-settings`. */
  testID?: string;
  className?: string;
}

type Copy = GenesisSettingsCopy;

const LEVEL_ORDER: Record<SettingsFindingLevel, number> = { error: 0, warn: 1, info: 2 };
const LEVEL_VARIANT = { error: "destructive", warn: "warning", info: "info" } as const;
const SECRET_VARIANT = { set: "success", missing: "destructive", unknown: "muted" } as const;
const DISTANCE_VARIANT = { current: "success", patch: "info", minor: "warning", major: "warning", unknown: "muted" } as const;

/** A test id from parts: anything but letters, digits, dots, underscores and dashes becomes a dash. */
function tid(...parts: string[]): string {
  return parts.map((p) => p.replace(/[^a-zA-Z0-9._-]+/g, "-")).join("-");
}

/** A layer's name, or the layer itself when a host sends one this screen doesn't know. */
function layerLabel(copy: Copy, layer: string): string {
  return (copy.layers as Record<string, string | undefined>)[layer] ?? layer;
}

function formatValue(value: unknown, copy: Copy): string {
  if (value === null || value === undefined) return copy.notSet;
  if (value === true) return copy.on;
  if (value === false) return copy.off;
  if (Array.isArray(value)) return value.length ? value.join(", ") : "[]";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{children}</code>;
}

/**
 * The Settings screen. See the module header.
 *
 * ```tsx
 * const client = createSettingsClient(fetch, { baseUrl: "/api/genesis/settings", token: () => session.access_token });
 * <GenesisSettings client={client} capabilities={APP_HOST_CAPABILITIES} />
 * ```
 *
 * @stability Beta
 */
export function GenesisSettings({
  client,
  capabilities: narrow,
  copy: copyOverride,
  tenant,
  defaultTab = "values",
  onOpenStep,
  auditPageSize = 25,
  header = true,
  testID = "genesis-settings",
  className,
}: GenesisSettingsProps) {
  const copy = useMemo<Copy>(() => ({ ...GENESIS_SETTINGS_COPY, ...copyOverride }), [copyOverride]);
  const [state, setState] = useState<SettingsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<GenesisSettingsTab>(defaultTab);

  // Only the latest load's answer is used: an older one that arrives late never overwrites it.
  const loads = useRef(0);
  const load = useCallback(async () => {
    const mine = ++loads.current;
    setLoading(true);
    try {
      const next = await client.state({ auditLimit: auditPageSize, ...(tenant !== undefined ? { tenant } : {}) });
      if (mine !== loads.current) return;
      setState(next);
      setLoadError(null);
    } catch (error) {
      if (mine === loads.current) setLoadError(errorMessage(error));
    } finally {
      if (mine === loads.current) setLoading(false);
    }
  }, [client, auditPageSize, tenant]);

  useEffect(() => {
    void load();
  }, [load]);

  // The host re-ran the doctor after a file changed: read the state again (the old one stays meanwhile).
  useEffect(() => client.watch?.(() => void load()), [client, load]);

  const caps = useMemo(() => (state ? intersectCapabilities(state.capabilities, narrow) : null), [state, narrow]);
  // A tenant admin or a person sees their own slice: Values and Audit.
  const scoped = state?.viewer !== undefined && state.viewer.scope !== "platform";
  const tabs: readonly GenesisSettingsTab[] = scoped
    ? ["values", "audit"]
    : state?.config
      ? ["values", "health", "config", "secrets", "upgrades", "audit"]
      : ["values", "health", "secrets", "upgrades", "audit"];
  const subtitle = state?.viewer?.scope === "tenant" ? copy.tenantSlice : state?.viewer?.scope === "person" ? copy.personSlice : copy.description;

  const refresh = (
    <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} testID={tid(testID, "refresh")}>
      {copy.refresh}
    </Button>
  );

  return (
    <div data-slot="genesis-settings" data-testid={testID} className={["flex flex-col gap-6", className].filter(Boolean).join(" ")}>
      {header ? (
        <PageHeader
          title={copy.title}
          subtitle={state ? `${state.app.name} · ${subtitle}` : subtitle}
          actions={refresh}
        />
      ) : (
        <div className="flex justify-end">{refresh}</div>
      )}

      {loadError ? (
        <InlineAlert
          variant="destructive"
          title={copy.loadFailed}
          description={loadError}
          testID={tid(testID, "load-error")}
          actions={
            <Button size="sm" variant="outline" onClick={() => void load()} testID={tid(testID, "retry")}>
              {copy.retry}
            </Button>
          }
        />
      ) : null}

      {!state || !caps ? (
        loading ? <PageLoading label={copy.loading} testID={tid(testID, "loading")} /> : null
      ) : (
        <Tabs value={tabs.includes(tab) ? tab : "values"} onValueChange={(v) => setTab(v as GenesisSettingsTab)} defaultValue={defaultTab}>
          <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:thin]">
            {tabs.map((t) => (
              <TabsTrigger key={t} value={t} data-testid={tid(testID, "tab", t)}>
                {copy.tabs[t]}
                {t === "health" && state.findings.length ? (
                  <>
                    <Badge variant={state.findings.some((f) => f.level === "error") ? "destructive" : "muted"} className="ml-1.5" aria-hidden>
                      {state.findings.length}
                    </Badge>
                    <span className="sr-only" data-testid={tid(testID, "health-count")}>
                      {copy.findingsCount(state.findings.length)}
                    </span>
                  </>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="values" className="pt-4">
            <ValuesTab state={state} caps={caps} client={client} copy={copy} testID={testID} onChanged={load} tenant={tenant} />
          </TabsContent>
          {scoped ? null : (
            <>
              <TabsContent value="health" className="pt-4">
                <HealthTab
                  state={state}
                  caps={caps}
                  client={client}
                  copy={copy}
                  testID={testID}
                  onChanged={load}
                  onOpenStep={onOpenStep}
                  loading={loading}
                  onOpenConfig={state.config ? () => setTab("config") : undefined}
                />
              </TabsContent>
              {state.config ? (
                <TabsContent value="config" className="pt-4">
                  <ConfigTab view={state.config} caps={caps} client={client} copy={copy} testID={testID} onChanged={load} />
                </TabsContent>
              ) : null}
              <TabsContent value="secrets" className="pt-4">
                <SecretsTab secrets={state.secrets} caps={caps} client={client} copy={copy} testID={testID} onChanged={load} />
              </TabsContent>
              <TabsContent value="upgrades" className="pt-4">
                <UpgradesTab initial={state.upgrades} caps={caps} client={client} copy={copy} testID={testID} onChanged={load} />
              </TabsContent>
            </>
          )}
          <TabsContent value="audit" className="pt-4">
            <AuditTab state={state} client={client} copy={copy} testID={testID} pageSize={auditPageSize} tenant={tenant} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

interface TabProps {
  caps: SettingsCapabilities;
  client: SettingsClient;
  copy: Copy;
  testID: string;
  onChanged: () => Promise<void>;
  /** A sheet's `onCloseAutoFocus`: focus goes back to the button that opened it. */
  returnFocus?: (event: Event) => void;
}

/**
 * Focus back to the opener when a sheet closes. The sheets open from state, not a Radix trigger,
 * so Radix has no trigger to return focus to: remember the button (`remember(event.currentTarget)`)
 * and pass `returnFocus` as the sheet's `onCloseAutoFocus`.
 */
function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  const remember = useCallback((el: HTMLElement | null) => {
    opener.current = el;
  }, []);
  const returnFocus = useCallback((event: Event) => {
    const el = opener.current;
    if (el && el.isConnected) {
      event.preventDefault();
      el.focus();
    }
  }, []);
  return { remember, returnFocus };
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

type Editing = { def: SettingDef; mode: "edit" | "repo" | "propose"; nonce: number };

/** The keys a viewer's slice holds: every key for the platform, else the keys of their scope. */
function inSlice(def: SettingDef, viewer: SettingsViewer | undefined): boolean {
  return !viewer || viewer.scope === "platform" || def.scope === viewer.scope;
}

function ValuesTab({ state, caps, client, copy, testID, onChanged, tenant }: TabProps & { state: SettingsState; tenant: string | undefined }) {
  const [filter, setFilter] = useState("");
  // The sheet stays mounted and opens and closes, so Radix returns focus to the button that opened it.
  const [editing, setEditing] = useState<Editing | null>(null);
  const [open, setOpen] = useState(false);
  const { remember, returnFocus } = useReturnFocus();
  const filterId = useId();
  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const byNs = new Map<string, SettingDef[]>();
    for (const def of [...state.catalogue].sort((a, b) => a.key.localeCompare(b.key))) {
      if (!inSlice(def, state.viewer)) continue;
      if (q && !def.key.toLowerCase().includes(q) && !(def.summary ?? "").toLowerCase().includes(q)) continue;
      byNs.set(def.namespace, [...(byNs.get(def.namespace) ?? []), def]);
    }
    return [...byNs.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [state.catalogue, state.viewer, filter]);

  return (
    <div className="flex flex-col gap-6">
      <ProposalsSection state={state} caps={caps} client={client} copy={copy} testID={testID} onChanged={onChanged} />
      <div className="flex max-w-sm flex-col gap-1.5">
        <Label htmlFor={filterId}>{copy.filterLabel}</Label>
        <Input
          id={filterId}
          type="search"
          value={filter}
          placeholder={copy.filterPlaceholder}
          onChange={(e) => setFilter(e.target.value)}
          data-testid={tid(testID, "filter")}
        />
      </div>
      {groups.length === 0 ? <EmptyState title={copy.noMatches} /> : null}
      {groups.map(([namespace, defs]) => (
        <Section key={namespace} title={namespace} testID={tid(testID, "namespace", namespace)}>
          <div className="divide-y">
            {defs.map((def) => (
              <ValueRow
                key={def.key}
                def={def}
                value={state.resolved.values[def.key]}
                source={state.resolved.sources[def.key]}
                caps={caps}
                viewer={state.viewer}
                canPropose={caps.proposeChanges === true}
                copy={copy}
                testID={testID}
                onEdit={(mode, opener) => {
                  remember(opener);
                  setEditing((prev) => ({ def, mode, nonce: (prev?.nonce ?? 0) + 1 }));
                  setOpen(true);
                }}
              />
            ))}
          </div>
        </Section>
      ))}
      <ValueSheet
        returnFocus={returnFocus}
        open={open}
        editing={editing}
        state={state}
        caps={caps}
        client={client}
        copy={copy}
        testID={testID}
        tenant={tenant}
        onClose={() => setOpen(false)}
        onChanged={onChanged}
      />
    </div>
  );
}

/**
 * Proposals: a platform admin approves or declines each pending one (when the host can decide);
 * anyone else sees how their own were decided.
 */
function ProposalsSection({ state, caps, client, copy, testID, onChanged }: TabProps & { state: SettingsState }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const proposals = state.proposals ?? [];
  const platform = !state.viewer || state.viewer.scope === "platform";
  const shown = platform ? proposals.filter((p) => p.status === "pending") : proposals;
  if (!shown.length) return null;
  const canDecide = platform && caps.writeDatabase && typeof client.decideProposal === "function";
  const decide = async (p: SettingsProposalEntry, approve: boolean, layer?: "tenant") => {
    if (!client.decideProposal) return;
    setBusy(p.id);
    setError(null);
    try {
      await client.decideProposal({ id: p.id, approve, ...(layer ? { layer } : {}) });
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const def = (key: string) => state.catalogue.find((d) => d.key === key);
  return (
    <Section title={platform ? copy.proposalsTitle : copy.myProposalsTitle} testID={tid(testID, "proposals")}>
      {error ? <InlineAlert variant="destructive" description={error} testID={tid(testID, "proposals-error")} /> : null}
      <div className="divide-y">
        {shown.map((p) => {
          const rowId = tid(testID, "proposal", p.id);
          return (
            <SettingsRow
              key={p.id}
              testID={rowId}
              label={
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="break-all font-mono text-sm">{p.key}</span>
                  <span className="text-sm" data-testid={tid(rowId, "value")}>
                    → {formatValue(p.value, copy)}
                  </span>
                  {p.locked ? <Lock aria-label={copy.lock} className="size-3" /> : null}
                </span>
              }
              description={
                <span className="flex flex-col gap-0.5">
                  {p.reason ? <span className="whitespace-pre-wrap" data-testid={tid(rowId, "reason")}>{p.reason}</span> : null}
                  <span>{copy.proposalBy(p.proposedBy ?? "", copy.formatTime(p.proposedAt))}</span>
                  <span data-testid={tid(rowId, "for")}>{copy.proposalFor(p.tenant)}</span>
                  {def(p.key)?.summary ? <span>{def(p.key)!.summary}</span> : null}
                  {canDecide && p.status === "pending" ? (
                    <span className="text-foreground" data-testid={tid(rowId, "app-wide")}>
                      {copy.approveWritesAppWide}
                    </span>
                  ) : null}
                </span>
              }
            >
              {canDecide && p.status === "pending" ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => void decide(p, false)} disabled={busy !== null} aria-label={copy.declineLabel(p.key)} testID={tid(rowId, "decline")}>
                    {copy.decline}
                  </Button>
                  {p.tenant && p.canApproveForTenant ? (
                    <Button size="sm" variant="outline" onClick={() => void decide(p, true, "tenant")} disabled={busy !== null} aria-label={copy.approveForTenantLabel(p.key)} testID={tid(rowId, "approve-tenant")}>
                      {copy.approveForTenant}
                    </Button>
                  ) : null}
                  <Button size="sm" onClick={() => void decide(p, true)} disabled={busy !== null} aria-label={copy.approveLabel(p.key)} testID={tid(rowId, "approve")}>
                    {copy.approve}
                  </Button>
                </>
              ) : (
                <Badge variant={p.status === "approved" ? "success" : p.status === "declined" ? "muted" : "info"} data-testid={tid(rowId, "status")}>
                  {copy.proposalStatus[p.status] ?? p.status}
                </Badge>
              )}
            </SettingsRow>
          );
        })}
      </div>
    </Section>
  );
}

function ValueRow({
  def,
  value,
  source,
  caps,
  viewer,
  canPropose,
  copy,
  testID,
  onEdit,
}: {
  def: SettingDef;
  value: unknown;
  source: SettingSource | undefined;
  caps: SettingsCapabilities;
  viewer: SettingsViewer | undefined;
  canPropose: boolean;
  copy: Copy;
  testID: string;
  onEdit: (mode: Editing["mode"], opener: HTMLElement) => void;
}) {
  const writable = settingWritability(def, source, caps, viewer);
  // A tenant admin or a person can't change a value the app locked in its database: they propose it.
  const proposable = canPropose && viewer !== undefined && viewer.scope !== "platform" && !writable.layers.length && source?.lockedBy === "database";
  // A key only the repo can change here (a build key, or one the file layer locked) on a host that
  // can't write files: it changes through a pull request or by hand.
  const repoOnly = !writable.layers.length && writable.refused.file === "capability" && (def.applies === "build" || source?.lockedBy === "file");
  const rowId = tid(testID, "row", def.key);
  return (
    <SettingsRow
      testID={rowId}
      label={<span className="break-all font-mono text-sm">{def.key}</span>}
      description={
        <span className="flex flex-col gap-1.5">
          {def.summary ? <span>{def.summary}</span> : null}
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" data-testid={tid(rowId, "source")} data-layer={source?.layer}>
              {layerLabel(copy, source?.layer ?? "default")}
            </Badge>
            {source?.lockedBy ? (
              <Badge variant="warning" data-testid={tid(rowId, "lock")} data-layer={source.lockedBy}>
                <Lock aria-hidden className="mr-1 size-3" />
                {copy.lockedBy(layerLabel(copy, source.lockedBy))}
              </Badge>
            ) : null}
            {def.applies === "build" ? <Badge variant="muted">{copy.buildOnly}</Badge> : null}
            <span className="min-w-0 break-all text-foreground sm:hidden" data-testid={tid(rowId, "value-narrow")}>
              {formatValue(value, copy)}
            </span>
          </span>
        </span>
      }
    >
      <span className="hidden max-w-[16rem] truncate text-sm text-foreground sm:inline" data-testid={tid(rowId, "value")} title={formatValue(value, copy)}>
        {formatValue(value, copy)}
      </span>
      {writable.layers.length ? (
        <Button variant="outline" size="sm" onClick={(e) => onEdit("edit", e.currentTarget)} aria-label={copy.editLabel(def.key)} testID={tid(rowId, "edit")}>
          {copy.edit}
        </Button>
      ) : proposable ? (
        <Button variant="outline" size="sm" onClick={(e) => onEdit("propose", e.currentTarget)} testID={tid(rowId, "propose")} aria-label={copy.proposeLabel(def.key)}>
          {copy.propose}
        </Button>
      ) : repoOnly ? (
        <Button variant="ghost" size="sm" onClick={(e) => onEdit("repo", e.currentTarget)} testID={tid(rowId, "repo")} aria-label={copy.changeInRepoLabel(def.key)}>
          {copy.changeInRepo}
        </Button>
      ) : !source?.lockedBy ? (
        <span className="sr-only">{copy.readOnly}</span>
      ) : null}
    </SettingsRow>
  );
}

/** The control for one value. List and object values are edited as JSON. */
function ValueInput({
  def,
  draft,
  onDraft,
  id,
  copy,
  testID,
  problemId,
}: {
  def: SettingDef;
  draft: string;
  onDraft: (next: string) => void;
  id: string;
  copy: Copy;
  testID: string;
  /** The id of the problem message, while there is one. */
  problemId: string | undefined;
}) {
  // A value that doesn't fit is announced with its problem.
  const a11y = problemId ? { "aria-invalid": true as const, "aria-describedby": problemId } : {};
  if (def.type === "boolean") {
    return (
      <div className="flex items-center gap-3">
        <Switch id={id} checked={draft === "true"} onCheckedChange={(on) => onDraft(on ? "true" : "false")} data-testid={tid(testID, "input")} {...a11y} />
        <Label htmlFor={id}>{draft === "true" ? copy.on : copy.off}</Label>
      </div>
    );
  }
  if (def.options && (def.type === "string" || def.type === "number")) {
    return (
      <Select value={draft} onValueChange={onDraft}>
        <SelectTrigger id={id} data-testid={tid(testID, "input")} {...a11y}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {def.options.map((o) => (
            <SelectItem key={String(o)} value={String(o)}>
              {String(o)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (def.type === "list" || def.type === "object") {
    return <Textarea id={id} value={draft} onChange={(e) => onDraft(e.target.value)} rows={5} className="font-mono text-sm" data-testid={tid(testID, "input")} {...a11y} />;
  }
  return (
    <Input
      id={id}
      type={def.type === "number" ? "number" : "text"}
      value={draft}
      onChange={(e) => onDraft(e.target.value)}
      {...(def.min !== undefined ? { min: def.min } : {})}
      {...(def.max !== undefined ? { max: def.max } : {})}
      data-testid={tid(testID, "input")}
      {...a11y}
    />
  );
}

function toDraft(def: SettingDef, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (def.type === "list" || def.type === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/** The draft as a value, or why it can't be one. */
function fromDraft(def: SettingDef, draft: string, copy: Copy): { value: unknown } | { problem: string } {
  let value: unknown;
  if (draft.trim() === "" && def.nullable && def.type !== "boolean") value = null;
  else if (def.type === "boolean") value = draft === "true";
  else if (def.type === "number") value = draft.trim() === "" ? Number.NaN : Number(draft);
  else if (def.type === "list" || def.type === "object") {
    try {
      value = JSON.parse(draft);
    } catch {
      return { problem: copy.invalidJson };
    }
  } else value = draft;
  const problem = settingValueProblem(def, value);
  return problem ? { problem } : { value };
}

/** The edit sheet. Its body is keyed on the key and mode, so each opening starts from the current value. */
function ValueSheet({ open, ...props }: TabProps & { open: boolean; editing: Editing | null; state: SettingsState; tenant: string | undefined; onClose: () => void }) {
  return (
    <Sheet open={open && props.editing !== null} onOpenChange={(o) => (o ? undefined : props.onClose())}>
      {props.editing ? <ValueSheetBody key={props.editing.nonce} {...props} editing={props.editing} /> : null}
    </Sheet>
  );
}

function ValueSheetBody({
  returnFocus,
  editing,
  state,
  caps,
  client,
  copy,
  testID,
  tenant,
  onClose,
  onChanged,
}: TabProps & { editing: Editing; state: SettingsState; tenant: string | undefined; onClose: () => void }) {
  const def = editing.def;
  const source = state.resolved.sources[def.key];
  const writable = settingWritability(def, source, caps, state.viewer);
  // The database when the value already comes from there; else the file layer when the host can
  // write it (reviewed like code), the database being an explicit choice.
  const preferred = preferredWriteLayer(writable, source);
  const lockedIn = (l: SettingsWriteLayer | undefined) => (l ? state.layers[l]?.[def.key]?.locked === true : source?.lockedBy === "file");
  const [layer, setLayerState] = useState<SettingsWriteLayer | undefined>(preferred);
  const [draft, setDraft] = useState(() => toDraft(def, state.resolved.values[def.key]));
  const [locked, setLocked] = useState(() => lockedIn(preferred));
  // The lock box shows the chosen layer's own lock.
  const setLayer = (l: SettingsWriteLayer) => {
    setLayerState(l);
    setLocked(lockedIn(l));
  };
  // Writing below the layer the value comes from changes nothing until that value goes.
  const overriddenBy =
    !editing || editing.mode !== "edit" || !layer || !source || SETTINGS_LAYERS.indexOf(source.layer) <= SETTINGS_LAYERS.indexOf(layer) ? null : source.layer;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ url?: string; snippet?: string; sent?: boolean } | null>(null);
  const [reason, setReason] = useState("");
  // Only the app's own layers (file, database) hold a lock.
  const lockable = layer === "file" || layer === "database";
  const layerTenant = layer === "tenant" ? tenant : undefined;
  const baseId = useId();
  const sheetId = tid(testID, "value-sheet");

  const parsed = fromDraft(def, draft, copy);
  const problem = "problem" in parsed ? parsed.problem : null;
  const layerHas = layer ? Object.prototype.hasOwnProperty.call(state.layers[layer] ?? {}, def.key) : false;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!layer || "problem" in parsed) return;
      await client.setValue({ key: def.key, value: parsed.value, layer, ...(lockable ? { locked } : {}), ...(layerTenant !== undefined ? { tenant: layerTenant } : {}) });
      onClose();
      await onChanged();
    });
  const clear = () =>
    run(async () => {
      if (!layer) return;
      await client.clearValue({ key: def.key, layer, ...(layerTenant !== undefined ? { tenant: layerTenant } : {}) });
      onClose();
      await onChanged();
    });
  const propose = () =>
    run(async () => {
      if ("problem" in parsed) return;
      const asking = editing.mode === "propose";
      const result = await client.propose({
        key: def.key,
        value: parsed.value,
        ...(asking ? {} : { locked }),
        ...(asking && reason.trim() ? { reason: reason.trim() } : {}),
        ...(asking && tenant !== undefined ? { tenant } : {}),
      });
      if (asking) {
        setProposal({ sent: true });
        await onChanged();
        return;
      }
      setProposal({ ...(result.pullRequestUrl ? { url: result.pullRequestUrl } : {}), ...(result.snippet !== undefined ? { snippet: result.snippet } : {}) });
    });

  const repo = editing.mode === "repo";
  const asking = editing.mode === "propose";
  const inputId = `${baseId}-value`;
  return (
    <>
      <SheetContent data-testid={sheetId} className="flex flex-col gap-4 sm:max-w-lg" onCloseAutoFocus={returnFocus}>
        <SheetHeader>
          <SheetTitle>{repo ? copy.changeInRepoTitle(def.key) : asking ? copy.proposeTitle(def.key) : copy.editTitle(def.key)}</SheetTitle>
          <SheetDescription>{repo ? copy.changeInRepoDescription : asking ? copy.proposeDescription : def.summary ?? copy.editDescription}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>{def.key}</Label>
            <ValueInput def={def} draft={draft} onDraft={setDraft} id={inputId} copy={copy} testID={sheetId} problemId={problem ? `${baseId}-problem` : undefined} />
            {problem ? (
              <p id={`${baseId}-problem`} className="text-sm text-destructive" role="alert" data-testid={tid(sheetId, "problem")}>
                {problem}
              </p>
            ) : null}
          </div>
          {!repo && !asking && writable.layers.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium" id={`${baseId}-layer`}>
                {copy.writeLayer}
              </span>
              <RadioGroup aria-labelledby={`${baseId}-layer`} value={layer} onValueChange={(v) => setLayer(v as SettingsWriteLayer)} className="flex gap-4">
                {writable.layers.map((l) => (
                  <div key={l} className="flex items-center gap-2">
                    <RadioGroupItem id={`${baseId}-layer-${l}`} value={l} data-testid={tid(sheetId, "layer", l)} />
                    <Label htmlFor={`${baseId}-layer-${l}`}>{layerLabel(copy, l)}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
          ) : null}
          {asking ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${baseId}-reason`}>{copy.proposeReason}</Label>
              <Textarea id={`${baseId}-reason`} value={reason} maxLength={1000} rows={3} onChange={(e) => setReason(e.target.value)} data-testid={tid(sheetId, "reason")} />
            </div>
          ) : repo || lockable ? (
            <div className="flex items-start gap-2">
              <Checkbox id={`${baseId}-lock`} checked={locked} onCheckedChange={(c) => setLocked(c === true)} data-testid={tid(sheetId, "lock")} />
              <div className="flex flex-col gap-0.5">
                <Label htmlFor={`${baseId}-lock`}>{copy.lock}</Label>
                <span className="text-xs text-muted-foreground">{copy.lockHint}</span>
              </div>
            </div>
          ) : null}
          {overriddenBy ? (
            <InlineAlert variant="info" description={copy.overriddenBy(layerLabel(copy, overriddenBy))} testID={tid(sheetId, "overridden")} />
          ) : null}
          {repo ? (
            <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs" data-testid={tid(sheetId, "snippet")}>
              {settingFileSnippet(def.key, "value" in parsed ? parsed.value : draft, locked)}
            </pre>
          ) : null}
          {proposal ? (
            proposal.sent ? (
              <InlineAlert variant="success" title={copy.proposalSent} testID={tid(sheetId, "proposal")} />
            ) : proposal.url ? (
              <InlineAlert variant="success" title={copy.pullRequestOpened} description={proposal.url} testID={tid(sheetId, "proposal")} />
            ) : (
              <InlineAlert variant="info" title={copy.proposalSnippet} description={proposal.snippet} testID={tid(sheetId, "proposal")} />
            )
          ) : null}
          {error ? <InlineAlert variant="destructive" description={error} testID={tid(sheetId, "error")} /> : null}
        </div>
        <SheetFooter className="mt-auto flex-col gap-2 sm:flex-row sm:justify-end">
          {!repo && !asking && layer && layerHas ? (
            <Button variant="ghost" onClick={() => void clear()} disabled={busy} testID={tid(sheetId, "clear")}>
              {copy.clearLayer(layerLabel(copy, layer))}
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose} testID={tid(sheetId, "cancel")}>
            {copy.cancel}
          </Button>
          {asking ? (
            <Button onClick={() => void propose()} disabled={busy || problem !== null || proposal?.sent === true} testID={tid(sheetId, "send")}>
              {copy.sendProposal}
            </Button>
          ) : repo ? (
            caps.proposeChanges ? (
              <Button onClick={() => void propose()} disabled={busy || problem !== null} testID={tid(sheetId, "propose")}>
                {copy.openPullRequest}
              </Button>
            ) : null
          ) : (
            <Button onClick={() => void save()} disabled={busy || problem !== null || !layer} testID={tid(sheetId, "save")}>
              {copy.save}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </>
  );
}

// ---------------------------------------------------------------------------
// Health and fixes
// ---------------------------------------------------------------------------

/**
 * Whether this host can plan and apply an automatic fix at all: the CLI host can; the app host
 * only a fix that writes the database layer and nothing else.
 */
function canAutoFix(caps: SettingsCapabilities, fix: SettingsFixRef): boolean {
  return caps.writeFiles || caps.runCli || (fix.databaseOnly === true && caps.writeDatabase);
}

type HealthFilter = "all" | SettingsFindingLevel | "dismissed";

/** A rule's findings, the group the Doctor view draws: worst level first, then the biggest. */
interface RuleGroup {
  rule: string;
  level: SettingsFindingLevel;
  findings: SettingsFinding[];
  info: SettingsRuleInfo | undefined;
  required: boolean;
}

function groupByRule(findings: readonly SettingsFinding[], rules: SettingsState["rules"]): RuleGroup[] {
  const byRule = new Map<string, SettingsFinding[]>();
  for (const f of findings) {
    const list = byRule.get(f.rule);
    if (list) list.push(f);
    else byRule.set(f.rule, [f]);
  }
  const level = (f: { level: SettingsFindingLevel }) => LEVEL_ORDER[f.level] ?? 3;
  return [...byRule]
    .map(([rule, list]) => {
      const sorted = [...list].sort((a, b) => level(a) - level(b));
      const info = rules?.[rule];
      return { rule, level: sorted[0]!.level, findings: sorted, info, required: info?.required === true || sorted.some((f) => f.required) };
    })
    .sort((a, b) => level(a) - level(b) || b.findings.length - a.findings.length || a.rule.localeCompare(b.rule));
}

/** A finding's file the editor can open: a path, not a label such as "genesis config". */
const openable = (file: string | undefined): file is string => !!file && /^[^\s:]+$/.test(file) && /[./]/.test(file);

/** A rule's doc as text: its `code` spans drawn as code, its [links](…) as their words. */
function InlineMarkdown({ text }: { text: string }) {
  const plain = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  return (
    <>
      {plain.split(/(`[^`]+`)/g).map((part, i) => (part.startsWith("`") && part.endsWith("`") && part.length > 2 ? <Code key={i}>{part.slice(1, -1)}</Code> : part))}
    </>
  );
}

/** Rows a group shows before "Show all". */
const GROUP_LIMIT = 5;

/**
 * The doctor's result, grouped by rule: what each rule is for, every finding with its file and
 * fix, and what the person can do about it here (apply the fix, open the file, accept an exception
 * with a reason, dismiss a recommendation). Below them, the exceptions the app already holds.
 */
function HealthTab({
  state,
  caps,
  client,
  copy,
  testID,
  onChanged,
  onOpenStep,
  loading,
  onOpenConfig,
}: TabProps & { state: SettingsState; onOpenStep: ((step: string) => void) | undefined; loading: boolean; onOpenConfig: (() => void) | undefined }) {
  const [target, setTarget] = useState<PlanTarget | null>(null);
  const [excepting, setExcepting] = useState<SettingsFinding | null>(null);
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { remember, returnFocus } = useReturnFocus();

  const live = useMemo(() => state.findings.filter((f) => !f.dismissed), [state.findings]);
  const dismissed = useMemo(() => state.findings.filter((f) => f.dismissed), [state.findings]);
  const count = (level: SettingsFindingLevel) => live.filter((f) => f.level === level).length;
  const shown = filter === "dismissed" ? dismissed : filter === "all" ? live : live.filter((f) => f.level === filter);
  const attention = useMemo(() => groupByRule(shown.filter((f) => f.level !== "info"), state.rules), [shown, state.rules]);
  const recommendations = useMemo(() => groupByRule(shown.filter((f) => f.level === "info"), state.rules), [shown, state.rules]);

  const files = caps.writeFiles;
  const canException = files && !!client.planException;
  const canRemove = files && !!client.planRemoveException;
  const canOpen = caps.openFiles === true && !!client.openFile;

  const run = async (id: string, work: () => Promise<unknown>, reload: boolean) => {
    setBusy(id);
    setActionError(null);
    try {
      await work();
      if (reload) await onChanged();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const rowActions: FindingActions = {
    onFix: (fixId, opener) => {
      remember(opener);
      setTarget(fixTarget(client, copy, fixId));
    },
    ...(canOpen ? { onOpen: (f: SettingsFinding) => void run(`open:${f.id}`, () => client.openFile!({ file: f.file!, ...(f.line ? { line: f.line } : {}) }), false) } : {}),
    ...(canException
      ? {
          onException: (f: SettingsFinding, opener: HTMLElement) => {
            remember(opener);
            setExcepting(f);
          },
        }
      : {}),
    ...(client.dismiss
      ? {
          onDismiss: (f: SettingsFinding) =>
            void run(`dismiss:${f.id}`, () => client.dismiss!({ rule: f.rule, ...(f.file ? { file: f.file } : {}), ...(f.subject ? { subject: f.subject } : {}), message: f.message, ...(f.dismissed ? { undo: true } : {}) }), true),
        }
      : {}),
  };

  const filters: Array<{ id: HealthFilter; label: string; n: number; tone: "muted" | "danger" | "warning" | "info" }> = [
    { id: "all", label: copy.filterAll, n: live.length, tone: "muted" },
    { id: "error", label: copy.levels.error, n: count("error"), tone: "danger" },
    { id: "warn", label: copy.levels.warn, n: count("warn"), tone: "warning" },
    { id: "info", label: copy.recommendationsTitle, n: count("info"), tone: "info" },
    ...(dismissed.length ? [{ id: "dismissed" as const, label: copy.filterDismissed, n: dismissed.length, tone: "muted" as const }] : []),
  ];

  const group = (g: RuleGroup) => (
    <RuleGroupView
      key={g.rule}
      group={g}
      copy={copy}
      testID={testID}
      busy={busy === `rule:${g.rule}`}
      onDismissAll={
        client.dismiss && g.level === "info" && (filter === "dismissed" ? g.info?.dismissed : !g.info?.dismissed)
          ? () => void run(`rule:${g.rule}`, () => client.dismiss!({ rule: g.rule, all: true, ...(g.info?.dismissed ? { undo: true } : {}) }), true)
          : undefined
      }
    >
      {(f) => (
        <FindingRow
          key={f.id}
          finding={f}
          caps={caps}
          copy={copy}
          testID={testID}
          actions={rowActions}
          busy={busy !== null && busy.endsWith(`:${f.id}`)}
          noException={g.info?.noException === true}
          ruleDismissed={g.info?.dismissed === true}
          onOpenStep={onOpenStep}
        />
      )}
    </RuleGroupView>
  );

  const doctor = state.doctor;
  return (
    <div className="flex flex-col gap-6" data-testid={tid(testID, "doctor")}>
      {doctor?.error ? (
        <InlineAlert
          variant="destructive"
          title={copy.doctorFailed}
          description={doctor.error}
          testID={tid(testID, "doctor-error")}
          actions={
            onOpenConfig ? (
              <Button size="sm" variant="outline" onClick={onOpenConfig} testID={tid(testID, "doctor-open-config")}>
                {copy.openConfig}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* One row that scrolls sideways on a narrow screen (wrapped rows sat too close for the chips' 44px hit areas), padded on touch so the scroller doesn't clip them. */}
        <div className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto py-1 pointer-coarse:py-3 [&>*]:shrink-0" data-scroll-frame role="group" aria-label={copy.tabs.health}>
          {filters.map((f) => (
            <Chip key={f.id} tone={f.tone} selected={filter === f.id} onSelectedChange={() => setFilter(f.id)} testID={tid(testID, "filter", f.id)}>
              {f.label} {f.n}
            </Chip>
          ))}
        </div>
        {doctor || loading ? (
          <span className="text-xs text-muted-foreground" aria-live="polite" data-testid={tid(testID, "doctor-status")}>
            {loading ? copy.doctorRechecking : doctor ? copy.doctorCheckedAt(copy.formatTime(doctor.at), doctor.watching === true) : null}
          </span>
        ) : null}
      </div>
      {actionError ? <InlineAlert variant="destructive" description={actionError} testID={tid(testID, "doctor-action-error")} /> : null}
      {!attention.length && !recommendations.length && !doctor?.error ? <EmptyState title={copy.healthEmpty} description={copy.healthEmptyDescription} /> : null}
      {attention.length ? (
        <Section title={copy.attentionTitle} testID={tid(testID, "attention")}>
          <div className="flex flex-col gap-4">{attention.map(group)}</div>
        </Section>
      ) : null}
      {recommendations.length ? (
        <Section title={copy.recommendationsTitle} description={filter === "dismissed" ? copy.dismissedHint : copy.recommendationsDescription} testID={tid(testID, "recommendations")}>
          <div className="flex flex-col gap-4">{recommendations.map(group)}</div>
        </Section>
      ) : null}
      {state.exceptions?.length ? (
        <Section title={copy.exceptionsTitle} description={copy.exceptionsDescription} testID={tid(testID, "exceptions")}>
          <div className="divide-y rounded-lg border px-4">
            {state.exceptions.map((x) => (
              <ExceptionRow
                key={`${x.index}:${x.rule}`}
                exception={x}
                copy={copy}
                testID={testID}
                onRemove={
                  canRemove
                    ? (opener) => {
                        remember(opener);
                        setTarget({
                          key: `allow-remove:${x.index}:${x.rule}:${x.file ?? ""}:${x.match ?? ""}`,
                          title: copy.removeExceptionPlanTitle(x.rule),
                          make: () => client.planRemoveException!({ index: x.index, rule: x.rule, ...(x.file ? { file: x.file } : {}), ...(x.match ? { match: x.match } : {}) }),
                        });
                      }
                    : undefined
                }
              />
            ))}
          </div>
        </Section>
      ) : null}
      <ExceptionSheet
        finding={excepting}
        copy={copy}
        testID={testID}
        returnFocus={returnFocus}
        onClose={() => setExcepting(null)}
        onReview={(params) => {
          setExcepting(null);
          setTarget({ key: `allow:${JSON.stringify(params)}`, title: copy.exceptionPlanTitle(params.rule), make: () => client.planException!(params) });
        }}
      />
      <PlanSheet target={target} caps={caps} client={client} copy={copy} testID={testID} onClose={() => setTarget(null)} onChanged={onChanged} returnFocus={returnFocus} />
    </div>
  );
}

function RuleGroupView({
  group,
  copy,
  testID,
  busy,
  onDismissAll,
  children,
}: {
  group: RuleGroup;
  copy: Copy;
  testID: string;
  busy: boolean;
  onDismissAll: (() => void) | undefined;
  children: (f: SettingsFinding) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);
  const id = tid(testID, "rule", group.rule);
  const docs = safeHref(group.info?.docs);
  const rows = all ? group.findings : group.findings.slice(0, GROUP_LIMIT);
  return (
    <div className="overflow-hidden rounded-lg border" data-testid={id} data-rule={group.rule}>
      <div className="flex flex-col gap-1 border-b bg-muted/40 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={LEVEL_VARIANT[group.level] ?? "muted"}>{copy.levels[group.level] ?? group.level}</Badge>
          <Code>{group.rule}</Code>
          <span className="text-sm text-muted-foreground" data-testid={tid(id, "count")}>
            {group.findings.length}
          </span>
          {group.info?.pack ? <Badge variant="muted">{group.info.pack}</Badge> : null}
          {group.required ? (
            <Badge variant="outline" title={copy.requiredRuleHint} data-testid={tid(id, "required")}>
              {copy.requiredRule}
            </Badge>
          ) : null}
          {onDismissAll ? (
            <Button size="sm" variant="ghost" className="ml-auto" disabled={busy} onClick={onDismissAll} testID={tid(id, group.info?.dismissed ? "restore-all" : "dismiss-all")}>
              {group.info?.dismissed ? copy.restoreAll : copy.dismissAll(group.findings.length)}
            </Button>
          ) : null}
        </div>
        {group.info?.why ? (
          <div className="flex flex-col items-start gap-0.5">
            <p className={`text-sm text-muted-foreground ${more ? "" : "line-clamp-2"}`} data-testid={tid(id, "why")}>
              <InlineMarkdown text={group.info.why} />
            </p>
            {!more && group.info.why.length > 160 ? (
              <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setMore(true)} testID={tid(id, "more")}>
                {copy.more}
              </Button>
            ) : null}
          </div>
        ) : null}
        {group.info?.use || docs ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {group.info?.use ? (
              <span>
                {copy.ruleUse} <Code>{group.info.use}</Code>
              </span>
            ) : null}
            {docs ? (
              <a href={docs} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">
                {copy.ruleDocs}
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="divide-y px-4">{rows.map((f) => children(f))}</div>
      {group.findings.length > rows.length ? (
        <div className="border-t px-4 py-2">
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setAll(true)} testID={tid(id, "all")}>
            {copy.showAll(group.findings.length)}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** What a finding's row can do here; each is there only when the host can. */
interface FindingActions {
  onFix: (fixId: string, opener: HTMLElement) => void;
  onOpen?: (finding: SettingsFinding) => void;
  onException?: (finding: SettingsFinding, opener: HTMLElement) => void;
  onDismiss?: (finding: SettingsFinding) => void;
}

function FindingRow({
  finding,
  caps,
  copy,
  testID,
  actions,
  busy,
  noException,
  ruleDismissed,
  onOpenStep,
}: {
  ruleDismissed: boolean;
  finding: SettingsFinding;
  caps: SettingsCapabilities;
  copy: Copy;
  testID: string;
  actions: FindingActions;
  busy: boolean;
  /** The rule takes no exception at all. */
  noException: boolean;
  onOpenStep: ((step: string) => void) | undefined;
}) {
  const fix = finding.fix;
  const href = safeHref(fix?.href);
  const rowId = tid(testID, "finding", finding.id);
  const where = finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}` : null;
  const info = finding.level === "info";
  return (
    <SettingsRow
      testID={rowId}
      label={<span className="whitespace-normal leading-snug">{finding.message}</span>}
      description={
        <span className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant={LEVEL_VARIANT[finding.level] ?? "muted"}>{copy.levels[finding.level] ?? finding.level}</Badge>
            {where ? <span className="break-all font-mono text-xs">{where}</span> : null}
          </span>
          {fix ? <FixHint fix={fix} caps={caps} copy={copy} testID={rowId} onOpenStep={onOpenStep} /> : null}
        </span>
      }
    >
      <span className="flex flex-wrap justify-end gap-2">
        {fix?.kind === "auto" && canAutoFix(caps, fix) ? (
          <Button size="sm" onClick={(e) => actions.onFix(fix.id, e.currentTarget)} testID={tid(rowId, "fix")} aria-label={copy.fixLabel(finding.rule)}>
            {copy.fix}
          </Button>
        ) : fix?.kind === "guided" && (href || (onOpenStep && fix.step)) ? (
          href ? (
            <Button size="sm" variant="outline" asChild>
              <a href={href} data-testid={tid(rowId, "step")}>
                {copy.openStep}
              </a>
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => onOpenStep?.(fix.step!)} testID={tid(rowId, "step")}>
              {copy.openStep}
            </Button>
          )
        ) : null}
        {actions.onOpen && openable(finding.file) ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.onOpen!(finding)} testID={tid(rowId, "open")} aria-label={copy.openFileLabel(where!)}>
            {copy.openFile}
          </Button>
        ) : null}
        {actions.onException && !info && !noException && !finding.required ? (
          <Button size="sm" variant="outline" onClick={(e) => actions.onException!(finding, e.currentTarget)} testID={tid(rowId, "exception")} aria-label={copy.acceptExceptionLabel(finding.rule)}>
            {copy.acceptException}
          </Button>
        ) : null}
        {actions.onDismiss && info && !(finding.dismissed && ruleDismissed) ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => actions.onDismiss!(finding)}
            testID={tid(rowId, finding.dismissed ? "restore" : "dismiss")}
            aria-label={finding.dismissed ? copy.restoreLabel(finding.rule) : copy.dismissLabel(finding.rule)}
          >
            {finding.dismissed ? copy.restore : copy.dismiss}
          </Button>
        ) : null}
      </span>
    </SettingsRow>
  );
}

function ExceptionRow({ exception: x, copy, testID, onRemove }: { exception: SettingsException; copy: Copy; testID: string; onRemove: ((opener: HTMLElement) => void) | undefined }) {
  const id = tid(testID, "exception", String(x.index));
  return (
    <SettingsRow
      testID={id}
      label={
        <span className="flex flex-wrap items-center gap-1.5">
          <Code>{x.rule}</Code>
          {x.file ? <span className="break-all font-mono text-xs">{x.file}</span> : null}
          {x.match ? <span className="text-xs text-muted-foreground">“{x.match}”</span> : null}
          {x.stale ? (
            <Badge variant="warning" data-testid={tid(id, "stale")}>
              {copy.exceptionStale}
            </Badge>
          ) : null}
        </span>
      }
      description={<span className="whitespace-normal">{x.reason}</span>}
    >
      {onRemove ? (
        <Button size="sm" variant="outline" onClick={(e) => onRemove(e.currentTarget)} testID={tid(id, "remove")} aria-label={copy.removeExceptionLabel(x.rule)}>
          {copy.removeException}
        </Button>
      ) : null}
    </SettingsRow>
  );
}

type ExceptionParams = { rule: string; file?: string; match?: string; reason: string };

/** Accept an exception: the rule, where, optionally which message, and the reason. Review plans it as a change to doctor.allow. */
function ExceptionSheet({
  finding,
  copy,
  testID,
  returnFocus,
  onClose,
  onReview,
}: {
  finding: SettingsFinding | null;
  copy: Copy;
  testID: string;
  returnFocus: (event: Event) => void;
  onClose: () => void;
  onReview: (params: ExceptionParams) => void;
}) {
  const sheetId = tid(testID, "exception-sheet");
  return (
    <Sheet open={finding !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent data-testid={sheetId} className="flex flex-col gap-4 sm:max-w-lg" onCloseAutoFocus={returnFocus}>
        {finding ? <ExceptionForm key={finding.id} finding={finding} copy={copy} sheetId={sheetId} onClose={onClose} onReview={onReview} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function ExceptionForm({ finding, copy, sheetId, onClose, onReview }: { finding: SettingsFinding; copy: Copy; sheetId: string; onClose: () => void; onReview: (params: ExceptionParams) => void }) {
  const baseId = useId();
  const [file, setFile] = useState(openable(finding.file) ? finding.file : "");
  const [match, setMatch] = useState("");
  const [reason, setReason] = useState("");
  const params: ExceptionParams = { rule: finding.rule, ...(file.trim() ? { file: file.trim() } : {}), ...(match.trim() ? { match: match.trim() } : {}), reason: reason.trim() };
  const ready = params.reason.length >= 8;
  return (
    <>
      <SheetHeader>
        <SheetTitle>{copy.exceptionTitle(finding.rule)}</SheetTitle>
        <SheetDescription>{copy.exceptionDescription}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-col gap-4 px-4">
        <p className="text-sm">{finding.message}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${baseId}-file`}>{copy.exceptionFile}</Label>
          <Input id={`${baseId}-file`} value={file} onChange={(e) => setFile(e.target.value)} className="font-mono text-sm" aria-describedby={`${baseId}-file-hint`} data-testid={tid(sheetId, "file")} />
          <span id={`${baseId}-file-hint`} className="text-xs text-muted-foreground">
            {copy.exceptionFileHint}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${baseId}-match`}>{copy.exceptionMatch}</Label>
          <Input id={`${baseId}-match`} value={match} maxLength={200} onChange={(e) => setMatch(e.target.value)} aria-describedby={`${baseId}-match-hint`} data-testid={tid(sheetId, "match")} />
          <span id={`${baseId}-match-hint`} className="text-xs text-muted-foreground">
            {copy.exceptionMatchHint}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${baseId}-reason`}>{copy.exceptionReason}</Label>
          <Textarea id={`${baseId}-reason`} value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} aria-describedby={`${baseId}-reason-hint`} data-testid={tid(sheetId, "reason")} />
          <span id={`${baseId}-reason-hint`} className="text-xs text-muted-foreground">
            {copy.exceptionReasonHint}
          </span>
        </div>
        <pre className="overflow-auto rounded-md bg-muted p-3 font-mono text-xs" data-testid={tid(sheetId, "preview")}>
          {JSON.stringify(params, null, 2)}
        </pre>
      </div>
      <SheetFooter className="mt-auto flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} testID={tid(sheetId, "cancel")}>
          {copy.cancel}
        </Button>
        <Button disabled={!ready} onClick={() => onReview(params)} testID={tid(sheetId, "review")}>
          {copy.reviewChange}
        </Button>
      </SheetFooter>
    </>
  );
}

/** The part of a fix shown under the finding: the CLI command when the screen can't act, or the instructions. */
function FixHint({
  fix,
  caps,
  copy,
  testID,
  onOpenStep,
}: {
  fix: SettingsFixRef;
  caps: SettingsCapabilities;
  copy: Copy;
  testID: string;
  onOpenStep: ((step: string) => void) | undefined;
}) {
  if (fix.kind === "auto" && !canAutoFix(caps, fix)) {
    return (
      <span data-testid={tid(testID, "cli")}>
        {copy.runInTerminal} <Code>genesis fix {fix.id}</Code>
      </span>
    );
  }
  if (fix.kind === "guided" && !safeHref(fix.href) && !(onOpenStep && fix.step)) {
    return (
      <span data-testid={tid(testID, "cli")}>
        {/* A guided fix with a step opens in the setup wizard; without one, the CLI's fix, which asks at a terminal. */}
        {copy.runInTerminal} <Code>{fix.step ? `genesis setup --step ${fix.step}` : `genesis fix ${fix.id}`}</Code>
      </span>
    );
  }
  if (fix.kind === "manual" && fix.instructions) {
    return (
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="link" size="sm" className="h-auto px-0" testID={tid(testID, "how")}>
            {copy.howToFix}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <span className="block whitespace-pre-wrap text-sm text-foreground" data-testid={tid(testID, "instructions")}>
            {fix.instructions}
          </span>
        </CollapsibleContent>
      </Collapsible>
    );
  }
  return null;
}

/** What a plan needs that this host can't do. */
function missingFor(plan: SettingsPlan, caps: SettingsCapabilities): string[] {
  const out: string[] = [];
  if (plan.files.length && !caps.writeFiles) out.push("writeFiles");
  if (plan.commands.length && !caps.runCli) out.push("runCli");
  // A plan names its secrets, not their stores: only a host that can set every store applies it.
  if (plan.secrets.length && caps.setSecrets !== true) out.push("setSecrets");
  for (const layer of plan.layers ?? []) {
    if (layer === "database" && !caps.writeDatabase) out.push("writeDatabase");
    if (layer === "file" && !caps.writeFiles && !out.includes("writeFiles")) out.push("writeFiles");
  }
  return out;
}

/**
 * Plan → review → confirm → apply. The plan's hash goes back with `apply`, so the host refuses a
 * plan that went stale while the person read it.
 */
/** What a plan sheet plans: a fix by id, or a change the screen asked the host to plan (an exception, a config value). */
interface PlanTarget {
  /** Changes when the target does: a new key plans again. */
  key: string;
  title: string;
  make: () => Promise<SettingsPlan>;
}

const fixTarget = (client: SettingsClient, copy: Copy, fixId: string): PlanTarget => ({ key: `fix:${fixId}`, title: copy.planTitle(fixId), make: () => client.plan(fixId) });

function PlanSheet({ target, caps, client, copy, testID, onClose, onChanged, returnFocus }: TabProps & { target: PlanTarget | null; onClose: () => void }) {
  const [plan, setPlan] = useState<SettingsPlan | null>(null);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);
  const [result, setResult] = useState<SettingsApplyResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const sheetId = tid(testID, "plan-sheet");
  // Each plan request (and each close) takes a new number; a response is used only while its
  // number is current, so a late plan for fix A never shows, or applies, in fix B's sheet.
  const request = useRef(0);

  const makePlan = useCallback(async (t: PlanTarget) => {
    const mine = ++request.current;
    setBusy(true);
    setPlan(null);
    setError(null);
    setResult(null);
    setConfirming(false);
    try {
      const next = await t.make();
      if (mine === request.current) setPlan(next);
    } catch (e) {
      if (mine === request.current) setError({ message: errorMessage(e), stale: false });
    } finally {
      if (mine === request.current) setBusy(false);
    }
  }, []);

  // A target is made fresh on each render: plan again only when it is a different one.
  const current = useRef(target);
  current.current = target;
  const key = target?.key ?? null;
  useEffect(() => {
    if (key && current.current) void makePlan(current.current);
    else {
      request.current++;
      setPlan(null);
      setError(null);
      setResult(null);
      setConfirming(false);
      setBusy(false);
    }
  }, [key, makePlan]);

  const apply = async () => {
    if (!plan) return;
    const mine = request.current;
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      const applied = await client.apply(plan.fixId, plan.hash);
      if (mine === request.current) setResult(applied);
      await onChanged();
    } catch (e) {
      const stale = e instanceof SettingsProtocolError && e.code === "stale_plan";
      if (mine === request.current) setError({ message: stale ? copy.stalePlan : errorMessage(e), stale });
    } finally {
      if (mine === request.current) setBusy(false);
    }
  };

  const missing = plan ? missingFor(plan, caps) : [];
  return (
    <Sheet open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent data-testid={sheetId} className="flex flex-col gap-4 sm:max-w-2xl" onCloseAutoFocus={returnFocus}>
        <SheetHeader>
          <SheetTitle>{target?.title ?? ""}</SheetTitle>
          <SheetDescription>{plan ? plan.summary : copy.planLoading}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-4 px-4">
          {busy && !plan ? <PageLoading label={copy.planLoading} /> : null}
          {plan ? (
            <>
              {plan.files.length ? (
                <Section title={copy.planFiles} level={3}>
                  <ul className="flex flex-col gap-3" data-testid={tid(sheetId, "files")}>
                    {plan.files.map((f) => (
                      <li key={f.path} className="flex flex-col gap-1">
                        <span className="break-all font-mono text-sm">{f.path}</span>
                        <span className="text-xs text-muted-foreground">{f.why}</span>
                        {f.diff ? <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">{f.diff}</pre> : null}
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : null}
              {plan.commands.length ? (
                <Section title={copy.planCommands} level={3}>
                  <ul className="flex flex-col gap-2" data-testid={tid(sheetId, "commands")}>
                    {plan.commands.map((c, i) => (
                      <li key={i} className="flex flex-col gap-1">
                        <Code>{[c.tool, ...c.args].join(" ")}</Code>
                        <span className="text-xs text-muted-foreground">{c.why}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              ) : null}
              {plan.secrets.length ? (
                <Section title={copy.planSecrets} level={3}>
                  <p className="text-sm" data-testid={tid(sheetId, "secrets")}>
                    {plan.secrets.join(", ")}
                  </p>
                </Section>
              ) : null}
              {plan.manual ? (
                <Section title={copy.planManual} level={3}>
                  <p className="whitespace-pre-wrap text-sm">{plan.manual}</p>
                </Section>
              ) : null}
              {missing.length ? (
                <InlineAlert
                  variant="warning"
                  description={
                    <>
                      {copy.planNeeds} <Code>genesis fix {plan.fixId}</Code>
                    </>
                  }
                  testID={tid(sheetId, "needs")}
                />
              ) : null}
            </>
          ) : null}
          {result ? (
            <InlineAlert
              variant={result.verified ? "success" : "warning"}
              title={result.verified ? copy.applied : copy.appliedUnverified}
              description={result.pullRequestUrl ?? result.message}
              testID={tid(sheetId, "result")}
            />
          ) : null}
          {error ? (
            <InlineAlert
              variant="destructive"
              description={error.message}
              testID={tid(sheetId, "error")}
              actions={
                error.stale && target ? (
                  <Button size="sm" variant="outline" onClick={() => void makePlan(target)} testID={tid(sheetId, "replan")}>
                    {copy.planAgain}
                  </Button>
                ) : undefined
              }
            />
          ) : null}
        </div>
        <SheetFooter className="mt-auto flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} testID={tid(sheetId, "cancel")}>
            {copy.cancel}
          </Button>
          {plan && !result && !missing.length ? (
            <Button onClick={() => setConfirming(true)} disabled={busy} testID={tid(sheetId, "apply")}>
              {copy.apply}
            </Button>
          ) : null}
        </SheetFooter>
      </SheetContent>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent data-testid={tid(sheetId, "confirm")}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{plan ? copy.confirmBody(plan.files.length, plan.commands.length) : null}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid={tid(sheetId, "confirm-cancel")}>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void apply()} data-testid={tid(sheetId, "confirm-apply")}>
              {copy.confirmApply}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Config (genesis.config.json)
// ---------------------------------------------------------------------------

/** A path the host can write (its parseConfigPath): a key elsewhere is edited in the file. */
const PLAIN_PATH = /^[A-Za-z$][A-Za-z0-9_$-]*(\.[A-Za-z0-9_$/-]+){0,4}$/;

/** A config value as its editor holds it. */
function configDraft(entry: SettingsConfigEntry): string {
  const v = entry.value;
  switch (entry.editor) {
    case "boolean":
      return v === true ? "true" : "false";
    case "choice":
    case "text":
      return typeof v === "string" ? v : "";
    case "list":
      return Array.isArray(v) ? v.map(String).join("\n") : "";
    default:
      return entry.set ? JSON.stringify(v, null, 2) : "";
  }
}

function configValue(entry: SettingsConfigEntry, draft: string, copy: Copy): { value: unknown } | { problem: string } {
  switch (entry.editor) {
    case "boolean":
      return { value: draft === "true" };
    case "choice":
    case "text":
      return { value: draft };
    case "list":
      return {
        value: draft
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
      };
    default:
      try {
        return { value: JSON.parse(draft) as unknown };
      } catch {
        return { problem: copy.invalidJson };
      }
  }
}

/** Every setting of genesis.config.json, by block, each changed as a plan the person reviews. */
function ConfigTab({ view, caps, client, copy, testID, onChanged }: TabProps & { view: SettingsConfigView }) {
  const filterId = useId();
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [target, setTarget] = useState<PlanTarget | null>(null);
  const { remember, returnFocus } = useReturnFocus();
  const canEdit = caps.writeFiles && !!client.planConfig;

  const groups = useMemo(() => {
    const blocks = new Set(view.entries.filter((e) => e.path.includes(".")).map((e) => e.path.split(".")[0]!));
    const needle = filter.trim().toLowerCase();
    const out = new Map<string, { head: SettingsConfigEntry | undefined; rows: SettingsConfigEntry[] }>();
    for (const e of view.entries) {
      const top = e.path.split(".")[0]!;
      const name = blocks.has(top) ? top : "";
      const g = out.get(name) ?? { head: undefined, rows: [] };
      out.set(name, g);
      if (name && e.path === top) {
        g.head = e;
        continue;
      }
      if (needle && !`${e.path} ${e.description}`.toLowerCase().includes(needle)) continue;
      g.rows.push(e);
    }
    return [...out].filter(([, g]) => g.rows.length).sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
  }, [view.entries, filter]);

  const plan = (entry: { path: string }, change: { value: unknown } | { remove: true }, opener: HTMLElement | null) => {
    remember(opener);
    const remove = "remove" in change;
    setTarget({
      key: `config:${entry.path}:${remove ? "-" : JSON.stringify(change.value)}`,
      title: remove ? copy.configRemovePlanTitle(entry.path) : copy.configPlanTitle(entry.path),
      make: () => client.planConfig!({ path: entry.path, ...change }),
    });
  };

  const problemPath = view.problem?.path;
  const needle = filter.trim().toLowerCase();
  const other = needle ? view.other.filter((o) => o.path.toLowerCase().includes(needle)) : view.other;
  return (
    <div className="flex flex-col gap-6" data-testid={tid(testID, "config")}>
      <p className="text-sm text-muted-foreground">{copy.configDescription(view.file)}</p>
      {view.problem ? (
        <InlineAlert
          variant="destructive"
          title={copy.configProblem}
          description={view.problem.message}
          testID={tid(testID, "config-problem")}
          actions={
            problemPath && canEdit ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFilter(problemPath);
                  if (view.entries.some((e) => e.path === problemPath && !e.managedBy)) setEditing(problemPath);
                }}
                testID={tid(testID, "config-problem-go")}
              >
                {copy.configGoTo(problemPath)}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {!view.exists ? <InlineAlert variant="info" description={copy.configMissing} testID={tid(testID, "config-missing")} /> : null}
      <div className="flex max-w-md flex-col gap-1.5">
        <Label htmlFor={filterId}>{copy.configFilterLabel}</Label>
        <Input id={filterId} value={filter} placeholder={copy.configFilterPlaceholder} onChange={(e) => setFilter(e.target.value)} data-testid={tid(testID, "config-filter")} />
      </div>
      {groups.length || other.length ? null : <p className="text-sm text-muted-foreground">{copy.noMatches}</p>}
      {groups.map(([name, g]) => (
        <Section key={name || "general"} title={name ? <Code>{name}</Code> : copy.configGeneral} description={g.head?.description} testID={tid(testID, "config-block", name || "general")}>
          <div className="divide-y rounded-lg border px-4">
            {g.rows.map((e) => (
              <ConfigRow
                key={e.path}
                entry={e}
                copy={copy}
                testID={testID}
                canEdit={canEdit}
                problem={problemPath !== undefined && (problemPath === e.path || problemPath.startsWith(`${e.path}.`))}
                editing={editing === e.path}
                onEdit={(on) => setEditing(on ? e.path : null)}
                onPlan={(change, opener) => {
                  setEditing(null);
                  plan(e, change, opener);
                }}
              />
            ))}
          </div>
        </Section>
      ))}
      {other.length ? (
        <Section title={copy.configOther} description={copy.configOtherDescription} testID={tid(testID, "config-other")}>
          <div className="divide-y rounded-lg border px-4">
            {other.map((o) => (
              <SettingsRow
                key={o.path}
                testID={tid(testID, "config-other", o.path)}
                label={
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Code>{o.path}</Code>
                    {problemPath !== undefined && (problemPath === o.path || problemPath.startsWith(`${o.path}.`)) ? (
                      <Badge variant="destructive" data-testid={tid(testID, "config-other", o.path, "problem")}>
                        {copy.configProblemBadge}
                      </Badge>
                    ) : null}
                  </span>
                }
                description={
                  <span className="flex flex-col gap-1">
                    <span className="break-all font-mono text-xs">{JSON.stringify(o.value)}</span>
                    {canEdit && !PLAIN_PATH.test(o.path) ? <span className="text-xs">{copy.configEditInFile}</span> : null}
                  </span>
                }
              >
                {canEdit && PLAIN_PATH.test(o.path) ? (
                  <Button size="sm" variant="ghost" onClick={(ev) => plan(o, { remove: true }, ev.currentTarget)} testID={tid(testID, "config-other", o.path, "remove")} aria-label={copy.configRemoveLabel(o.path)}>
                    {copy.configRemove}
                  </Button>
                ) : null}
              </SettingsRow>
            ))}
          </div>
        </Section>
      ) : null}
      <PlanSheet target={target} caps={caps} client={client} copy={copy} testID={testID} onClose={() => setTarget(null)} onChanged={onChanged} returnFocus={returnFocus} />
    </div>
  );
}

function ConfigRow({
  entry,
  copy,
  testID,
  canEdit,
  problem,
  editing,
  onEdit,
  onPlan,
}: {
  entry: SettingsConfigEntry;
  copy: Copy;
  testID: string;
  canEdit: boolean;
  /** The doctor's config problem names this setting. */
  problem: boolean;
  editing: boolean;
  onEdit: (on: boolean) => void;
  onPlan: (change: { value: unknown } | { remove: true }, opener: HTMLElement | null) => void;
}) {
  const rowId = tid(testID, "config-row", entry.path);
  const inputId = useId();
  const [draft, setDraft] = useState(() => configDraft(entry));
  const editButton = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(editing);
  useEffect(() => {
    // Reset the draft each time the editor opens, from the value as it is now; focus goes back to Edit when it closes.
    if (editing) setDraft(configDraft(entry));
    else if (wasEditing.current && !document.querySelector("[role=dialog]")) editButton.current?.focus();
    wasEditing.current = editing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const parsed = configValue(entry, draft, copy);
  const shown = entry.set ? formatValue(entry.value, copy) : entry.default ? copy.configDefault(entry.default) : copy.configNotSet;
  return (
    <div data-testid={rowId} data-set={entry.set ? "true" : "false"} className={problem ? "-mx-4 border-l-4 border-l-destructive px-3" : undefined}>
      <SettingsRow
        label={
          <span className="flex flex-wrap items-center gap-1.5">
            <Code>{entry.path}</Code>
            {problem ? (
              <Badge variant="destructive" data-testid={tid(rowId, "problem-badge")}>
                {copy.configProblemBadge}
              </Badge>
            ) : null}
          </span>
        }
        description={
          <span className="flex flex-col gap-1">
            {entry.description ? <span className="whitespace-normal">{entry.description}</span> : null}
            <span className="font-mono text-xs text-muted-foreground">{entry.type}</span>
          </span>
        }
      >
        <span className="flex flex-wrap items-center justify-end gap-2">
          <span className={`max-w-[16rem] truncate text-sm ${entry.set ? "text-foreground" : "text-muted-foreground"}`} title={shown} data-testid={tid(rowId, "value")}>
            {shown}
          </span>
          {canEdit && entry.managedBy ? (
            <span className="text-xs text-muted-foreground" data-testid={tid(rowId, "managed")}>
              {copy.configManagedBy[entry.managedBy]}
            </span>
          ) : canEdit ? (
            <Button
              ref={editButton}
              size="sm"
              variant="outline"
              aria-expanded={editing}
              onClick={() => onEdit(!editing)}
              testID={tid(rowId, "edit")}
              aria-label={copy.configEditLabel(entry.path)}
            >
              {copy.edit}
            </Button>
          ) : null}
        </span>
      </SettingsRow>
      {editing ? (
        <div className="flex flex-col gap-3 pb-4" data-testid={tid(rowId, "editor")}>
          <ConfigInput entry={entry} draft={draft} onDraft={setDraft} id={inputId} copy={copy} testID={rowId} problem={"problem" in parsed ? parsed.problem : undefined} />
          {"problem" in parsed ? (
            <span className="text-sm text-destructive" id={`${inputId}-problem`} data-testid={tid(rowId, "problem")}>
              {parsed.problem}
            </span>
          ) : null}
          <span className="flex flex-wrap gap-2">
            <Button size="sm" disabled={"problem" in parsed} onClick={() => "value" in parsed && onPlan({ value: parsed.value }, editButton.current)} testID={tid(rowId, "review")}>
              {copy.reviewChange}
            </Button>
            {entry.set ? (
              <Button size="sm" variant="ghost" onClick={() => onPlan({ remove: true }, editButton.current)} testID={tid(rowId, "remove")} aria-label={copy.configRemoveLabel(entry.path)}>
                {copy.configRemove}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => onEdit(false)} testID={tid(rowId, "cancel")}>
              {copy.cancel}
            </Button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ConfigInput({ entry, draft, onDraft, id, copy, testID, problem }: { entry: SettingsConfigEntry; draft: string; onDraft: (next: string) => void; id: string; copy: Copy; testID: string; problem: string | undefined }) {
  const a11y = problem ? { "aria-invalid": true as const, "aria-describedby": `${id}-problem` } : {};
  const label = <Label htmlFor={id} className="sr-only">{entry.path}</Label>;
  if (entry.editor === "boolean") {
    return (
      <div className="flex items-center gap-3">
        <Switch id={id} autoFocus checked={draft === "true"} onCheckedChange={(on) => onDraft(on ? "true" : "false")} data-testid={tid(testID, "input")} aria-label={entry.path} />
        <span className="text-sm">{draft === "true" ? copy.on : copy.off}</span>
      </div>
    );
  }
  if (entry.editor === "choice" && entry.options?.length) {
    return (
      <>
        {label}
        <Select value={draft} onValueChange={onDraft}>
          <SelectTrigger id={id} autoFocus className="max-w-xs" data-testid={tid(testID, "input")} {...a11y}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {entry.options.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </>
    );
  }
  if (entry.editor === "list" || entry.editor === "json") {
    return (
      <>
        {label}
        <Textarea id={id} autoFocus value={draft} onChange={(e) => onDraft(e.target.value)} rows={entry.editor === "json" ? 6 : 4} className="font-mono text-sm" data-testid={tid(testID, "input")} {...a11y} />
        <span className="text-xs text-muted-foreground">{entry.editor === "list" ? copy.configListHint : copy.configJsonHint}</span>
      </>
    );
  }
  return (
    <>
      {label}
      <Input id={id} autoFocus value={draft} onChange={(e) => onDraft(e.target.value)} className="max-w-md font-mono text-sm" data-testid={tid(testID, "input")} {...a11y} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Secrets
// ---------------------------------------------------------------------------

/**
 * Names and status only. Each field is picked by name, so a value a host sent by mistake is never
 * drawn. A Vault secret can be set or rotated when the host allows it: write-only, the value is
 * held only while the person types it and dropped once sent.
 */
function SecretsTab({ secrets, caps, client, copy, testID, onChanged }: TabProps & { secrets: readonly SettingsSecretStatus[] }) {
  // The sheet stays mounted and opens and closes, so Radix returns focus to the button that opened it.
  const [setting, setSetting] = useState<{ name: string; nonce: number } | null>(null);
  const [open, setOpen] = useState(false);
  const { remember, returnFocus } = useReturnFocus();
  if (!secrets.length) return <EmptyState title={copy.secretsEmpty} />;
  const canVault = canSetSecret(caps, "vault") && typeof client.setSecret === "function";
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{copy.secretHint}</p>
      <div className="divide-y">
        {[...secrets]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((s) => {
            const rowId = tid(testID, "secret", s.name);
            const neededBy = Array.isArray(s.neededBy) ? s.neededBy : [];
            return (
              <SettingsRow
                key={`${s.store}:${s.name}`}
                testID={rowId}
                label={<span className="break-all font-mono text-sm">{s.name}</span>}
                description={
                  <span className="flex flex-col gap-0.5">
                    <span>{copy.secretStores[s.store] ?? s.store}</span>
                    {neededBy.length ? <span className="break-words">{copy.neededBy(neededBy.join(", "))}</span> : null}
                    {s.lastRotated ? <span>{copy.lastRotated(copy.formatTime(s.lastRotated))}</span> : null}
                  </span>
                }
              >
                <Badge variant={SECRET_VARIANT[s.status] ?? "muted"} data-testid={tid(rowId, "status")} data-status={s.status}>
                  {copy.secretStatus[s.status] ?? s.status}
                </Badge>
                {canVault && s.store === "vault" ? (
                  <Button size="sm" variant="outline" onClick={(e) => {
                      remember(e.currentTarget);
                      setSetting((prev) => ({ name: s.name, nonce: (prev?.nonce ?? 0) + 1 }));
                      setOpen(true);
                    }}
                    aria-label={copy.secretLabel(s.name)} testID={tid(rowId, "set")}>
                    {s.status === "set" ? copy.rotateSecret : copy.setSecret}
                  </Button>
                ) : null}
              </SettingsRow>
            );
          })}
      </div>
      <Sheet open={open && setting !== null} onOpenChange={(o) => (o ? undefined : setOpen(false))}>
        {setting ? (
          <SecretSheet
            key={setting.nonce}
            name={setting.name}
            caps={caps}
            client={client}
            copy={copy}
            testID={testID}
            onClose={() => setOpen(false)}
            onChanged={onChanged}
            returnFocus={returnFocus}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

/** `text` with every occurrence of `secret` replaced, so an error that echoes the value never shows it. */
function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join("•••") : text;
}

/**
 * The Vault form. The input is uncontrolled: React never holds the value, so it never reaches the
 * `value` attribute or the markup. It is read once on save and cleared at once (before the request
 * settles), on close and on unmount.
 */
function SecretSheet({ name, client, copy, testID, onClose, onChanged, returnFocus }: TabProps & { name: string; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const sheetId = tid(testID, "secret-sheet");
  const clear = () => {
    if (input.current) input.current.value = "";
    setEmpty(true);
  };
  useEffect(() => {
    const el = input.current;
    return () => {
      if (el) el.value = "";
    };
  }, []);
  const close = () => {
    clear();
    onClose();
  };
  const save = async () => {
    const value = input.current?.value ?? "";
    if (!value || !client.setSecret) return;
    // Out of the field as soon as it is read, not when the request settles.
    clear();
    setBusy(true);
    setError(null);
    try {
      await client.setSecret({ name, store: "vault", value });
      close();
      await onChanged();
    } catch (e) {
      setError(redact(errorMessage(e), value));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SheetContent data-testid={sheetId} className="flex flex-col gap-4 sm:max-w-lg" onCloseAutoFocus={returnFocus}>
      <SheetHeader>
        <SheetTitle>{copy.setSecretTitle(name)}</SheetTitle>
        <SheetDescription>{copy.setSecretDescription}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-1.5 px-4">
        <Label htmlFor={inputId}>{copy.secretValue}</Label>
        <Input
          ref={input}
          id={inputId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          defaultValue=""
          onInput={(e) => setEmpty(e.currentTarget.value === "")}
          data-testid={tid(sheetId, "input")}
        />
        {error ? <InlineAlert variant="destructive" description={error} testID={tid(sheetId, "error")} /> : null}
      </div>
      <SheetFooter className="mt-auto flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={close} testID={tid(sheetId, "cancel")}>
          {copy.cancel}
        </Button>
        <Button onClick={() => void save()} disabled={busy || empty} testID={tid(sheetId, "save")}>
          {copy.save}
        </Button>
      </SheetFooter>
    </SheetContent>
  );
}

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------

function UpgradesTab({ initial, caps, client, copy, testID, onChanged }: TabProps & { initial: SettingsUpgrades | undefined }) {
  const [upgrades, setUpgrades] = useState<SettingsUpgrades | undefined>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const { remember, returnFocus } = useReturnFocus();

  const checks = useRef(0);
  // A refreshed snapshot replaces whatever a check still in flight would bring: that check is stale.
  useEffect(() => {
    checks.current++;
    setUpgrades(initial);
    setBusy(false);
  }, [initial]);

  const check = async (refresh: boolean) => {
    const mine = ++checks.current;
    setBusy(true);
    setError(null);
    try {
      const next = await client.upgrades({ refresh });
      if (mine === checks.current) setUpgrades(next);
    } catch (e) {
      if (mine === checks.current) setError(errorMessage(e));
    } finally {
      if (mine === checks.current) setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {upgrades?.checkedAt ? copy.checkedAt(copy.formatTime(upgrades.checkedAt)) : null}
          {upgrades?.offline ? ` ${copy.offline}` : null}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void check(true)} disabled={busy} testID={tid(testID, "upgrades-check")}>
            {copy.checkAgain}
          </Button>
          {upgrades?.fix && caps.runCli ? (
            <Button size="sm" onClick={(e) => {
                remember(e.currentTarget);
                setFixing(upgrades.fix!.id);
              }} testID={tid(testID, "upgrades-pr")}>
              {copy.openUpgradePr}
            </Button>
          ) : null}
        </div>
      </div>
      {upgrades?.fix && !caps.runCli ? (
        <p className="text-sm text-muted-foreground" data-testid={tid(testID, "upgrades-cli")}>
          {copy.runInTerminal} <Code>genesis upgrade</Code>
        </p>
      ) : null}
      {error ? <InlineAlert variant="destructive" description={error} testID={tid(testID, "upgrades-error")} /> : null}
      {!upgrades?.packages.length ? (
        <EmptyState title={copy.upgradesEmpty} />
      ) : (
        <div className="divide-y">
          {upgrades.packages.map((p) => {
            const rowId = tid(testID, "upgrade", p.name);
            return (
              <SettingsRow
                key={p.name}
                testID={rowId}
                label={<span className="break-all font-mono text-sm">{p.name}</span>}
                description={
                  <span className="flex flex-col gap-1">
                    <span>
                      {p.current}
                      {p.latest && p.latest !== p.current ? ` → ${p.latest}` : ""}
                    </span>
                    {p.notes ? <span className="whitespace-pre-wrap">{p.notes}</span> : null}
                    {safeHref(p.notesUrl) ? (
                      <a className="text-primary-text underline-offset-4 hover:underline" href={safeHref(p.notesUrl)} target="_blank" rel="noreferrer">
                        {copy.releaseNotes}
                      </a>
                    ) : null}
                  </span>
                }
              >
                {p.advisory ? <Badge variant="destructive">{copy.advisory}</Badge> : null}
                <Badge variant={DISTANCE_VARIANT[p.distance] ?? "muted"} data-testid={tid(rowId, "distance")}>
                  {copy.distance[p.distance] ?? p.distance}
                </Badge>
              </SettingsRow>
            );
          })}
        </div>
      )}
      <PlanSheet target={fixing ? fixTarget(client, copy, fixing) : null} caps={caps} client={client} copy={copy} testID={testID} onClose={() => setFixing(null)} onChanged={onChanged} returnFocus={returnFocus} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

/**
 * The history, a page at a time. Rows rather than a ResourceView: the pages come from the
 * protocol's cursor, not a DataProvider resource (see the README's "Audit" note).
 */
function AuditTab({
  state,
  client,
  copy,
  testID,
  pageSize,
  tenant,
}: {
  state: SettingsState;
  client: SettingsClient;
  copy: Copy;
  testID: string;
  pageSize: number;
  tenant: string | undefined;
}) {
  const initial = state.audit;
  const [entries, setEntries] = useState<readonly SettingsAuditEntry[]>(initial?.entries ?? []);
  const [next, setNext] = useState<string | undefined>(initial?.next);
  // The host left the history out of `state`: the first page is fetched here.
  const [fetched, setFetched] = useState(initial !== undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = useMemo(() => secretNames(state.catalogue, state.secrets), [state.catalogue, state.secrets]);

  // A reload (not a next page) makes every earlier request's answer stale.
  const pages = useRef(0);
  const load = useCallback(
    async (cursor: string | undefined, append: boolean) => {
      const mine = append ? pages.current : ++pages.current;
      setBusy(true);
      setError(null);
      try {
        const page = await client.audit({ ...(cursor !== undefined ? { cursor } : {}), limit: pageSize, ...(tenant !== undefined ? { tenant } : {}) });
        if (mine !== pages.current) return;
        const got = Array.isArray(page?.entries) ? page.entries : [];
        setEntries((prev) => (append ? [...prev, ...got] : got));
        setNext(page?.next);
      } catch (e) {
        if (mine === pages.current) setError(errorMessage(e));
      } finally {
        if (mine === pages.current) {
          setBusy(false);
          setFetched(true);
        }
      }
    },
    [client, pageSize, tenant],
  );

  useEffect(() => {
    if (initial) {
      // Supersedes a page still loading: its answer is dropped, so its busy and error go with it.
      pages.current++;
      setEntries(initial.entries ?? []);
      setNext(initial.next);
      setBusy(false);
      setError(null);
      setFetched(true);
    } else void load(undefined, false);
  }, [initial, load]);

  if (!fetched) return <PageLoading label={copy.loading} testID={tid(testID, "audit-loading")} />;
  if (!entries.length && !next && !error) return <EmptyState title={copy.auditEmpty} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="divide-y">
        {entries.map((e) => {
          // Before and after only for a set or clear of a catalogue key that is no secret
          // (auditValuesVisible): a fix, an upgrade or a secret shows its subject and summary only.
          const change =
            auditValuesVisible(e, state.catalogue, names) && (e.before !== undefined || e.after !== undefined)
              ? `${formatValue(e.before, copy)} → ${formatValue(e.after, copy)}`
              : null;
          return (
            <SettingsRow
              key={e.id}
              testID={tid(testID, "audit", e.id)}
              label={
                <span className="whitespace-normal break-words leading-snug">
                  {copy.auditActions[e.action] ?? e.action} <span className="font-mono">{e.subject}</span>
                </span>
              }
              description={
                <span className="flex flex-col gap-0.5">
                  {e.summary ? <span>{e.summary}</span> : null}
                  {change ? <span className="break-all">{change}</span> : null}
                  <span>
                    {[e.actor, copy.formatTime(e.at), e.layer ? layerLabel(copy, e.layer) : null, e.locked ? copy.lock : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              }
            />
          );
        })}
      </div>
      {error ? <InlineAlert variant="destructive" description={error} testID={tid(testID, "audit-error")} /> : null}
      {next ? (
        <div>
          <Button variant="outline" size="sm" onClick={() => void load(next, true)} disabled={busy} testID={tid(testID, "audit-more")}>
            {copy.loadMore}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
