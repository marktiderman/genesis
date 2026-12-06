/**
 * Settings: every key the installed Genesis packages declare (`defineSettings`, package.json
 * `genesis.settings`), each with its value's type, default, scope and allowed values.
 */
import { installedSettings } from "../../doctor/settings.js";
import type { Collector } from "../collector.js";
import type { NodeOption } from "../types.js";

export const settingsCollector: Collector = {
  name: "settings",
  layer: "genesis",
  collect(ctx, out) {
    const { declarations, problems } = installedSettings(ctx.root);
    for (const p of problems) out.note({ code: "unreadable", message: `${p.pkg}: ${p.message}` });
    if (!declarations.length) return;
    out.type("setting", { title: "Setting", layer: "genesis" });
    // The package that declares each namespace, for the node's layer.
    const owner = new Map<string, string>();
    for (const pkg of ctx.packages) {
      for (const d of declarations) if (!owner.has(d.namespace) && d.namespace === pkg.namespace) owner.set(d.namespace, pkg.name);
    }
    for (const decl of declarations) {
      for (const def of Object.values(decl.keys)) {
        const plain = !def.byPreset;
        const option: NodeOption = {
          name: def.key,
          kind: "setting",
          type: def.type,
          ...(plain ? { default: def.defaults.standard } : {}),
          ...(def.options?.length ? { values: [...def.options] } : {}),
          ...(def.summary ? { description: def.summary } : {}),
        };
        const pkg = owner.get(decl.namespace);
        const id = out.node({
          id: `setting:${def.key}`,
          type: "setting",
          name: def.key,
          ...(def.summary ? { purpose: def.summary } : {}),
          options: [option],
          ...(pkg ? { at: { package: pkg }, layer: `package:${pkg}` as const } : {}),
          data: {
            namespace: def.namespace,
            scope: def.scope,
            applies: def.applies,
            ...(def.byPreset ? { defaults: def.defaults } : {}),
            ...(def.requires.length ? { requires: def.requires } : {}),
            ...(def.min !== undefined ? { min: def.min } : {}),
            ...(def.max !== undefined ? { max: def.max } : {}),
            ...(def.pattern ? { pattern: def.pattern } : {}),
            ...(def.secret ? { secret: def.secret.name } : {}),
            ...(def.feature ? { feature: def.feature } : {}),
            ...(def.flag ? { flag: def.flag } : {}),
            ...(def.planned ? { planned: true } : {}),
          },
        });
        // A package's setting names a feature of Genesis's own registry: an edge only when the app has it.
        if (def.feature && ctx.nodes.has(`feature:${def.feature}`)) out.edge(id, "gatedBy", `feature:${def.feature}`, "exact", { package: pkg ?? decl.namespace });
        if (def.flag && ctx.nodes.has(`flag:${def.flag}`)) out.edge(id, "gatedBy", `flag:${def.flag}`, "exact", { package: pkg ?? decl.namespace });
      }
    }
  },
};
