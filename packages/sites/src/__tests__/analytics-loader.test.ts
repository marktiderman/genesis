// @vitest-environment happy-dom
/**
 * @feat:sites-analytics
 * The islands loader's beacon: a page view on load, then clicks on links that
 * name an event, leave the site or download a file. Nothing else is sent.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

async function load(html: string, beacon: string | null = "/_gs/e") {
  vi.resetModules();
  document.documentElement.removeAttribute("data-gs-beacon");
  if (beacon) document.documentElement.dataset.gsBeacon = beacon;
  document.body.innerHTML = html;
  const sent: { url: string; body: Record<string, string> }[] = [];
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: (url: string, body: string) => (sent.push({ url, body: JSON.parse(body) }), true) });
  await import("../islands/loader");
  return sent;
}

const click = (selector: string) => {
  const a = document.querySelector<HTMLAnchorElement>(selector)!;
  a.addEventListener("click", (e) => e.preventDefault(), { once: true });
  a.click();
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the loader's beacon", () => {
  // Each load adds a document click listener that stays, so the page without analytics goes first.
  it("sends nothing on a page without analytics", async () => {
    const sent = await load('<a id="cta" href="/join" data-gs-event="cta">Join</a>', null);
    click("#cta");
    expect(sent).toEqual([]);
  });
  it("sends a page view, then the clicks that matter", async () => {
    const sent = await load(`
      <a id="cta" href="/join" data-gs-event="cta">Join</a>
      <a id="out" href="https://maps.example.com/x" data-gs-outbound="">Directions</a>
      <a id="pdf" href="/menu.pdf" data-gs-event="download">Menu</a>
      <a id="plain" href="/about">About</a>`);
    expect(sent).toEqual([{ url: "/_gs/e", body: { n: "page_view", p: "/" } }]);
    click("#cta");
    click("#out");
    click("#pdf");
    click("#plain");
    expect(sent.slice(1).map((s) => [s.body.n, s.body.e ?? null])).toEqual([
      ["click", "cta"],
      ["outbound", null],
      ["download", null],
    ]);
    expect(sent[2]!.body.h).toBe("https://maps.example.com/x");
  });

  it("sends the page's address with only its campaign tags, and where the visitor came from without its query", async () => {
    history.replaceState(null, "", "/offer/week?email=sam%40example.com&utm_source=ig&token=abc&gclid=G1");
    Object.defineProperty(document, "referrer", { configurable: true, value: "https://search.example/results?q=sam%40example.com" });
    const sent = await load("<p>Hi</p>");
    expect(sent[0]!.body).toEqual({ n: "page_view", p: "/offer/week?utm_source=ig&gclid=G1", r: "https://search.example/results" });
    history.replaceState(null, "", "/");
  });

  it("sends a link's address without its query or fragment, and none for a mailto: link", async () => {
    const sent = await load(`
      <a id="out" href="https://partner.example/join?email=sam%40example.com#token" data-gs-outbound="">Join</a>
      <a id="mail" href="mailto:sam@example.com" data-gs-event="email">Email</a>`);
    const before = sent.length;
    click("#out");
    click("#mail");
    // Earlier loads' listeners also fire (with their own page), so look at what each click sent.
    const clicks = sent.slice(before).map((s) => s.body);
    expect(clicks).toContainEqual({ n: "outbound", p: "/", h: "https://partner.example/join" });
    expect(clicks).toContainEqual({ n: "click", p: "/", e: "email" });
    expect(clicks.filter((b) => b.n === "outbound").every((b) => b.h === "https://partner.example/join")).toBe(true);
    expect(clicks.filter((b) => b.n === "click").every((b) => b.h === undefined)).toBe(true);
  });

});
