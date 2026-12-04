import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    supabase: "src/supabase/index.ts",
    web: "src/web/index.tsx",
    testing: "src/testing/index.ts",
    blocks: "src/blocks.ts",
  },
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
  target: "es2022",
  external: [/^@marktiderman\//, "react", "react-dom", /^react\//, /^@tanstack\//, "@supabase/supabase-js", /^@modelcontextprotocol\//, "zod"],
});
