/**
 * Recommendations (ADR 0030, point 8): where an app would gain from declaring an action. They are
 * opportunities, not problems: always at `info`, so they never fail a run, `--strict` included,
 * and `doctor.rules` can only switch one off (any other level is ignored, index.ts applyConfig).
 * They read the inventory's scan (inventory/scan.ts).
 *
 * - `actions/combine`: two or more resources whose writes (create, edit, a status change, a bin)
 *   are written by hand, each with two or more verbs, and no `resourceActions(view)`: the defaults
 *   give every one of them create, update and delete in one line each.
 * - `actions/decouple`: a screen (any module that isn't an action's) writes a table itself
 *   (`.from(t).insert/update/upsert/delete`) or calls a database function (`.rpc(fn)`): declare
 *   an action (`defineAction` in `src/client/<type>/actions.ts`) and run it from every surface.
 * - `actions/package-verbs`: the app calls a Genesis package client's write method that the
 *   package also ships as an action (a chat client's `send`, say): run the package's action, which
 *   brings the confirm, the outcome and the events with it. A package declares its verbs in its
 *   package.json: `genesis.actions: { import, clients: [factory or hook names], verbs: { method: actionId } }`
 *   (or a list of those).
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { handWrites, scanApp } from "../inventory/scan.js";
import { lineAt } from "./scan.js";
import { blankStrings } from "./source.js";
import type { DoctorContext } from "./types.js";
import { escapeRegExp } from "../regexp.js";

/** The recommendation rules: always info, never failing. */
export const RECOMMENDATION_RULE_IDS = ["actions/combine", "actions/decouple", "actions/package-verbs"] as const;

const DOCS = "docs/adr/0030-actions.md";

/** What a Genesis package declares about the verbs it ships as actions. */
export interface PackageActionsDeclaration {
  /** Where the actions are imported from (`@marktiderman/genesis-chat/actions`). */
  import: string;
  /** The client factories or hooks whose methods the actions replace (`createChatClient`, `useChatClient`). */
  clients: string[];
  /** Client method → the action id that does it (`send` → `chat.send`). */
  verbs: Record<string, string>;
}

/** A package's `genesis.actions`, validated; malformed entries are left out. */
export function packageActions(pkgJson: unknown): PackageActionsDeclaration[] {
  const raw = (pkgJson as { genesis?: { actions?: unknown } } | null)?.genesis?.actions;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: PackageActionsDeclaration[] = [];
  for (const item of list) {
    const d = item as Partial<PackageActionsDeclaration>;
    if (typeof d?.import !== "string" || !Array.isArray(d.clients) || !d.verbs || typeof d.verbs !== "object") continue;
    const clients = d.clients.filter((c): c is string => typeof c === "string" && /^[A-Za-z_$][\w$]*$/.test(c));
    const verbs = Object.fromEntries(Object.entries(d.verbs).filter(([k, v]) => /^[A-Za-z_$][\w$]*$/.test(k) && typeof v === "string"));
    if (clients.length && Object.keys(verbs).length) out.push({ import: d.import, clients, verbs: verbs as Record<string, string> });
  }
  return out;
}

export function checkRecommendations(ctx: DoctorContext): void {
  const scan = scanApp(ctx.root, ctx.files, ctx.config);

  // ── actions/decouple ─────────────────────────────────────────────
  for (const w of scan.writesAround) {
    const what = w.kind === "rpc" ? `calls the database function ${w.target} itself` : `writes the ${w.target} table itself (${w.verb})`;
    ctx.report({
      rule: "actions/decouple",
      level: "info",
      file: w.file,
      line: w.line,
      // As the code reads (`.from(notes)`, `.rpc(save_task)`): data/declared-access names the same write `notes.insert` and actions/combine the resource, and a different subject keeps the findings apart.
      subject: w.kind === "rpc" ? `.rpc(${w.target})` : `.from(${w.target})`,
      message:
        `${what}. Declare it once as an action (defineAction, in the client layer's actions.ts) and run it with useAction: ` +
        `every surface then gets the same confirm, guard, refresh and outcome (${DOCS})`,
    });
  }

  // ── actions/combine ──────────────────────────────────────────────
  const covered = new Set(scan.defaults.map((d) => d.view));
  const coveredResources = new Set(scan.views.filter((v) => v.name && covered.has(v.name) && v.resource).map((v) => v.resource!));
  const repeated = [...handWrites(scan)].filter(([resource, writes]) => !coveredResources.has(resource) && new Set(writes.map((w) => w.verb).filter((v) => v !== "call")).size >= 2);
  if (repeated.length >= 2) {
    const names = repeated.map(([r]) => r).sort();
    for (const [resource, writes] of repeated) {
      const first = [...writes].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)[0]!;
      const verbs = [...new Set(writes.map((w) => w.verb))].sort().join(", ");
      ctx.report({
        rule: "actions/combine",
        level: "info",
        file: first.file,
        line: first.line,
        subject: resource,
        message:
          `the writes of ${resource} (${verbs}) are written by hand, as are those of ${names.filter((n) => n !== resource).join(", ")}. ` +
          `resourceActions(view) gives each resource its create, update and delete from its view, in one line, configured by verb (${DOCS})`,
      });
    }
  }

  // ── actions/package-verbs ────────────────────────────────────────
  const declarations: Array<PackageActionsDeclaration & { package: string }> = [];
  for (const p of ctx.packages) {
    if (p.local) continue;
    try {
      for (const d of packageActions(JSON.parse(readFileSync(path.join(p.dir, "package.json"), "utf8")))) declarations.push({ ...d, package: p.name });
    } catch {
      // An unreadable package.json is the packages' own problem; nothing to recommend from it.
    }
  }
  if (!declarations.length) return;
  for (const file of ctx.files) {
    for (const d of declarations) {
      const pkg = escapeRegExp(d.package);
      const locals = new Map<string, string>();
      for (const m of file.code.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']${pkg}(?:/[^"']*)?["']`, "g"))) {
        for (const part of m[1]!.split(",")) {
          const [imported, local] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).map((x) => x.trim());
          if (imported && d.clients.includes(imported)) locals.set(local ?? imported, imported);
        }
      }
      if (!locals.size) continue;
      const blank = blankStrings(file.code);
      const receivers = new Set<string>();
      for (const local of locals.keys()) {
        for (const m of blank.matchAll(new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*(?::[^=;]+)?=\\s*(?:await\\s+)?${escapeRegExp(local)}\\s*\\(`, "g"))) receivers.add(m[1]!);
      }
      const verbs = Object.keys(d.verbs).map(escapeRegExp).join("|");
      const callees = [...[...receivers].map(escapeRegExp), ...[...locals.keys()].map((l) => `${escapeRegExp(l)}\\s*\\([^()]*\\)`)];
      if (!callees.length) continue;
      const re = new RegExp(`(?<![\\w$.])(?:${callees.join("|")})\\s*\\??\\.\\s*(${verbs})\\s*\\(`, "g");
      for (const m of blank.matchAll(re)) {
        const verb = m[1]!;
        ctx.report({
          rule: "actions/package-verbs",
          level: "info",
          file: file.path,
          line: lineAt(file.code, m.index ?? 0),
          subject: d.verbs[verb]!,
          message:
            `calls ${d.package}'s client ${verb}() itself; the package ships it as the action ${d.verbs[verb]} (${d.import}). ` +
            `Run that action (useAction) instead, so its confirm, outcome and events come with it (${DOCS})`,
        });
      }
    }
  }
}
