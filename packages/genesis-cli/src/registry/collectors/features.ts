/**
 * Features and flags, from the app's `features.ts` (`defineFeatures`, `defineFlags`), loaded the
 * way `genesis features build` loads it. An app without one has none.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { loadRegistry } from "../../features.js";
import type { Collector } from "../collector.js";
import type { NodeId } from "../types.js";

/** The 1-based line of a key in a declared object (`"id": {` or `id: {`), else 1. */
function lineOf(text: string, key: string): number {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(^|\\n)[ \\t]*["']?${esc}["']?\\s*:\\s*\\{`).exec(text);
  return m ? text.slice(0, m.index + m[1]!.length).split("\n").length : 1;
}

export const featuresCollector: Collector = {
  name: "features",
  layer: "app",
  async collect(ctx, out) {
    let project: Awaited<ReturnType<typeof loadRegistry>>;
    try {
      project = await loadRegistry({ dir: ctx.root });
    } catch (err) {
      // No registry is no features; one that doesn't load is a note.
      if (/No feature registry found/.test((err as Error).message)) return;
      out.note({ code: "unreadable", message: `the feature registry couldn't be loaded: ${(err as Error).message}` });
      return;
    }
    const source = project.source ?? "features.ts";
    let text = "";
    try {
      text = readFileSync(path.join(ctx.root, source), "utf8");
    } catch {
      /* lines fall back to 1 */
    }
    out.type("feature", { title: "Feature", layer: "app" });
    const ids = new Set<NodeId>();
    for (const [id, f] of Object.entries(project.features)) {
      const at = { file: source, line: lineOf(text, id) };
      const node = out.node({
        id: `feature:${id}`,
        type: "feature",
        name: id,
        title: f.name,
        purpose: f.summary,
        at,
        data: {
          status: f.status,
          ...(f.kind ? { kind: f.kind } : {}),
          ...(f.horizon ? { horizon: f.horizon } : {}),
          ...(f.access ? { access: f.access } : {}),
          ...(f.requires?.length ? { requires: f.requires } : {}),
          ...(f.links ? { links: f.links } : {}),
          ...(f.keywords?.length ? { keywords: f.keywords } : {}),
        },
      });
      ids.add(node);
    }
    for (const [id, f] of Object.entries(project.features)) {
      for (const r of f.requires ?? []) out.edge(`feature:${id}`, "uses", `feature:${r}`, "exact", { file: source, line: lineOf(text, id) });
    }
    if (!project.flags) return;
    out.type("flag", { title: "Flag", layer: "app" });
    for (const [name, flag] of Object.entries(project.flags)) {
      const at = { file: source, line: lineOf(text, name) };
      const id = out.node({
        id: `flag:${name}`,
        type: "flag",
        name,
        ...(flag.description ? { purpose: flag.description } : {}),
        at,
        data: { kind: flag.kind, default: flag.default, scopes: flag.scopes, ...(flag.expires ? { expires: flag.expires } : {}) },
      });
      out.edge(id, "partOf", `feature:${flag.feature}`, "exact", at);
    }
  },
};
