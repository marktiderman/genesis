/**
 * The database functions the migrations create, in order: `create [or replace] function
 * <schema>.<name>(…)`, a later replace winning and a later `drop function` removing it. Each with
 * its parameters and its purpose: the `comment on function` for it, else the `--` comment lines
 * right above its `create`. A light reader of the SQL text, never the database.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { DEFAULT_MIGRATIONS } from "../../doctor/supabase.js";
import type { DoctorConfig } from "../../doctor/types.js";
import type { NodeOption } from "../types.js";

export interface SqlFunction {
  schema: string;
  /** Unqualified. */
  name: string;
  params: NodeOption[];
  returns?: string;
  purpose?: string;
  file: string;
  line: number;
  /** How many signatures share the name (overloads). */
  overloads: number;
}

const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;
const ident = String.raw`(?:"[^"]+"|[\w$]+)`;
const clean = (s: string) => s.replace(/"/g, "");

/** The text between `(` at `open` and its match, skipping strings. */
function parenthesised(sql: string, open: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return sql.slice(open + 1, i);
  }
  return "";
}

/** `p_id uuid, in p_note text default null` → params. */
function params(list: string): NodeOption[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  const out: NodeOption[] = [];
  parts.forEach((raw, i) => {
    let p = raw.replace(/\s+/g, " ").trim();
    if (!p) return;
    const mode = /^(in|out|inout|variadic)\s+/i.exec(p);
    if (mode?.[1]?.toLowerCase() === "out") return;
    if (mode) p = p.slice(mode[0].length);
    const def = /\s+(?:default\s+|=\s*)([\s\S]+)$/i.exec(p);
    if (def) p = p.slice(0, def.index);
    const words = p.split(" ");
    // A parameter may be unnamed (`uuid`): it is named by its position.
    const named = words.length > 1;
    out.push({ name: named ? clean(words[0]!) : `$${i + 1}`, kind: "param", type: (named ? words.slice(1) : words).join(" "), required: !def, ...(def ? { default: def[1]!.trim() } : {}) });
  });
  return out;
}

/** An overload's input types, as a create or a drop writes them. */
const signatureOf = (list: string) => params(list).map((p) => (p.type ?? "").toLowerCase()).join(",");

/** The `--` lines right above `at` (no blank line between), joined. */
function commentAbove(sql: string, at: number): string | undefined {
  const lines = sql.slice(0, at).split("\n");
  lines.pop(); // the create line's own start
  const out: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^\s*--\s?(.*)$/.exec(lines[i]!);
    if (!m) break;
    out.unshift(m[1]!.trim());
  }
  const text = out.join(" ").trim();
  return text ? (text.split(/(?<=\.)\s/)[0] ?? text) : undefined;
}

export function readSqlFunctions(root: string, config: DoctorConfig): Map<string, SqlFunction> {
  const dir = path.join(root, config.supabase?.migrations ?? DEFAULT_MIGRATIONS);
  const out = new Map<string, SqlFunction>(); // `schema.name` → the latest
  if (!existsSync(dir)) return out;
  const signatures = new Map<string, Set<string>>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const rel = path.relative(root, path.join(dir, f)).split(path.sep).join("/");
    const raw = readFileSync(path.join(dir, f), "utf8");
    // Comments blanked for matching (offsets kept); the raw text gives the comments themselves.
    const sql = raw.replace(/--[^\n]*/g, (c) => " ".repeat(c.length));
    const events: Array<{ at: number; kind: "create" | "drop" | "comment"; key: string; open?: number; text?: string; args?: string }> = [];
    const qualified = String.raw`(${ident}(?:\s*\.\s*${ident})?)`;
    for (const m of sql.matchAll(new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?function\s+${qualified}\s*\(`, "gi"))) events.push({ at: m.index ?? 0, kind: "create", key: m[1]!, open: (m.index ?? 0) + m[0].length - 1 });
    for (const m of sql.matchAll(new RegExp(String.raw`\bdrop\s+function\s+(?:if\s+exists\s+)?${qualified}(?:\s*\(([^)]*)\))?`, "gi"))) events.push({ at: m.index ?? 0, kind: "drop", key: m[1]!, ...(m[2] !== undefined ? { args: m[2] } : {}) });
    for (const m of sql.matchAll(new RegExp(String.raw`\bcomment\s+on\s+function\s+${qualified}\s*(?:\([^)]*\))?\s+is\s+'((?:[^']|'')*)'`, "gi"))) events.push({ at: m.index ?? 0, kind: "comment", key: m[1]!, text: m[2]!.replace(/''/g, "'") });
    for (const e of events.sort((a, b) => a.at - b.at)) {
      const name = clean(e.key).replace(/\s/g, "");
      const key = name.includes(".") ? name : `public.${name}`;
      const [schema, bare] = [key.slice(0, key.lastIndexOf(".")), key.slice(key.lastIndexOf(".") + 1)];
      if (e.kind === "drop") {
        // `drop function f(text)` drops that overload only; the function stays while another is left.
        const sigs = signatures.get(key);
        if (e.args !== undefined) sigs?.delete(signatureOf(e.args));
        const fn = out.get(key);
        if (e.args !== undefined && sigs?.size && fn) fn.overloads = sigs.size;
        else {
          out.delete(key);
          signatures.delete(key);
        }
      } else if (e.kind === "comment") {
        const fn = out.get(key);
        if (fn && e.text) fn.purpose = e.text.split(/(?<=\.)\s/)[0] ?? e.text;
      } else {
        const list = parenthesised(sql, e.open!);
        const after = sql.slice(e.open! + list.length + 2, e.open! + list.length + 200);
        const returns = /^\s*returns\s+(table\s*\([^)]*\)|(?:setof\s+)?[\w.]+(?:\[\])?)/i.exec(after)?.[1]?.replace(/\s+/g, " ");
        const sigs = signatures.get(key) ?? new Set<string>();
        sigs.add(signatureOf(list));
        signatures.set(key, sigs);
        const purpose = commentAbove(raw, e.at) ?? out.get(key)?.purpose;
        out.set(key, { schema, name: bare, params: params(list), ...(returns ? { returns } : {}), ...(purpose ? { purpose } : {}), file: rel, line: lineOf(sql, e.at), overloads: sigs.size });
      }
    }
  }
  return out;
}
