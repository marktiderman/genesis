/**
 * What every `genesis.config.json` setting means, read from the doc comments on the types that
 * describe the file (`GenesisConfigFile`, `DoctorConfig`, `FigmaConfig`, and the blocks under
 * them). The build writes it to `dist/genesis-config-docs.json`; the wizard's Config view reads it.
 * There is no second copy of a description: change the type's comment, and the view changes.
 *
 * Build-time only (it loads `typescript`); the CLI at run time reads the JSON (config-view.ts).
 */
import * as path from "node:path";

/** One setting: its path in the file, its type as written, and its doc comment. */
export interface ConfigDoc {
  /** `doctor.packs`, `preview.port`. */
  path: string;
  /** The type as the source writes it: `string[]`, `boolean | string[]`, `"on-demand" | "every-pr" | "off"`. */
  type: string;
  optional: boolean;
  description: string;
  /** The default, when the comment states one (`Default \`src/client\``). */
  default?: string;
}

/** The roots: a top-level key, the interface that describes it (or none: the parent's comment is all), and where. */
const ROOTS: ReadonlyArray<{ key: string; file: string; type?: string; description?: string }> = [
  { key: "doctor", file: "src/doctor/types.ts", type: "DoctorConfig", description: "What genesis doctor checks and how strictly: packs, rule levels, exceptions, the app's own rules. Read by genesis doctor, the Vite overlay and CI." },
  { key: "figma", file: "src/figma/routes.ts", type: "FigmaConfig", description: "The app's Figma file and the pages that hold its route frames (genesis figma:routes)." },
  { key: "localPackages", file: "src/blocks/local.ts", description: "The app's own workspace packages Genesis treats like its own: app-relative folders, or folders ending in /*." },
];
const SKIP_TOP = new Set(["raw", "repoProblem", "legacySettingsKeys"]);

/** A doc comment as one line, its `{@link X}` references as plain names and "see {@link …}" pointers dropped. */
export function cleanDoc(text: string): string {
  return text
    .replace(/[:;,]?\s*see \{@link [^}]+\}\.?/g, ".")
    .replace(/\{@link ([^}|\s]+)[^}]*\}/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/\.\.+$/, ".")
    .replace(/\s+\./g, ".")
    .trim();
}

/** The default a comment states: "Default `x`", "Default: y", "(default `z`)". */
export function defaultOf(text: string): string | undefined {
  const m = /(?:\bDefault:?|\(default:?)\s+(`[^`]+`(?:\s*\([^)]*\))?|true|false|none|[^.;)]+)/.exec(text);
  return m ? m[1]!.replace(/`/g, "").trim() : undefined;
}

/** Read the docs from the CLI's own source (`srcRoot` is packages/genesis-cli). */
export async function buildConfigDocs(srcRoot: string): Promise<ConfigDoc[]> {
  const ts = (await import("typescript")).default;
  const files = ["src/doctor/config.ts", "src/doctor/types.ts", "src/figma/routes.ts", "src/blocks/local.ts"].map((f) => path.join(srcRoot, f));
  const program = ts.createProgram(files, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, skipLibCheck: true, noEmit: true });
  const checker = program.getTypeChecker();
  const out: ConfigDoc[] = [];

  const iface = (file: string, name: string): import("typescript").InterfaceDeclaration | undefined => {
    const sf = program.getSourceFile(path.join(srcRoot, file));
    let found: import("typescript").InterfaceDeclaration | undefined;
    sf?.forEachChild((n) => {
      if (ts.isInterfaceDeclaration(n) && n.name.text === name) found = n;
    });
    return found;
  };
  const docOf = (node: import("typescript").Node): string => {
    const symbol = (node as { name?: import("typescript").Node }).name ? checker.getSymbolAtLocation((node as unknown as { name: import("typescript").Node }).name) : undefined;
    return symbol ? cleanDoc(ts.displayPartsToString(symbol.getDocumentationComment(checker))) : "";
  };
  /** The interface a property's declared type names, when it is one in these files (unions with `undefined` or `true` too). */
  const nested = (member: import("typescript").PropertySignature): import("typescript").InterfaceDeclaration | undefined => {
    if (!member.type) return undefined;
    const refs: import("typescript").TypeReferenceNode[] = [];
    const visit = (t: import("typescript").TypeNode) => {
      if (ts.isTypeReferenceNode(t)) refs.push(t);
      else if (ts.isUnionTypeNode(t)) t.types.forEach(visit);
    };
    visit(member.type);
    for (const ref of refs) {
      const sym = checker.getSymbolAtLocation(ref.typeName);
      const target = sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
      const decl = target?.declarations?.find(ts.isInterfaceDeclaration);
      if (decl && files.includes(decl.getSourceFile().fileName)) return decl;
    }
    return undefined;
  };
  const walk = (decl: import("typescript").InterfaceDeclaration, prefix: string, depth: number) => {
    for (const member of decl.members) {
      if (!ts.isPropertySignature(member) || !member.name || !(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) continue;
      const name = member.name.text;
      if (!prefix && SKIP_TOP.has(name)) continue;
      const key = prefix ? `${prefix}.${name}` : name;
      const description = docOf(member);
      const fallback = description ? description : nested(member) ? docOf(nested(member)!) : "";
      const def = defaultOf(fallback);
      out.push({ path: key, type: member.type ? member.type.getText().replace(/\s+/g, " ") : "unknown", optional: !!member.questionToken, description: fallback, ...(def ? { default: def } : {}) });
      const inner = depth < 2 ? nested(member) : undefined;
      if (inner) walk(inner, key, depth + 1);
    }
  };

  const top = iface("src/doctor/config.ts", "GenesisConfigFile");
  if (!top) throw new Error("config-docs: GenesisConfigFile not found in src/doctor/config.ts");
  walk(top, "", 0);
  for (const root of ROOTS) {
    out.push({ path: root.key, type: root.type ?? (root.key === "localPackages" ? "string[]" : "object"), optional: true, description: root.description ?? "" });
    if (!root.type) continue;
    const decl = iface(root.file, root.type);
    if (!decl) throw new Error(`config-docs: ${root.type} not found in ${root.file}`);
    walk(decl, root.key, 1);
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
