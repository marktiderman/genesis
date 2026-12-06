/**
 * The registry's agent hooks: they tell a coding agent what the app already has, so it reuses
 * before it builds. Both only inform. They never deny a tool call, never fail, and print nothing
 * when there is no registry or nothing worth saying.
 *
 * - SessionStart (`genesis agents --hook session-start`): a short brief of what exists, the
 *   pieces in the folder the session started in, and the commands to ask the registry.
 * - PreToolUse on Write and Edit (`genesis agents --hook pre-tool-use`): when the call creates a
 *   new view, route, component, migration or `define*` file, the closest existing pieces and how
 *   to configure them, as context.
 */
import { existsSync } from "node:fs";
import * as path from "node:path";
import { resolveFind } from "../registry/query.js";
import type { Registry, RegistryNode } from "../registry/types.js";

/** The fields of Claude Code's hook input the hooks read. */
export interface HookInput {
  cwd?: string;
  tool_name?: string;
  tool_input?: { file_path?: unknown; content?: unknown };
}

const ASK = "Before building anything, run `genesis registry find <need>` to see whether it exists, and `genesis registry show <id>` for how to configure it: reuse, then extend, then invent.";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

/** Where a node was read, for one line of text. */
function where(n: Pick<RegistryNode, "at">): string {
  const at = n.at;
  if (!at) return "";
  if ("file" in at) return ` (${at.file}:${at.line})`;
  if ("package" in at) return ` (${at.package})`;
  return "";
}

/** One line per node: its id, where it is, its purpose and the first of its options. */
function nodeLine(n: Pick<RegistryNode, "id" | "at" | "purpose" | "options">): string {
  const options = (n.options ?? []).slice(0, 8).map((o) => o.name);
  const more = (n.options?.length ?? 0) > options.length ? ", …" : "";
  return [
    `- ${n.id}${where(n)}`,
    // The engine keeps a purpose's own full stop; the line adds its own.
    n.purpose ? `: ${n.purpose.replace(/\.$/, "")}` : "",
    options.length ? `. Options: ${options.join(", ")}${more}` : "",
  ].join("");
}

/** `genesis agents --hook session-start`: the brief, or "" when there is no registry. */
export function sessionStartContext(root: string, registry: Registry | null, input: HookInput = {}): string {
  if (!registry || !registry.nodes.length) return "";
  const byType = new Map<string, number>();
  for (const n of registry.nodes) byType.set(n.type, (byType.get(n.type) ?? 0) + 1);
  const counts = [...byType].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, c]) => plural(c, t));
  const own = registry.nodes.filter((n) => n.layer === "app").length;
  const lines = [
    "Genesis registry: what this app already has, generated from its code and installed packages.",
    `- ${counts.join(", ")}.`,
    `- ${own} from the app; ${registry.nodes.length - own} from Genesis and its packages (available whether the app uses them or not).`,
  ];
  // The area: the folder the session started in, when it is inside the app and not its root.
  const area = input.cwd ? path.relative(root, path.resolve(input.cwd)).split(path.sep).join("/") : "";
  if (area && !area.startsWith("..") && !path.isAbsolute(area)) {
    const here = registry.nodes.filter((n) => n.at && "file" in n.at && (n.at.file === area || n.at.file.startsWith(`${area}/`)));
    if (here.length) {
      lines.push(`- In ${area}: ${here.slice(0, 12).map((n) => n.id).join(", ")}${here.length > 12 ? `, and ${here.length - 12} more` : ""}.`);
    }
  }
  const notes = registry.notes?.length ?? 0;
  if (notes) lines.push(`- ${plural(notes, "note")} on what it couldn't read: \`genesis registry\` lists them.`);
  lines.push(ASK);
  return lines.join("\n");
}

/** What a new file is: the registry type it adds, and the noun to search for. */
export interface NewPiece {
  type: string;
  noun: string;
}

/** A file's name as words: `20261206120000_create_orders.sql` → "orders", `OrderCard.tsx` → "order card". */
function nounOf(file: string, type: string): string {
  let base = path.posix.basename(file).replace(/(\.(view|route|server|client))?\.(tsx?|sql|jsx?|mts)$/, "");
  if (type === "table") base = base.replace(/^\d+/, "").replace(/[_-]/g, " ").replace(/\b(create|add|alter|table|tables)\b/gi, " ");
  if (type === "route") {
    // The last segment that names something: not an index, a layout or a parameter.
    const segments = file.replace(/\.(tsx?|jsx?)$/, "").split("/").slice(file.split("/").indexOf("routes") + 1);
    const named = segments.flatMap((s) => s.split(".")).filter((s) => s && !/^(index|route|_.*|\$.*|\(.*\))$/.test(s));
    base = named.at(-1) ?? "";
  }
  return base
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * The piece a new file adds, or null when it's no piece the registry holds (a test, a generated
 * file, a plain module). `rel` is relative to the app root, POSIX separators.
 */
export function classifyNewFile(rel: string, content = ""): NewPiece | null {
  if (/(^|\/)(node_modules|dist|__tests__)\//.test(rel) || /\.(test|spec|stories|gen|d)\.[a-z]+$/.test(rel)) return null;
  const piece = (type: string): NewPiece => ({ type, noun: nounOf(rel, type) });
  if (/(^|\/)supabase\/migrations\/[^/]+\.sql$/.test(rel)) return piece("table");
  if (/\.view\.tsx?$/.test(rel) || /(^|\/)views\/[^/]+\.tsx?$/.test(rel)) return piece("view");
  if (/(^|\/)routes\/.+\.(tsx?|jsx?)$/.test(rel)) return piece("route");
  if (/\.(tsx|jsx)$/.test(rel) && (/(^|\/)components\//.test(rel) || /^[A-Z]/.test(path.posix.basename(rel)))) return piece("component");
  const define = /\bdefine([A-Z][A-Za-z]*)\s*[(<]/.exec(content)?.[1];
  if (define && /\.(tsx?|jsx?|mts)$/.test(rel)) return piece(define[0]!.toLowerCase() + define.slice(1));
  return null;
}

/** The existing pieces of a type, those sharing a word with the noun first. Used when the search finds nothing. */
function sameType(registry: Registry, piece: NewPiece): RegistryNode[] {
  const words = piece.noun.split(" ").filter((w) => w.length > 2);
  const all = registry.nodes.filter((n) => n.type === piece.type);
  const matches = (n: RegistryNode) => words.some((w) => `${n.name} ${n.title ?? ""}`.toLowerCase().includes(w));
  return [...all.filter(matches), ...all.filter((n) => !matches(n))];
}

/**
 * `genesis agents --hook pre-tool-use`: the context for a Write or Edit that creates a new piece,
 * or "" when the call creates nothing the registry holds, there is no registry, or nothing is close.
 * It searches in-process with the same reader as `genesis registry find`.
 */
export function preToolUseContext(root: string, registry: Registry | null, input: HookInput): string {
  if (!registry) return "";
  if (input.tool_name !== "Write" && input.tool_name !== "Edit") return "";
  const file = input.tool_input?.file_path;
  if (typeof file !== "string" || !file) return "";
  const abs = path.resolve(root, file);
  if (existsSync(abs)) return ""; // only a new file
  const rel = path.relative(root, abs).split(path.sep).join("/");
  if (rel.startsWith("..") || path.isAbsolute(rel)) return "";
  const content = typeof input.tool_input?.content === "string" ? input.tool_input.content : "";
  const piece = classifyNewFile(rel, content);
  if (!piece) return "";
  const need = [piece.noun, piece.type].filter(Boolean).join(" ");
  const found = resolveFind(registry, need, { limit: 6 }).results;
  const hits = (found.length ? found : sameType(registry, piece)).slice(0, 6);
  if (!hits.length) return "";
  return [
    `${rel} adds a new ${piece.type}. The registry already has these; reuse or extend one before writing a new one:`,
    ...hits.map(nodeLine),
    `\`genesis registry show <id>\` prints one's options and an example; \`genesis registry find <need>\` searches everything else.`,
  ].join("\n");
}

/** A hook's JSON output, or "" for no output. */
export function hookOutput(event: "SessionStart" | "PreToolUse", context: string): string {
  return context ? JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: context } }) : "";
}
