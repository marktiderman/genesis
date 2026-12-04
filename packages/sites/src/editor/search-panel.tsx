/**
 * The Search and sharing section of the Pages tab: the site's own settings
 * for search results and link previews (`site.seo`): the title pattern, the
 * description, hiding the site from search, the organization behind it, and
 * the business at an address (LocalBusiness structured data on the home page
 * and the pages chosen). Changes save with the site and go live at the next
 * publish. The share image is set per page in the Publish tab.
 */
import * as React from "react";
import { Button } from "@marktiderman/genesis-ui/button";
import { Checkbox } from "@marktiderman/genesis-ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@marktiderman/genesis-ui/dialog";
import { Input } from "@marktiderman/genesis-ui/input";
import { Label } from "@marktiderman/genesis-ui/label";
import { Textarea } from "@marktiderman/genesis-ui/textarea";
import { SeoDefaults, type PageMeta } from "../core/schemas";
import { isNotFoundPage } from "../core/not-found";

export interface SearchPanelProps {
  seo: SeoDefaults;
  /** The site's pages: the business can show on some of them besides the home page. */
  pages: readonly Pick<PageMeta, "path" | "title" | "kind">[];
  busy: boolean;
  readOnly?: boolean | undefined;
  /** Save the site's new settings; returns why they can't be saved, or null. */
  onChange(seo: SeoDefaults): string | null;
}

/** The form's fields, all as typed. */
interface Form {
  titleTemplate: string;
  description: string;
  noindex: boolean;
  orgName: string;
  sameAs: string;
  business: boolean;
  type: string;
  name: string;
  about: string;
  telephone: string;
  email: string;
  foundingDate: string;
  priceRange: string;
  street: string;
  locality: string;
  region: string;
  postalCode: string;
  country: string;
  latitude: string;
  longitude: string;
  hours: string;
  pages: string[];
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** The form for the site's current settings. */
export function searchForm(seo: SeoDefaults): Form {
  const b = seo.localBusiness;
  return {
    titleTemplate: seo.titleTemplate ?? "",
    description: seo.description ?? "",
    noindex: seo.noindex === true,
    orgName: seo.organization?.name ?? "",
    sameAs: (seo.organization?.sameAs ?? []).join("\n"),
    business: Boolean(b),
    type: b?.type ?? "LocalBusiness",
    name: b?.name ?? "",
    about: b?.description ?? "",
    telephone: b?.telephone ?? "",
    email: b?.email ?? "",
    foundingDate: b?.foundingDate ?? "",
    priceRange: b?.priceRange ?? "",
    street: b?.address.streetAddress ?? "",
    locality: b?.address.addressLocality ?? "",
    region: b?.address.addressRegion ?? "",
    postalCode: b?.address.postalCode ?? "",
    country: b?.address.addressCountry ?? "",
    latitude: b?.geo ? String(b.geo.latitude) : "",
    longitude: b?.geo ? String(b.geo.longitude) : "",
    hours: (b?.openingHours ?? []).join("\n"),
    pages: [...(b?.pages ?? [])],
  };
}

/**
 * The settings a form gives, on top of the site's current ones (the share
 * image and anything else the form doesn't show are kept), or why not.
 */
export function seoFromForm(form: Form, current: SeoDefaults): { seo: SeoDefaults } | { error: string } {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  const { titleTemplate: _t, description: _d, noindex: _n, organization: currentOrg, localBusiness: currentBusiness, ...kept } = current;
  const sameAs = lines(form.sameAs);
  const organization = form.orgName.trim() ? { ...(currentOrg?.logo ? { logo: currentOrg.logo } : {}), name: form.orgName.trim(), ...(sameAs.length ? { sameAs } : {}) } : undefined;
  if (!organization && sameAs.length) return { error: "Give the organization's name for its profile links." };
  let localBusiness: SeoDefaults["localBusiness"];
  if (form.business) {
    if (!form.street.trim() || !form.locality.trim()) return { error: "The business needs a street address and a town or city." };
    const lat = opt(form.latitude);
    const lng = opt(form.longitude);
    if (Boolean(lat) !== Boolean(lng)) return { error: "Give both latitude and longitude, or neither." };
    if ((lat && !Number.isFinite(Number(lat))) || (lng && !Number.isFinite(Number(lng)))) return { error: "Latitude and longitude are numbers, such as 40.7128 and -74.006." };
    const hours = lines(form.hours);
    localBusiness = {
      type: opt(form.type) ?? "LocalBusiness",
      ...(opt(form.name) ? { name: opt(form.name) } : {}),
      ...(opt(form.about) ? { description: opt(form.about) } : {}),
      ...(opt(form.telephone) ? { telephone: opt(form.telephone) } : {}),
      ...(opt(form.email) ? { email: opt(form.email) } : {}),
      ...(opt(form.foundingDate) ? { foundingDate: opt(form.foundingDate) } : {}),
      ...(opt(form.priceRange) ? { priceRange: opt(form.priceRange) } : {}),
      ...(currentBusiness?.image ? { image: currentBusiness.image } : {}),
      address: {
        streetAddress: form.street.trim(),
        addressLocality: form.locality.trim(),
        ...(opt(form.region) ? { addressRegion: opt(form.region) } : {}),
        ...(opt(form.postalCode) ? { postalCode: opt(form.postalCode) } : {}),
        ...(opt(form.country) ? { addressCountry: opt(form.country)!.toUpperCase() } : {}),
      },
      ...(lat && lng ? { geo: { latitude: Number(lat), longitude: Number(lng) } } : {}),
      ...(hours.length ? { openingHours: hours } : {}),
      ...(form.pages.length ? { pages: form.pages } : {}),
    } as SeoDefaults["localBusiness"];
  }
  const next = {
    ...kept,
    ...(opt(form.titleTemplate) ? { titleTemplate: opt(form.titleTemplate) } : {}),
    ...(opt(form.description) ? { description: opt(form.description) } : {}),
    ...(form.noindex ? { noindex: true } : {}),
    ...(organization ? { organization } : {}),
    ...(localBusiness ? { localBusiness } : {}),
  };
  const parsed = SeoDefaults.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const key = String([...issue.path].reverse().find((p) => typeof p === "string") ?? "");
    const field = FIELD_NAMES[key] ?? issue.path.join(".");
    const message = issue.code === "invalid_format" ? (FORMATS[key] ?? "isn't in the right form.") : issue.message;
    return { error: `${field}: ${message}` };
  }
  return { seo: parsed.data };
}

/** What a field that doesn't match its pattern should look like. */
const FORMATS: Record<string, string> = {
  type: "a schema.org type, such as LocalBusiness or Store.",
  telephone: "digits, spaces and + ( ) . -, such as +1 555 010 0200.",
  email: "an email address.",
  foundingDate: "a year, or a date as 2012-05-01.",
  addressCountry: "a two-letter country code, such as US.",
  openingHours: "days and times, such as Mo-Fr 06:00-20:00.",
  sameAs: "https links.",
};

const FIELD_NAMES: Record<string, string> = {
  titleTemplate: "Title pattern",
  description: "Description",
  name: "Name",
  sameAs: "Profile links",
  type: "Kind of business",
  telephone: "Phone",
  email: "Email",
  foundingDate: "Founded",
  priceRange: "Price range",
  addressCountry: "Country",
  openingHours: "Opening hours",
  pages: "Pages",
};

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function SearchDialog({ open, onClose, props }: { open: boolean; onClose(): void; props: SearchPanelProps }) {
  const [form, setForm] = React.useState<Form>(() => searchForm(props.seo));
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();
  React.useEffect(() => {
    if (!open) return;
    setForm(searchForm(props.seo));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key: keyof Form, label: string, hint?: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field id={`${id}-${key}`} label={label} {...(hint ? { hint } : {})}>
      <Input id={`${id}-${key}`} value={form[key] as string} {...(hint ? { "aria-describedby": `${id}-${key}-hint` } : {})} {...extra} onChange={(e) => set(key)(e.currentTarget.value as never)} />
    </Field>
  );
  const pages = props.pages.filter((p) => p.path !== "/" && !isNotFoundPage(p) && p.kind !== "post");

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const result = seoFromForm(form, props.seo);
            if ("error" in result) return setError(result.error);
            const failed = props.onChange(result.seo);
            if (failed) return setError(failed);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Search and sharing</DialogTitle>
            <DialogDescription>How the site shows in search results and link previews. Changes go live at the next publish.</DialogDescription>
          </DialogHeader>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold">Every page</legend>
            {text("titleTemplate", "Title pattern", "%s is the page's title: “%s · Your business”.", { placeholder: "%s · Your business" })}
            <Field id={`${id}-description`} label="Description" hint="For pages without their own: a sentence or two, up to 200 characters.">
              <Textarea id={`${id}-description`} value={form.description} rows={2} maxLength={200} aria-describedby={`${id}-description-hint`} onChange={(e) => set("description")(e.currentTarget.value)} />
            </Field>
            <div className="flex items-start gap-2">
              <Checkbox id={`${id}-noindex`} checked={form.noindex} onCheckedChange={(c) => set("noindex")(c === true)} />
              <Label htmlFor={`${id}-noindex`} className="font-normal">
                Keep the whole site out of search results
              </Label>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold">Organization</legend>
            {text("orgName", "Name", "The name search engines show for the site's owner.")}
            <Field id={`${id}-sameAs`} label="Profile links" hint="The organization's pages elsewhere (social profiles), one https link per line, up to 10.">
              <Textarea id={`${id}-sameAs`} value={form.sameAs} rows={2} aria-describedby={`${id}-sameAs-hint`} onChange={(e) => set("sameAs")(e.currentTarget.value)} />
            </Field>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold">Business at an address</legend>
            <div className="flex items-start gap-2">
              <Checkbox id={`${id}-business`} checked={form.business} onCheckedChange={(c) => set("business")(c === true)} />
              <Label htmlFor={`${id}-business`} className="font-normal">
                Tell search engines about a place visitors can come to
              </Label>
            </div>
            {form.business ? (
              <>
                {text("type", "Kind of business", "A schema.org type: LocalBusiness, or a more specific one such as Store.")}
                {text("name", "Name", "Leave empty to use the site's name.")}
                <Field id={`${id}-about`} label="About">
                  <Textarea id={`${id}-about`} value={form.about} rows={2} maxLength={300} onChange={(e) => set("about")(e.currentTarget.value)} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("telephone", "Phone", undefined, { type: "tel", autoComplete: "off" })}
                  {text("email", "Email", undefined, { type: "email", autoComplete: "off" })}
                </div>
                {text("street", "Street address")}
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("locality", "Town or city")}
                  {text("region", "State or region")}
                  {text("postalCode", "Postal code")}
                  {text("country", "Country", "Two letters, such as US.", { maxLength: 2 })}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("latitude", "Latitude", undefined, { inputMode: "decimal" })}
                  {text("longitude", "Longitude", undefined, { inputMode: "decimal" })}
                </div>
                <Field id={`${id}-hours`} label="Opening hours" hint="One line each, as days and times: Mo-Fr 06:00-20:00, Sa 08:00-12:00.">
                  <Textarea id={`${id}-hours`} value={form.hours} rows={3} aria-describedby={`${id}-hours-hint`} onChange={(e) => set("hours")(e.currentTarget.value)} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("foundingDate", "Founded", "A year, or YYYY-MM-DD.")}
                  {text("priceRange", "Price range", "Such as $$.")}
                </div>
                {pages.length ? (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="text-sm font-medium">Also on these pages</legend>
                    <p className="text-xs text-muted-foreground">The home page always carries it.</p>
                    {pages.map((p) => (
                      <div key={p.path} className="flex items-center gap-2">
                        <Checkbox
                          id={`${id}-page-${p.path}`}
                          checked={form.pages.includes(p.path)}
                          onCheckedChange={(c) => set("pages")(c === true ? [...form.pages, p.path] : form.pages.filter((x) => x !== p.path))}
                        />
                        <Label htmlFor={`${id}-page-${p.path}`} className="font-normal">
                          {p.title} <span className="text-muted-foreground">({p.path})</span>
                        </Label>
                      </div>
                    ))}
                  </fieldset>
                ) : null}
              </>
            ) : null}
          </fieldset>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={props.busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SearchPanel(props: SearchPanelProps) {
  const [open, setOpen] = React.useState(false);
  const headingId = React.useId();
  const b = props.seo.localBusiness;
  const summary = [
    props.seo.noindex ? "Hidden from search" : props.seo.description ? "Description set" : "No description",
    props.seo.organization ? props.seo.organization.name : null,
    b ? `${b.address.addressLocality} business` : null,
  ].filter(Boolean);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2" data-gs-search="">
      <div className="flex items-center justify-between">
        <h2 id={headingId} className="text-sm font-semibold">
          Search and sharing
        </h2>
        {props.readOnly ? null : (
          <Button type="button" size="sm" variant="ghost" disabled={props.busy} onClick={() => setOpen(true)}>
            Edit
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{summary.join(" · ")}</p>
      <SearchDialog open={open} onClose={() => setOpen(false)} props={props} />
    </section>
  );
}
