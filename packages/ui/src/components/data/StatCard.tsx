import type { LucideIcon } from "lucide-react";
import type { LinkComponent } from "../../navigation";
import { formatTrend, type TrendInput, type TrendTone, type TrendWords } from "@marktiderman/genesis-core/headless";
import { WidgetTile } from "./widget/WidgetTile";

export type StatCardColor = "primary" | "success" | "warning" | "info" | "destructive" | "muted";

const colorMap: Record<StatCardColor, string> = {
  primary: "text-primary-text",
  success: "text-success",
  warning: "text-warning",
  info: "text-info",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

export interface StatCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon | undefined;
  /** Semantic color key or raw Tailwind class */
  color?: StatCardColor | string;
  /** When set, the card renders as a link to this path. */
  href?: string;
  /**
   * Injectable link component used when `href` is set. Defaults to a plain
   * `<a>` (no router). Pass a router adapter for client-side navigation.
   */
  linkComponent?: LinkComponent;
  /**
   * The change, in percent, and what it's against. `good` is the direction that is good news:
   * `up` (the default) or `down` (churn, open tickets): green when good, red when bad.
   */
  trend?: TrendInput;
  /**
   * The words a screen reader hears the trend in ("down 0.8% vs last month, better"). English by
   * default; pass your language's (genesis-core's `TrendWords`).
   */
  trendWords?: Partial<TrendWords>;
  className?: string;
}

// A trend's colour follows whether the change is good news, as NativeStatCard's. Text-safe stops:
// the bare status tokens (text-success, text-destructive) fall under WCAG AA's 4.5:1 as small text,
// so the trend takes the semantic Tailwind ramp the status badges use, with a dark-mode stop.
const trendTone: Record<TrendTone, string> = {
  good: "text-emerald-700 dark:text-emerald-300",
  bad: "text-red-700 dark:text-red-300",
  neutral: "text-muted-foreground",
};

function resolveColor(color: string): string {
  return (colorMap as Record<string, string>)[color] ?? color;
}

/**
 * A labelled number on a dashboard: the stat tile. Draws the one widget tile
 * (`WidgetTile`, variant `stat`, part `stat-card`), so an app style changes it with every other
 * tile. For a number fed by a view, use `<Widget>` with a `number` widget.
 *
 * @stability Beta
 */
export function StatCard({
  label,
  value,
  icon,
  color = "primary",
  href,
  linkComponent,
  trend,
  trendWords,
  className,
}: StatCardProps) {
  // The trend line is genesis-core's, as NativeStatCard's. A screen reader hears its spoken words
  // ("down 0.8% vs last month, better"), so its meaning isn't carried by colour alone.
  const t = trend ? formatTrend(trend, trendWords) : null;
  return (
    <WidgetTile
      variant="stat"
      label={label}
      value={value}
      icon={icon}
      iconClassName={resolveColor(color)}
      href={href}
      {...(linkComponent ? { linkComponent } : {})}
      className={className}
      detail={
        t ? (
          <>
            <span aria-hidden>{t.text}</span>
            <span className="sr-only">{t.spoken}</span>
          </>
        ) : undefined
      }
      detailClassName={t ? trendTone[t.tone] : undefined}
    />
  );
}
