/**
 * Most doctor tests exercise one opt-in rule each, so they run as an app that turned every policy
 * pack on: with `doctor.packs` left out, these tests get recommended, design, process and security
 * (a surface pack still runs only when listed or detected). An app gets none (guards.ts
 * DEFAULT_PACKS); test/doctor-guards.test.ts checks that default with the real module.
 */
import { vi } from "vitest";

vi.mock("../src/doctor/guards.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/doctor/guards.js")>();
  const testDefault = ["recommended", "design", "process", "security"] as const;
  return { ...real, activePacks: (config: { packs?: readonly string[] }) => new Set(config.packs ?? testDefault) };
});
