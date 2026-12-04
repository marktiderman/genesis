/**
 * Standards: the design system on the phone. Appearance switches the whole app between the
 * system's choice, light and dark at once (the root GenesisThemeProvider's `setMode`, which it
 * passes down to the platform, so iOS system colors follow). Accent previews the controls under
 * another brand's primary: a nested GenesisThemeProvider with the brand's role variables set on a
 * view, as the native app shell does for the app's own brand. Below: the theme roles as this phone
 * draws them, the type scale, radii, spacing and the neutral and status palettes from the tokens.
 */
import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { vars } from "nativewind";
import { brandRoleVariables, genesisBrand, THEME_ROLES, type CanonicalBrand } from "@marktiderman/genesis-design-system";
import { GenesisThemeProvider, useTheme, type ThemeMode } from "@marktiderman/genesis-design-system/theme";
import { nativeColors, nativeRadius, nativeSpacing, nativeTypography } from "@marktiderman/genesis-design-system/tokens/native";
import {
  NativeBadge,
  NativeButton,
  NativeChip,
  NativeChipGroup,
  NativeProgress,
  NativeSegmentedControl,
  NativeSwitch,
  NativeText,
  useThemeRoles,
  type TextPreset,
} from "@marktiderman/genesis-ui-native";
import { ScreenContainer } from "@marktiderman/genesis-ui-native/layouts";
import { WorkbenchTry } from "../try-line";
import type { WorkbenchScreen } from "../registry";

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

function Group({ children }: { children: ReactNode }) {
  return <View className="overflow-hidden rounded-xl border border-border bg-card">{children}</View>;
}

/** A color chip with its name and value beside it. */
function Swatch({ color, name, value, last }: { color: unknown; name: string; value?: string; last?: boolean }) {
  const roles = useThemeRoles();
  return (
    <View
      className="flex-row items-center gap-3 px-4 py-2.5"
      style={last ? undefined : { borderBottomWidth: 0.5, borderBottomColor: roles.separator }}
    >
      <View style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: color as string, borderWidth: 0.5, borderColor: roles.separator }} />
      <NativeText preset="body" className="flex-1">
        {name}
      </NativeText>
      {value ? (
        <NativeText preset="caption" className="text-muted-foreground">
          {value}
        </NativeText>
      ) : null}
    </View>
  );
}

// --- Accent previews ----------------------------------------------------------------------------

/** The Genesis brand with another primary: what a consumer brand package supplies. */
function withAccent(name: string, light: string, dark: string): CanonicalBrand {
  return { ...genesisBrand, name, accent: { ...genesisBrand.accent, DEFAULT: light, light, dark } };
}

// Other primaries from the token palette (the darker step on light, the brighter on dark): an app
// brings its own from its brand package.
const { info, success, warning } = nativeColors.semantic;
const ACCENTS: { value: string; label: string; brand: CanonicalBrand }[] = [
  { value: "genesis", label: "Genesis", brand: genesisBrand },
  { value: "blue", label: "Blue", brand: withAccent("acme-blue", info.dark, info.DEFAULT) },
  { value: "green", label: "Green", brand: withAccent("acme-green", success.dark, success.DEFAULT) },
  { value: "amber", label: "Amber", brand: withAccent("acme-amber", warning.dark, warning.DEFAULT) },
];

/** Its children under `brand`: the theme context for hooks, the role variables for class names. */
function BrandPreview({ brand, mode, children }: { brand: CanonicalBrand; mode: "light" | "dark"; children: ReactNode }) {
  const style = useMemo(() => vars(brandRoleVariables(brand)[mode]), [brand, mode]);
  return (
    <GenesisThemeProvider brand={brand} mode={mode}>
      <View style={style}>{children}</View>
    </GenesisThemeProvider>
  );
}

function PreviewCard() {
  const roles = useThemeRoles();
  const [on, setOn] = useState(true);
  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-4" testID="workbench-theme-preview">
      <View className="flex-row items-center gap-3">
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: roles.primary, alignItems: "center", justifyContent: "center" }}>
          <NativeText preset="label" style={{ color: roles.onPrimary }}>
            A
          </NativeText>
        </View>
        <View className="flex-1">
          <NativeText preset="label">Acme onboarding</NativeText>
          <NativeText preset="caption" className="text-muted-foreground">
            3 of 4 steps done
          </NativeText>
        </View>
        <NativeBadge>New</NativeBadge>
      </View>
      <NativeProgress value={75} />
      <View className="flex-row items-center justify-between">
        <NativeText preset="body-sm" className="text-primary">
          View the checklist
        </NativeText>
        <NativeSwitch checked={on} onCheckedChange={setOn} accessibilityLabel="Reminders" />
      </View>
      <View className="flex-row gap-2">
        <NativeButton className="flex-1">Continue</NativeButton>
        <NativeButton variant="outline" className="flex-1">
          Later
        </NativeButton>
      </View>
    </View>
  );
}

// --- Screen -------------------------------------------------------------------------------------

const MODES: { value: ThemeMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const PRESETS: TextPreset[] = ["h1", "h2", "h3", "h4", "body", "body-sm", "label", "caption"];

function Theme() {
  const header = useMemo(() => ({ headerTitle: "Theme", large: false }), []);
  const theme = useTheme();
  const roles = useThemeRoles();
  const [accent, setAccent] = useState("genesis");
  const [last, setLast] = useState("");
  const chosen = ACCENTS.find((a) => a.value === accent) ?? ACCENTS[0]!;

  return (
    <ScreenContainer header={header} scroll testID="workbench-theme">
      <WorkbenchTry last={last} lastTestID="workbench-theme-last" reserve />

      <Section title="Appearance" footnote="The whole app follows, until you pick System again.">
        <NativeSegmentedControl
          options={MODES}
          value={theme.mode}
          onChange={(next) => {
            theme.setMode(next as ThemeMode);
            setLast(`Appearance: ${MODES.find((m) => m.value === next)?.label ?? next}`);
          }}
          testID="workbench-theme-mode"
        />
        <NativeText preset="body-sm" className="text-muted-foreground" testID="workbench-theme-resolved">
          Drawing in {theme.resolvedMode} mode.
        </NativeText>
      </Section>

      <Section title="Accent" footnote="A brand's primary, previewed here only: the app keeps its own.">
        <NativeChipGroup
          mode="single"
          value={accent}
          onChange={(next) => {
            setAccent(next);
            setLast(`Accent: ${ACCENTS.find((a) => a.value === next)?.label ?? next}`);
          }}
          testID="workbench-theme-accent"
        >
          <View className="flex-row flex-wrap gap-2">
            {ACCENTS.map((a) => (
              <NativeChip key={a.value} value={a.value} testID={`workbench-theme-accent-${a.value}`}>
                {a.label}
              </NativeChip>
            ))}
          </View>
        </NativeChipGroup>
        <BrandPreview brand={chosen.brand} mode={theme.resolvedMode}>
          <PreviewCard />
        </BrandPreview>
      </Section>

      <Section title="Roles" footnote="What screens color with. On iPhone most are system colors, so they follow contrast settings too.">
        <Group>
          <Swatch name="primary" color={roles.primary} />
          <Swatch name="onPrimary" color={roles.onPrimary} />
          {THEME_ROLES.map((role, i) => (
            <Swatch key={role} name={role} color={roles[role]} last={i === THEME_ROLES.length - 1} />
          ))}
        </Group>
      </Section>

      <Section title="Type">
        <Group>
          {PRESETS.map((preset, i) => {
            const token = nativeTypography[preset as keyof typeof nativeTypography] as { fontSize: number; lineHeight: number; fontWeight: number } | undefined;
            return (
              <View key={preset} className="flex-row items-baseline justify-between gap-3 px-4 py-2.5" style={i ? { borderTopWidth: 0.5, borderTopColor: roles.separator } : undefined}>
                <NativeText preset={preset} className="flex-1" numberOfLines={1}>
                  {preset === "caption" || preset === "label" ? `The ${preset}` : "Acme onboarding"}
                </NativeText>
                <NativeText preset="caption" className="text-muted-foreground">
                  {preset}
                  {token ? ` · ${token.fontSize}/${token.lineHeight}` : ""}
                </NativeText>
              </View>
            );
          })}
        </Group>
      </Section>

      <Section title="Radii">
        <View className="flex-row flex-wrap gap-3">
          {Object.entries(nativeRadius).map(([name, r]) => (
            <View key={name} className="items-center gap-1">
              <View style={{ width: 56, height: 56, borderRadius: Math.min(r, 28), backgroundColor: roles.fill, borderWidth: 1, borderColor: roles.separator }} />
              <NativeText preset="caption" className="text-muted-foreground">
                {name} · {r === 9999 ? "full" : r}
              </NativeText>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Spacing">
        <Group>
          {Object.entries(nativeSpacing).map(([name, value], i) => (
            <View key={name} className="flex-row items-center gap-3 px-4 py-2.5" style={i ? { borderTopWidth: 0.5, borderTopColor: roles.separator } : undefined}>
              <View style={{ width: value * 3, height: 10, borderRadius: 3, backgroundColor: roles.tint }} />
              <NativeText preset="body-sm" className="flex-1">
                {name}
              </NativeText>
              <NativeText preset="caption" className="text-muted-foreground">
                {value} pt
              </NativeText>
            </View>
          ))}
        </Group>
      </Section>

      <Section title="Neutral">
        <View className="flex-row overflow-hidden rounded-xl">
          {Object.entries(nativeColors.neutral).map(([step, color]) => (
            <View key={step} style={{ flex: 1, height: 44, backgroundColor: color }} accessibilityLabel={`Neutral ${step}`} />
          ))}
        </View>
      </Section>

      <Section title="Status">
        <Group>
          {Object.entries(nativeColors.semantic).map(([name, scale], i, all) => (
            <Swatch key={name} name={name} color={scale.DEFAULT} value={scale.DEFAULT} last={i === all.length - 1} />
          ))}
        </Group>
      </Section>
      <View style={{ height: 48 }} />
    </ScreenContainer>
  );
}

export const standardsTheme: WorkbenchScreen = {
  id: "theme",
  title: "Theme",
  summary: "Switch light and dark, preview another accent, and browse the tokens.",
  section: "Standards",
  package: "genesis-design-system",
  covers: ["GenesisThemeProvider", "useThemeRoles", "NativeSegmentedControl", "NativeChipGroup", "NativeButton", "NativeProgress", "NativeSwitch", "NativeBadge"],
  screen: Theme,
};
