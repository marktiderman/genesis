import { z } from "zod";
import { Band } from "@marktiderman/genesis-ui/band";
import { cn } from "@marktiderman/genesis-ui/utils";
import { Mail, MapPin, Menu, Phone } from "lucide-react";
import { defineSection, type RenderContext } from "../core/registry";
import { Copy, Image, Line, Link, type MenuItem } from "../core/schemas";
import { ButtonLink, SiteImage, bandAttrs, resolveHref } from "./shared";

const schema = z.object({
  /** Replaces the brand's logo in the header. */
  logo: Image.optional(),
  /** Show the site's name beside the logo (always shown when there is no logo). */
  showName: z.boolean().default(true),
  /** A line under the site's name ("Riverside · Since 2010"). */
  tagline: Line(80).optional(),
  cta: Link.optional(),
  /** The button's label where room is short (tablets and the logo-only header on phones): "Book", say, for "Book a free visit". */
  ctaShortLabel: Line(24).optional(),
  /** Ways to reach you, at the foot of the phone menu. */
  drawerContact: z
    .object({
      phone: Line(40).optional(),
      email: z.email().max(120).optional(),
      address: Copy(200).optional(),
    })
    .optional(),
});
type NavProps = z.output<typeof schema>;

function isCurrent(item: MenuItem, ctx: RenderContext): boolean {
  return item.href === ctx.pagePath;
}

function Brand({ props, ctx }: { props: NavProps; ctx: RenderContext }) {
  const logo = props.logo ?? (ctx.site.logo ? { src: ctx.site.logo.src, alt: ctx.site.logo.alt, decorative: false } : undefined);
  const showName = props.showName || !logo;
  return (
    <a
      href={ctx.href("/")}
      className="inline-flex min-h-11 items-center gap-3 rounded-md font-display text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {logo ? <SiteImage image={{ ...logo, alt: showName ? "" : logo.alt || ctx.site.name, decorative: showName }} ctx={ctx} eager sizes="240px" className="h-8 w-auto" /> : null}
      {showName && !props.tagline ? <span>{ctx.site.name}</span> : null}
      {showName && props.tagline ? (
        <span className="flex flex-col leading-tight">
          <span>{ctx.site.name}</span>
          <span data-gs-text="tagline" className="font-sans text-xs font-medium tracking-normal text-muted-foreground">{props.tagline}</span>
        </span>
      ) : null}
      <span className="sr-only">, home</span>
    </a>
  );
}

function Items({ ctx, className, itemClassName }: { ctx: RenderContext; className?: string; itemClassName?: string }) {
  return (
    <ul className={className}>
      {ctx.site.nav.map((item) => (
        <li key={`${item.label}-${item.href}`}>
          <a
            href={resolveHref(item.href, ctx)}
            {...(isCurrent(item, ctx) ? { "aria-current": "page" as const } : {})}
            className={cn(
              "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=page]:underline aria-[current=page]:underline-offset-8",
              itemClassName,
            )}
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The header's button: the short label below `lg` when there is one. */
function CtaButton({ props, ctx, className, shortFrom = "md" }: { props: NavProps; ctx: RenderContext; className?: string; shortFrom?: "base" | "md" }) {
  if (!props.cta) return null;
  if (!props.ctaShortLabel) return <ButtonLink link={props.cta} ctx={ctx} className={cn(shortFrom === "md" && "hidden md:inline-flex", className)} />;
  return (
    <>
      <ButtonLink link={{ ...props.cta, label: props.ctaShortLabel }} ctx={ctx} className={cn(shortFrom === "md" ? "hidden md:inline-flex lg:hidden" : "lg:hidden", className)} />
      <ButtonLink link={props.cta} ctx={ctx} className={cn("hidden lg:inline-flex", className)} />
    </>
  );
}

/** A phone number as a `tel:` link: digits and a leading `+` only. */
const telHref = (phone: string) => `tel:${phone.trim().startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;

function DrawerContact({ props }: { props: NavProps }) {
  const c = props.drawerContact;
  if (!c || (!c.phone && !c.email && !c.address)) return null;
  const row = "inline-flex min-h-11 items-center gap-3 rounded-md text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  return (
    <address data-gs-part="drawer-contact" className="mt-4 flex flex-col border-t border-border pt-3 not-italic">
      {c.phone ? (
        <a href={telHref(c.phone)} className={row}>
          <Phone aria-hidden="true" className="size-4 shrink-0" />
          {c.phone}
        </a>
      ) : null}
      {c.email ? (
        <a href={`mailto:${c.email}`} className={row}>
          <Mail aria-hidden="true" className="size-4 shrink-0" />
          {c.email}
        </a>
      ) : null}
      {c.address ? (
        <p className="flex items-start gap-3 py-3 text-sm">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="whitespace-pre-line">{c.address}</span>
        </p>
      ) : null}
    </address>
  );
}

function NavSection({ props, variant, node, ctx }: { props: NavProps; variant: string; node: Parameters<typeof bandAttrs>[0]; ctx: RenderContext }) {
  const attrs = bandAttrs(node, ctx, undefined, false);
  const hasMenu = variant !== "minimal" && ctx.site.nav.length > 0;
  const centered = variant === "centered";
  return (
    <Band {...attrs} as="header" spacing="none" className={cn("border-b border-border", attrs.className as string | undefined)}>
      <div className={cn("relative flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2", centered && "md:flex-col md:justify-center md:py-4")}>
        <Brand props={props} ctx={ctx} />
        {hasMenu ? (
          <nav aria-label="Main" className={cn("flex items-center gap-2", centered && "md:w-full md:justify-center")}>
            <Items ctx={ctx} className="hidden items-center gap-1 md:flex" />
            <CtaButton props={props} ctx={ctx} />
            {/* Phones: a disclosure that works without script; the islands script closes it on Escape and on a link. */}
            <details className="group md:hidden" data-gs-island="menu">
              <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <Menu aria-hidden="true" className="size-5" />
                <span className="sr-only">Menu</span>
              </summary>
              <div className="absolute inset-x-0 top-full z-50 border-b border-border bg-background px-4 pb-4 shadow-lg">
                <Items ctx={ctx} className="flex flex-col py-2" itemClassName="w-full" />
                {props.cta ? <ButtonLink link={props.cta} ctx={ctx} className="w-full" /> : null}
                <DrawerContact props={props} />
              </div>
            </details>
          </nav>
        ) : props.cta ? (
          <CtaButton props={props} ctx={ctx} shortFrom="base" />
        ) : null}
      </div>
    </Band>
  );
}

export const navSection = defineSection({
  type: "nav",
  version: 1,
  label: "Navigation",
  description: "The site's header: logo, menu and a button. On phones the menu folds into a button.",
  category: "header",
  placement: "header",
  limit: 1,
  schema,
  variants: [
    { id: "simple", label: "Logo left, menu right" },
    { id: "centered", label: "Logo centred, menu below" },
    { id: "minimal", label: "Logo and button only" },
  ],
  defaultVariant: "simple",
  presets: [
    { name: "Header with menu", variant: "simple", props: { showName: true, cta: { label: "Get started", href: "#contact" } } },
    { name: "Centred header", variant: "centered", props: { showName: true } },
    { name: "Landing page header", variant: "minimal", props: { showName: true, cta: { label: "Get started", href: "#contact" } } },
  ],
  render: (input) => <NavSection {...input} />,
});
