/**
 * @feat:sites-analytics
 * First-party analytics: a page's beacon to its own address, handed to the
 * host, and events forwarded to GA4 and Meta with personal data only where
 * the person agreed to it.
 */
import { describe, expect, it, vi } from "vitest";
import { beaconEvent, campaignPath, forwardEvent, ga4Request, metaRequest, readBeacon, visitorId, type SiteEvent } from "../analytics/index";
import { handleSiteRequest, type SiteRequestOptions } from "../web/index";
import { brand, formsResolver, seededStore } from "./fixtures";

const ORIGIN = "https://riverside.example";
const GA4 = { measurementId: "G-ABC1234", apiSecret: "ga-secret" };
const META = { pixelId: "1234567890", accessToken: "meta-token" };

async function opts(over: Partial<SiteRequestOptions> = {}): Promise<SiteRequestOptions> {
  return { store: await seededStore(), brand: { getBrand: () => brand }, siteId: "landing", forms: formsResolver, origin: ORIGIN, ...over };
}

// As a browser sends it from one of the site's own pages.
const beaconRequest = (body: string, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/_gs/e`, { method: "POST", body, headers: { "content-type": "text/plain", origin: ORIGIN, "sec-fetch-site": "same-origin", ...headers } });

const lead = (over: Partial<SiteEvent> = {}): SiteEvent => ({
  name: "lead",
  id: "evt-1",
  at: new Date("2026-12-04T12:00:00Z"),
  url: `${ORIGIN}/offer/free-week`,
  visitor: "0123456789abcdef0123456789abcdef",
  item: "Free week",
  consent: { personalData: true },
  user: { email: " Sam@Example.com ", phone: "+1 (555) 010-0200", firstName: "Sam" },
  ip: "203.0.113.9",
  userAgent: "Mozilla/5.0",
  ...over,
});

const body = (r: { init: { body: string } } | null) => JSON.parse(r!.init.body);

describe("the page's beacon", () => {
  it("is on every live page with analytics, with the loader, and never in preview or without analytics", async () => {
    const collect = vi.fn();
    const html = await (await handleSiteRequest(new Request(`${ORIGIN}/`), await opts({ analytics: { collect } })))!.text();
    expect(html).toContain('data-gs-beacon="/_gs/e"');
    expect(html).toMatch(/<script type="module" src="\/_gs\/islands\.[a-f0-9]+\.js">/);
    const plain = await (await handleSiteRequest(new Request(`${ORIGIN}/`), await opts()))!.text();
    expect(plain).not.toContain("data-gs-beacon");
  });

  it("is handed to the host's collect with the request, and answered 204 with nothing cached", async () => {
    const collect = vi.fn();
    const res = (await handleSiteRequest(beaconRequest(JSON.stringify({ n: "click", p: "/?x=1", e: "cta", h: `${ORIGIN}/join` })), await opts({ analytics: { collect } })))!;
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(collect).toHaveBeenCalledWith({ n: "click", p: "/?x=1", e: "cta", h: `${ORIGIN}/join` }, expect.objectContaining({ siteId: "landing", origin: ORIGIN, basePath: "" }));
  });

  it("drops what isn't a beacon, and still answers 204", async () => {
    const collect = vi.fn();
    const o = await opts({ analytics: { collect } });
    for (const b of ["not json", JSON.stringify({ n: "purchase", p: "/" }), JSON.stringify({ n: "page_view", p: "no-slash" }), JSON.stringify({ n: "page_view", p: "/" + "x".repeat(3000) })]) {
      expect((await handleSiteRequest(beaconRequest(b), o))!.status).toBe(204);
    }
    expect(collect).not.toHaveBeenCalled();
  });

  it("is the host's to answer without analytics, and a failing collect never shows", async () => {
    expect(await handleSiteRequest(beaconRequest(JSON.stringify({ n: "page_view", p: "/" })), await opts())).toBeNull();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleSiteRequest(beaconRequest(JSON.stringify({ n: "page_view", p: "/" })), await opts({ analytics: { collect: () => Promise.reject(new Error("down")) } }));
    expect(res!.status).toBe(204);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("takes a beacon only from the site's own pages", async () => {
    const collect = vi.fn();
    const o = await opts({ analytics: { collect } });
    const b = JSON.stringify({ n: "page_view", p: "/" });
    for (const headers of [
      { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" },
      { origin: "https://elsewhere.example", "sec-fetch-site": "" },
      { origin: ORIGIN, "sec-fetch-site": "same-site" },
      { origin: "", "sec-fetch-site": "" },
    ]) {
      const req = new Request(`${ORIGIN}/_gs/e`, { method: "POST", body: b, headers: Object.fromEntries(Object.entries(headers).filter(([, v]) => v)) });
      expect((await handleSiteRequest(req, o))!.status).toBe(204);
    }
    expect(collect).not.toHaveBeenCalled();
    await handleSiteRequest(beaconRequest(b, { "sec-fetch-site": "" }), o);
    expect(collect).toHaveBeenCalledTimes(1);
  });

  it("reads a beacon only up to its size limit", async () => {
    expect(await readBeacon(beaconRequest(JSON.stringify({ n: "page_view", p: "/" }), { "content-length": "99999" }))).toBeNull();
    expect(await readBeacon(beaconRequest(JSON.stringify({ n: "download", p: "/", h: "https://cdn.example.com/menu.pdf" })))).toEqual({ n: "download", p: "/", h: "https://cdn.example.com/menu.pdf" });
  });

  it("counts the body's bytes as it arrives, not its characters, with or without a length header", async () => {
    // 700 three-byte characters: under 2048 characters, over 2048 bytes.
    const wide = JSON.stringify({ n: "click", p: "/", e: "cta", r: "界".repeat(300), h: "界".repeat(400) });
    expect(wide.length).toBeLessThan(2048);
    expect(await readBeacon(beaconRequest(wide))).toBeNull();
    let pulls = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulls++;
        c.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const streamed = new Request(`${ORIGIN}/_gs/e`, { method: "POST", body: endless, duplex: "half" } as RequestInit);
    expect(await readBeacon(streamed)).toBeNull();
    expect(pulls).toBeLessThan(10);
  });
});

describe("a beacon's page address", () => {
  it("keeps only campaign tags from the query, so a prefilled email or a token never leaves", () => {
    expect(campaignPath("/offer/x?email=sam%40example.com&utm_source=ig&token=abc&gclid=G1#top")).toBe("/offer/x?utm_source=ig&gclid=G1");
    expect(campaignPath("/?email=sam%40example.com")).toBe("/");
    expect(campaignPath("/classes")).toBe("/classes");
    const event = beaconEvent({ n: "page_view", p: "/?email=a%40b.c&utm_campaign=spring", r: "https://search.example/q?who=sam" }, { origin: ORIGIN, visitor: "0123456789abcdef0123456789abcdef", id: "e" });
    expect(event.url).toBe(`${ORIGIN}/?utm_campaign=spring`);
    expect(event.referrer).toBe("https://search.example/q");
  });

  it("sends a link's address without its query or fragment, and no address that isn't http(s)", () => {
    const v = { origin: ORIGIN, visitor: "0123456789abcdef0123456789abcdef", id: "e" };
    expect(beaconEvent({ n: "outbound", p: "/", h: "https://partner.example/join?email=sam%40example.com#token" }, v).href).toBe("https://partner.example/join");
    expect(beaconEvent({ n: "outbound", p: "/", h: "mailto:sam@example.com" }, v).href).toBeUndefined();
  });

  it("names the base path once: the page's path already starts with it", () => {
    const event = beaconEvent({ n: "page_view", p: "/site/about" }, { origin: ORIGIN, visitor: "0123456789abcdef0123456789abcdef", id: "e" });
    expect(event.url).toBe(`${ORIGIN}/site/about`);
  });
});

describe("the visitor", () => {
  it("is the same all day and different the next, and differs by site", async () => {
    const base = { salt: "s", siteId: "a", ip: "203.0.113.9", userAgent: "UA" };
    const morning = await visitorId({ ...base, at: new Date("2026-12-04T08:00:00Z") });
    expect(await visitorId({ ...base, at: new Date("2026-12-04T20:00:00Z") })).toBe(morning);
    expect(await visitorId({ ...base, at: new Date("2026-12-05T08:00:00Z") })).not.toBe(morning);
    expect(await visitorId({ ...base, siteId: "b", at: new Date("2026-12-04T08:00:00Z") })).not.toBe(morning);
    expect(morning).toMatch(/^[a-f0-9]{32}$/);
  });
});

describe("GA4", () => {
  it("gets a page view with no personal data", async () => {
    const event = beaconEvent({ n: "page_view", p: "/classes", r: "https://search.example/" }, { origin: ORIGIN, visitor: "0123456789abcdef0123456789abcdef", id: "e1", location: { country: "US", region: "CT", city: "Hartford" } });
    const r = await ga4Request(event, GA4);
    expect(r.url).toBe("https://www.google-analytics.com/mp/collect?measurement_id=G-ABC1234&api_secret=ga-secret");
    const b = body(r);
    expect(b.client_id).toBe(`${0x01234567}.${0x89abcdef}`);
    expect(b.events).toEqual([{ name: "page_view", params: expect.objectContaining({ page_location: `${ORIGIN}/classes`, page_referrer: "https://search.example/", event_id: "e1" }) }]);
    expect(b.user_location).toEqual({ country_id: "US", region_id: "US-CT", city: "Hartford" });
    expect(b.user_data).toBeUndefined();
    expect(b.ip_override).toBeUndefined();
  });

  it("gets a conversion's hashed email and phone only with consent", async () => {
    const withConsent = body(await ga4Request(lead(), GA4));
    expect(withConsent.events[0].name).toBe("generate_lead");
    expect(withConsent.user_data).toEqual({ sha256_email_address: [expect.stringMatching(/^[a-f0-9]{64}$/)], sha256_phone_number: [expect.stringMatching(/^[a-f0-9]{64}$/)] });
    expect(withConsent.ip_override).toBe("203.0.113.9");
    const without = body(await ga4Request(lead({ consent: { personalData: false } }), GA4));
    expect(without.user_data).toBeUndefined();
    expect(without.ip_override).toBeUndefined();
    expect(without.user_agent).toBeUndefined();
    expect(JSON.stringify(without)).not.toContain("Sam");
  });

  it("hashes email and phone as GA4 normalises them: no periods in a Gmail name, the phone in E.164", async () => {
    const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const gmail = body(await ga4Request(lead({ user: { email: " Sam.Test@Gmail.com ", phone: "+1 (555) 010-0200" } }), GA4));
    expect(gmail.user_data).toEqual({ sha256_email_address: [await sha("samtest@gmail.com")], sha256_phone_number: [await sha("+15550100200")] });
    const other = body(await ga4Request(lead({ user: { email: "Sam.Test@Example.com" } }), GA4));
    expect(other.user_data).toEqual({ sha256_email_address: [await sha("sam.test@example.com")] });
    const google = body(await ga4Request(lead({ user: { email: "s.t@googlemail.com" } }), GA4));
    expect(google.user_data).toEqual({ sha256_email_address: [await sha("st@googlemail.com")] });
  });

  it("names a purchase with its value and order", async () => {
    const b = body(await ga4Request(lead({ name: "purchase", value: 149, currency: "USD", transactionId: "in_1" }), GA4));
    expect(b.events[0]).toEqual({ name: "purchase", params: expect.objectContaining({ value: 149, currency: "USD", transaction_id: "in_1" }) });
  });
});

describe("Meta", () => {
  it("gets a conversion with consent, its personal data normalised and hashed", async () => {
    const r = await metaRequest(lead(), META);
    expect(r!.url).toBe("https://graph.facebook.com/v21.0/1234567890/events?access_token=meta-token");
    const data = body(r).data[0];
    expect(data).toMatchObject({ event_name: "Lead", event_time: Date.UTC(2026, 11, 4, 12) / 1000, event_id: "evt-1", action_source: "website", event_source_url: `${ORIGIN}/offer/free-week` });
    const { createHash } = await import("node:crypto");
    const sha = (s: string) => createHash("sha256").update(s).digest("hex");
    expect(data.user_data).toEqual({ em: [sha("sam@example.com")], ph: [sha("15550100200")], fn: sha("sam"), client_ip_address: "203.0.113.9", client_user_agent: "Mozilla/5.0" });
    expect(data.custom_data).toEqual({ content_name: "Free week" });
  });

  it("gets nothing without consent, from a browser with Global Privacy Control, or for a click", async () => {
    expect(await metaRequest(lead({ consent: { personalData: false } }), META)).toBeNull();
    expect(await metaRequest(lead({ consent: { personalData: true, gpc: true } }), META)).toBeNull();
    expect(await metaRequest(lead({ name: "click" }), META)).toBeNull();
    // A page's beacon never carries consent.
    expect(await metaRequest(beaconEvent({ n: "page_view", p: "/" }, { origin: ORIGIN, visitor: "0123456789abcdef0123456789abcdef", id: "e" }), META)).toBeNull();
  });
});

describe("forwarding", () => {
  it("sends to both at once, and reports a failure without throwing", async () => {
    const fetch = vi.fn(async (url: string | URL | Request) => (new URL(String(url)).hostname === "graph.facebook.com" ? Promise.reject(new Error("offline")) : new Response(null, { status: 204 })));
    const results = await forwardEvent(lead(), { ga4: GA4, meta: META }, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(results).toEqual([
      { destination: "ga4", ok: true, status: 204 },
      { destination: "meta", ok: false, error: "offline" },
    ]);
  });

  it("sends nowhere when the site has no destinations", async () => {
    const fetch = vi.fn();
    expect(await forwardEvent(lead(), { ga4: null }, { fetch })).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
