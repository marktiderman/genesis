import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge, twMerge } from "tailwind-merge";
import { format, formatDistanceToNow } from "date-fns";
import { dayIn, daysBetween, deviceTimeZone, isTimeZone } from "@marktiderman/genesis-core/dates";
import { uiMessages, type UiMessages } from "./messages-en";
import { fillMessage } from "./messages-en";

/** What `extendClassMerge` takes: tailwind-merge's `extendTailwindMerge` configuration. */
export type ClassMergeExtension = Parameters<typeof extendTailwindMerge>[0];

let mergeClasses: (classes: string) => string = twMerge;

/**
 * Teach `cn` (every Genesis component's class merge) the app's own utilities, so a class the app
 * adds to its theme isn't dropped as a conflict. tailwind-merge only knows Tailwind's default
 * scale: an app's `text-title-lg` reads as a font size and replaces `text-foreground`, and its
 * `shadow-theme-card` as a shadow colour. Declare them once, in a module both the server and the
 * client load (the app's Genesis setup), before anything renders:
 *
 * ```ts
 * extendClassMerge({ extend: { classGroups: { "font-size": [{ text: ["title-sm", "title-lg"] }], shadow: [{ shadow: ["theme-card"] }] } } });
 * ```
 *
 * Each call replaces the previous extension (it doesn't stack), so declare every group in one.
 *
 * @stability Beta
 */
export function extendClassMerge(extension: ClassMergeExtension): void {
  mergeClasses = extendTailwindMerge(extension);
}

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs));
}

export function formatDate(date: string | Date) {
  return format(new Date(date), "MMM d, yyyy");
}

/** How `formatRelativeTime` and `DateCell` word a time: date-fns' distance (the default) or `relativeTime`'s. */
export type RelativeTimeStyle = "distance" | "short";

/**
 * A time relative to now. The default, `style: "distance"`, is date-fns' wording ("about 2 hours
 * ago"); `style: "short"` is `relativeTime`'s ("2 hours ago", "yesterday", "Oct 21"), in `words`
 * (a screen's `useUiMessages().time`, so a translation applies) or the English catalogue.
 */
export function formatRelativeTime(
  date: string | Date,
  options: { style?: RelativeTimeStyle | undefined; words?: RelativeTimeWords | undefined } = {},
) {
  if (options.style === "short") return relativeTime(date, new Date(), { words: options.words });
  return formatDistanceToNow(new Date(date), { addSuffix: true });
}

const SECOND = 1_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * The words `relativeTime` uses (`uiMessages.time`), with the locale Intl formats hours, days and
 * dates in, so a translated catalogue gets its own language's "yesterday" and "Oct 21".
 */
export type RelativeTimeWords = UiMessages["time"];

/** How `relativeTime` says it. */
export interface RelativeTimeOptions {
  /** The calendar days are counted on; default the device's. An unknown zone reads as the device's. */
  timeZone?: string | undefined;
  /** The words, from the messages in effect (`useUiMessages().time`); default the English catalogue. */
  words?: RelativeTimeWords | undefined;
  /**
   * `"short"` (the default): "3 min ago", "2 hours ago", "yesterday", "Oct 21". `"compact"`, for a
   * dense list such as an inbox: "now", "5m", the clock time today, "Yesterday", the weekday, "12 Mar";
   * ahead, "in 5m", then the clock time today and the date after.
   */
  style?: "short" | "compact" | undefined;
  /** The locale Intl formats in, when it isn't the words' own (`words.locale`). */
  locale?: string | undefined;
  /**
   * Count the last minute in seconds ("12 sec ago", compact "12s") instead of "just now": for a
   * time that changes while it's watched (a last-seen stamp that is polled, a running sync). Under
   * a second is still "just now" ("now").
   */
  seconds?: boolean | undefined;
}

/** An instant as a Date, or null when it isn't one. */
function instantOf(value: unknown): Date | null {
  const at = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * When something happens, as people say it: "just now", "3 min ago", "2 hours ago",
 * "yesterday", "4 days ago", or ahead "in 5 min", "in 2 hours", "tomorrow"; past a week, the date
 * ("Oct 21", with the year when it isn't this one). Days are counted on the viewer's calendar
 * (`timeZone`, default the device's). `style: "compact"` is the inbox wording. The one relative-time
 * wording in Genesis: `formatRelativeTime(…, { style: "short" })`, `DateCell({ relative: "short" })`,
 * `relativeDatetimeRenderer` and genesis-chat's inbox all use it.
 */
export function relativeTime(value: unknown, now: Date = new Date(), options: RelativeTimeOptions = {}): string {
  const at = instantOf(value);
  if (!at) return String(value);
  const zone = options.timeZone && isTimeZone(options.timeZone) ? options.timeZone : deviceTimeZone();
  const w = options.words ?? uiMessages.time;
  const locale = options.locale ?? w.locale;
  const ago = now.getTime() - at.getTime();
  const days = () => daysBetween(dayIn(zone, at), dayIn(zone, now)); // > 0: in the past
  const date = () =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      timeZone: zone,
      ...(dayIn(zone, at).slice(0, 4) === dayIn(zone, now).slice(0, 4) ? {} : { year: "numeric" }),
    }).format(at);

  const secs = Math.floor(Math.abs(ago) / SECOND);
  if (options.style === "compact") {
    if (Math.abs(ago) < MINUTE) {
      if (!options.seconds || secs < 1) return w.now;
      return fillMessage(ago > 0 ? w.secondsShort : w.inSecondsShort, { n: String(secs) });
    }
    // Ahead (a scheduled send, a deadline): its own words, never "now" or the past's "5m".
    if (ago < 0 && -ago < HOUR) return fillMessage(w.inMinutesShort, { n: String(Math.floor(-ago / MINUTE)) });
    if (ago < HOUR && ago > 0) return fillMessage(w.minutesShort, { n: String(Math.floor(ago / MINUTE)) });
    const d = days();
    if (d === 0) return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone }).format(at);
    if (d === 1) return w.yesterday;
    if (d > 1 && d < 7) return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: zone }).format(at);
    return date();
  }

  if (Math.abs(ago) < MINUTE) {
    if (!options.seconds || secs < 1) return w.justNow;
    return fillMessage(ago > 0 ? w.secondsAgo : w.inSeconds, { n: String(secs) });
  }
  if (Math.abs(ago) < HOUR) {
    const n = String(Math.floor(Math.abs(ago) / MINUTE));
    return fillMessage(ago > 0 ? w.minutesAgo : w.inMinutes, { n });
  }
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const d = days();
  if (d === 0) return rtf.format(-Math.trunc(ago / HOUR), "hour");
  if (Math.abs(d) < 7) return rtf.format(-d, "day");
  return date();
}

/**
 * A 44×44px hit area on a coarse pointer (touch), centred on a control that draws smaller (a 24px
 * switch, a 16px checkbox, a chip): an invisible `::after` that taps reach, while the control
 * keeps its visual size and desktop density (WCAG 2.5.5 and Apple's 44pt; docs/RESPONSIVE.md,
 * rule 3). The area sticks out past the control: give it room (its group's spacing, a cell's
 * width), since an ancestor that clips overflow cuts it short, and a neighbour's area painted later
 * covers it where they overlap.
 */
export const touchTarget =
  "relative pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:size-11 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2";
