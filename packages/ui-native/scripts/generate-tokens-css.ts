/**
 * Writes tokens.css: every component token genesis-ui-native's components read, at its native
 * default (design-system's COMPONENT_TOKENS default; src/theme/component-tokens.ts says why).
 *
 *   pnpm --filter @marktiderman/genesis-ui-native tokens          write
 *   pnpm --filter @marktiderman/genesis-ui-native tokens --check  fail when stale
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getComponentToken } from "@marktiderman/genesis-design-system";
import { nativeDefault, renderTokensCss, tokenReads } from "../src/theme/component-tokens";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const components = join(root, "src", "components");
const out = join(root, "tokens.css");

const names = new Set<string>();
const problems: string[] = [];
for (const file of readdirSync(components).filter((f) => f.endsWith(".tsx"))) {
  for (const read of tokenReads(readFileSync(join(components, file), "utf8"))) {
    // Theme roles (`--primary`, `--radius`) aren't component tokens; the app's theme declares them.
    if (!getComponentToken(read.name) || getComponentToken(read.name)!.role) continue;
    if (!read.fallback) problems.push(`${file}: --${read.name} is read with no fallback`);
    names.add(read.name);
  }
}
if (problems.length) {
  console.error(`generate-tokens-css: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

const css = renderTokensCss(
  [...names].map((name) => ({ name, value: nativeDefault(name, getComponentToken(name)!.default) }))
);
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(out, "utf8");
  } catch {}
  if (current !== css) {
    console.error("generate-tokens-css: tokens.css is stale; run `pnpm --filter @marktiderman/genesis-ui-native tokens`");
    process.exit(1);
  }
  console.log("tokens.css is current");
} else {
  writeFileSync(out, css);
  console.log(`wrote tokens.css (${names.size} tokens)`);
}
