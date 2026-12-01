/**
 * `cn` and the modules it lives in: an app's own utilities survive the merge once declared, and
 * `utils.ts` reaches no client module (a "use client" chunk would turn `cn` into a client
 * reference in a server component, and every presentational primitive with it).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cn, extendClassMerge } from "../utils";

const src = path.resolve(import.meta.dirname, "..");

describe("cn", () => {
  afterEach(() => extendClassMerge({}));

  it("drops an app's own size class as a conflict until the app declares it", () => {
    expect(cn("text-foreground", "text-title-lg")).toBe("text-title-lg");
    extendClassMerge({
      extend: { classGroups: { "font-size": [{ text: ["title-lg"] }] } },
    });
    expect(cn("text-foreground", "text-title-lg")).toBe(
      "text-foreground text-title-lg",
    );
    expect(cn("text-sm", "text-title-lg")).toBe("text-title-lg");
  });

  it("keeps Tailwind's own conflicts after an extension", () => {
    extendClassMerge({
      extend: { classGroups: { shadow: [{ shadow: ["theme-card"] }] } },
    });
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("shadow-sm", "shadow-theme-card")).toBe("shadow-theme-card");
  });
});

describe("utils.ts", () => {
  it("imports no client module", () => {
    const code = readFileSync(path.join(src, "utils.ts"), "utf8");
    const locals = [...code.matchAll(/from\s+"(\.[^"]+)"/g)].map((m) => m[1]!);
    expect(locals.length).toBeGreaterThan(0);
    for (const spec of locals) {
      const file = ["", ".ts", ".tsx"]
        .map((ext) => path.join(src, spec + ext))
        .find((f) => {
          try {
            readFileSync(f);
            return true;
          } catch {
            return false;
          }
        });
      expect(file, spec).toBeDefined();
      expect(
        readFileSync(file!, "utf8").trimStart().startsWith('"use client"'),
        `${spec} is a client module`,
      ).toBe(false);
    }
  });
});
