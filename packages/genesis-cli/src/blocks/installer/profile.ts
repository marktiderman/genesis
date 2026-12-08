/**
 * `genesis install init`: write the app's install profile (genesis.config.json `install`) from
 * what Genesis can tell from the code: where signed-in screens go (TanStack Router's pathless
 * layout folders, React Router's `layout()` in the route config) and who owns feature entries
 * (the owner most of the registry's entries name). How admin screens are guarded and where menu
 * entries go can't be read from code safely, so it prints an example for this app's router and
 * leaves them to the person: until they're there, admin screens aren't installed.
 */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import { parseModule } from "magicast";
import { readApp } from "../files.js";
import { CONFIG_FILE, readInstallConfig, type InstallConfig } from "./context.js";
import { detectSetup } from "./setup.js";
import type { AppSetup } from "./types.js";

/**
 * Who owns a block's feature entry: the install profile's `owner`, else the owner most of the
 * registry's entries name, else the app's package name.
 */
export function featureOwner(root: string, registry: string | null, profile: InstallConfig | null): string {
  if (profile?.owner) return profile.owner;
  const text = registry ? readApp(root, registry) : null;
  const counts = new Map<string, number>();
  for (const m of text?.matchAll(/\bowner\s*:\s*(["'`])([^"'`\n]+)\1/g) ?? []) counts.set(m[2]!, (counts.get(m[2]!) ?? 0) + 1);
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  return common ?? (JSON.parse(readApp(root, "package.json") ?? "{}") as { name?: string }).name ?? "app";
}

/** Names a signed-in layout tends to have. */
const SIGNED_IN = /auth|app|shell|signed|protected|private|account|dashboard/i;

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();

/** TanStack Router: the deepest chain of pathless layout folders (`_authenticated/_shell`) that look signed in. */
function tanstackSignedIn(root: string, routesDir: string): { place?: string; why: string } {
  const layouts = (dir: string) =>
    readdirSync(path.join(root, dir))
      .filter((n) => n.startsWith("_") && !n.startsWith("__") && isDir(path.join(root, dir, n)))
      .filter((n) => existsSync(path.join(root, dir, `${n}.tsx`)) || existsSync(path.join(root, dir, n, "route.tsx")));
  const top = layouts(routesDir).filter((n) => SIGNED_IN.test(n));
  if (top.length !== 1) return { why: top.length ? `more than one layout folder could be the signed-in one (${top.join(", ")})` : "no pathless layout folder looks like the signed-in one" };
  const chain = [top[0]!];
  for (;;) {
    const inner = layouts(path.join(routesDir, ...chain));
    if (inner.length !== 1) break;
    chain.push(inner[0]!);
  }
  return { place: chain.join("/"), why: `${routesDir}/${chain.join("/")} is a pathless layout` };
}

/** React Router: the one `layout()` in the route config that looks signed in. */
function reactSignedIn(root: string, routesConfig: string): { place?: string; why: string } {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    const n = node as Record<string, unknown> & { type?: string; callee?: { name?: string }; arguments?: { type?: string; value?: string }[] };
    if (n.type === "CallExpression" && n.callee?.name === "layout" && n.arguments?.[0]?.type === "StringLiteral") found.push(n.arguments[0].value!);
    for (const [k, v] of Object.entries(n)) if (k !== "loc" && v && typeof v === "object") walk(v);
  };
  try {
    walk(parseModule(readFileSync(path.join(root, routesConfig), "utf8")).$ast);
  } catch {
    return { why: `${routesConfig} doesn't parse` };
  }
  const likely = found.length === 1 ? found : found.filter((f) => SIGNED_IN.test(path.basename(f)));
  if (likely.length !== 1) return { why: found.length ? `more than one layout in ${routesConfig} could be the signed-in one (${found.join(", ")})` : `${routesConfig} has no layout()` };
  return { place: likely[0]!, why: `${routesConfig} has layout("${likely[0]}", …)` };
}

/** An example guard for the person to fill in, as this router writes one. */
export function exampleGuard(setup: AppSetup): NonNullable<InstallConfig["guard"]> {
  return {
    admin: {
      imports: [{ from: "~/lib/access", names: ["requireAdmin"] }],
      route: setup.router === "react-router" ? 'export const clientLoader = requireAdmin("{feature}");' : 'beforeLoad: requireAdmin("{feature}")',
      server: { imports: [{ from: "~/lib/access.server", names: ["isAdminRequest"] }], authorize: "isAdminRequest" },
    },
  };
}

export interface ProfileWrite {
  profile: InstallConfig;
  /** What was found and written, and what's left to the person. */
  lines: string[];
  written: boolean;
}

/** Detect the profile; with `write`, add what was found to genesis.config.json (never over what's there). */
export function writeInstallProfile(root: string, options: { registry?: string | null; write?: boolean } = {}): ProfileWrite {
  const setup = detectSetup(root);
  const existing = readInstallConfig(root) ?? {};
  const found: InstallConfig = {};
  const lines: string[] = [];
  if (!existing.signedIn) {
    const signedIn =
      setup.router === "tanstack-router" && setup.routesDir ? tanstackSignedIn(root, setup.routesDir) : setup.router === "react-router" && setup.routesConfig ? reactSignedIn(root, setup.routesConfig) : { why: `Genesis doesn't install screens into this app's router (${setup.router ?? "none found"})` };
    if (signedIn.place) found.signedIn = signedIn.place;
    lines.push(signedIn.place ? `signedIn: ${signedIn.place} (${signedIn.why})` : `signedIn: not set: ${signedIn.why}. Set it to ${setup.router === "react-router" ? "the layout module whose children are signed in" : "the routes folder signed-in screens go in"}.`);
  } else lines.push(`signedIn: ${existing.signedIn} (already set)`);
  if (!existing.owner) {
    const owner = featureOwner(root, options.registry ?? null, null);
    found.owner = owner;
    lines.push(`owner: ${owner} (what the feature registry's entries name, else the package's name)`);
  }
  if (!existing.guard?.admin) lines.push(`guard.admin: not set. Admin screens aren't installed until it says how they're guarded, on the screen and on the server; for example: ${JSON.stringify(exampleGuard(setup).admin)}`);
  if (!existing.menu) lines.push(`menu: not set. Blocks print their menu entries as steps until it names the file, the list (and the admins' list) and how an entry is written; for example: {"file":"${setup.sourceDir}/lib/navigation.ts","list":"items","adminList":"adminItems","entry":"{ id: \\"{id}\\", title: \\"{title}\\", path: \\"{path}\\" }"}`);
  const profile = { ...found, ...existing };
  const changed = Object.keys(found).length > 0;
  if (options.write !== false && changed) {
    const file = path.join(root, CONFIG_FILE);
    const text = existsSync(file) ? readFileSync(file, "utf8") : "{}\n";
    const json = JSON.parse(text) as Record<string, unknown>;
    json.install = profile;
    const indent = /^[{[]\r?\n([ \t]+)/.exec(text)?.[1] ?? "  ";
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      writeFileSync(tmp, `${JSON.stringify(json, null, indent).replace(/\n/g, eol)}${eol}`);
      renameSync(tmp, file);
    } catch (err) {
      rmSync(tmp, { force: true });
      throw err;
    }
  }
  return { profile, lines, written: options.write !== false && changed };
}
