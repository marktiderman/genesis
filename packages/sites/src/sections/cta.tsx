import { z } from "zod";
import { BandLead } from "@marktiderman/genesis-ui/band";
import { cn } from "@marktiderman/genesis-ui/utils";
import { defineSection, type RenderContext } from "../core/registry";
import { Copy, Image, Line, Link, Surface } from "../core/schemas";
import { Actions, Anchor, ButtonLink, HeadingAccent, SectionBand, SectionTitle, SiteImage, onAccent, titleId, withAccent } from "./shared";

const schema = z.object({
  eyebrow: Line(60).optional(),
  heading: Line(90),
  headingAccent: HeadingAccent,
  body: Copy(320).optional(),
  primaryCta: Link,
  secondaryCta: Link.optional(),
  /** The picture behind the text (the "Text over an image" variant). */
  image: Image.optional(),
  surface: Surface.default("accent"),
  anchor: Anchor,
});
type CtaProps = z.output<typeof schema>;

const Eyebrow = ({ text }: { text: string | undefined }) => (text ? <p data-gs-text="eyebrow" className="text-sm font-semibold uppercase tracking-wider">{text}</p> : null);

function Title({ props, ctx, onAccentBand, size = "lg" }: { props: CtaProps; ctx: RenderContext; onAccentBand: boolean; size?: "lg" | "md" | "sm" }) {
  return (
    <SectionTitle ctx={ctx} id={titleId(ctx)} size={size}>
      {withAccent(props.heading, props.headingAccent, onAccentBand)}
    </SectionTitle>
  );
}

/** The card variant's (and the sticky bar's) colours for each surface. */
const CARD = { accent: "bg-primary text-primary-foreground", inverse: "bg-foreground text-background", muted: "bg-muted text-foreground", base: "bg-background text-foreground" } as const;

export const ctaSection = defineSection({
  type: "cta",
  version: 1,
  label: "Call to action",
  description: "One clear next step: a heading, a line and a button.",
  category: "conversion",
  schema,
  variants: [
    { id: "banner", label: "Full-width banner" },
    { id: "card", label: "Card" },
    { id: "split", label: "Text left, buttons right" },
    { id: "image-bg", label: "Text over an image" },
    { id: "sticky", label: "Bar fixed to the bottom on phones" },
  ],
  defaultVariant: "banner",
  presets: [
    { name: "Banner", variant: "banner", props: { heading: "Ready to start?", primaryCta: { label: "Get started", href: "#contact" }, surface: "accent" } },
    { name: "Card", variant: "card", props: { heading: "Questions? We're here.", primaryCta: { label: "Contact us", href: "/contact" }, surface: "muted" } },
    { name: "Phone bar", variant: "sticky", props: { heading: "Ready to start?", primaryCta: { label: "Get started", href: "#contact" }, surface: "accent" } },
  ],
  render: ({ props, variant, node, ctx }) => {
    if (variant === "card") {
      // The card carries the colour; the band stays the page's.
      const inverted = onAccent(props.surface);
      const card = props.surface === "base" ? "border border-border" : CARD[props.surface];
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} width="md">
          <div className={`flex flex-col items-center gap-6 rounded-2xl px-6 py-12 text-center sm:px-12 ${card}`}>
            <Eyebrow text={props.eyebrow} />
            <Title props={props} ctx={ctx} onAccentBand={inverted} />
            {props.body ? <BandLead data-gs-text="lead" tone={inverted ? "inherit" : "muted"}>{props.body}</BandLead> : null}
            <Actions primary={props.primaryCta} secondary={props.secondaryCta} ctx={ctx} onAccent={inverted} className="sm:justify-center" />
          </div>
        </SectionBand>
      );
    }
    if (variant === "image-bg" && props.image) {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface="inverse" className="isolate overflow-hidden">
          <SiteImage image={{ ...props.image, decorative: true }} ctx={ctx} large sizes="100vw" className="absolute inset-0 -z-10 h-full w-full object-cover" />
          {/* A scrim in the inverse band's own colour keeps the text at the band's contrast whatever the image. */}
          <div aria-hidden="true" data-gs-scrim="" className="absolute inset-0 -z-10 bg-foreground/80" />
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
            <Eyebrow text={props.eyebrow} />
            <Title props={props} ctx={ctx} onAccentBand />
            {props.body ? <BandLead data-gs-text="lead" tone="inherit">{props.body}</BandLead> : null}
            <Actions primary={props.primaryCta} secondary={props.secondaryCta} ctx={ctx} onAccent className="sm:justify-center" />
          </div>
        </SectionBand>
      );
    }
    const inverted = onAccent(props.surface);
    if (variant === "sticky") {
      // Wider screens see a split band in the page; on phones the same block is a bar fixed to the
      // bottom of the screen. The stylesheet (sites.css) keeps room for it at the end of the page, so
      // the footer is never hidden under it, and fixes only a page's first one.
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface} className="max-md:py-0!">
          <div
            data-gs-part="sticky-bar"
            className={cn(
              "fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 border-t border-current/20 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg",
              CARD[props.surface],
              "md:static md:z-auto md:flex-row md:gap-8 md:border-0 md:bg-transparent md:p-0 md:text-inherit md:shadow-none",
            )}
          >
            <div className="flex min-w-0 flex-col gap-3">
              <div className="hidden md:block">
                <Eyebrow text={props.eyebrow} />
              </div>
              <Title props={props} ctx={ctx} onAccentBand={inverted} size="sm" />
              {props.body ? <BandLead data-gs-text="lead" tone={inverted ? "inherit" : "muted"} className="hidden md:block">{props.body}</BandLead> : null}
            </div>
            <div className="flex shrink-0 gap-3">
              <ButtonLink link={props.primaryCta} ctx={ctx} tone={inverted ? "inverse" : "primary"} />
              {props.secondaryCta ? <ButtonLink link={props.secondaryCta} ctx={ctx} tone="outline" className="hidden md:inline-flex" /> : null}
            </div>
          </div>
        </SectionBand>
      );
    }
    if (variant === "split") {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface}>
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div className="flex max-w-2xl flex-col gap-3">
              <Eyebrow text={props.eyebrow} />
              <Title props={props} ctx={ctx} onAccentBand={inverted} />
              {props.body ? <BandLead data-gs-text="lead" tone={inverted ? "inherit" : "muted"}>{props.body}</BandLead> : null}
            </div>
            <Actions primary={props.primaryCta} secondary={props.secondaryCta} ctx={ctx} onAccent={inverted} className="shrink-0" />
          </div>
        </SectionBand>
      );
    }
    return (
      <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface}>
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
          <Eyebrow text={props.eyebrow} />
          <Title props={props} ctx={ctx} onAccentBand={inverted} />
          {props.body ? <BandLead data-gs-text="lead" tone={inverted ? "inherit" : "muted"}>{props.body}</BandLead> : null}
          <Actions primary={props.primaryCta} secondary={props.secondaryCta} ctx={ctx} onAccent={inverted} className="sm:justify-center" />
        </div>
      </SectionBand>
    );
  },
});
