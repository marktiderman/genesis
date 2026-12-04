/**
 * The weekly timetable: sessions by time and day, with who hosts them and
 * where they meet.
 *
 * - `grid`: on wider screens an accessible table (a caption, a header cell
 *   per day and per time, an empty slot said as `emptyText`, "Nothing
 *   scheduled" by default); on a phone a
 *   day picker (radio buttons, one day's sessions at a time) that needs no
 *   script: the stylesheet shows the day whose radio is checked, and shows
 *   every day where the browser can't.
 * - `agenda`: day by day, every day shown, at every width.
 */
import { z } from "zod";
import { cn } from "@marktiderman/genesis-ui/utils";
import { defineSection, type RenderContext } from "../core/registry";
import { Copy, Line, Link, Surface } from "../core/schemas";
import { Anchor, ItemTitle, SectionBand, SectionIntro, TextLink, onAccent } from "./shared";

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
const Day = z.enum(WEEKDAYS);

/**
 * Documents saved before version 2 kept a session's host under this key. It
 * stays readable (and version 2 moves it into `host`) because stored data
 * still has it.
 */
const LEGACY_HOST = "coach"; // industry-words: allow (a stored key from before version 2)

const DAY_NAMES: Record<Weekday, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const DAY_SHORT: Record<Weekday, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** A time of day, 24-hour: `06:15`, `18:00`. */
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time is HH:MM on the 24-hour clock (06:15, 18:00).");
const TypeId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "A session type id is lowercase letters, digits and hyphens.");

/** How a session type's chip is drawn, from the brand's own colours. */
export const CHIP_TONES = ["primary", "inverse", "soft", "outline", "plain"] as const;

const SessionType = z.object({
  id: TypeId,
  name: Line(60),
  description: Copy(300).optional(),
  tone: z.enum(CHIP_TONES).default("soft"),
});

const Session = z.object({
  day: Day,
  start: Time,
  end: Time.optional(),
  title: Line(60),
  /** A session type's id, for its chip colour and the legend. */
  type: TypeId.optional(),
  /** Who leads it: shown as "with …". */
  host: Line(60).optional(),
  /** @deprecated Use `host`. Still accepted; version 2 moves it into `host`, and the editor hides it. */
  [LEGACY_HOST]: Line(60).optional().meta({ deprecated: true }),
  location: Line(60).optional(),
  note: Line(80).optional(),
  /** Book this session (an outbound link, say). */
  link: Link.optional(),
});
export type ScheduleSession = z.infer<typeof Session>;

const schema = z.object({
  eyebrow: Line(60).optional(),
  heading: Line(90),
  body: Copy(320).optional(),
  /** The days the timetable shows, in order. */
  days: z.array(Day).min(1).max(7).default([...WEEKDAYS]),
  /** Day names in the site's language (default English). */
  dayNames: z.partialRecord(Day, Line(20)).optional(),
  clock: z.enum(["12h", "24h"]).default("12h"),
  types: z.array(SessionType).max(16).default([]),
  sessions: z.array(Session).max(200),
  /** What an empty slot or day says. */
  emptyText: Line(60).default("Nothing scheduled"),
  /**
   * The nouns a visitor hears for what's on: `items` in the table's caption
   * ("…: sessions by time and day") and the phone day picker ("Show the
   * sessions on"), `types` as the legend's name. A template sets its own.
   */
  labels: z
    .object({
      items: Line(40).default("sessions").meta({ title: "What's on, plural (sessions)" }),
      types: Line(60).default("Session types").meta({ title: "The legend's name" }),
    })
    .default({ items: "sessions", types: "Session types" })
    .meta({ title: "Words" }),
  footnote: Copy(300).optional(),
  surface: Surface.default("base"),
  anchor: Anchor,
});
type Props = z.infer<typeof schema>;

/**
 * Colour tells the types apart at a glance, never alone: every chip names its
 * type in text, and the two bordered tones differ in pattern (dashed and
 * solid), not only in the border's colour.
 */
const TONE: Record<(typeof CHIP_TONES)[number], string> = {
  primary: "bg-primary text-primary-foreground",
  inverse: "bg-foreground text-background",
  soft: "bg-muted text-foreground",
  outline: "border-2 border-dashed border-primary text-foreground",
  plain: "border border-solid border-border text-foreground",
};

/** `06:15` as the page says it: `6:15 am` or `06:15`. */
export function formatTime(time: string, clock: "12h" | "24h"): string {
  if (clock === "24h") return time;
  const [h, m] = time.split(":").map(Number) as [number, number];
  const suffix = h < 12 ? "am" : "pm";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

function TimeText({ start, end, clock }: { start: string; end?: string | undefined; clock: Props["clock"] }) {
  return (
    <>
      <time dateTime={start}>{formatTime(start, clock)}</time>
      {end ? (
        <>
          {" to "}
          <time dateTime={end}>{formatTime(end, clock)}</time>
        </>
      ) : null}
    </>
  );
}

/** A session, in its type's chip: the title, and the type's name as text (unless the title already is it). */
function Chip({ session, types }: { session: ScheduleSession; types: Map<string, Props["types"][number]> }) {
  const type = session.type ? types.get(session.type) : undefined;
  const tone = type?.tone ?? "soft";
  const named = type && type.name.trim().toLowerCase() !== session.title.trim().toLowerCase();
  return (
    <span data-type={type?.id} className={cn("inline-flex flex-col rounded-md px-2 py-1 text-sm font-semibold leading-tight", TONE[tone])}>
      {session.title}
      {named ? <span className="text-xs font-medium">{type.name}</span> : null}
    </span>
  );
}

/** Host, place and note, as one quiet line. */
function Details({ session, muted }: { session: ScheduleSession; muted: boolean }) {
  const host = session.host ?? session[LEGACY_HOST];
  const parts = [host ? `with ${host}` : null, session.location, session.note].filter(Boolean);
  if (!parts.length) return null;
  return <span className={cn("block text-xs", muted && "text-muted-foreground")}>{parts.join(" · ")}</span>;
}

function SessionItem({ session, props, types, ctx, withTime }: { session: ScheduleSession; props: Props; types: Map<string, Props["types"][number]>; ctx: RenderContext; withTime: boolean }) {
  return (
    <li className="flex flex-col gap-1">
      {withTime ? (
        <span className="text-sm font-semibold tabular-nums">
          <TimeText start={session.start} end={session.end} clock={props.clock} />
        </span>
      ) : null}
      <span>
        <Chip session={session} types={types} />
      </span>
      <Details session={session} muted />
      {session.link ? <TextLink link={session.link} ctx={ctx} className="text-sm font-medium underline" /> : null}
    </li>
  );
}

const byTime = (a: ScheduleSession, b: ScheduleSession) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title);

/** One day's sessions, as a list, or the empty text. */
function DayList({ day, props, types, ctx, id }: { day: Weekday; props: Props; types: Map<string, Props["types"][number]>; ctx: RenderContext; id: string }) {
  const sessions = props.sessions.filter((s) => s.day === day).sort(byTime);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <ItemTitle ctx={ctx} className="text-base">
        <span id={id}>{props.dayNames?.[day] ?? DAY_NAMES[day]}</span>
      </ItemTitle>
      {sessions.length ? (
        <ul className="flex flex-col gap-4">
          {sessions.map((s, i) => (
            <SessionItem key={i} session={s} props={props} types={types} ctx={ctx} withTime />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{props.emptyText}</p>
      )}
    </section>
  );
}

/** A day's short name on screen ("Mon"), its whole name to a screen reader; a custom name as it is. */
function DayLabel({ day, props }: { day: Weekday; props: Props }) {
  const custom = props.dayNames?.[day];
  if (custom) return <>{custom}</>;
  return (
    <>
      <span aria-hidden="true">{DAY_SHORT[day]}</span>
      <span className="sr-only">{DAY_NAMES[day]}</span>
    </>
  );
}

/** Every session type the shown days use, described or not, in the order the types are listed. */
function Legend({ props, days }: { props: Props; days: readonly Weekday[] }) {
  const used = new Set(props.sessions.filter((s) => s.type && days.includes(s.day)).map((s) => s.type));
  const shown = props.types.filter((t) => used.has(t.id));
  if (!shown.length) return null;
  return (
    // A list, not a <dl>: a type with no description has nothing to pair with.
    <ul aria-label={props.labels.types} className="mt-8 grid gap-4 sm:grid-cols-2">
      {shown.map((t) => (
        <li key={t.id} className="flex flex-col items-start gap-1">
          <span className={cn("inline-flex rounded-md px-2 py-1 text-sm font-semibold", TONE[t.tone])}>{t.name}</span>
          {t.description ? <span className="text-sm">{t.description}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Version 2: a session's legacy host field moves into `host` (kept when `host` is set) and is dropped. */
function legacyHostToHost(props: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(props.sessions)) return props;
  const sessions = props.sessions.map((s: unknown) => {
    if (!s || typeof s !== "object" || !(LEGACY_HOST in s)) return s;
    const { [LEGACY_HOST]: legacy, ...rest } = s as Record<string, unknown>;
    return rest.host === undefined || rest.host === "" ? (legacy === undefined ? rest : { ...rest, host: legacy }) : rest;
  });
  return { ...props, sessions };
}

export const scheduleSection = defineSection({
  type: "schedule",
  version: 2,
  migrations: { 2: legacyHostToHost },
  label: "Timetable",
  description: "The week's sessions by time and day, with host and place: a table on wider screens and a day picker on a phone.",
  category: "content",
  schema,
  variants: [
    { id: "grid", label: "Week grid (day picker on a phone)" },
    { id: "agenda", label: "Day by day" },
  ],
  defaultVariant: "grid",
  presets: [
    {
      name: "Weekly timetable",
      sample: true,
      variant: "grid",
      props: {
        heading: "This week",
        types: [
          { id: "main", name: "Session type", description: "A line about this kind of session.", tone: "primary" },
          { id: "open", name: "Open session", description: "Drop by any time it runs.", tone: "soft" },
        ],
        sessions: [
          { day: "mon", start: "09:00", title: "Session name", type: "main", host: "Host name" },
          { day: "wed", start: "09:00", title: "Session name", type: "main", host: "Host name" },
          { day: "sat", start: "10:00", title: "Open session", type: "open" },
        ],
      },
    },
    {
      name: "Day by day",
      sample: true,
      variant: "agenda",
      props: { heading: "This week", days: ["mon", "tue", "wed", "thu", "fri"], sessions: [{ day: "mon", start: "18:00", end: "19:00", title: "Session name" }] },
    },
  ],
  render: ({ props, variant, node, ctx }) => {
    const inverted = onAccent(props.surface);
    const types = new Map(props.types.map((t) => [t.id, t]));
    const days = props.days.filter((d, i, all) => all.indexOf(d) === i);
    const intro = <SectionIntro ctx={ctx} eyebrow={props.eyebrow} heading={props.heading} body={props.body} tone={inverted ? "inherit" : "muted"} />;
    const footer = (
      <>
        <Legend props={props} days={days} />
        {props.footnote ? <p className="mt-6 text-sm">{props.footnote}</p> : null}
      </>
    );
    const card = "rounded-xl border border-border bg-background p-4 text-foreground sm:p-6";

    if (variant === "agenda") {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface}>
          {intro}
          <div className={cn("mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4", card)}>
            {days.map((day) => (
              <DayList key={day} day={day} props={props} types={types} ctx={ctx} id={`${ctx.idPrefix}-${day}`} />
            ))}
          </div>
          {footer}
        </SectionBand>
      );
    }

    const times = [...new Set(props.sessions.filter((s) => days.includes(s.day)).map((s) => s.start))].sort();
    const name = (day: Weekday) => props.dayNames?.[day] ?? DAY_NAMES[day];
    const caption = `${props.heading}: ${props.labels.items} by time and day`;
    return (
      <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface}>
        {intro}
        {/* Wider screens: the week as a table. Scrolls sideways inside its own region when it must. */}
        <div role="region" aria-label={caption} tabIndex={0} className={cn("mt-10 overflow-x-auto max-md:hidden", card)}>
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                <th scope="col" className="w-24 border-b border-border p-2 font-semibold">
                  Time
                </th>
                {days.map((day) => (
                  <th key={day} scope="col" className="border-b border-border p-2 font-semibold">
                    <DayLabel day={day} props={props} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((time) => (
                <tr key={time} className="border-b border-border last:border-b-0">
                  <th scope="row" className="whitespace-nowrap p-2 align-top font-semibold tabular-nums">
                    <time dateTime={time}>{formatTime(time, props.clock)}</time>
                  </th>
                  {days.map((day) => {
                    const here = props.sessions.filter((s) => s.day === day && s.start === time).sort(byTime);
                    return (
                      <td key={day} className="p-2 align-top">
                        {here.length ? (
                          <ul className="flex flex-col gap-2">
                            {here.map((s, i) => (
                              <SessionItem key={i} session={s} props={props} types={types} ctx={ctx} withTime={false} />
                            ))}
                          </ul>
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-muted-foreground">
                              ·
                            </span>
                            <span className="sr-only">{props.emptyText}</span>
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {times.length === 0 ? <p className="p-2 text-sm text-muted-foreground">{props.emptyText}</p> : null}
        </div>
        {/* A phone: pick a day. Radios and the stylesheet's :has() rules, no script. */}
        <div data-gs-schedule="" className={cn("mt-8 md:hidden", card)}>
          <fieldset className="min-w-0">
            <legend className="sr-only">{`Show the ${props.labels.items} on`}</legend>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-2">
              {days.map((day, i) => (
                <label key={day} className="relative shrink-0">
                  <input type="radio" name={`${ctx.idPrefix}-day`} value={day} data-day={i} defaultChecked={i === 0} aria-controls={`${ctx.idPrefix}-panel-${day}`} className="peer sr-only" />
                  <span className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md border border-border px-3 text-sm font-semibold peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                    <DayLabel day={day} props={props} />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 flex flex-col gap-8">
            {days.map((day, i) => (
              <div key={day} id={`${ctx.idPrefix}-panel-${day}`} data-panel={i}>
                <DayList day={day} props={props} types={types} ctx={ctx} id={`${ctx.idPrefix}-${day}`} />
              </div>
            ))}
          </div>
        </div>
        {footer}
      </SectionBand>
    );
  },
});

