/**
 * @feat:sites-editor
 * The Search and sharing settings: the form shows the site's settings, and
 * saving it gives them back with what the form doesn't show kept (the share
 * image, the organization's logo, the business's picture), or says what's wrong.
 */
import { describe, expect, it } from "vitest";
import { SeoDefaults } from "../core/schemas";
import { searchForm, seoFromForm } from "../editor/search-panel";

const site = SeoDefaults.parse({
  titleTemplate: "%s | Riverside Works",
  description: "Making things together since 2012.",
  ogImage: { src: "https://cdn.example.com/share.jpg", alt: "The workshop" },
  organization: { name: "Riverside Works", logo: "https://cdn.example.com/logo.png", sameAs: ["https://social.example.com/riverside"] },
  localBusiness: {
    type: "LocalBusiness",
    name: "Riverside Works",
    telephone: "+1 555 010 0200",
    email: "hello@riverside.example",
    foundingDate: "2012",
    image: "https://cdn.example.com/front.jpg",
    address: { streetAddress: "1 River Road", addressLocality: "Riverside", addressRegion: "CT", postalCode: "06000", addressCountry: "US" },
    geo: { latitude: 41.1, longitude: -73.2 },
    openingHours: ["Mo-Fr 06:00-20:00", "Sa 08:00-12:00"],
    pages: ["/contact"],
  },
});

const saved = (form: ReturnType<typeof searchForm>, current = site) => {
  const r = seoFromForm(form, current);
  if ("error" in r) throw new Error(r.error);
  return r.seo;
};

describe("Search and sharing", () => {
  it("gives the settings back unchanged when nothing is edited", () => {
    expect(saved(searchForm(site))).toEqual(site);
  });

  it("starts empty on a site with no settings, and an empty form saves nothing", () => {
    const empty = SeoDefaults.parse({});
    const form = searchForm(empty);
    expect(form.business).toBe(false);
    expect(form.type).toBe("LocalBusiness");
    expect(saved(form, empty)).toEqual(empty);
  });

  it("edits the business: hours, country and the pages it shows on", () => {
    const form = { ...searchForm(site), hours: "Mo-Su 05:00-22:00\n\n", country: "ca", pages: ["/contact", "/visit"], latitude: "", longitude: "" };
    const seo = saved(form);
    expect(seo.localBusiness).toMatchObject({ openingHours: ["Mo-Su 05:00-22:00"], address: { addressCountry: "CA" }, pages: ["/contact", "/visit"], image: "https://cdn.example.com/front.jpg" });
    expect(seo.localBusiness?.geo).toBeUndefined();
    expect(seo.ogImage).toEqual(site.ogImage);
  });

  it("turns the business off, and keeps the organization's logo when its links change", () => {
    const seo = saved({ ...searchForm(site), business: false, sameAs: "https://social.example.com/a\nhttps://social.example.com/b" });
    expect(seo.localBusiness).toBeUndefined();
    expect(seo.organization).toEqual({ name: "Riverside Works", logo: "https://cdn.example.com/logo.png", sameAs: ["https://social.example.com/a", "https://social.example.com/b"] });
  });

  it.each([
    [{ street: "" }, "street address"],
    [{ latitude: "41", longitude: "" }, "both latitude and longitude"],
    [{ latitude: "north", longitude: "-73" }, "are numbers"],
    [{ telephone: "call us" }, "Phone: digits"],
    [{ foundingDate: "last year" }, "Founded: a year"],
    [{ hours: "weekdays 9 to 5" }, "Opening hours: days and times"],
    [{ type: "local business" }, "Kind of business: a schema.org type"],
    [{ orgName: "", sameAs: "https://social.example.com/x" }, "organization's name"],
  ])("says what's wrong with %o", (change, message) => {
    const r = seoFromForm({ ...searchForm(site), ...change }, site);
    expect("error" in r && r.error).toContain(message);
  });
});
