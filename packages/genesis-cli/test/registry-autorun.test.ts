// @feat:cli-registry
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { build } from "vite";
import { describe, expect, it, vi } from "vitest";
import { REGISTRY_POSTINSTALL, registryAutorunEdits, spawnRegistryBuild, withRegistryPlugin, writeRegistryAutorun, type RegistryRun } from "../src/registry-autorun.js";
import { runScaffold, type FileSystem } from "../src/scaffolder.js";
import { genesisRegistry } from "../src/vite.js";

const tempApp = (files: Record<string, string> = {}) => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "genesis-registry-autorun-")));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return root;
};

const ok = async (): Promise<RegistryRun> => ({ ok: true, output: "built" });

async function viteBuild(root: string, registryBuild: (root: string) => Promise<RegistryRun>) {
  writeFileSync(path.join(root, "entry.js"), "export const x = 1;\n");
  const warnings: string[] = [];
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [genesisRegistry({ build: registryBuild })],
    build: {
      write: false,
      lib: { entry: path.join(root, "entry.js"), formats: ["es"], fileName: "out" },
      rollupOptions: { onwarn: (w) => void warnings.push(typeof w === "string" ? w : w.message) },
    },
  });
  return { result, warnings };
}

/** A dev server as far as the plugin sees it: a watcher whose events the test fires. */
function fakeServer(root: string, mode = "development") {
  const handlers: Record<string, Array<(file: string) => void>> = {};
  const server = {
    config: { mode, root, logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } },
    watcher: { unwatch: vi.fn(), on: (event: string, fn: (file: string) => void) => (handlers[event] ??= []).push(fn) },
  };
  return { server, fire: (event: string, file: string) => handlers[event]?.forEach((fn) => fn(file)) };
}

const serve = (options: Parameters<typeof genesisRegistry>[0], server: unknown) => {
  const plugin = genesisRegistry(options).find((p) => p.apply === "serve")!;
  (plugin.configureServer as (s: unknown) => void)(server);
};

describe("genesisRegistry() for Vite", () => {
  it("builds the registry once at the start of a production build", async () => {
    const calls: string[] = [];
    const root = tempApp();
    await viteBuild(root, async (r) => (calls.push(r), ok()));
    expect(calls).toEqual([root]);
  });

  it("builds once per process when Vite starts a build per environment (client and SSR)", async () => {
    const calls: string[] = [];
    const plugin = genesisRegistry({ root: "/app", build: async (r) => (calls.push(r), ok()) }).find((p) => p.apply === "build")!;
    const ctx = { warn: vi.fn() };
    const start = plugin.buildStart as (this: unknown) => Promise<void>;
    await Promise.all([start.call(ctx), start.call(ctx)]);
    await start.call(ctx);
    expect(calls).toEqual(["/app"]);
  });

  it("a build that throws or fails still finishes, with a warning", async () => {
    const thrown = await viteBuild(tempApp(), async () => {
      throw new Error("collector exploded");
    });
    expect(thrown.result).toBeDefined();
    expect(thrown.warnings.join("\n")).toMatch(/Genesis registry not rebuilt \(the last one stays\): collector exploded/);
    const failed = await viteBuild(tempApp(), async () => ({ ok: false, output: "stopped after 25000 ms" }));
    expect(failed.warnings.join("\n")).toMatch(/stopped after 25000 ms/);
  });

  it("in dev: builds at start, then once for a burst of changes to a view", async () => {
    const root = tempApp({ "src/lib/views/courses.view.ts": "export const v = 1;\n" });
    const builds = vi.fn(ok);
    const { server, fire } = fakeServer(root);
    serve({ root, debounceMs: 10, build: builds }, server);
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(1));
    const view = path.join(root, "src/lib/views/courses.view.ts");
    fire("change", view);
    fire("change", view);
    fire("add", path.join(root, "src/lib/views/new.view.ts"));
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(builds).toHaveBeenCalledTimes(2);
  });

  it("in dev: doesn't loop on its own writes, wherever registry.out puts them", async () => {
    const root = tempApp({ "genesis.config.json": JSON.stringify({ registry: { out: "src/registry.genesis.json" } }) });
    const out = path.join(root, "src/registry.genesis.json");
    mkdirSync(path.dirname(out), { recursive: true });
    const { server, fire } = fakeServer(root);
    // The build writes its output, and the watcher reports that write, as chokidar would.
    const builds = vi.fn(async () => {
      writeFileSync(out, "{}\n");
      fire("change", out);
      // The engine writes `<out>.<pid>.tmp` and renames it over `out`.
      fire("add", `${out}.123.tmp`);
      fire("unlink", `${out}.123.tmp`);
      fire("change", path.join(root, "node_modules/.genesis/registry.json"));
      return ok();
    });
    serve({ root, debounceMs: 10, build: builds }, server);
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 60));
    expect(builds).toHaveBeenCalledTimes(1);
    expect(server.watcher.unwatch).toHaveBeenCalledWith(out);
    // The build wrote and fired its events: it didn't fail before them.
    expect(existsSync(out)).toBe(true);
    expect(server.config.logger.warn).not.toHaveBeenCalled();
  });

  it("in dev: reads registry.out from the config it was given, not only genesis.config.json", async () => {
    const root = tempApp({ "config/genesis.json": JSON.stringify({ registry: { out: "src/registry.generated.json" } }) });
    const out = path.join(root, "src/registry.generated.json");
    mkdirSync(path.dirname(out), { recursive: true });
    const { server, fire } = fakeServer(root);
    const builds = vi.fn(async () => {
      writeFileSync(out, "{}\n");
      fire("change", out);
      return ok();
    });
    serve({ root, configPath: "config/genesis.json", debounceMs: 10, build: builds }, server);
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 60));
    expect(builds).toHaveBeenCalledTimes(1);
    expect(server.watcher.unwatch).toHaveBeenCalledWith(out);
    // An ordinary source change still rebuilds.
    fire("change", path.join(root, "src/lib/a.ts"));
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(2));
  });

  it("in dev: a throwing build is a warning, and the next change builds again", async () => {
    const root = tempApp();
    let n = 0;
    const builds = vi.fn(async () => {
      if (++n === 1) throw new Error("collector exploded");
      return ok();
    });
    const { server, fire } = fakeServer(root);
    serve({ root, debounceMs: 10, build: builds }, server);
    await vi.waitFor(() => expect(server.config.logger.warn).toHaveBeenCalledWith(expect.stringMatching(/collector exploded/), { timestamp: true }));
    fire("change", path.join(root, "src/a.ts"));
    await vi.waitFor(() => expect(builds).toHaveBeenCalledTimes(2));
    expect(server.config.logger.error).not.toHaveBeenCalled();
  });

  it("stays out of Vitest's dev server", async () => {
    const builds = vi.fn(ok);
    const { server } = fakeServer(tempApp(), "test");
    serve({ build: builds }, server);
    await new Promise((r) => setTimeout(r, 20));
    expect(builds).not.toHaveBeenCalled();
  });

  it("spawnRegistryBuild never throws, even with no CLI to run", async () => {
    await expect(spawnRegistryBuild(tempApp(), { cli: "/nowhere/cli.js" })).resolves.toMatchObject({ ok: false });
  });
});

describe("the autorun on the real engine", () => {
  const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const fixture = () =>
    tempApp({
      "package.json": JSON.stringify({ name: "acme-app" }),
      "supabase/migrations/20260101000000_init.sql": "create table public.tasks (id uuid primary key, title text);\n",
      "src/views/tasks.view.ts": [
        'import { defineView } from "@marktiderman/genesis-core/resource-view";',
        "declare const tasksResource: never;",
        "/** Every task, newest first. */",
        'export const tasksView = defineView(tasksResource, { form: ["title"] });',
      ].join("\n"),
    });
  const built = (root: string, rel = "node_modules/.genesis/registry.json") => JSON.parse(readFileSync(path.join(root, rel), "utf8")) as { schema: number; app: string; nodes: Array<{ id: string }> };

  it.skipIf(!existsSync(CLI))("spawnRegistryBuild runs `genesis registry build` and writes the app's registry", async () => {
    const root = fixture();
    const run = await spawnRegistryBuild(root, { cli: CLI });
    expect(run.ok).toBe(true);
    const registry = built(root);
    expect(registry).toMatchObject({ schema: 1, app: "acme-app" });
    expect(registry.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(["table:public.tasks", "view:tasksView"]));
  });

  it.skipIf(!existsSync(CLI))("genesisRegistry() in a vite build writes it, at registry.out when the config says so", async () => {
    const root = fixture();
    writeFileSync(path.join(root, "genesis.config.json"), JSON.stringify({ registry: { out: "build/registry.json" } }));
    const { warnings } = await viteBuild(root, (r) => spawnRegistryBuild(r, { cli: CLI }));
    expect(warnings.join("\n")).not.toMatch(/not rebuilt/);
    expect(built(root, "build/registry.json").nodes.map((n) => n.id)).toContain("view:tasksView");
  });
});

describe("the postinstall on the real engine", () => {
  const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  it.skipIf(!existsSync(CLI))("a collector that spins doesn't hang the install: it is killed past the budget, and the install goes on", () => {
    const root = tempApp({
      "package.json": JSON.stringify({ name: "spins" }),
      "genesis.config.json": JSON.stringify({ registry: { plugins: ["./registry/spin.mjs"] } }),
      "registry/spin.mjs": 'export default { name: "spin", collect() { for (;;) {} } };\n',
    });
    const run = spawnSync(process.execPath, [CLI, "registry", "build", "-d", root, "--budget", "100"], { env: { ...process.env, npm_lifecycle_event: "postinstall" }, encoding: "utf8", timeout: 30_000 });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/not rebuilt \(the last one stays\): stopped after 5100 ms/);
  }, 40_000);
});

describe("what init and upgrade write into an app", () => {
  const VITE = `import { defineConfig } from "vite";
import { genesisDoctor } from "@marktiderman/genesis-cli/vite";

export default defineConfig({
  plugins: [react(), genesisDoctor({ strict: false }), tailwind()],
});
`;

  it("adds the postinstall, the Vite plugin beside the doctor's, and the .gitignore line for an output outside node_modules", () => {
    const files: Record<string, string> = {
      "package.json": JSON.stringify({ name: "app", scripts: { dev: "vite" } }, null, 2) + "\n",
      "vite.config.ts": VITE,
      ".gitignore": "node_modules\n.env",
      "genesis.config.json": JSON.stringify({ registry: { out: "./src/registry.genesis.json" } }),
    };
    const { edits, notes } = registryAutorunEdits((rel) => files[rel] ?? null);
    expect(notes).toEqual([]);
    const by = Object.fromEntries(edits.map((e) => [e.path, e.content]));
    expect(JSON.parse(by["package.json"]!).scripts).toEqual({ dev: "vite", postinstall: "genesis registry build || true" });
    expect(by["vite.config.ts"]).toBe(`import { defineConfig } from "vite";
import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";

export default defineConfig({
  plugins: [react(), genesisDoctor({ strict: false }), genesisRegistry(), tailwind()],
});
`);
    expect(by[".gitignore"]).toBe("node_modules\n.env\n\n# The registry: generated by genesis registry build, never committed\n/src/registry.genesis.json\n");
  });

  it("keeps the app's own postinstall, and its exit status", () => {
    const { edits } = registryAutorunEdits((rel) => (rel === "package.json" ? JSON.stringify({ scripts: { postinstall: "patch-package" } }) : null));
    expect(JSON.parse(edits[0]!.content).scripts.postinstall).toBe(`${REGISTRY_POSTINSTALL}; patch-package`);
  });

  it("changes nothing in an app that already builds it, or with the default output", () => {
    const files: Record<string, string> = {
      "package.json": JSON.stringify({ scripts: { postinstall: "genesis registry build || true" } }),
      "vite.config.ts": withRegistryPlugin(VITE)!,
      ".gitignore": "node_modules\n",
    };
    expect(registryAutorunEdits((rel) => files[rel] ?? null)).toEqual({ edits: [], notes: [] });
  });

  it("leaves a Vite config without genesisDoctor alone, and says so when the doctor's import isn't the usual one", () => {
    const plain = registryAutorunEdits((rel) => (rel === "vite.config.ts" ? "export default {};\n" : null));
    expect(plain.edits).toEqual([]);
    expect(plain.notes).toEqual([expect.stringMatching(/vite\.config\.ts: no genesisDoctor\(\), so genesisRegistry\(\) wasn't added/)]);
    const odd = 'import * as g from "@marktiderman/genesis-cli/vite";\nexport default { plugins: [g.genesisDoctor()] };\n';
    expect(registryAutorunEdits((rel) => (rel === "vite.config.ts" ? odd : null)).notes).toEqual([expect.stringMatching(/vite\.config\.ts: add genesisRegistry\(\)/)]);
  });

  it("reads the call past comments and strings", () => {
    const tricky = `import { genesisDoctor } from "@marktiderman/genesis-cli/vite";
// genesisDoctor() is the doctor
export default { plugins: [genesisDoctor(/* ) */ { note: ")" })] };
`;
    expect(withRegistryPlugin(tricky)).toBe(`import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";
// genesisDoctor() is the doctor
export default { plugins: [genesisDoctor(/* ) */ { note: ")" }), genesisRegistry()] };
`);
    expect(withRegistryPlugin(`import { genesisDoctor } from "@marktiderman/genesis-cli/vite";\nexport default { plugins: [genesisDoctor()] };\n`)).toBe(
      `import { genesisDoctor, genesisRegistry } from "@marktiderman/genesis-cli/vite";\nexport default { plugins: [genesisDoctor(), genesisRegistry()] };\n`,
    );
  });

  it("adds the plugin only inside a plugin array, else asks for it by hand", () => {
    const assigned = `import { genesisDoctor } from "@marktiderman/genesis-cli/vite";
const doctor = genesisDoctor();
export default defineConfig({ plugins: [doctor] });
`;
    expect(withRegistryPlugin(assigned)).toBeNull();
    expect(registryAutorunEdits((rel) => (rel === "vite.config.ts" ? assigned : null))).toEqual({ edits: [], notes: [expect.stringMatching(/vite\.config\.ts: add genesisRegistry\(\)/)] });
    const nested = `import { genesisDoctor } from "@marktiderman/genesis-cli/vite";\nexport default { plugins: [wrap(genesisDoctor())] };\n`;
    expect(withRegistryPlugin(nested)).toBeNull();
  });

  it("doesn't import genesisRegistry when the installed release has none (an upgrade to an older one)", () => {
    const read = (rel: string) => (rel === "vite.config.ts" ? VITE : null);
    expect(registryAutorunEdits(read, { vitePlugin: false })).toEqual({ edits: [], notes: [expect.stringMatching(/has no genesisRegistry\(\) yet/)] });
    const old = tempApp({
      "package.json": JSON.stringify({ name: "app", scripts: { postinstall: REGISTRY_POSTINSTALL } }),
      "vite.config.ts": VITE,
      "node_modules/@marktiderman/genesis-cli/package.json": JSON.stringify({ name: "@marktiderman/genesis-cli", exports: { "./vite": { types: "./dist/vite.d.ts", import: "./dist/vite.js" } } }),
      "node_modules/@marktiderman/genesis-cli/dist/vite.js": "export function genesisDoctor() {}\n",
      "node_modules/@marktiderman/genesis-cli/dist/vite.d.ts": "export declare function genesisDoctor(): unknown;\n",
    });
    expect(writeRegistryAutorun(old).files).toEqual([]);
    expect(readFileSync(path.join(old, "vite.config.ts"), "utf8")).toBe(VITE);
    // The same app on a release that has it.
    writeFileSync(path.join(old, "node_modules/@marktiderman/genesis-cli/dist/vite.js"), "export function genesisDoctor() {}\nexport function genesisRegistry() {}\n");
    expect(writeRegistryAutorun(old).files).toEqual(["vite.config.ts"]);
  });

  it("genesis init (the scaffold) writes them into the app", async () => {
    const files = new Map<string, string>([
      ["/p/package.json", JSON.stringify({ name: "app" }, null, 2) + "\n"],
      ["/p/vite.config.ts", VITE],
    ]);
    const fs: FileSystem = {
      exists: async (p) => files.has(p),
      readFile: async (p) => files.get(p)!,
      writeFile: async (p, c) => void files.set(p, c),
      mkdirp: async () => {},
    };
    const result = await runScaffold({ consumerName: "sample", targetDir: "/p" }, fs);
    expect(result.written).toEqual(expect.arrayContaining(["package.json", "vite.config.ts"]));
    expect(JSON.parse(files.get("/p/package.json")!).scripts.postinstall).toBe(REGISTRY_POSTINSTALL);
    expect(files.get("/p/vite.config.ts")).toContain("genesisDoctor({ strict: false }), genesisRegistry()");
    const again = await runScaffold({ consumerName: "sample", targetDir: "/p" }, fs);
    expect(again.written).toEqual([]);
  });

  it("writeRegistryAutorun writes the same on disk", () => {
    const root = tempApp({ "package.json": "{\n\t\"name\": \"app\"\n}\n" });
    expect(writeRegistryAutorun(root)).toEqual({ files: ["package.json"], notes: [] });
    expect(readFileSync(path.join(root, "package.json"), "utf8")).toBe('{\n\t"name": "app",\n\t"scripts": {\n\t\t"postinstall": "genesis registry build || true"\n\t}\n}\n');
  });
});
