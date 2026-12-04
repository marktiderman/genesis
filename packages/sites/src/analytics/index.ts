/**
 * First-party, server-side analytics for a site: the page sends a small
 * beacon to its own address (`/_gs/e`), and the host forwards events (those
 * beacons, and the conversions its own server code records) to Google
 * Analytics 4 through the Measurement Protocol and to Meta through the
 * Conversions API. No third-party script runs on the page, nothing is stored
 * on the visitor's device, and the Content-Security-Policy doesn't change.
 *
 * Personal data:
 * - A visitor is a daily hash of their IP address and browser with a secret
 *   salt (`visitorId`), so a day's visits count once and nothing identifies
 *   them; the hash changes every day.
 * - Events carry personal data (an email or phone, hashed; the IP address;
 *   the browser) only when the person agreed to it (`consent.personalData`),
 *   such as by ticking a form's or an offer's consent. Meta gets only events
 *   with consent: without it, it gets nothing.
 * - A browser that sends Global Privacy Control (`Sec-GPC: 1`) is never sent
 *   to Meta, whatever the consent.
 */
import { z } from "zod";

/** The page's events, sent by the islands loader. */
export const BEACON_EVENTS = ["page_view", "click", "outbound", "download"] as const;
/** The events the host's server records where they happen. */
export const CONVERSION_EVENTS = ["lead", "sign_up", "submit_form", "schedule", "start_trial", "purchase"] as const;
export type BeaconEventName = (typeof BEACON_EVENTS)[number];
export type ConversionEventName = (typeof CONVERSION_EVENTS)[number];
export type SiteEventName = BeaconEventName | ConversionEventName;

/** The path a site page sends its beacon to, under the site's base path. */
export const BEACON_PATH = "/_gs/e";
/** The most a beacon's body may be. */
export const BEACON_MAX_BYTES = 2048;

const Text = (max: number) => z.string().max(max);

/** What the islands loader sends: short keys, no personal data. */
export const SiteBeacon = z.object({
  n: z.enum(BEACON_EVENTS),
  /** The page's path (and query). */
  p: Text(512).regex(/^\//),
  /** The referring page's address. */
  r: Text(512).optional(),
  /** The link's event name (`data-gs-event`). */
  e: Text(48)
    .regex(/^[a-z0-9][a-z0-9_.:-]*$/)
    .optional(),
  /** The link's address, for outbound clicks and downloads. */
  h: Text(512).optional(),
});
export type SiteBeacon = z.infer<typeof SiteBeacon>;

export interface SiteEventUser {
  email?: string | undefined;
  phone?: string | undefined;
  firstName?: string | undefined;
  lastName?: string | undefined;
  /** The host's own id for the person (hashed before it leaves). */
  externalId?: string | undefined;
}

/** One event to forward. */
export interface SiteEvent {
  name: SiteEventName;
  /** When it happened (default now). */
  at?: Date | undefined;
  /** An id unique to this event, so a destination counts a retried send once. */
  id: string;
  /** The page's full address. */
  url: string;
  referrer?: string | undefined;
  /** From `visitorId`. */
  visitor: string;
  /** The click's event name, or the link's address (outbound, download). */
  label?: string | undefined;
  href?: string | undefined;
  /** A purchase's (or a booking's) value. */
  value?: number | undefined;
  currency?: string | undefined;
  /** A purchase's order id, or what was booked or claimed. */
  transactionId?: string | undefined;
  item?: string | undefined;
  /** Rough place, from the host's edge (country and region codes, city). */
  location?: { country?: string | undefined; region?: string | undefined; city?: string | undefined } | undefined;
  /** Whether the person agreed to personal data in this event, and whether the browser asked not to be tracked. */
  consent: { personalData: boolean; gpc?: boolean | undefined };
  /** Sent only with `consent.personalData`. */
  user?: SiteEventUser | undefined;
  ip?: string | undefined;
  userAgent?: string | undefined;
}

/** A site's destinations: either, both or neither. */
export interface AnalyticsDestinations {
  ga4?: { measurementId: string; apiSecret: string } | null | undefined;
  meta?: { pixelId: string; accessToken: string; testEventCode?: string | undefined } | null | undefined;
}

export const GA4_MEASUREMENT_ID = /^G-[A-Z0-9]{4,16}$/;
export const META_PIXEL_ID = /^\d{5,20}$/;

const enc = new TextEncoder();

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The visitor's id for a day: a hash of the salt, the site, the day, the IP
 * address and the browser. The salt is the host's secret; a new day gives a
 * new id, so visitors can't be followed across days.
 */
export async function visitorId(input: { salt: string; siteId: string; ip: string; userAgent: string; at?: Date }): Promise<string> {
  const day = (input.at ?? new Date()).toISOString().slice(0, 10);
  return (await sha256Hex(`${input.salt}\n${input.siteId}\n${day}\n${input.ip}\n${input.userAgent}`)).slice(0, 32);
}

/** GA4's client id from the visitor id: two numbers, as its own cookie gives. */
function ga4ClientId(visitor: string): string {
  return `${parseInt(visitor.slice(0, 8), 16)}.${parseInt(visitor.slice(8, 16), 16)}`;
}

/** The normalised, hashed email (lowercase, trimmed), as Meta takes it. */
export async function hashEmail(email: string): Promise<string | undefined> {
  const e = email.trim().toLowerCase();
  return e.includes("@") ? sha256Hex(e) : undefined;
}

/** The normalised, hashed phone: digits only, with the country code, as Meta takes it. */
export async function hashPhone(phone: string): Promise<string | undefined> {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? sha256Hex(digits) : undefined;
}

/**
 * The email as GA4 hashes it: lowercase and trimmed, and for gmail.com and
 * googlemail.com without the periods before the `@`
 * (https://developers.google.com/analytics/devguides/collection/ga4/uid-data).
 */
async function ga4HashEmail(email: string): Promise<string | undefined> {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return undefined;
  const [local, domain] = [e.slice(0, at), e.slice(at + 1)];
  return sha256Hex(domain === "gmail.com" || domain === "googlemail.com" ? `${local.replace(/\./g, "")}@${domain}` : e);
}

/** The phone as GA4 hashes it: E.164, a `+` then the country code and number, digits only. */
async function ga4HashPhone(phone: string): Promise<string | undefined> {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? sha256Hex(`+${digits}`) : undefined;
}

async function hashName(name: string | undefined): Promise<string | undefined> {
  const n = name?.trim().toLowerCase();
  return n ? sha256Hex(n) : undefined;
}

const GA4_NAMES: Record<SiteEventName, string> = {
  page_view: "page_view",
  click: "cta_click",
  outbound: "click",
  download: "file_download",
  lead: "generate_lead",
  sign_up: "sign_up",
  submit_form: "form_submit",
  schedule: "schedule",
  start_trial: "start_trial",
  purchase: "purchase",
};

/** Meta's standard events; the page's own events go to Meta only as a page view. */
const META_NAMES: Partial<Record<SiteEventName, string>> = {
  page_view: "PageView",
  lead: "Lead",
  sign_up: "CompleteRegistration",
  submit_form: "SubmitApplication",
  schedule: "Schedule",
  start_trial: "StartTrial",
  purchase: "Purchase",
};

const compact = <T extends Record<string, unknown>>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;

/** A request to the destination, for `fetch`. */
export interface DestinationRequest {
  destination: "ga4" | "meta";
  url: string;
  init: { method: "POST"; headers: Record<string, string>; body: string };
}

/** The Measurement Protocol request for an event. */
export async function ga4Request(event: SiteEvent, ga4: NonNullable<AnalyticsDestinations["ga4"]>): Promise<DestinationRequest> {
  const at = event.at ?? new Date();
  const personal = event.consent.personalData;
  const params = compact({
    page_location: event.url,
    page_referrer: event.referrer,
    // One session per visitor and day: the visitor id changes daily.
    session_id: String(parseInt(event.visitor.slice(16, 24), 16)),
    engagement_time_msec: 1,
    event_id: event.id,
    link_url: event.href,
    outbound: event.name === "outbound" ? true : undefined,
    cta: event.name === "click" ? event.label : undefined,
    value: event.value,
    currency: event.currency,
    transaction_id: event.transactionId,
    item_name: event.item,
  });
  const userData =
    personal && event.user
      ? compact({
          sha256_email_address: event.user.email ? [await ga4HashEmail(event.user.email)].filter(Boolean) : undefined,
          sha256_phone_number: event.user.phone ? [await ga4HashPhone(event.user.phone)].filter(Boolean) : undefined,
        })
      : {};
  const location = event.location
    ? compact({ country_id: event.location.country, region_id: event.location.country && event.location.region ? `${event.location.country}-${event.location.region}` : undefined, city: event.location.city })
    : {};
  const body = compact({
    client_id: ga4ClientId(event.visitor),
    user_id: personal && event.user?.externalId ? await sha256Hex(event.user.externalId) : undefined,
    timestamp_micros: at.getTime() * 1000,
    user_data: Object.keys(userData).some((k) => (userData as Record<string, unknown[]>)[k]?.length) ? userData : undefined,
    user_location: Object.keys(location).length ? location : undefined,
    ip_override: personal ? event.ip : undefined,
    user_agent: personal ? event.userAgent : undefined,
    events: [{ name: GA4_NAMES[event.name], params }],
  });
  const query = new URLSearchParams({ measurement_id: ga4.measurementId, api_secret: ga4.apiSecret });
  return { destination: "ga4", url: `https://www.google-analytics.com/mp/collect?${query}`, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } };
}

/** The Conversions API request for an event, or null when Meta mustn't have it. */
export async function metaRequest(event: SiteEvent, meta: NonNullable<AnalyticsDestinations["meta"]>, graphVersion = "v21.0"): Promise<DestinationRequest | null> {
  const name = META_NAMES[event.name];
  if (!name || !event.consent.personalData || event.consent.gpc) return null;
  const at = event.at ?? new Date();
  const u = event.user ?? {};
  const em = u.email ? await hashEmail(u.email) : undefined;
  const ph = u.phone ? await hashPhone(u.phone) : undefined;
  const userData = compact({
    em: em ? [em] : undefined,
    ph: ph ? [ph] : undefined,
    fn: await hashName(u.firstName),
    ln: await hashName(u.lastName),
    external_id: u.externalId ? [await sha256Hex(u.externalId)] : undefined,
    client_ip_address: event.ip,
    client_user_agent: event.userAgent,
    country: event.location?.country ? await sha256Hex(event.location.country.toLowerCase()) : undefined,
  });
  // Meta needs something to match the event to a person; without it, the event is noise.
  if (!userData.em && !userData.ph && !(userData.client_ip_address && userData.client_user_agent)) return null;
  const customData = compact({ value: event.value, currency: event.currency, order_id: event.transactionId, content_name: event.item });
  const body = compact({
    data: [
      compact({
        event_name: name,
        event_time: Math.floor(at.getTime() / 1000),
        event_id: event.id,
        action_source: "website",
        event_source_url: event.url,
        user_data: userData,
        custom_data: Object.keys(customData).length ? customData : undefined,
      }),
    ],
    test_event_code: meta.testEventCode,
  });
  const query = new URLSearchParams({ access_token: meta.accessToken });
  return {
    destination: "meta",
    url: `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(meta.pixelId)}/events?${query}`,
    init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  };
}

export interface ForwardResult {
  destination: "ga4" | "meta";
  ok: boolean;
  status?: number;
  error?: string;
}

/**
 * Sends an event to the site's destinations, both at once, with a time limit.
 * Never throws: a destination that fails is reported, not retried.
 */
export async function forwardEvent(event: SiteEvent, destinations: AnalyticsDestinations, options: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<ForwardResult[]> {
  const send = options.fetch ?? fetch;
  const requests: DestinationRequest[] = [];
  if (destinations.ga4) requests.push(await ga4Request(event, destinations.ga4));
  if (destinations.meta) {
    const r = await metaRequest(event, destinations.meta);
    if (r) requests.push(r);
  }
  return Promise.all(
    requests.map(async (r): Promise<ForwardResult> => {
      try {
        const res = await send(r.url, { ...r.init, signal: AbortSignal.timeout(options.timeoutMs ?? 4000) });
        return { destination: r.destination, ok: res.ok, status: res.status };
      } catch (err) {
        return { destination: r.destination, ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }),
  );
}

/** Whether the browser sent Global Privacy Control. */
export const sendsGpc = (request: Request) => request.headers.get("sec-gpc") === "1";

/** A request's body as text, or null when it is over `max` bytes: counted as it arrives, so a big body is never buffered. */
async function readLimited(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Reads a beacon's body: the event, or null when it isn't one (over
 * `BEACON_MAX_BYTES` bytes, not JSON, unknown fields' values out of range).
 * The page sends it as text/plain, which needs no preflight. The page's path
 * comes as sent, query included: `beaconEvent` keeps only its campaign tags.
 */
export async function readBeacon(request: Request): Promise<SiteBeacon | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > BEACON_MAX_BYTES) return null;
  let text: string | null;
  try {
    text = await readLimited(request, BEACON_MAX_BYTES);
  } catch {
    return null;
  }
  if (text === null) return null;
  try {
    const parsed = SiteBeacon.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The query keys a page address keeps for analytics: campaign tags and ad click ids, nothing else. */
export const CAMPAIGN_QUERY_KEY = /^(utm_[a-z_]+|gclid|gbraid|wbraid)$/;

/**
 * A page path with only its campaign query (utm_*, gclid, gbraid, wbraid):
 * a query can carry a prefilled email or a token, which must not reach an
 * analytics provider. The fragment goes too.
 */
export function campaignPath(path: string): string {
  const [rest = "", query = ""] = path.split("#", 1)[0]!.split(/\?(.*)/s);
  const kept = new URLSearchParams();
  new URLSearchParams(query).forEach((value, key) => {
    if (CAMPAIGN_QUERY_KEY.test(key)) kept.append(key, value);
  });
  const q = String(kept);
  return q ? `${rest}?${q}` : rest;
}

/** An address without its query or fragment, or undefined when it isn't an http(s) URL (a mailto: link names a person). */
function bareUrl(address: string | undefined): string | undefined {
  if (!address) return undefined;
  try {
    const u = new URL(address);
    return u.protocol === "https:" || u.protocol === "http:" ? `${u.origin}${u.pathname}` : undefined;
  } catch {
    return undefined;
  }
}

/**
 * An event from a page's beacon: the page address on the site's origin (the
 * beacon's path already starts with the site's base path, as the browser
 * shows it), with only its campaign query; the referrer and the link's
 * address without their query or fragment; the visitor's daily id; and no
 * personal data (a beacon never has consent).
 */
export function beaconEvent(beacon: SiteBeacon, input: { origin: string; visitor: string; id: string; at?: Date; location?: SiteEvent["location"]; gpc?: boolean }): SiteEvent {
  return {
    name: beacon.n,
    id: input.id,
    at: input.at,
    url: `${input.origin}${campaignPath(beacon.p)}`,
    referrer: bareUrl(beacon.r),
    visitor: input.visitor,
    label: beacon.e,
    href: bareUrl(beacon.h),
    location: input.location,
    consent: { personalData: false, gpc: input.gpc },
  };
}
