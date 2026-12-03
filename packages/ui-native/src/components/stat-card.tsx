/**
 * StatCard — a labelled number on a dashboard: the twin of genesis-ui's StatCard, with the same
 * `label`, `value`, `color` and `trend`. `onPress` makes the tile a button (the web's `href`).
 * The trend line ("+12% vs last week") is genesis-core's `formatTrend`, as on the web: green when
 * the change is good news, red when it's bad (`trend.good: "down"` for churn, where a fall is good),
 * grey when nothing changed, and read aloud with its direction ("down 0.8% vs last month, better";
 * `trendWords` for another language). A number value is grouped in the reader's locale ("1,284"),
 * genesis-core's `toWidgetText`.
 *
 * StatusBadge — a goal or task status as a tinted badge: the twin of genesis-ui's StatusBadge,
 * the status's tone from genesis-core's `STATUS_BADGE_TONES`, drawn by NativeBadge.
 *
 * UserAvatar — a person's photo, or their initials: the twin of genesis-ui's UserAvatar, on
 * NativeAvatar, with initials from genesis-core's `initialsOf` and the person's name as the label.
 *
 * @stability Beta
 */
import type { ReactNode } from "react";
import { formatTrend, STATUS_BADGE_TONES, statusBadgeLabel, type StatusBadgeStatus, type TrendInput, type TrendTone, type TrendWords } from "@marktiderman/genesis-core/headless";
import { initialsOf, toWidgetText } from "@marktiderman/genesis-core/resource-view";
import { NativeAvatar } from "./avatar";
import { NativeBadge } from "./badge";
import { WidgetTile } from "./widget-tile";
import { View } from "react-native";
import { cn } from "../utils";

export type NativeStatCardColor = "primary" | "success" | "warning" | "info" | "destructive" | "muted";

const ICON_TONE: Record<NativeStatCardColor, string> = {
  primary: "text-primary-text",
  success: "text-success",
  warning: "text-warning",
  info: "text-info",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

export interface NativeStatCardProps {
  label: string;
  value: string | number;
  /** An icon (a NativeIcon) beside the label. */
  icon?: ReactNode;
  /** The icon's tone. Default `primary`. */
  color?: NativeStatCardColor;
  /**
   * The change, in percent, and what it's against. `good` is the direction that is good news:
   * `up` (the default) or `down` (churn, open tickets), which sets the colour.
   */
  trend?: TrendInput;
  /**
   * The words a screen reader hears the trend in ("down 0.8% vs last month, better"). English by
   * default; pass your language's (genesis-core's `TrendWords`).
   */
  trendWords?: Partial<TrendWords>;
  /** Makes the tile a button (open the list behind the number). */
  onPress?: () => void;
  className?: string;
  testID?: string;
}

// Text-safe stops: the bare status tokens (text-success, text-destructive) fall under WCAG AA's
// 4.5:1 as small text, so the trend takes the semantic Tailwind ramp NativeBadge uses, with a
// dark-mode stop.
const TREND_TONE: Record<TrendTone, string> = {
  good: "text-emerald-700 dark:text-emerald-300",
  bad: "text-red-700 dark:text-red-300",
  neutral: "text-muted-foreground",
};

// A number value grouped in the reader's locale ("1,284"), with exactly the digits it was given:
// JavaScript's shortest exact form (String(v)) says how many decimals that takes, so 0.001 stays
// 0.001 and 0.0000010000000000000002 keeps its last 2, not rounded. A value that would need more
// than the 20 decimals a locale formatter allows (1e-21) is written in scientific notation ("1E-21").
const statNumber = (v: number) => {
  const [mantissa = "0", exponent = "0"] = String(Math.abs(v)).split("e");
  const decimals = (mantissa.split(".")[1]?.length ?? 0) - Number(exponent);
  if (decimals <= 20) return new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.max(0, decimals) }).format(v);
  const significant = mantissa.replace(".", "").replace(/^0+/, "").length;
  return new Intl.NumberFormat(undefined, { notation: "scientific", maximumSignificantDigits: Math.min(21, Math.max(1, significant)) }).format(v);
};
const statValueText = (value: number) => toWidgetText(value, statNumber);

export function NativeStatCard({ label, value, icon, color = "primary", trend, trendWords, onPress, className, testID = "native-stat-card" }: NativeStatCardProps) {
  const t = trend ? formatTrend(trend, trendWords) : null;
  return (
    <WidgetTile
      variant="stat"
      label={label}
      value={typeof value === "number" ? statValueText(value) : value}
      icon={icon ? <View className={ICON_TONE[color]}>{icon}</View> : undefined}
      detail={t?.text}
      detailLabel={t?.spoken}
      detailClassName={t ? TREND_TONE[t.tone] : undefined}
      onPress={onPress}
      className={className}
      testID={testID}
    />
  );
}

export interface NativeStatusBadgeProps {
  status: StatusBadgeStatus;
  /** The words. Default the status's ("On track"). */
  children?: ReactNode;
  className?: string;
  testID?: string;
}

export function NativeStatusBadge({ status, children, className, testID }: NativeStatusBadgeProps) {
  return (
    <NativeBadge variant={STATUS_BADGE_TONES[status]} className={className} testID={testID ?? `status-badge-${status}`}>
      {children ?? statusBadgeLabel(status)}
    </NativeBadge>
  );
}

export interface NativeUserAvatarProps {
  /** The person's full name: the initials and what a screen reader hears. */
  name: string;
  src?: string | null;
  /** `sm` 32, `default` 40, `lg` 48 points, as the web's sizes. */
  size?: "sm" | "default" | "lg";
  /** In a list of people: two letters for a one-word name, as the web's `distinct`. */
  distinct?: boolean;
  className?: string;
  testID?: string;
}

const AVATAR_SIZE = { sm: 32, default: 40, lg: 48 } as const;

export function NativeUserAvatar({ name, src, size = "default", distinct, className, testID }: NativeUserAvatarProps) {
  return (
    <NativeAvatar
      src={src}
      alt={name}
      fallback={initialsOf(name, { distinct }) || "?"}
      size={AVATAR_SIZE[size]}
      className={cn(className)}
      testID={testID ?? "native-user-avatar"}
    />
  );
}
