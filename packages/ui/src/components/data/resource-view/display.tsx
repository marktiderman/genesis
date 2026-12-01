// How a view's display hints draw on the web. One renderer per hint, registered once: a view says
// `status: { display: "badge" }` and never imports a component, so native and the extension can
// draw the same view their own way. An app replaces any of them with DisplayRenderersProvider.

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { isSafeUrl, useRelationLabel, useViewer } from "@marktiderman/genesis-core";
import { isTimeZone } from "@marktiderman/genesis-core/dates";
import { useOptionalViewerScope } from "@marktiderman/genesis-core/hooks";
import { valueText, type DisplayHint, type ResolvedColumn } from "@marktiderman/genesis-core/resource-view";
import { useUiMessages, type UiMessages } from "../../../messages";
import { relativeTime } from "../../../utils";
import { Chip } from "../../resource/chip";

/** What a renderer gets besides the value. */
export interface DisplayContext {
  row: Record<string, unknown>;
  column: ResolvedColumn<Record<string, unknown>>;
  messages: UiMessages;
  /**
   * The clock a timestamp is read on: the column's own zone, else the viewer's (ViewerScope's
   * `timeZone`). Undefined outside a ViewerScope, which means the browser's.
   */
  timeZone?: string;
}

export type DisplayRenderer = (value: unknown, context: DisplayContext) => ReactNode;
export type DisplayRenderers = Readonly<Record<DisplayHint, DisplayRenderer>>;

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

const NUMBER = new Intl.NumberFormat();
const DECIMAL = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PERCENT = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function numeric(value: unknown, format: Intl.NumberFormat): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? format.format(n) : String(value);
}

// One day formatter per zone, as for instants below.
const DAYS = new Map<string, Intl.DateTimeFormat>();
function dayFormat(zone: string | undefined): Intl.DateTimeFormat {
  const key = zone ?? "";
  let format = DAYS.get(key);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: zone });
    } catch {
      format = DAY;
    }
    DAYS.set(key, format);
  }
  return format;
}

/**
 * A day. A calendar day (`YYYY-MM-DD`) from its parts, so it is the same day on every clock (never
 * `new Date(day)`); a timestamp as the day it is on the column's clock, so an 8pm edit in New York
 * isn't tomorrow's (its UTC day).
 */
function formatDay(value: unknown, timeZone?: string): string {
  const text = String(value);
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (day) return DAY.format(new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])));
  const at = /^\d{4}-\d{2}-\d{2}[T ]/.test(text) ? new Date(text) : null;
  if (!at || Number.isNaN(at.getTime())) return text;
  return dayFormat(timeZone).format(at);
}

// One formatter per zone: building an Intl.DateTimeFormat costs ~40x a format call.
const INSTANTS = new Map<string, Intl.DateTimeFormat>();
function instantFormat(zone: string | undefined): Intl.DateTimeFormat {
  const key = zone ?? "";
  let format = INSTANTS.get(key);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: zone });
    } catch {
      // An unknown zone name: the viewer's clock, rather than a broken cell.
      format = instantFormat(undefined);
    }
    INSTANTS.set(key, format);
  }
  return format;
}

function formatInstant(value: unknown, timeZone: string | undefined): string {
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) return String(value);
  return instantFormat(timeZone).format(at);
}

const SECOND = 1_000;
const MINUTE = 60_000;

// One clock per period for every RelativeTime on the page: a single interval runs while any is
// mounted, and every one of them redraws on its tick. `null` on the server and before the first
// subscriber. A time counted in seconds ticks on the second clock; the rest share the minute one.
function sharedClock(period: number) {
  let now: Date | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (timer === undefined) {
        now = new Date();
        timer = setInterval(() => {
          now = new Date();
          for (const l of listeners) l();
        }, period);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer !== undefined) {
          clearInterval(timer);
          timer = undefined;
          now = null;
        }
      };
    },
    snapshot: () => now,
  };
}
const minuteClock = sharedClock(MINUTE);
const secondClock = sharedClock(SECOND);
const serverClockSnapshot = () => null;

/** What `RelativeTime` takes. */
export interface RelativeTimeProps {
  /** The instant: a Date, an ISO string or a timestamp. Null, undefined or not a time shows `fallback`. */
  value: unknown;
  /** The zone the exact time on hover (and the calendar days) are in; default the device's. */
  timeZone?: string | undefined;
  /** `"short"` (default): "3 min ago". `"compact"`, for a dense list: "5m", the clock time, "Yesterday". */
  style?: "short" | "compact" | undefined;
  /** Count the last minute in seconds and redraw every second ("12 sec ago"), for a stamp that is polled. */
  seconds?: boolean | undefined;
  /** Shown for a missing or unreadable value. Default the messages' empty mark ("—"). */
  fallback?: ReactNode;
  className?: string | undefined;
  testID?: string | undefined;
}

/**
 * A time as `relativeTime` says it, in the messages' words and locale, with the exact time (in
 * `timeZone`) on hover. The server and the first paint show the exact time, so hydration matches;
 * after mount it turns relative and keeps itself current each minute (each second with
 * `seconds`), on one clock shared by every RelativeTime on the page. A missing value (`null`, no
 * time yet) shows `fallback`, never "Invalid Date" or "null".
 */
export function RelativeTime({ value, timeZone, style, seconds, fallback, className, testID }: RelativeTimeProps) {
  const m = useUiMessages();
  const clock = seconds ? secondClock : minuteClock;
  const now = useSyncExternalStore(clock.subscribe, clock.snapshot, serverClockSnapshot);
  const at = value == null || value === "" ? null : value instanceof Date ? value : new Date(typeof value === "number" ? value : String(value));
  if (!at || Number.isNaN(at.getTime())) {
    return (
      <span className={className} data-testid={testID}>
        {fallback ?? m.common.empty}
      </span>
    );
  }
  const exact = formatInstant(at, timeZone);
  return (
    // Without a zone the server's clock and the browser's can differ for the exact time; the
    // first paint is replaced after mount, so React is told not to compare it.
    <time dateTime={at.toISOString()} title={exact} className={className} data-testid={testID} suppressHydrationWarning>
      {now ? relativeTime(at, now, { timeZone, words: m.time, style, seconds }) : exact}
    </time>
  );
}

/**
 * The `datetime` renderer as a relative time with the exact time on hover. Opt in under a
 * `DisplayRenderersProvider`: `renderers={{ datetime: relativeDatetimeRenderer }}`.
 */
export const relativeDatetimeRenderer: DisplayRenderer = (value, { timeZone }) => (
  <RelativeTime value={value} timeZone={timeZone} />
);

/**
 * A link as the linked row's words (batched per page). A plain relation field with no `references`
 * shows its value; a linked row that's hidden or gone shows words, never its raw id.
 */
function RelationText({ value, context }: { value: unknown; context: DisplayContext }) {
  const { column, messages } = context;
  const reference = column.field?.references;
  const label = useRelationLabel(reference, value, column.labelField ? { labelField: column.labelField } : {});
  if (!reference) return <>{String(value)}</>;
  if (label === undefined) return <span aria-busy="true">{messages.common.empty}</span>;
  return <>{label ?? column.missingLabel ?? messages.common.hiddenLink}</>;
}

/** Genesis's web renderers. Every one shows text it can't draw, never a broken cell. */
export const webDisplayRenderers: DisplayRenderers = {
  text: (value) => (typeof value === "object" ? JSON.stringify(value) : String(value)),
  longText: (value) => <span className="line-clamp-2">{String(value)}</span>,
  number: (value) => numeric(value, NUMBER),
  // Two decimals with no symbol: the currency is the app's, so an app registers its own renderer.
  currency: (value) => numeric(value, DECIMAL),
  // A fraction: 0.42 shows as 42%. A column storing 42 for 42% uses `number` or its own renderer.
  percent: (value) => numeric(value, PERCENT),
  boolean: (value, { messages }) => (value === true || value === "true" ? messages.common.yes : messages.common.no),
  badge: (value, { column }) => (
    <Chip tone={column.tones?.[String(value)] ?? "muted"}>{valueText(column.labels, value)}</Chip>
  ),
  date: (value, { timeZone }) => formatDay(value, timeZone),
  datetime: (value, { timeZone }) => formatInstant(value, timeZone),
  // The linked row's words, batched across the page (one query per linked resource), else its id.
  relation: (value, context) => <RelationText value={value} context={context} />,
  url: (value) =>
    isSafeUrl(value) && /^https?:/i.test(value.trim()) ? (
      <a href={value.trim()} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        {value.trim().replace(/^https?:\/\//i, "")}
      </a>
    ) : (
      String(value)
    ),
  email: (value) => {
    const href = `mailto:${String(value).trim()}`;
    // A plain address only: no `?subject=` or `&body=` riding along in the mailto link.
    return /^[^\s@?&#/]+@[^\s@?&#/]+$/.test(String(value).trim()) && isSafeUrl(href) ? (
      <a href={href} className="underline underline-offset-2">
        {String(value).trim()}
      </a>
    ) : (
      String(value)
    );
  },
  image: (value) =>
    isSafeUrl(value) && /^https?:|^\//i.test(value.trim()) ? (
      <img src={value.trim()} alt="" loading="lazy" className="size-8 rounded object-cover" />
    ) : (
      String(value)
    ),
  json: (value) => <code className="line-clamp-1 text-xs">{typeof value === "string" ? value : JSON.stringify(value)}</code>,
};

const DisplayRenderersContext = createContext<DisplayRenderers>(webDisplayRenderers);

/**
 * Replace some of the renderers for everything below (nested providers build on each other).
 * Pass a stable object (a module constant or a `useMemo`): a new one each render redraws every
 * column.
 */
export function DisplayRenderersProvider({
  renderers,
  children,
}: {
  renderers: Partial<Record<DisplayHint, DisplayRenderer>>;
  children: ReactNode;
}) {
  const parent = useContext(DisplayRenderersContext);
  const value = useMemo(() => ({ ...parent, ...renderers }), [parent, renderers]);
  return <DisplayRenderersContext.Provider value={value}>{children}</DisplayRenderersContext.Provider>;
}

/** Draw one cell: the empty mark for no value or a cell the row (or viewer) hides (`when`), else its hint's renderer. */
export function useDisplayCell(): (column: ResolvedColumn<Record<string, unknown>>, row: Record<string, unknown>) => ReactNode {
  const renderers = useContext(DisplayRenderersContext);
  const messages = useUiMessages();
  // `when` reads the viewer too: a new viewer or new roles redraws the cells.
  const viewer = useViewer();
  // The viewer's clock, for timestamps on columns without a zone of their own.
  const viewerScope = useOptionalViewerScope();
  const viewerZone = viewerScope?.timeZone;
  // The scope's clock (a location's, a league's), for columns with `timeZone: "scope"`.
  const scopeZone = viewerScope?.scopeTimeZone ?? viewerZone;
  return useMemo(
    () => (column, row) => {
      if (column.when && !column.when(row, viewer)) return messages.common.empty;
      const value = column.value(row);
      if (isEmpty(value)) return messages.common.empty;
      const own = column.timeZone && column.timeZone !== "viewer" && column.timeZone !== "scope" ? column.timeZone : undefined;
      const timeZone = own && isTimeZone(own) ? own : column.timeZone === "scope" ? scopeZone : viewerZone;
      return renderers[column.display](value, { row, column, messages, ...(timeZone ? { timeZone } : {}) });
    },
    [renderers, messages, viewer, viewerZone, scopeZone],
  );
}
