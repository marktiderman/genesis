/**
 * @feat:genesis-sites
 * A brand colour too light to read as text (a sky blue meant for shapes and big type) still
 * fills buttons as itself; text gets a tone of it that reads at 4.5:1 on the page and on a muted
 * band, and a heading's highlight keeps the colour itself wherever it reaches 3:1.
 */
import { describe, expect, it } from "vitest";
import { contrastRatio, siteTheme } from "../core/theme";

// "196.1 98.8% 33.3%" back to #rrggbb, to measure.
function hex(triplet: string): string {
  const [h, s, l] = triplet.replace(/%/g, "").split(" ").map(Number) as [number, number, number];
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const skyBlue = { name: "Sky", colors: { primary: "#01a7e1" } };
const strongBlue = { name: "Strong", colors: { primary: "#0062ff" } };

describe("the primary's tones", () => {
  for (const brand of [skyBlue, strongBlue]) {
    for (const mode of ["light", "dark"] as const) {
      it(`${brand.name}, ${mode}: text reads at 4.5:1 on the page and a muted band; display at 3:1`, () => {
        const vars = siteTheme(brand)[mode];
        const page = hex(vars["--background"]!);
        const muted = hex(vars["--muted"]!);
        const text = hex(vars["--primary-text"]!);
        const display = hex(vars["--primary-display"]!);
        for (const on of [page, muted]) {
          expect(contrastRatio(text, on)).toBeGreaterThanOrEqual(4.45);
          expect(contrastRatio(display, on)).toBeGreaterThanOrEqual(2.95);
        }
      });
    }
  }

  it("keeps the true colour for fills, and for display type where it reads at 3:1", () => {
    const sky = siteTheme(skyBlue).light;
    const strong = siteTheme(strongBlue).light;
    expect(hex(sky["--primary"]!)).toBe("#01a7e1");
    // The sky blue is 2.85:1 on white: too light even for display type, so both tones darken it.
    expect(sky["--primary-display"]).not.toBe(sky["--primary"]);
    expect(sky["--primary-text"]).not.toBe(sky["--primary"]);
    // The strong blue reads as display type as it is.
    expect(strong["--primary-display"]).toBe(strong["--primary"]);
  });
});
