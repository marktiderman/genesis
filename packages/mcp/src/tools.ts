/**
 * How an MCP tool is declared. A tool says what it does to the model (a title and a description
 * written for it), what kind it is (read, write or destructive: a client asks the person before
 * anything that isn't read-only), and its input as a zod shape. It answers in compact Markdown, the
 * format models read best, and optionally with structured data. A failure the model can act on is a
 * ToolError, whose message goes back as is.
 */
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { ZodRawShape, z } from "zod";

/** What a tool does to data: reads, writes, or writes in a way that removes or publishes something. @stability Experimental */
export type ToolKind = "read" | "write" | "destructive";

/** A tool's answer with structured data beside its text (`structuredContent`). @stability Experimental */
export interface ToolAnswer {
  /** Markdown for the model, always sent. */
  readonly text: string;
  /** The same answer as data, checked against the tool's `output` shape. */
  readonly data?: Record<string, unknown>;
}

/**
 * A declared tool. `Ctx` is what the app's `session()` gives every tool (who calls, a database
 * client); `Rule` is the app's own access rule, read by {@link resolveTools}.
 *
 * @stability Experimental
 */
export interface ToolDef<Ctx, Rule = unknown> {
  /** snake_case, at most 64 characters, unique in a server. */
  readonly name: string;
  /** A short human title. */
  readonly title: string;
  /** For the model: what it does, when to use it, how it relates to the other tools. */
  readonly description: string;
  readonly kind: ToolKind;
  /** A repeat with the same input changes nothing more (set, not add). Reads always are. */
  readonly idempotent?: boolean;
  /** It reaches outside the app's own data (the web, another service). Default false. */
  readonly openWorld?: boolean;
  readonly input: ZodRawShape;
  /** The shape of `data` in a {@link ToolAnswer}: advertised as the tool's output schema. */
  readonly output?: ZodRawShape;
  /** The app's access rule: who sees the tool at all (row security still decides every row). */
  readonly rule?: Rule;
  /** A group the app can switch on or off as a whole ({@link resolveTools}' `toolsets`). */
  readonly toolset?: string;
  readonly run: (ctx: Ctx, args: Record<string, unknown>) => Promise<string | ToolAnswer>;
}

/** A failure to tell the model in these words (a refusal, a missing record, a bad input). @stability Experimental */
export class ToolError extends Error {
  override name = "ToolError";
}

/** A tool declaration that can't be used. @stability Experimental */
export class ToolDefinitionError extends Error {
  override name = "ToolDefinitionError";
}

const TOOL_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const KINDS = new Set<ToolKind>(["read", "write", "destructive"]);

/**
 * Declares a tool, with its argument types checked against its input shape. Throws a
 * {@link ToolDefinitionError} for a name that isn't snake_case of at most 64 characters, an unknown
 * kind, an empty title or description, or a missing `run`. The result is frozen.
 *
 * @stability Experimental
 */
export function defineTool<Ctx, I extends ZodRawShape, O extends ZodRawShape = Record<string, never>, Rule = unknown>(def: {
  name: string;
  title: string;
  description: string;
  kind: ToolKind;
  idempotent?: boolean;
  openWorld?: boolean;
  input: I;
  output?: O;
  rule?: Rule;
  toolset?: string;
  run: (ctx: Ctx, args: z.infer<z.ZodObject<I>>) => Promise<string | { text: string; data: z.infer<z.ZodObject<O>> }>;
}): ToolDef<Ctx, Rule> {
  const problems: string[] = [];
  const name = typeof def?.name === "string" ? def.name : "";
  if (!TOOL_NAME.test(name) || name.length > 64) problems.push(`name ${JSON.stringify(def?.name)} must be snake_case, at most 64 characters`);
  if (!KINDS.has(def?.kind)) problems.push(`kind must be read, write or destructive`);
  if (typeof def?.title !== "string" || !def.title.trim()) problems.push(`title is required`);
  if (typeof def?.description !== "string" || !def.description.trim()) problems.push(`description is required`);
  if (typeof def?.run !== "function") problems.push(`run must be a function`);
  if (typeof def?.input !== "object" || def.input === null) problems.push(`input must be a zod shape ({} for none)`);
  if (def?.toolset !== undefined && (typeof def.toolset !== "string" || !def.toolset.trim())) problems.push(`toolset must be a name`);
  if (problems.length) throw new ToolDefinitionError(`defineTool(${JSON.stringify(def?.name)}): ${problems.join("; ")}`);
  return Object.freeze({ ...def, input: Object.freeze({ ...def.input }) }) as unknown as ToolDef<Ctx, Rule>;
}

/**
 * The MCP annotations for a tool (the specification's hints; a client uses them to decide when to
 * ask the person first).
 *
 * @stability Experimental
 */
export function toToolAnnotations(tool: Pick<ToolDef<unknown>, "title" | "kind" | "idempotent" | "openWorld">): ToolAnnotations {
  return {
    title: tool.title,
    readOnlyHint: tool.kind === "read",
    destructiveHint: tool.kind === "destructive",
    idempotentHint: tool.kind === "read" || tool.idempotent === true,
    openWorldHint: tool.openWorld === true,
  };
}

/**
 * The tools one caller gets: those whose `rule` the app's `can` allows (a tool with no rule is
 * everyone's), in the toolsets asked for (all, when `toolsets` is left out). Throws a
 * {@link ToolDefinitionError} when two tools share a name.
 *
 * @stability Experimental
 */
export function resolveTools<Ctx, Rule>(
  tools: readonly ToolDef<Ctx, Rule>[],
  can: (rule: Rule) => boolean,
  options: { toolsets?: readonly string[] } = {},
): ToolDef<Ctx, Rule>[] {
  assertUniqueNames(tools);
  const sets = options.toolsets ? new Set(options.toolsets) : null;
  return tools.filter(
    (t) => (t.rule === undefined || can(t.rule)) && (!sets || (t.toolset !== undefined && sets.has(t.toolset))),
  );
}

/** Throws when two tools share a name. */
export function assertUniqueNames(tools: readonly { name: string }[]): void {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const t of tools) (seen.has(t.name) ? twice : seen).add(t.name);
  if (twice.size) throw new ToolDefinitionError(`Two tools share a name: ${[...twice].join(", ")}`);
}
