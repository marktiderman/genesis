import { z } from "zod";
import { BandLead } from "@marktiderman/genesis-ui/band";
import { cn } from "@marktiderman/genesis-ui/utils";
import { defineSection } from "../core/registry";
import { Copy, Image, Line, Link } from "../core/schemas";
import { Actions, Anchor, HeadingAccent, SectionBand, SectionTitle, SiteImage, titleId, withAccent } from "./shared";

const schema = z.object({
  eyebrow: Line(60).optional(),
  heading: Line(90),
  headingAccent: HeadingAccent,
  body: Copy(320).optional(),
  primaryCta: Link.optional(),
  secondaryCta: Link.optional(),
  image: Image.optional(),
  /** Figures under the buttons ("12 weeks", "4 hosts"): two to five. */
  stats: z
    .array(z.object({ value: Line(20), label: Line(60) }))
    .max(5)
    .default([])
    .refine((s) => s.length !== 1, { message: "Add at least two figures, or none." }),
  anchor: Anchor,
});

export const heroSection = defineSection({
  type: "hero",
  version: 1,
  label: "Hero",
  description: "The page's opening: its main heading, a line of copy and up to two buttons.",
  category: "intro",
  limit: 1,
  providesH1: true,
  schema,
  variants: [
    { id: "centered", label: "Centred" },
    { id: "split", label: "Text and image side by side" },
    { id: "image-bg", label: "Text over an image" },
  ],
  defaultVariant: "centered",
  presets: [
    {
      name: "Centred hero",
      sample: true,
      variant: "centered",
      props: { heading: "Say what you do, for whom", body: "One or two sentences on why it matters.", primaryCta: { label: "Get started", href: "#contact" } },
    },
    {
      name: "Hero with image",
      sample: true,
      variant: "split",
      props: { heading: "Say what you do, for whom", body: "One or two sentences on why it matters.", primaryCta: { label: "Get started", href: "#contact" } },
    },
  ],
  render: ({ props, variant, node, ctx }) => {
    const intro = (align: "center" | "left", tone: "muted" | "inherit" = "muted") => (
      <div className={align === "center" ? "mx-auto flex max-w-3xl flex-col items-center gap-6 text-center" : "flex flex-col items-start gap-6"}>
        {props.eyebrow ? <p data-gs-text="eyebrow" className="text-sm font-semibold uppercase tracking-wider">{props.eyebrow}</p> : null}
        <SectionTitle ctx={ctx} id={titleId(ctx)} size="xl">
          {withAccent(props.heading, props.headingAccent, tone === "inherit")}
        </SectionTitle>
        {props.body ? <BandLead data-gs-text="lead" tone={tone}>{props.body}</BandLead> : null}
        <Actions primary={props.primaryCta} secondary={props.secondaryCta} ctx={ctx} onAccent={tone === "inherit"} className={align === "center" ? "sm:justify-center" : undefined} />
        {props.stats.length ? (
          <dl data-gs-part="hero-stats" className={cn("mt-4 grid w-full grid-cols-2 gap-x-8 gap-y-4 border-t border-current/20 pt-6", props.stats.length >= 3 && "sm:grid-cols-3", props.stats.length === 4 && "lg:grid-cols-4", props.stats.length === 5 && "lg:grid-cols-5")}>
            {props.stats.map((stat, i) => (
              <div key={i} className={cn("flex flex-col gap-1", align === "center" ? "items-center" : "items-start")}>
                <dt className={cn("order-2 text-sm", tone === "muted" && "text-muted-foreground")}>{stat.label}</dt>
                <dd className="order-1 font-display text-3xl font-bold leading-none">{stat.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    );

    if (variant === "image-bg" && props.image) {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface="inverse" spacing="lg" className="isolate overflow-hidden">
          <SiteImage image={{ ...props.image, decorative: true }} ctx={ctx} large sizes="100vw" className="absolute inset-0 -z-10 h-full w-full object-cover" />
          {/* A scrim in the inverse band's own colour keeps the text at the band's contrast whatever the image. */}
          <div aria-hidden="true" data-gs-scrim="" className="absolute inset-0 -z-10 bg-foreground/80" />
          {intro("center", "inherit")}
        </SectionBand>
      );
    }
    if (variant === "split") {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} spacing="lg">
          <div className="grid items-center gap-10 md:grid-cols-2 md:gap-12">
            {intro("left")}
            {props.image ? (
              <SiteImage image={props.image} ctx={ctx} large sizes="(min-width: 1280px) 640px, (min-width: 768px) 50vw, 100vw" className="aspect-[4/3] w-full rounded-xl object-cover" />
            ) : (
              <div aria-hidden="true" className="hidden aspect-[4/3] w-full rounded-xl bg-muted md:block" />
            )}
          </div>
        </SectionBand>
      );
    }
    return (
      <SectionBand node={node} ctx={ctx} anchor={props.anchor} spacing="lg">
        {intro("center")}
      </SectionBand>
    );
  },
});
