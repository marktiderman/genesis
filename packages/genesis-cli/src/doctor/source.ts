/**
 * Source helpers shared by the rules that follow a file into what it renders:
 * local imports (one hop), and where a JSX element opens and what it sits in.
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import type { SourceFile } from "./types.js";

export const SCRIPT_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"]);
export const JSX_EXTS = new Set([".tsx", ".jsx"]);
const RESOLVE_EXTS = [".tsx", ".ts", ".jsx", ".js"];

/** A relative or `@/` / `~/` specifier resolved to the absolute path of a script file that exists, or null. */
export function resolveLocal(root: string, fromFile: string, spec: string): string | null {
  const bases = spec.startsWith(".") ? [path.resolve(path.dirname(fromFile), spec)] : [path.join(root, spec.slice(2)), path.join(root, "src", spec.slice(2))];
  for (const base of bases) {
    const hit = [base, ...RESOLVE_EXTS.map((e) => base + e), ...RESOLVE_EXTS.map((e) => path.join(base, `index${e}`))].find(
      (p) => SCRIPT_EXTS.has(path.extname(p)) && existsSync(p),
    );
    if (hit) return hit;
  }
  return null;
}

/** Files a source imports by relative path or the `@/` / `~/` root aliases, resolved to absolute paths that exist. */
export function localImports(root: string, file: Pick<SourceFile, "absolutePath" | "code">): string[] {
  const out: string[] = [];
  for (const m of file.code.matchAll(/\bfrom\s*["']((?:\.{1,2}|[@~])\/[^"']+)["']/g)) {
    const hit = resolveLocal(root, file.absolutePath, m[1]);
    if (hit) out.push(hit);
  }
  return out;
}

/**
 * The names a file imports from its local modules: local name → the resolved file and the name it
 * has there (`default` for a default import). `import { A as B } from "./x"` maps B to x's A.
 */
export function localImportedNames(root: string, file: Pick<SourceFile, "absolutePath" | "code">): Map<string, { file: string; name: string }> {
  const out = new Map<string, { file: string; name: string }>();
  const re = /\bimport\s+(?:type\s+)?([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?\s*from\s*["']((?:\.{1,2}|[@~])\/[^"']+)["']/g;
  for (const m of file.code.matchAll(re)) {
    const target = resolveLocal(root, file.absolutePath, m[3]!);
    if (!target) continue;
    if (m[1]) out.set(m[1], { file: target, name: "default" });
    for (const part of (m[2] ?? "").split(",")) {
      const [imported, local] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/);
      if (imported) out.set(local ?? imported, { file: target, name: imported });
    }
  }
  return out;
}

export function readSource(abs: string): Pick<SourceFile, "absolutePath" | "code"> | null {
  try {
    return { absolutePath: abs, code: readFileSync(abs, "utf8") };
  } catch {
    return null;
  }
}

/**
 * Whether `test` holds for the file itself or for one file it imports locally.
 * `files` are the scanned files, reused before reading from disk.
 */
export function viaOneImport(
  root: string,
  files: readonly SourceFile[],
  file: Pick<SourceFile, "absolutePath" | "code">,
  test: (code: string) => boolean,
): boolean {
  if (test(file.code)) return true;
  const byPath = new Map(files.map((f) => [f.absolutePath, f]));
  return localImports(root, file).some((abs) => {
    const target = byPath.get(abs) ?? readSource(abs);
    return target !== null && test(target.code);
  });
}

/**
 * The code with the contents of string and template literals blanked (same length, newlines kept),
 * so a tag written in a string (`"<BuilderLayout>"`) isn't read as one. A quote starts a literal only
 * after an operator, bracket or keyword-like position, so an apostrophe in JSX text (`Don't`) doesn't.
 * A light scan, not a parser, for code whose comments are already blanked.
 */
let lastBlanked: { source: string; blanked: string } | null = null;

export function blankStrings(code: string): string {
  if (lastBlanked?.source === code) return lastBlanked.blanked;
  const out = code.split("");
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]!;
    if (ch !== '"' && ch !== "'" && ch !== "`") continue;
    let j = i - 1;
    while (j >= 0 && /[ \t]/.test(code[j]!)) j--;
    const before = j >= 0 ? code[j]! : "\n";
    const word = /[\w$]/.test(before) ? /(?:^|[^\w$])(return|case|typeof|in|of|yield|await)$/.test(code.slice(Math.max(0, j - 8), j + 1)) : false;
    if (/[\w$)\]]/.test(before) && !word) continue;
    const k = ch === "`" ? templateEnd(code, i) : quoteEnd(code, i);
    for (let x = i + 1; x < k && x < code.length; x++) if (code[x] !== "\n") out[x] = " ";
    i = k;
  }
  lastBlanked = { source: code, blanked: out.join("") };
  return lastBlanked.blanked;
}

/** The index of the quote that closes the `'` or `"` string opening at `start` (its line's end when none does). */
function quoteEnd(code: string, start: number): number {
  const ch = code[start];
  let k = start + 1;
  for (; k < code.length; k++) {
    const c = code[k]!;
    if (c === "\\") {
      k++;
      continue;
    }
    if (c === ch || c === "\n") break;
  }
  return k;
}

/**
 * The index of the backtick that closes the template literal opening at `start`, past its `${…}`
 * substitutions, which may hold strings, regex literals, comments and templates of their own.
 * The code's length when nothing closes it.
 */
function templateEnd(code: string, start: number): number {
  for (let k = start + 1; k < code.length; k++) {
    const c = code[k]!;
    if (c === "\\") {
      k++;
      continue;
    }
    if (c === "`") return k;
    if (c === "$" && code[k + 1] === "{") {
      // The substitution's code, to its own closing brace. Comments and regex literals are skipped,
      // so a quote in one (`/'/g`) doesn't read as a string's start.
      let depth = 0;
      let prev = "{";
      for (k += 2; k < code.length; k++) {
        const e = code[k]!;
        if (/\s/.test(e)) continue;
        if (e === "/" && code[k + 1] === "/") {
          while (k < code.length && code[k] !== "\n") k++;
          continue;
        }
        if (e === "/" && code[k + 1] === "*") {
          const close = code.indexOf("*/", k + 2);
          k = close === -1 ? code.length : close + 1;
          continue;
        }
        if (e === "/" && regexMayStart(code, k, prev)) {
          k = regexEnd(code, k);
          prev = "/";
          continue;
        }
        prev = e;
        if (e === "`") k = templateEnd(code, k);
        else if (e === '"' || e === "'") k = quoteEnd(code, k);
        else if (e === "{") depth++;
        else if (e === "}") {
          if (depth === 0) break;
          depth--;
        }
      }
    }
  }
  return code.length;
}

/** Whether a `/` at `at`, after the code character `prev`, starts a regex literal rather than dividing. */
function regexMayStart(code: string, at: number, prev: string): boolean {
  if ("(,=:[!&|?{};+-*%<>~^".includes(prev)) return true;
  return /(?:^|[^\w$])(?:return|typeof|case|in|of|yield|await|void|delete)\s*$/.test(code.slice(Math.max(0, at - 12), at));
}

/** The index of the `/` that closes the regex literal opening at `start`, past escapes and `[...]` classes (its line's end when none does). */
function regexEnd(code: string, start: number): number {
  let inClass = false;
  for (let k = start + 1; k < code.length; k++) {
    const c = code[k]!;
    if (c === "\\") {
      k++;
      continue;
    }
    if (c === "\n") return k;
    if (inClass) {
      if (c === "]") inClass = false;
    } else if (c === "[") inClass = true;
    else if (c === "/") return k;
  }
  return code.length;
}

/** Index just past the `>` that ends the JSX tag opening at `start` (the `<`), and whether it self-closes. */
export function tagEnd(code: string, start: number): { end: number; selfClosing: boolean } {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start + 1; i < code.length; i++) {
    const ch = code[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0) {
      let j = i - 1;
      while (j > start && /\s/.test(code[j])) j--;
      return { end: i + 1, selfClosing: code[j] === "/" };
    }
  }
  return { end: code.length, selfClosing: false };
}

/**
 * The elements (by name) still open at `index`, counting only names `track`
 * accepts. Self-closing tags and closed ones don't count. A light scan, not a
 * parser: good enough to tell a page-level element from one inside a card.
 */
export function openElementsAt(source: string, index: number, track: (name: string) => boolean): string[] {
  // Tags written in strings and template literals aren't elements.
  const code = blankStrings(source);
  const open: string[] = [];
  const re = /<(\/?)([A-Z][\w.]*)(?=[\s>/])/g;
  for (let m = re.exec(code); m && m.index < index; m = re.exec(code)) {
    const name = m[2];
    if (!track(name)) continue;
    // A generic (useState<Card>, Array<Dialog>) follows an identifier; JSX doesn't.
    if (!m[1] && /[\w$.]$/.test(code.slice(Math.max(0, m.index - 1), m.index))) continue;
    if (m[1]) {
      const at = open.lastIndexOf(name);
      if (at !== -1) open.splice(at, 1);
      continue;
    }
    const { end, selfClosing } = tagEnd(code, m.index);
    if (end > index) break; // index is inside this tag's attributes
    if (!selfClosing) open.push(name);
  }
  return open;
}

/** JSX element names a file renders (`<Name …>` / `<Name>` / `<Name/>`), generics excluded. */
export function renderedElements(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/(?<![\w$.])<([A-Z][\w.]*)(?=[\s>/])/g)) out.push(m[1]);
  return out;
}

/** Whether code renders JSX: a component element, a host element (`<main>`, `<div …>`) or a fragment. */
export function rendersJsx(code: string): boolean {
  return renderedElements(code).length > 0 || /(?<![\w$.])<(?:[a-z][\w-]*(?=[\s>/])|>)/.test(code);
}

/** Names a file imports from packages matching `pkg` (named imports, aliases resolved to the local name). */
export function namedImportsFrom(code: string, pkg: RegExp): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    if (!pkg.test(m[2])) continue;
    for (const part of m[1].split(",")) {
      const p = part.trim();
      if (!p || p.startsWith("type ")) continue;
      const local = p.split(/\s+as\s+/).pop()?.trim();
      if (local) out.push(local);
    }
  }
  return out;
}
