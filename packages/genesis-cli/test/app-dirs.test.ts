// @feat:cli-doctor
import { afterAll, describe, expect, it } from "vitest";
import { runDoctor } from "../src/doctor/index.js";
import { testFiles } from "../src/doctor/data-access.js";
import { scanFiles } from "../src/doctor/scan.js";
import { appScripts } from "../src/upgrade/app-scripts.js";
import { cleanupApps, makeApp } from "./doctor-helpers.js";

afterAll(cleanupApps);

const DEEP_IMPORT = 'const server = require("@marktiderman/genesis-data-server");\n';

/**
 * An app whose folder also holds other checkouts of itself: agent worktrees under
 * `.claude/worktrees` (with their build output) and a nested worktree marked by its `.git` file.
 */
const app = () =>
  makeApp(null, {
    "package.json": '{"name":"app"}',
    "src/server.cjs": DEEP_IMPORT,
    "src/app.test.ts": "export {};\n",
    ".storybook/preview.tsx": "export {};\n",
    ".claude/worktrees/wt/src/server.cjs": DEEP_IMPORT,
    ".claude/worktrees/wt/src/app.test.ts": "export {};\n",
    ".claude/worktrees/wt/.vercel/output/functions/server.mjs": DEEP_IMPORT,
    ".vercel/output/functions/server.mjs": DEEP_IMPORT,
    "src/nested/.git": "gitdir: /elsewhere/.git/worktrees/nested\n",
    "src/nested/server.cjs": DEEP_IMPORT,
    "src/nested/other.test.ts": "export {};\n",
  });

describe("app walks leave other checkouts out", () => {
  it("reads only the app's own files, never a worktree, a nested repository or a tool's dot-folder", async () => {
    const root = app();
    // A dot-folder the app wrote (.storybook) is its own code; tool folders and other checkouts are not.
    expect(appScripts(root)).toEqual([".storybook/preview.tsx", "src/app.test.ts", "src/server.cjs"]);
    expect(scanFiles(root, { extensions: [".ts", ".cjs"] }).map((f) => f.path)).toEqual(["src/server.cjs"]);
    expect(testFiles(root).map((f) => f.slice(root.length + 1))).toEqual(["src/app.test.ts"]);
    const { findings } = await runDoctor({ root });
    expect(findings.filter((f) => f.rule === "studio-server-auth-import").map((f) => f.file)).toEqual(["src/server.cjs"]);
  });
});
