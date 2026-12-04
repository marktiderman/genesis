import { z } from "zod";
import { ChevronDown } from "lucide-react";
import { RichText as RichTextView, richTextClassName, type RichTextDoc } from "@marktiderman/genesis-ui/rich-text";
import { cn } from "@marktiderman/genesis-ui/utils";
import { defineSection } from "../core/registry";
import { Copy, Line, RichText, Surface } from "../core/schemas";
import { Anchor, ItemTitle, SectionBand, SectionIntro, onAccent } from "./shared";

/** An answer: rich text, so it can carry links (tel:, mailto:, a map) and emphasis. */
const Answer = RichText.refine((doc) => richTextPlainLength(doc) > 0, { message: "Write an answer." }).meta({ title: "Answer", "x-genesis-kind": "rich-text" });

const schema = z.object({
  eyebrow: Line(60).optional(),
  heading: Line(90),
  body: Copy(320).optional(),
  items: z
    .array(z.object({ question: Line(160), answer: Answer }))
    .min(1)
    .max(30),
  surface: Surface.default("base"),
  anchor: Anchor,
});

/** How much text a rich text document holds. */
function richTextPlainLength(node: unknown): number {
  if (!node || typeof node !== "object") return 0;
  const n = node as { type?: unknown; text?: unknown; content?: unknown };
  const own = n.type === "text" && typeof n.text === "string" ? n.text.trim().length : 0;
  return own + (Array.isArray(n.content) ? n.content.reduce((sum: number, c) => sum + richTextPlainLength(c), 0) : 0);
}

/**
 * Version 1 answers were plain strings: a blank line between paragraphs and a
 * single line break kept as a break. Version 2 holds the same as rich text.
 */
export function answerToRichText(text: string): RichText {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({
      type: "paragraph",
      content: p.split("\n").flatMap((line, i) => [...(i > 0 ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]),
    }));
  return { type: "doc", content: paragraphs.length ? paragraphs : [{ type: "paragraph" }] };
}

function v1ToV2(props: Record<string, unknown>): Record<string, unknown> {
  const items = Array.isArray(props.items) ? props.items : [];
  return {
    ...props,
    items: items.map((item) => {
      const it = item as Record<string, unknown>;
      return typeof it.answer === "string" ? { ...it, answer: answerToRichText(it.answer) } : it;
    }),
  };
}

/** An answer, sanitised by genesis-ui's RichText (it never sets raw HTML); headings in it stay below the question's. */
function AnswerView({ doc, muted }: { doc: RichText; muted: boolean }) {
  return <RichTextView value={doc as unknown as RichTextDoc} headingLevels={[4]} className={cn(richTextClassName, "[&_p+p]:mt-3", muted && "text-muted-foreground")} />;
}

export const faqSection = defineSection({
  type: "faq",
  version: 2,
  migrations: { 2: v1ToV2 },
  label: "FAQ",
  description: "Questions and answers. Works without script: each answer opens in place.",
  category: "content",
  schema,
  variants: [
    { id: "accordion", label: "Questions that open" },
    { id: "list", label: "All answers shown, two columns" },
  ],
  defaultVariant: "accordion",
  presets: [
    {
      name: "FAQ",
      sample: true,
      variant: "accordion",
      props: { heading: "Questions", items: [{ question: "A question people ask?", answer: answerToRichText("A short, direct answer.") }, { question: "Another question?", answer: answerToRichText("Another answer.") }] },
    },
  ],
  render: ({ props, variant, node, ctx }) => {
    const inverted = onAccent(props.surface);
    const intro = <SectionIntro ctx={ctx} eyebrow={props.eyebrow} heading={props.heading} body={props.body} tone={inverted ? "inherit" : "muted"} />;
    if (variant === "list") {
      return (
        <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface}>
          {intro}
          <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
            {props.items.map((item, i) => (
              <div key={i} className="flex flex-col gap-2">
                <ItemTitle ctx={ctx}>{item.question}</ItemTitle>
                <AnswerView doc={item.answer} muted={!inverted} />
              </div>
            ))}
          </div>
        </SectionBand>
      );
    }
    return (
      <SectionBand node={node} ctx={ctx} anchor={props.anchor} surface={props.surface} width="md">
        {intro}
        <div className="mx-auto mt-10 flex max-w-3xl flex-col divide-y divide-border border-y border-border">
          {props.items.map((item, i) => (
            <details key={i} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 text-left font-display text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <div className="pb-5">
                <AnswerView doc={item.answer} muted={!inverted} />
              </div>
            </details>
          ))}
        </div>
      </SectionBand>
    );
  },
});
