// Small display rules several twins share: a stat's trend line, a status badge's tone, a
// stepper's step states, the notification list's day groups and a custom view's state.

import { addDays, dayIn, type Day } from "../dates";
import { dayOfDate } from "./calendar";

/** A stat's change in percent, what it's measured against, and which way is good. */
export interface TrendInput {
  value: number;
  label: string;
  /** The direction that is good news: `up` (revenue, the default) or `down` (churn, open tickets). */
  good?: "up" | "down" | undefined;
}

/** Whether a change is good news, bad news, or no change. */
export type TrendTone = "good" | "bad" | "neutral";

/**
 * The words a trend is spoken with. English by default (`TREND_WORDS`); an app in another language
 * passes its own, as chat's copy is overridden.
 */
export interface TrendWords {
  /** Before a rise: "up" ("up 12% vs last week"). */
  up: string;
  /** Before a fall: "down". */
  down: string;
  /** In place of the change when it is zero: "no change". */
  noChange: string;
  /** After good news: "better". */
  better: string;
  /** After bad news: "worse". */
  worse: string;
}

/** The English trend words, the default. */
export const TREND_WORDS: Readonly<TrendWords> = { up: "up", down: "down", noChange: "no change", better: "better", worse: "worse" };

/**
 * A stat's change: "+12% vs last week", whether it went up (`positive`, kept for older callers),
 * whether that is good news (`tone`, from `good`: a fall in churn is good), and the words a screen
 * reader says ("down 0.8% vs last month, better"), in `words` (English by default).
 */
export function formatTrend(
  trend: TrendInput,
  words: Partial<TrendWords> = {},
): { text: string; positive: boolean; tone: TrendTone; spoken: string } {
  const w = { ...TREND_WORDS, ...words };
  const positive = trend.value >= 0;
  const tone: TrendTone = trend.value === 0 ? "neutral" : trend.value > 0 === (trend.good !== "down") ? "good" : "bad";
  const change = trend.value === 0 ? w.noChange : `${trend.value > 0 ? w.up : w.down} ${Math.abs(trend.value)}%`;
  const spoken = `${change} ${trend.label}`.trim() + (tone === "good" ? `, ${w.better}` : tone === "bad" ? `, ${w.worse}` : "");
  return { text: `${positive ? "+" : ""}${trend.value}% ${trend.label}`, positive, tone, spoken };
}

/** The goal and task statuses StatusBadge draws. */
export type StatusBadgeStatus = "onTrack" | "atRisk" | "offTrack" | "done" | "blocked" | "inProgress";

/** Each status's tone: the tint both platforms draw it in. */
export const STATUS_BADGE_TONES: Readonly<Record<StatusBadgeStatus, "success" | "warning" | "info" | "danger">> = {
  onTrack: "success",
  done: "success",
  atRisk: "warning",
  inProgress: "info",
  offTrack: "danger",
  blocked: "danger",
};

/** A status in words, for a badge with no children: "On track", "In progress". */
export function statusBadgeLabel(status: StatusBadgeStatus): string {
  const spaced = status.replace(/([A-Z])/g, " $1").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Where a step is in a stepper, from the current one. */
export type StepState = "complete" | "current" | "upcoming";

/** The state of step `index` when `current` is the step the person is on. */
export function stepState(index: number, current: number): StepState {
  return index < current ? "complete" : index === current ? "current" : "upcoming";
}

/**
 * The day group a notification goes under: "Upcoming" for a later day (scheduled, or a clock
 * that runs ahead), then "Today", "Yesterday" and "Earlier".
 */
export type NotificationDayBucket = "Upcoming" | "Today" | "Yesterday" | "Earlier";

/** The day groups in the order a list shows them. */
export const NOTIFICATION_DAY_BUCKETS: readonly NotificationDayBucket[] = ["Upcoming", "Today", "Yesterday", "Earlier"];

export interface NotificationClock {
  /** The moment the groups count from. Default now. */
  now?: Date | undefined;
  /**
   * The zone whose days are counted (an IANA name, "Europe/Paris"). Default the device's. A
   * server rendering the list passes the person's zone, or its days won't be theirs.
   */
  timeZone?: string | undefined;
}

function dayAt(at: Date, timeZone: string | undefined): Day {
  return timeZone ? dayIn(timeZone, at) : dayOfDate(at);
}

/** Which day group `timestamp` belongs to, counted in calendar days on `timeZone`'s clock. */
export function notificationDayBucket(timestamp: string | Date, clock: NotificationClock = {}): NotificationDayBucket {
  const at = typeof timestamp === "string" ? new Date(timestamp) : timestamp;
  // A timestamp that isn't one has no day: it goes last rather than under a wrong heading.
  if (Number.isNaN(at.getTime())) return "Earlier";
  const today = dayAt(clock.now ?? new Date(), clock.timeZone);
  const day = dayAt(at, clock.timeZone);
  if (day > today) return "Upcoming";
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return "Earlier";
}

/**
 * Notifications under day headings (Upcoming, Today, Yesterday, Earlier), in that order, each
 * keeping the order given. Empty groups are left out.
 */
export function groupNotificationsByDay<N extends { timestamp: string | Date }>(
  items: readonly N[],
  clock: NotificationClock = {},
): { title: NotificationDayBucket; data: N[] }[] {
  const now = clock.now ?? new Date();
  const map = new Map<NotificationDayBucket, N[]>();
  for (const item of items) {
    const bucket = notificationDayBucket(item.timestamp, { now, timeZone: clock.timeZone });
    const group = map.get(bucket);
    if (group) group.push(item);
    else map.set(bucket, [item]);
  }
  return NOTIFICATION_DAY_BUCKETS.flatMap((title) => {
    const data = map.get(title);
    return data ? [{ title, data }] : [];
  });
}

/** Where a custom view is: the states Genesis draws, then `ready` for the app's own. */
export type CustomViewStatus = "loading" | "error" | "empty" | "ready";

/** A custom view's state from its query: an error first, then the first load, then no rows. */
export function customViewStatus(query: { error: unknown; loading: boolean; empty: boolean }): CustomViewStatus {
  return query.error ? "error" : query.loading ? "loading" : query.empty ? "empty" : "ready";
}
