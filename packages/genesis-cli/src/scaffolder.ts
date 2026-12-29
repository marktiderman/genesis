/**
 * Genesis init scaffolder — pure-function core.
 *
 * `runScaffolder()` takes a plan (consumer name, target dir, options) +
 * a filesystem implementation, and writes the files needed to bootstrap
 * a new Genesis-based app:
 *
 *   - `packages/<consumer>-brand/src/brand.ts`   (canonical schema seed)
 *   - `packages/<consumer>-brand/package.json`
 *   - `tailwind.config.ts`                       (genesis preset import)
 *   - `app/global.css`                            (genesis tokens import)
 *   - `CLAUDE.md`                                 (cross-link + workflow)
 *   - the app's `package.json` and Vite config, so the registry builds itself
 *     (a `postinstall`, and `genesisRegistry()` beside `genesisDoctor()`)
 *
 * Idempotent: existing files are NOT overwritten. The scaffolder reads
 * each target path first; if present, it appends a `.genesis-next` sibling
 * with the would-be content + emits a warning so the caller can diff. This
 * keeps the operation safe to re-run after upstream Genesis updates.
 *
 * The CLI wraps this with a real `node:fs` impl + commander argument
 * parsing; the test harness wraps it with an in-memory map for fast,
 * deterministic tests.
 *
 * @stability Beta
 */

import { REGISTRY_AUTORUN_READS, registryAutorunEdits } from "./registry-autorun.js";

export interface FileSystem {
  exists(path: string): Promise<boolean>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  mkdirp(dir: string): Promise<void>;
}

export interface ScaffoldOptions {
  /** Slug used for `<consumer>-brand` package + tokens namespace. */
  consumerName: string;
  /** Target directory the scaffold writes into. Default `process.cwd()`. */
  targetDir: string;
  /** Pin Genesis package version. Default `"workspace:^"` if monorepo, else `"^1.0.0"`. */
  genesisVersion?: string;
  /** When true, even idempotent skips emit a write at `.genesis-next` for diffing. */
  emitConflicts?: boolean;
  /** An Expo app: the Tailwind config adds NativeWind's preset and scans the Genesis React Native packages. */
  native?: boolean;
  /**
   * Logger. Defaults to a no-op when running in tests; CLI passes
   * `console.log` etc.
   */
  logger?: ScaffoldLogger;
}

export interface ScaffoldLogger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

export interface ScaffoldResult {
  /** Paths the scaffolder wrote. */
  written: string[];
  /** Paths that already existed and were left alone (idempotent skip). */
  skipped: string[];
  /** Paths emitted as `.genesis-next` for consumer to diff. */
  conflicts: string[];
}

const VALID_NAME_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

const NOOP_LOGGER: ScaffoldLogger = {
  info() {},
  warn() {},
  error() {},
};

/**
 * Validate a consumer slug. Throws if invalid.
 *
 * Rules: lowercase alphanumeric + hyphens, 2-31 chars, must start with letter.
 * Matches the npm package-name subset that's also a safe directory name.
 */
export function validateConsumerName(name: string): void {
  if (!VALID_NAME_PATTERN.test(name)) {
    throw new Error(
      `Invalid consumer name "${name}". Must be lowercase letters/digits/hyphens, ` +
        `2-31 chars, starting with a letter (e.g., "acme", "arcade-mobile").`,
    );
  }
}

/**
 * Compute which files the scaffolder would write for a given plan.
 * Pure function — no I/O. Tests use this directly.
 */
export function planScaffold(
  opts: Pick<ScaffoldOptions, "consumerName" | "genesisVersion" | "native">,
): { path: string; content: string }[] {
  const consumer = opts.consumerName;
  const genesisVersion = opts.genesisVersion ?? "workspace:^";
  return [
    {
      path: `packages/${consumer}-brand/package.json`,
      content: brandPackageJson(consumer, genesisVersion),
    },
    {
      path: `packages/${consumer}-brand/src/brand.ts`,
      content: brandSchema(consumer),
    },
    {
      path: `packages/${consumer}-brand/src/index.ts`,
      content: `export { brand } from "./brand";\nexport type { Brand } from "./brand";\n`,
    },
    {
      path: `packages/${consumer}-brand/tsconfig.json`,
      content: brandTsconfig(),
    },
    {
      path: `tailwind.config.ts`,
      content: tailwindConfig(consumer, opts.native ?? false),
    },
    {
      path: `app/global.css`,
      content: globalCss(),
    },
    {
      path: `CLAUDE.md`,
      content: claudeMd(consumer),
    },
  ];
}

/**
 * Run the scaffolder against a FileSystem implementation. Returns a
 * record of what it did so the CLI / test harness can summarize.
 */
export async function runScaffold(
  opts: ScaffoldOptions,
  fs: FileSystem,
): Promise<ScaffoldResult> {
  validateConsumerName(opts.consumerName);
  const log = opts.logger ?? NOOP_LOGGER;

  const plan = planScaffold(opts);

  const written: string[] = [];
  const skipped: string[] = [];
  const conflicts: string[] = [];

  for (const file of plan) {
    const fullPath = joinPath(opts.targetDir, file.path);
    const dir = dirname(fullPath);
    await fs.mkdirp(dir);

    const exists = await fs.exists(fullPath);
    if (!exists) {
      await fs.writeFile(fullPath, file.content);
      written.push(file.path);
      log.info(`✔ wrote ${file.path}`);
      continue;
    }

    // Idempotent skip — file exists. Optionally drop a `.genesis-next`
    // sibling so consumers can diff.
    const existing = await fs.readFile(fullPath);
    if (existing === file.content) {
      skipped.push(file.path);
      log.info(`= skipped ${file.path} (identical)`);
      continue;
    }

    if (opts.emitConflicts) {
      const nextPath = `${fullPath}.genesis-next`;
      await fs.writeFile(nextPath, file.content);
      conflicts.push(`${file.path}.genesis-next`);
      log.warn(
        `! diff ${file.path} — wrote .genesis-next sibling for review`,
      );
    } else {
      skipped.push(file.path);
      log.warn(
        `! skipped ${file.path} (exists; pass --emit-conflicts to diff)`,
      );
    }
  }

  // The registry builds itself from here on: a postinstall, and genesisRegistry() beside genesisDoctor().
  const read = new Map<string, string | null>();
  for (const rel of REGISTRY_AUTORUN_READS) {
    const full = joinPath(opts.targetDir, rel);
    read.set(rel, (await fs.exists(full)) ? await fs.readFile(full) : null);
  }
  const autorun = registryAutorunEdits((rel) => read.get(rel) ?? null);
  for (const edit of autorun.edits) {
    await fs.writeFile(joinPath(opts.targetDir, edit.path), edit.content);
    written.push(edit.path);
    log.info(`✔ updated ${edit.path} (${edit.why})`);
  }
  for (const note of autorun.notes) log.warn(`! ${note}`);

  return { written, skipped, conflicts };
}

// ---------------------------------------------------------------------------
// Path helpers — kept inline so the scaffolder has zero non-commander deps
// ---------------------------------------------------------------------------

function joinPath(...parts: string[]): string {
  return parts
    .filter(Boolean)
    .join("/")
    .replace(/\/+/g, "/");
}

function dirname(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? "." : path.slice(0, idx);
}

// ---------------------------------------------------------------------------
// Templates — readable string builders, NOT freeze-dried .tpl files. This
// keeps the scaffolder a single .ts file and avoids __dirname juggling
// when we publish to npm.
// ---------------------------------------------------------------------------

function brandPackageJson(consumer: string, genesisVersion: string): string {
  return JSON.stringify(
    {
      name: `@${consumer}/brand`,
      version: "0.1.0",
      private: true,
      type: "module",
      main: "./src/index.ts",
      types: "./src/index.ts",
      description: `Brand tokens + extensions for the ${consumer} app. Consumed by Genesis primitives via canonical schema.`,
      peerDependencies: {
        "@marktiderman/genesis-design-system": genesisVersion,
      },
    },
    null,
    2,
  ) + "\n";
}

function brandTsconfig(): string {
  return JSON.stringify(
    {
      extends: "../../tsconfig.base.json",
      compilerOptions: {
        outDir: "dist",
        rootDir: "src",
      },
      include: ["src"],
    },
    null,
    2,
  ) + "\n";
}

function brandSchema(consumer: string): string {
  return `/**
 * @${consumer}/brand — canonical brand tokens + extensions.
 *
 * Genesis primitives consume tokens from this file via the design-system
 * provider. Edit colors/spacing/typography here to retheme every screen
 * at once. Domain-specific tokens (e.g., "mood" for Acme, "rarity" for
 * a game app) go under \`extensions\` — Genesis primitives don't read these,
 * but consumer composites do via \`useGenesisExtension(key)\`.
 *
 * Schema is intentionally narrow at the top level. Add categories under
 * \`extensions\` rather than inventing new top-level slots.
 */

export interface BrandColorScale {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
}

export interface BrandColors {
  primary: BrandColorScale;
  destructive: BrandColorScale;
  /** Neutral / gray scale used for surfaces, text, borders. */
  neutral: BrandColorScale;
}

export interface Brand {
  /** Slug used for namespacing (e.g., extensions key prefix). */
  name: string;
  colors: BrandColors;
  /**
   * Domain-specific token categories. Consumer composites read these
   * via \`useGenesisExtension("<key>")\`. Genesis primitives do NOT read
   * extensions — only canonical \`colors\`.
   */
  extensions?: Record<string, Record<string | number, unknown>>;
}

// ---------------------------------------------------------------------------
// Default brand — replace these placeholder values with your design's
// actual hex values. The canonical schema is the only contract; how you
// reach it is up to you (Figma export, hand-pick, generated from a base).
// ---------------------------------------------------------------------------

export const brand: Brand = {
  name: "${consumer}",
  colors: {
    primary: {
      50: "#eff6ff",
      100: "#dbeafe",
      200: "#bfdbfe",
      300: "#93c5fd",
      400: "#60a5fa",
      500: "#3b82f6",
      600: "#2563eb",
      700: "#1d4ed8",
      800: "#1e40af",
      900: "#1e3a8a",
    },
    destructive: {
      50: "#fef2f2",
      100: "#fee2e2",
      200: "#fecaca",
      300: "#fca5a5",
      400: "#f87171",
      500: "#ef4444",
      600: "#dc2626",
      700: "#b91c1c",
      800: "#991b1b",
      900: "#7f1d1d",
    },
    neutral: {
      50: "#f9fafb",
      100: "#f3f4f6",
      200: "#e5e7eb",
      300: "#d1d5db",
      400: "#9ca3af",
      500: "#6b7280",
      600: "#4b5563",
      700: "#374151",
      800: "#1f2937",
      900: "#111827",
    },
  },
  // extensions: { mood: { ... }, rarity: { ... } },
};
`;
}

function tailwindConfig(consumer: string, native: boolean): string {
  return `import type { Config } from "tailwindcss";
${native ? `// NativeWind v4 needs its preset; Genesis's goes after it. The NativeWind preset also declares
// the theme variables, which NativeWind can't import from genesis.css. genesisNativewindContent
// lists the Genesis React Native packages the app uses, wherever they are installed.
import { fileURLToPath } from "node:url";
import nativewindPreset from "nativewind/preset";
import { genesisNativewindContent, genesisNativewindPreset as genesisPreset } from "@marktiderman/genesis-design-system/presets/nativewind";` : `import { genesisPreset } from "@marktiderman/genesis-design-system/presets/tailwind";`}
import { brand } from "@${consumer}/brand";

/**
 * Tailwind config — wires Genesis canonical tokens to your brand values.
 *
 * Genesis ships a tailwind preset that maps semantic class names
 * (\`bg-primary\`, \`text-foreground\`, etc.) to CSS variables. This config
 * extends that preset with your consumer's hex values, so Genesis
 * primitives automatically pick up your brand once the global.css import
 * fires.
 */
const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
${native ? `    ...genesisNativewindContent({ root: fileURLToPath(new URL(".", import.meta.url)) }),\n` : ""}  ],
  presets: [${native ? "nativewindPreset, " : ""}genesisPreset],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: brand.colors.primary[600],
          ...brand.colors.primary,
        },
        destructive: {
          DEFAULT: brand.colors.destructive[600],
          ...brand.colors.destructive,
        },
      },
    },
  },
};

export default config;
`;
}

function globalCss(): string {
  return `/**
 * Genesis global stylesheet entry. Imports the Genesis theme (the CSS
 * variables every Genesis primitive's classes read: --background,
 * --foreground, --primary, …) and the consumer's tailwind layers.
 */
@import "@marktiderman/genesis-design-system/themes/genesis.css";
@tailwind base;
@tailwind components;
@tailwind utilities;
`;
}

function claudeMd(consumer: string): string {
  return `# CLAUDE.md — ${consumer}

This consumer was bootstrapped with \`@marktiderman/genesis-cli init ${consumer}\`.

## Workflow

- **Reuse, then extend, then invent** (the Genesis way). Before building anything,
  run \`npx @marktiderman/genesis-cli features find <term>\` and read
  https://github.com/marktiderman/genesis/blob/main/docs/FRAMEWORK.md
- **Brand changes live in \`packages/${consumer}-brand\`.** Don't fork Genesis
  primitives — edit your brand schema instead (Layer 1).
- **Layout customization has 4 layers.** Default → named props →
  ScreenContainer → brand schema. Reach for the lowest layer first.

## Critical rules

- \`genesis doctor\` enforces the design-system rules. Don't bypass them with
  \`StyleSheet.create()\` or raw hex; use brand tokens and theme roles.
- Run your test script before every commit.
- Open RFCs in the genesis repo for missing primitives — don't fork
  locally and forget.

## Quick reference

- \`packages/${consumer}-brand/src/brand.ts\` — your brand tokens + extensions
- \`tailwind.config.ts\` — Genesis preset + brand color overrides
- \`app/global.css\` — Genesis token sheet + tailwind layers
`;
}
