// @feat:mcp-server
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  defineTool,
  pageInput,
  parsePage,
  resolveTools,
  toListAnswer,
  toMarkdownCell,
  toNextCursor,
  toRecordAnswer,
  toToolAnnotations,
  ToolDefinitionError,
  ToolError,
} from "../index";

const base = { title: "T", description: "D.", kind: "read" as const, input: {}, run: async () => "ok" };

describe("defineTool", () => {
  it("checks the name, kind, title, description and run, and freezes the result", () => {
    const tool = defineTool({ ...base, name: "list_people" });
    expect(Object.isFrozen(tool)).toBe(true);
    expect(Object.isFrozen(tool.input)).toBe(true);
    for (const name of ["ListPeople", "list-people", "1st", "_x", "a".repeat(65), ""])
      expect(() => defineTool({ ...base, name })).toThrow(ToolDefinitionError);
    expect(() => defineTool({ ...base, name: "a".repeat(64) })).not.toThrow();
    expect(() => defineTool({ ...base, name: "x", kind: "delete" as never })).toThrow(/kind/);
    expect(() => defineTool({ ...base, name: "x", title: " " })).toThrow(/title/);
    expect(() => defineTool({ ...base, name: "x", description: "" })).toThrow(/description/);
    expect(() => defineTool({ ...base, name: "x", run: undefined as never })).toThrow(/run/);
  });

  it("types its arguments from its input shape", async () => {
    const tool = defineTool<{ n: number }, { q: z.ZodString }>({
      ...base,
      name: "search",
      input: { q: z.string() },
      run: async (ctx, args) => `${args.q.toUpperCase()} ${ctx.n}`,
    });
    expect(await tool.run({ n: 1 }, { q: "a" })).toBe("A 1");
  });
});

describe("toToolAnnotations", () => {
  it("maps a tool's kind to the MCP hints", () => {
    expect(toToolAnnotations({ title: "T", kind: "read" })).toEqual({
      title: "T",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(toToolAnnotations({ title: "T", kind: "destructive" })).toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: false });
    expect(toToolAnnotations({ title: "T", kind: "write", idempotent: true, openWorld: true })).toMatchObject({ idempotentHint: true, openWorldHint: true });
  });
});

describe("resolveTools", () => {
  const open = defineTool({ ...base, name: "open" });
  const staff = defineTool<unknown, Record<string, never>, Record<string, never>, "staff">({ ...base, name: "staff_only", rule: "staff", toolset: "team" });
  const admin = defineTool<unknown, Record<string, never>, Record<string, never>, "staff" | "admin">({ ...base, name: "admin_only", rule: "admin", toolset: "admin" });
  const all = [open, staff, admin] as const;

  it("keeps the tools whose rule the caller passes (no rule: everyone's)", () => {
    expect(resolveTools(all, (r) => r === "staff").map((t) => t.name)).toEqual(["open", "staff_only"]);
    expect(resolveTools(all, () => false).map((t) => t.name)).toEqual(["open"]);
  });

  it("narrows to toolsets", () => {
    expect(resolveTools(all, () => true, { toolsets: ["admin"] }).map((t) => t.name)).toEqual(["admin_only"]);
  });

  it("refuses two tools with one name", () => {
    expect(() => resolveTools([open, defineTool({ ...base, name: "open" })], () => true)).toThrow(/open/);
  });
});

describe("answers", () => {
  it("pages with an opaque cursor and refuses a forged one", () => {
    expect(parsePage({})).toEqual({ offset: 0, limit: 25 });
    expect(parsePage({ limit: 500 })).toEqual({ offset: 0, limit: 100 });
    expect(parsePage({ cursor: toNextCursor(0, 25), limit: 10 })).toEqual({ offset: 25, limit: 10 });
    expect(() => parsePage({ cursor: "nope" })).toThrow(ToolError);
    expect(() => parsePage({ cursor: btoa(JSON.stringify({ o: -1 })) })).toThrow(ToolError);
    expect(z.object(pageInput).safeParse({ limit: 101 }).success).toBe(false);
  });

  it("says when a list has more, and how to get it", () => {
    const rows = Array.from({ length: 3 }, (_, i) => ({ name: `n${i}` }));
    const text = toListAnswer({ title: "People", rows, columns: [["name", "Name"]], offset: 0, limit: 2, empty: "none" });
    expect(text).toContain("next_cursor");
    expect(text).toContain("| n1 |");
    expect(text).not.toContain("n2");
    expect(toListAnswer({ title: "People", rows: [], columns: [["name", "Name"]], offset: 0, limit: 2, empty: "No people." })).toBe(
      "## People\n\nNo people.",
    );
    expect(toListAnswer({ title: "P", rows: rows.slice(0, 1), columns: [["name", "Name"]], offset: 0, limit: 2, empty: "" })).toContain("that's all");
  });

  it("says what's empty on a later page too, not \"Showing 0–25\"", () => {
    expect(toListAnswer({ title: "People", rows: [], columns: [["name", "Name"]], offset: 25, limit: 25, empty: "No more people." })).toBe(
      "## People\n\nNo more people.",
    );
  });

  it("writes cells on one line, without table pipes", () => {
    expect(toMarkdownCell("a|b\nc")).toBe("a\\|b c");
    expect(toMarkdownCell(null)).toBe("—");
    expect(toMarkdownCell(["x", "y"])).toBe("x, y");
    expect(toRecordAnswer("Sam", { email: "s@example.test", phone: null })).toBe("## Sam\n\n- **email**: s@example.test");
  });
});
