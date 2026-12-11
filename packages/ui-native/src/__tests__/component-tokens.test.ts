/**
 * The component tokens the native components read (src/theme/component-tokens.ts): each is a
 * design-system COMPONENT_TOKENS name, read with its native default as the fallback, and that
 * default ends in the design-system one.
 * tokens.css, which declares them, is checked by `pnpm tokens --check` (the package's test
 * script): Vitest reads a stylesheet as empty.
 */
import { getComponentToken } from "@marktiderman/genesis-design-system";
import { describe, expect, it } from "vitest";
import { nativeDefault, sameCss, tokenReads } from "../theme/component-tokens";
import { cn } from "../utils";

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

  it("fall back to the token's native default", () => {
    const expected = (name: string) => nativeDefault(name, getComponentToken(name)!.default);
    const wrong = reads
      .filter((read) => !sameCss(read.fallback, expected(read.name)))
      .map((read) => `${read.file}: --${read.name} falls back to "${read.fallback}", native default "${expected(read.name)}"`);
    expect(wrong).toEqual([]);
  });

  it("keep the design-system default as the last resort", () => {
    for (const read of reads) {
      const { default: value } = getComponentToken(read.name)!;
      const native = nativeDefault(read.name, value);
      expect(native === value || /^var\(--[a-z0-9-]+, /.test(native) && native.endsWith(`, ${value})`)).toBe(true);
    }
  });

  it("let an app's own radius scale set the corners first", () => {
    expect(nativeDefault("control-radius", "calc(var(--radius) * 0.8)")).toBe("var(--radius-md, calc(var(--radius) * 0.8))");
    expect(nativeDefault("card-radius", "calc(var(--radius) * 1.4)")).toBe("var(--radius-xl, calc(var(--radius) * 1.4))");
    expect(nativeDefault("control-height", "2.5rem")).toBe("2.5rem");
  });

  it("reads a fallback inside a fallback, to any depth", () => {
    const reads = tokenReads("rounded-[var(--control-radius,var(--radius-md,calc(var(--radius)_*_0.8)))]");
    expect(reads.map((read) => read.name)).toEqual(["control-radius", "radius-md", "radius"]);
    expect(reads[0].fallback).toBe("var(--radius-md,calc(var(--radius) * 0.8))");
    expect(reads[2].fallback).toBe("");
  });
  it("merge a caller's shadow class over the card's, as a shadow", () => {
    const card = sources["../components/card.tsx"].match(/shadow-\[(?:shadow:)?var\(--card-shadow[^\s"]*\]/)?.[0];
    expect(card).toBeTruthy();
    expect(cn(card, "shadow-none")).toBe("shadow-none");
    expect(cn(card, "shadow-lg")).toBe("shadow-lg");
    expect(cn(card, "shadow-black/50")).toBe(`${card} shadow-black/50`);
  });
});
