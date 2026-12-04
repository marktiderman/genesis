/**
 * Which surfaces of the required set (guards.ts) apply to an app: every app, an app with a
 * database, a native app.
 */
import { existsSync } from "node:fs";
import * as path from "node:path";
import { databaseElsewhere } from "../blocks/database.js";
import { findPackageDir, NATIVE_UI_PACKAGE } from "./genesis.js";
import type { GuardSurface } from "./guards.js";
import type { DoctorConfig } from "./types.js";

/** Why each surface applies to this app, or nothing when it doesn't. */
export function detectSurfaces(root: string, config: Pick<DoctorConfig, "packs" | "supabase">): Map<GuardSurface, string> {
  const out = new Map<GuardSurface, string>([["always", "every Genesis app"]]);
  const packs = config.packs ?? [];
  const migrations = config.supabase?.migrations ?? "supabase/migrations";
  if (packs.includes("supabase")) out.set("database", `"supabase" is in doctor.packs`);
  else if (existsSync(path.join(root, migrations)) && !databaseElsewhere(root)) out.set("database", `${migrations} exists`);
  if (packs.includes("native")) out.set("native", `"native" is in doctor.packs`);
  else if (existsSync(path.join(root, "eas.json")) && findPackageDir(root, NATIVE_UI_PACKAGE)) out.set("native", `eas.json exists and ${NATIVE_UI_PACKAGE} is installed`);
  return out;
}
