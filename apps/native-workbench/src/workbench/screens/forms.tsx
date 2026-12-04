/**
 * Components: forms on the phone. "New client" is genesis-ui-native's input family laid out as a
 * sample form: a search for an existing client, text fields, an input group with a prefix and a
 * suffix, a select, a searchable combobox, a date, a long note, a password with Show / Hide and a
 * one-time code. Save checks every field at once and says what's wrong under each. That checking
 * is this screen's own `useState`, there to show the inputs' error states: an app's forms are
 * built on genesis-forms, not on this.
 *
 * "Questionnaire" is a short Genesis Forms definition shown by genesis-forms-native's FormFocus:
 * one question per step, the same engine the web's `<Form>` runs. Nothing is sent anywhere.
 */
import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { parseForm, type FormDefinition } from "@marktiderman/genesis-forms";
import { Button, FormFocus } from "@marktiderman/genesis-forms-native";
import {
  NativeButton,
  NativeCombobox,
  NativeDatePicker,
  NativeIcon,
  NativeInput,
  NativeInputGroup,
  NativeInputOTP,
  NativeLabel,
  NativePasswordToggleField,
  NativeSearchBar,
  NativeSegmentedControl,
  NativeSelect,
  NativeSelectContent,
  NativeSelectItem,
  NativeSelectTrigger,
  NativeText,
  NativeTextarea,
} from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

/** A group under a small uppercase label (as components.tsx draws one). */
function Section({ title, children, footnote }: { title: string; children: ReactNode; footnote?: string }) {
  return (
    <View className="gap-3 px-5 pt-7">
      <NativeText preset="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </NativeText>
      {children}
      {footnote ? (
        <NativeText preset="caption" className="text-muted-foreground">
          {footnote}
        </NativeText>
      ) : null}
    </View>
  );
}

/** A label over a control that has no `label` or `error` prop of its own, and its error under it. */
function Field({ label, error, testID, children }: { label: string; error?: string | undefined; testID?: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <NativeLabel>{label}</NativeLabel>
      {children}
      {error ? (
        <NativeText preset="body-sm" className="text-destructive" testID={testID}>
          {error}
        </NativeText>
      ) : null}
    </View>
  );
}

// --- New client ---------------------------------------------------------------------------------

const EXISTING_CLIENTS = ["Acme Ltd", "Acme Labs", "Globex Studio", "Initech", "Umbrella Health", "Hooli Foods", "Stark Logistics", "Wayne Gardens"];

const INDUSTRIES = [
  { value: "retail", label: "Retail" },
  { value: "health", label: "Health" },
  { value: "software", label: "Software" },
  { value: "hospitality", label: "Hospitality" },
  { value: "education", label: "Education" },
];

const OWNERS = [
  { value: "ada", label: "Ada Lovelace", description: "Account lead" },
  { value: "grace", label: "Grace Hopper", description: "Engineering" },
  { value: "alan", label: "Alan Turing", description: "Research" },
  { value: "katherine", label: "Katherine Johnson", description: "Finance" },
  { value: "barbara", label: "Barbara Liskov", description: "Design" },
];

type Values = {
  company: string;
  contact: string;
  email: string;
  website: string;
  budget: string;
  industry: string;
  owner: string;
  start: Date;
  notes: string;
  password: string;
  code: string;
};

type Errors = Partial<Record<keyof Values, string>>;

const today = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const EMPTY: Values = { company: "", contact: "", email: "", website: "", budget: "", industry: "", owner: "", start: today(), notes: "", password: "", code: "" };

/** Every problem at once, in plain words, keyed by field. */
function validate(v: Values): Errors {
  const e: Errors = {};
  if (!v.company.trim()) e.company = "Enter the company's name.";
  else if (EXISTING_CLIENTS.some((c) => c.toLowerCase() === v.company.trim().toLowerCase())) e.company = `${v.company.trim()} is already a client.`;
  if (!v.contact.trim()) e.contact = "Enter who we'll talk to.";
  if (!v.email.trim()) e.email = "Enter an email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "That doesn't look like an email address.";
  if (v.website.trim() && !/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(v.website.trim())) e.website = "Enter a domain, like acme.example.";
  if (v.budget.trim() && !/^\d+(\.\d{1,2})?$/.test(v.budget.trim())) e.budget = "Enter an amount in dollars, like 1200.";
  if (!v.industry) e.industry = "Pick an industry.";
  if (!v.owner) e.owner = "Pick who looks after this client.";
  if (v.start < today()) e.start = "The start date can't be in the past.";
  if (v.notes.length > 280) e.notes = `Keep notes to 280 characters (${v.notes.length} now).`;
  if (v.password.length < 8) e.password = "Use at least 8 characters.";
  if (!/^\d{6}$/.test(v.code)) e.code = "Enter the 6-digit code.";
  return e;
}

function NewClient({ onSaved }: { onSaved: (what: string) => void }) {
  const [values, setValues] = useState<Values>(EMPTY);
  // Quiet until the first Save; from then on each field's message follows what's typed.
  const [submitted, setSubmitted] = useState(false);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  // The combobox and the code keep their own text: a new key clears them with the rest of the form.
  const [round, setRound] = useState(0);
  const errors = useMemo<Errors>(() => (submitted ? validate(values) : {}), [submitted, values]);

  const set = <K extends keyof Values>(key: K) => (value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? EXISTING_CLIENTS.filter((c) => c.toLowerCase().includes(q)) : [];
  }, [search]);

  const errorCount = Object.keys(errors).length;
  const industryLabel = INDUSTRIES.find((i) => i.value === values.industry)?.label;

  const save = () => {
    setSubmitted(true);
    const found = validate(values);
    const count = Object.keys(found).length;
    if (count) {
      onSaved(`${count} ${count === 1 ? "field needs" : "fields need"} a look`);
      return;
    }
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      onSaved(`Saved ${values.company.trim()}, looked after by ${OWNERS.find((o) => o.value === values.owner)?.label ?? "the team"}`);
      setValues({ ...EMPTY, start: today() });
      setSubmitted(false);
      setRound((r) => r + 1);
    }, 700);
  };

  const reset = () => {
    setValues({ ...EMPTY, start: today() });
    setSubmitted(false);
    setRound((r) => r + 1);
    onSaved("Cleared the form");
  };

  return (
    <>
      <Section title="Already a client?" footnote={search.trim() ? (matches.length ? undefined : "No client by that name: go ahead below.") : "Search before adding, so nobody's added twice."}>
        <NativeSearchBar value={search} onChange={setSearch} placeholder="Search clients" testID="workbench-forms-search" />
        {matches.length ? (
          <View className="overflow-hidden rounded-xl border border-border bg-card" testID="workbench-forms-search-results">
            {matches.map((name, i) => (
              <View key={name} className={i ? "border-t border-border px-4 py-3" : "px-4 py-3"}>
                <NativeText preset="body">{name}</NativeText>
              </View>
            ))}
          </View>
        ) : null}
      </Section>

      <Section title="Company">
        <NativeInput label="Company name" placeholder="Acme Ltd" value={values.company} onChangeText={set("company")} error={errors.company} autoCapitalize="words" testID="workbench-forms-company" />
        <NativeInputGroup
          label="Website"
          prefix="https://"
          placeholder="acme.example"
          value={values.website}
          onChangeText={set("website")}
          error={errors.website}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          testID="workbench-forms-website"
        />
        <NativeInputGroup
          label="Monthly budget"
          prefix="$"
          suffix="/ month"
          placeholder="1200"
          value={values.budget}
          onChangeText={set("budget")}
          error={errors.budget}
          keyboardType="decimal-pad"
          testID="workbench-forms-budget"
        />
        <Field label="Industry" error={errors.industry} testID="workbench-forms-industry-error">
          <NativeSelect value={values.industry} onValueChange={set("industry")}>
            <NativeSelectTrigger className={errors.industry ? "border-destructive" : undefined} testID="workbench-forms-industry">
              <NativeText preset="body-sm" className={industryLabel ? "text-foreground" : "text-muted-foreground"}>
                {industryLabel ?? "Pick an industry"}
              </NativeText>
            </NativeSelectTrigger>
            <NativeSelectContent>
              {INDUSTRIES.map((i) => (
                <NativeSelectItem key={i.value} value={i.value} testID={`workbench-forms-industry-${i.value}`}>
                  {i.label}
                </NativeSelectItem>
              ))}
            </NativeSelectContent>
          </NativeSelect>
        </Field>
      </Section>

      <Section title="Contact">
        <NativeInput label="Contact name" placeholder="Ada Lovelace" value={values.contact} onChangeText={set("contact")} error={errors.contact} autoCapitalize="words" textContentType="name" testID="workbench-forms-contact" />
        <NativeInput
          label="Email"
          placeholder="ada@acme.example"
          value={values.email}
          onChangeText={set("email")}
          error={errors.email}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          leading={<NativeIcon name="mail" size={16} />}
          testID="workbench-forms-email"
        />
      </Section>

      <Section title="Account">
        <Field label="Looked after by" error={errors.owner} testID="workbench-forms-owner-error">
          <NativeCombobox key={round} options={OWNERS} value={values.owner || undefined} onChange={set("owner")} placeholder="Search the team" testID="workbench-forms-owner" />
        </Field>
        <Field label="Starts on" error={errors.start} testID="workbench-forms-start-error">
          <View className="flex-row">
            <NativeDatePicker
              value={values.start}
              onChange={set("start")}
              formatLabel={(d) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
              testID="workbench-forms-start"
            />
          </View>
        </Field>
        <NativeTextarea
          label="Notes"
          placeholder="What they need, who referred them…"
          value={values.notes}
          onChangeText={set("notes")}
          error={errors.notes}
          rows={4}
          testID="workbench-forms-notes"
        />
        <NativeText preset="caption" className="-mt-1 text-right text-muted-foreground">
          {values.notes.length} / 280
        </NativeText>
      </Section>

      <Section title="Client portal" footnote="The code is any six digits here; nothing is sent.">
        <NativePasswordToggleField
          label="Portal password"
          placeholder="At least 8 characters"
          value={values.password}
          onChangeText={set("password")}
          error={errors.password}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          testID="workbench-forms-password"
        />
        <Field label="Code from the client's phone" error={errors.code} testID="workbench-forms-code-error">
          <NativeInputOTP
            key={round}
            maxLength={6}
            separatorAfter={[3]}
            value={values.code}
            onChange={set("code")}
            accessibilityLabel="Code from the client's phone"
            testID="workbench-forms-code"
          />
        </Field>
      </Section>

      <View className="gap-3 px-5 pt-8">
        {submitted && errorCount ? (
          <NativeText preset="body-sm" className="text-destructive" testID="workbench-forms-summary">
            {errorCount === 1 ? "One field needs a look." : `${errorCount} fields need a look.`}
          </NativeText>
        ) : null}
        <NativeButton onPress={save} loading={saving} haptic="success" testID="workbench-forms-submit">
          Add client
        </NativeButton>
        <NativeButton variant="ghost" onPress={reset} testID="workbench-forms-reset">
          Clear
        </NativeButton>
      </View>
    </>
  );
}

// --- Questionnaire ------------------------------------------------------------------------------

/** A short intake questionnaire, checked once when the module loads. */
const QUESTIONNAIRE: FormDefinition = (() => {
  const parsed = parseForm({
    schemaVersion: 1,
    id: "workbench-intake",
    title: "Getting to know you",
    description: "Four quick questions before the first meeting.",
    layout: { mode: "focus" },
    blocks: [
      { kind: "field", id: "name", key: "name", type: "short-text", label: "What should we call you?", required: true },
      {
        kind: "field",
        id: "goal",
        key: "goal",
        type: "single-choice",
        label: "What brings you to Acme?",
        required: true,
        props: {
          options: [
            { value: "grow", label: "Grow my business", description: "More customers, more often" },
            { value: "organise", label: "Get organised", description: "Less admin, fewer spreadsheets" },
            { value: "launch", label: "Launch something new" },
          ],
        },
      },
      { kind: "field", id: "confidence", key: "confidence", type: "rating", label: "How sure are you about the plan?", props: { max: 5, display: "stars", lowLabel: "Not yet", highLabel: "Very" } },
      { kind: "field", id: "call", key: "call", type: "yes-no", label: "Would you like a call this week?" },
    ],
    endings: [{ id: "done", title: "Thanks, {{field:name}}", description: "Ada will be in touch before your first meeting." }],
  });
  if (!parsed.ok) throw new Error(`[workbench] The sample questionnaire doesn't parse: ${parsed.issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  return parsed.form;
})();

function Questionnaire({ onSent }: { onSent: (what: string) => void }) {
  // A new key starts the form again from the first question.
  const [round, setRound] = useState(0);
  return (
    <View style={{ flex: 1 }}>
      <FormFocus
        key={round}
        form={QUESTIONNAIRE}
        onSubmit={async (engine) => {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const name = engine.getState().values.name;
          onSent(`Sent the questionnaire${typeof name === "string" && name ? ` for ${name}` : ""}`);
        }}
        testID="workbench-forms-questionnaire"
        slotProps={{
          ending: {
            actions: (
              <Button onPress={() => setRound((r) => r + 1)} testID="workbench-forms-questionnaire-again">
                Start again
              </Button>
            ),
          },
        }}
      />
    </View>
  );
}

// --- Screen -------------------------------------------------------------------------------------

const MODES = [
  { value: "client", label: "New client" },
  { value: "questionnaire", label: "Questionnaire" },
];

function Forms() {
  const header = useMemo(() => ({ headerTitle: "Forms", large: false }), []);
  const [mode, setMode] = useState("client");
  const [last, setLast] = useState("");
  const top = (
    <>
      <WorkbenchTry last={last} lastTestID="workbench-forms-last" reserve />
      <View className="px-5 pb-1">
        <NativeSegmentedControl options={MODES} value={mode} onChange={setMode} testID="workbench-forms-mode" />
      </View>
    </>
  );
  if (mode === "questionnaire") {
    // The form scrolls itself and keeps Next and Back in reach, so the screen doesn't scroll.
    return (
      <ScreenContainer header={header} testID="workbench-forms">
        {top}
        <Questionnaire onSent={setLast} />
      </ScreenContainer>
    );
  }
  return (
    <ScreenContainer header={header} scroll keyboardShouldPersistTaps="handled" testID="workbench-forms">
      {top}
      <NewClient onSaved={setLast} />
      <View style={{ height: 64 }} />
    </ScreenContainer>
  );
}

export const componentsForms: WorkbenchScreen = {
  id: "forms",
  title: "Forms",
  summary: "Fill in a new client and save to see each check; then try the questionnaire.",
  section: "Components",
  package: "genesis-ui-native",
  covers: [
    "NativeInput",
    "NativeTextarea",
    "NativeSelect",
    "NativeCombobox",
    "NativeDatePicker",
    "NativeInputOTP",
    "NativePasswordToggleField",
    "NativeSearchBar",
    "NativeInputGroup",
    "NativeSegmentedControl",
    "FormFocus",
    "Button",
  ],
  screen: Forms,
};
