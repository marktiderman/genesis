/**
 * The component tokens the native components read (src/theme/component-tokens.ts): each is a
 * design-system COMPONENT_TOKENS name, read with that token's default as its fallback.
 * tokens.css, which declares them, is checked by `pnpm tokens --check` (the package's test
 * script): Vitest reads a stylesheet as empty.
 */
import { getComponentToken } from "@marktiderman/genesis-design-system";
import { describe, expect, it } from "vitest";
import { sameCss, tokenReads } from "../theme/component-tokens";

// Vite's glob, read as text: the package's tsconfig has no Node types (it is React Native code).
const sources = import.meta.glob<string>("../components/*.tsx", { query: "?raw", import: "default", eager: true });
const reads = Object.entries(sources).flatMap(([file, source]) =>
  tokenReads(source)
    .filter((read) => getComponentToken(read.name) && !getComponentToken(read.name)!.role)
    .map((read) => ({ file: file.slice(file.lastIndexOf("/") + 1), ...read }))
);

describe("component tokens on native", () => {
  it("are read by the button, input, card and badge", () => {
    expect(new Set(reads.map((read) => read.file))).toEqual(
      new Set(["badge.tsx", "button.tsx", "card.tsx", "input.tsx"])
    );
  });

  it("fall back to the token's default in design-system", () => {
    const wrong = reads
      .filter((read) => !sameCss(read.fallback, getComponentToken(read.name)!.default))
      .map((read) => `${read.file}: --${read.name} falls back to "${read.fallback}", default "${getComponentToken(read.name)!.default}"`);
    expect(wrong).toEqual([]);
  });

  it("reads a fallback inside a fallback (a corner that scales from --radius)", () => {
    expect(tokenReads("rounded-[var(--control-radius,calc(var(--radius)_*_0.8))]")[0]).toEqual({
      name: "control-radius",
      fallback: "calc(var(--radius) * 0.8)",
    });
  });
});
