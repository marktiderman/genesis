/**
 * Answers in compact Markdown, and lists with a limit and an opaque cursor: the shapes most tools
 * answer with.
 */
import { z } from "zod";
import { ToolError } from "./tools";

/** @stability Experimental */
export const DEFAULT_LIMIT = 25;
/** @stability Experimental */
export const MAX_LIMIT = 100;

/** The input every list takes: `limit` and `cursor`. Spread it into a tool's `input`. @stability Experimental */
export const pageInput = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .optional()
    .describe(`How many to return (default ${DEFAULT_LIMIT}, at most ${MAX_LIMIT}).`),
  cursor: z.string().optional().describe("The `next_cursor` from the previous page, for the next one."),
};

/**
 * A page's bounds from its input. Throws a {@link ToolError} for a cursor this package didn't make.
 *
 * @stability Experimental
 */
export function parsePage(args: { limit?: number | undefined; cursor?: string | undefined }): { offset: number; limit: number } {
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  if (!args.cursor) return { offset: 0, limit };
  let offset = NaN;
  try {
    offset = Number((JSON.parse(atob(args.cursor)) as { o?: unknown }).o);
  } catch {
    // Not base64 JSON: refused just below, as any other cursor this package didn't make.
  }
  if (!Number.isSafeInteger(offset) || offset < 0) throw new ToolError("That cursor isn't one this tool gave: start again without it.");
  return { offset, limit };
}

/** The cursor for the page after this one. @stability Experimental */
export function toNextCursor(offset: number, limit: number): string {
  return btoa(JSON.stringify({ o: offset + limit }));
}

/** A value as one line of Markdown text (no line breaks, no table pipes; empty is "—"). @stability Experimental */
export function toMarkdownCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const text = Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
}

/** A table's columns: `[key, heading]` pairs. @stability Experimental */
export type MarkdownColumns<T> = readonly (readonly [keyof T & string, string])[];

/** Rows as a Markdown table of the given columns (empty text for no rows). @stability Experimental */
export function toMarkdownTable<T extends Record<string, unknown>>(rows: readonly T[], columns: MarkdownColumns<T>): string {
  if (rows.length === 0) return "";
  const head = `| ${columns.map(([, h]) => h).join(" | ")} |`;
  const rule = `| ${columns.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${columns.map(([k]) => toMarkdownCell(r[k])).join(" | ")} |`);
  return [head, rule, ...body].join("\n");
}

/**
 * A list's answer: a heading, the table (or what's empty), and how to get more. Fetch `limit + 1`
 * rows and pass them all: the extra row says there is a further page, without a count.
 *
 * @stability Experimental
 */
export function toListAnswer<T extends Record<string, unknown>>(options: {
  title: string;
  rows: readonly T[];
  columns: MarkdownColumns<T>;
  offset: number;
  limit: number;
  empty: string;
  note?: string;
}): string {
  const more = options.rows.length > options.limit;
  const shown = options.rows.slice(0, options.limit);
  // Empty on any page (rows can go between one page and the next): the empty message, not "Showing 0–25".
  if (shown.length === 0) return `## ${options.title}\n\n${options.empty}`;
  const parts = [`## ${options.title}`, toMarkdownTable(shown, options.columns)];
  if (options.note) parts.push(options.note);
  parts.push(
    more
      ? `Showing ${options.offset + 1}–${options.offset + shown.length}. More: pass next_cursor \`${toNextCursor(options.offset, options.limit)}\`, or narrow the filters.`
      : `Showing ${options.offset + 1}–${options.offset + shown.length}; that's all.`,
  );
  return parts.filter(Boolean).join("\n\n");
}

/** One record as Markdown: a heading and its fields as a list (empty ones left out). @stability Experimental */
export function toRecordAnswer(title: string, fields: Record<string, unknown>, extra?: string): string {
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `- **${k}**: ${toMarkdownCell(v)}`);
  return [`## ${title}`, lines.join("\n"), extra].filter(Boolean).join("\n\n");
}
