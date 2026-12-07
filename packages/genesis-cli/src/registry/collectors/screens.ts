/**
 * The app's screens and the edges between them (the analysis is app-source.ts, read once):
 *
 * - `routes`: one node per route, with its URL path;
 * - `declarations`: record views and widgets, each view's record view and actions (a view's named
 *   actions the inventory couldn't place are nodes here), and the view's table when the inventory
 *   couldn't trace its contract;
 * - `navigation`: nav items, the route each opens and the feature that gates it;
 * - `usage`: the app's own components, and what each route and component imports: views, record
 *   views, widgets, actions, the app's components and the installed Genesis packages' components;
 * - `attribution`: each node's feature (§2.1 of the design): a gate or a nav item that names it
 *   (exact), a file under the feature's `links.code` (heuristic; migrations and generated files
 *   left out), or being reached only from one feature's nodes (heuristic).
 */
import type { Collector, CollectOutput } from "../collector.js";
import type { NodeId } from "../types.js";
import { appScreens, attributable, repoPrefix, type ScreenEdge, type ScreenNode } from "./app-source.js";

const emitNode = (out: CollectOutput, n: ScreenNode) => out.node({ ...n });
const emitEdge = (out: CollectOutput, e: ScreenEdge) => out.edge(e.from, e.type, e.to, e.confidence, e.via);

export const routesCollector: Collector = {
  name: "routes",
  layer: "app",
  collect(ctx, out) {
    const { routes } = appScreens(ctx);
    if (!routes.length) return;
    out.type("route", { title: "Route", layer: "app" });
    for (const r of routes) emitNode(out, r);
  },
};

export const declarationsCollector: Collector = {
  name: "declarations",
  layer: "app",
  collect(ctx, out) {
    const { nodes, edges, unresolved } = appScreens(ctx).declarations;
    if (nodes.some((n) => n.type === "record-view")) out.type("record-view", { title: "Record view", layer: "app" });
    if (nodes.some((n) => n.type === "widget")) out.type("widget", { title: "Widget", layer: "app" });
    if (nodes.some((n) => n.type === "action")) out.type("action", { title: "Action", layer: "app" });
    for (const n of nodes) emitNode(out, n);
    for (const e of edges) emitEdge(out, e);
    for (const message of unresolved) out.note({ code: "unresolved-ref", message });
  },
};

export const navigationCollector: Collector = {
  name: "navigation",
  layer: "app",
  collect(ctx, out) {
    const { nodes, edges, unresolved } = appScreens(ctx).navigation;
    if (nodes.length) out.type("nav-item", { title: "Nav item", layer: "app" });
    for (const n of nodes) emitNode(out, n);
    for (const e of edges) emitEdge(out, e);
    for (const u of unresolved) out.note({ code: "unresolved-ref", message: u.message, at: u.at });
  },
};

export const usageCollector: Collector = {
  name: "usage",
  layer: "app",
  collect(ctx, out) {
    const { components, edges } = appScreens(ctx).usage;
    out.type("component", { title: "Component", layer: "genesis" });
    for (const c of components) emitNode(out, c);
    for (const e of edges) emitEdge(out, e);
  },
};

/** Node types a feature can own by reach: the app's screens and what they declare. */
const REACHABLE = new Set(["route", "view", "record-view", "widget", "component", "action", "nav-item"]);

export const attributionCollector: Collector = {
  name: "attribution",
  layer: "app",
  collect(ctx, out) {
    const screens = appScreens(ctx);
    const partOf = new Map<NodeId, Set<NodeId>>();
    // Only a feature the app has: an edge to one it doesn't is a note, and owns nothing.
    const add = (e: ScreenEdge) => {
      if (e.type !== "partOf" || !ctx.nodes.has(e.to)) return;
      const set = partOf.get(e.from) ?? new Set<NodeId>();
      set.add(e.to);
      partOf.set(e.from, set);
    };

    // 1. A gate that names the feature: exact.
    for (const e of screens.gates) {
      emitEdge(out, e);
      add(e);
    }
    for (const e of screens.navigation.edges) add(e);

    // 2. A file under the feature's links.code: heuristic.
    const prefix = repoPrefix(ctx.root);
    const known = new Map<NodeId, { file: string; type: string; layer: string }>();
    for (const n of ctx.nodes.values()) {
      const file = attributable(n);
      if (file && n.type !== "feature" && n.type !== "flag") known.set(n.id, { file, type: n.type, layer: n.layer });
    }
    const links: ScreenEdge[] = [];
    for (const f of [...ctx.nodes.values()].filter((n) => n.type === "feature").sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const code = (f.data.links as { code?: unknown } | undefined)?.code;
      if (!Array.isArray(code) || !f.at || !("file" in f.at)) continue;
      const via = { file: f.at.file, line: f.at.line };
      for (const raw of code) {
        if (typeof raw !== "string") continue;
        const p = (prefix && raw.startsWith(prefix) ? raw.slice(prefix.length) : raw).replace(/^\.\//, "").replace(/\/+$/, "");
        if (!p) continue;
        for (const [id, k] of known) {
          // The strongest way wins: a node a gate or nav entry already names keeps that feature only.
          if (k.layer !== "app" || partOf.has(id)) continue;
          if (k.file === p || k.file.startsWith(`${p}/`)) links.push({ from: id, type: "partOf", to: f.id, confidence: "heuristic", via });
        }
      }
    }
    links.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
    for (const e of links) {
      emitEdge(out, e);
      add(e);
    }

    // 3. Reached only from one feature's nodes: heuristic. Repeated until nothing changes.
    const typeOf = new Map<NodeId, string>([...ctx.nodes.values()].map((n) => [n.id, n.type]));
    const layerOf = new Map<NodeId, string>([...ctx.nodes.values()].map((n) => [n.id, n.layer]));
    const reach = [...screens.declarations.edges, ...screens.navigation.edges, ...screens.usage.edges].filter((e) => e.type === "uses" || e.type === "opens");
    const into = new Map<NodeId, ScreenEdge[]>();
    for (const e of reach) into.set(e.to, [...(into.get(e.to) ?? []), e]);
    const targets = [...into.keys()].sort();
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      for (const id of targets) {
        if (partOf.has(id) || !REACHABLE.has(typeOf.get(id) ?? "") || layerOf.get(id) !== "app") continue;
        const incoming = into.get(id)!;
        const features = new Set<NodeId>();
        let from: ScreenEdge | undefined;
        for (const e of incoming) {
          for (const f of partOf.get(e.from) ?? []) {
            features.add(f);
            from ??= e;
          }
        }
        if (features.size !== 1 || !from) continue;
        // Every node that reaches it must be owned: an unowned one could be another feature's.
        if (incoming.some((e) => !partOf.has(e.from))) continue;
        const e: ScreenEdge = { from: id, type: "partOf", to: [...features][0]!, confidence: "heuristic", via: from.via };
        emitEdge(out, e);
        add(e);
        changed = true;
      }
      if (!changed) break;
    }
  },
};

/** The core screen collectors, in order: routes, declarations, navigation, usage, then attribution. */
export const SCREEN_COLLECTORS: readonly Collector[] = [routesCollector, declarationsCollector, navigationCollector, usageCollector, attributionCollector];
