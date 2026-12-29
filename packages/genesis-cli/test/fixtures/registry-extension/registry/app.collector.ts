// The app's own node types, through its own collector: listed in genesis.config.json
// `registry.plugins`. An app imports defineCollector from "@marktiderman/genesis-cli/registry";
// this fixture lives inside genesis-cli, so it imports the source.
import { defineCollector } from "../../../../src/registry/extension";
import { kinds, menus, zones } from "../src/navigation";

const zone = defineCollector({
  name: "zones",
  types: { "app/zone": { title: "Zone" } },
  collect(_ctx, out) {
    for (const z of zones) {
      out.node({ type: "app/zone", name: z.id, title: z.label, purpose: z.purpose, options: [{ name: "order", kind: "option", type: "number", default: z.order }] });
    }
  },
});

const menu = defineCollector({
  name: "menus",
  types: { "app/menu": { title: "Menu" } },
  collect(_ctx, out) {
    for (const m of menus) {
      const id = out.node({ type: "app/menu", name: m.id, title: m.label, data: { staffOnly: m.staffOnly } });
      out.edge(id, "partOf", `app/zone:${m.zone}`, "exact", { file: "src/navigation.ts", line: 11 });
      out.edge(id, "opens", `view:${m.view}`, "exact", { file: "src/navigation.ts", line: 11 });
    }
  },
});

const kind = defineCollector({
  name: "kinds",
  types: { "app/kind": { title: "Kind" } },
  collect(_ctx, out) {
    for (const k of kinds) {
      const id = out.node({ type: "app/kind", name: k.id, title: k.label, at: { file: "src/navigation.ts", line: 16 } });
      out.edge(id, "partOf", `table:${k.table}`, "exact", { file: "src/navigation.ts", line: 16 });
    }
  },
});

export default [zone, menu, kind];
