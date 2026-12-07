/** Reading a declaration's purpose from the JSDoc right above it. */

/** A JSDoc block's text: the leading `*`s gone, tags kept as lines. */
export function jsdocBody(block: string): string {
  return block
    .trim()
    .replace(/^\/\*\*/, "")
    .replace(/\*\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*\s?/, ""))
    .join("\n")
    .trim();
}

/** Tags also read mid-line (`Its look. @default plain`); others only at a line's start, so `@scope/pkg` in prose stays prose. */
const INLINE_TAGS = "default|defaultValue|deprecated|example|see|since|remarks|stability";

/** The first paragraph of a JSDoc body, before any tag, on one line. */
export function summaryOf(body: string): string | undefined {
  const out: string[] = [];
  for (const line of body.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("@")) break;
    const inline = new RegExp(`\\s@(?:${INLINE_TAGS})\\b`).exec(t);
    if (inline) {
      out.push(t.slice(0, inline.index));
      break;
    }
    out.push(t);
  }
  return out.join(" ").trim() || undefined;
}

/** A JSDoc tag's value (`@default md` → `md`), up to the line's end or the next tag. */
export function tagOf(body: string, tag: string): string | undefined {
  const start = new RegExp(`(?:^|\\n)\\s*@${tag}\\s+([^\\n]+)`).exec(body);
  const m = start ?? (new RegExp(`^(?:${INLINE_TAGS})$`).test(tag) ? new RegExp(`\\s@${tag}\\s+([^\\n]+)`).exec(body) : null);
  return m?.[1]?.replace(new RegExp(`\\s@(?:${INLINE_TAGS})\\b.*$`), "").trim() || undefined;
}

/**
 * The summary of the JSDoc block that ends on the line just above `line` (1-based), in the file's
 * raw text, or undefined when there is none.
 */
export function leadingDoc(text: string, line: number): string | undefined {
  const lines = text.split("\n");
  let i = line - 2;
  while (i >= 0 && !lines[i]!.trim()) i--;
  if (i < 0 || !lines[i]!.trim().endsWith("*/")) return undefined;
  const end = i;
  while (i >= 0 && !lines[i]!.includes("/**")) {
    if (lines[i]!.includes("/*") && !lines[i]!.includes("/**")) return undefined;
    i--;
  }
  if (i < 0) return undefined;
  return summaryOf(jsdocBody(lines.slice(i, end + 1).join("\n").slice(lines[i]!.indexOf("/**"))));
}

/**
 * The summary of a file's own header: the comment it opens with (a JSDoc block or a run of `//`
 * lines), before any code, with `@feat:` markers dropped. Many files describe their one piece
 * there instead of above its declaration.
 */
export function headerDoc(text: string): string | undefined {
  const head = text.replace(/^#![^\n]*\n/, "").replace(/^\s+/, "");
  let body: string | undefined;
  if (head.startsWith("/**")) {
    const end = head.indexOf("*/");
    if (end > 0) body = jsdocBody(head.slice(0, end + 2));
  } else if (head.startsWith("//")) {
    const lines: string[] = [];
    for (const line of head.split("\n")) {
      if (!line.trim().startsWith("//")) break;
      lines.push(line.trim().replace(/^\/\/\s?/, ""));
    }
    body = lines.join("\n");
  }
  if (!body) return undefined;
  return summaryOf(body.split("\n").filter((l) => !/^\s*@feat:/.test(l)).join("\n").trim());
}
