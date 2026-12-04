/// <reference types="vitest" />
/**
 * Core, Supabase and testing-harness tests run in node; the web tests opt into happy-dom per file
 * (`// @vitest-environment happy-dom`).
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
