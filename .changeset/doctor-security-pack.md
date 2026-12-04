---
"@marktiderman/genesis-cli": minor
---

The doctor has an opt-in `security` pack. Its first rule, `data-api-schemas`, works when `doctor.supabase.exposedSchemas` isn't set:

- It reads `[api] schemas` from `supabase/config.toml`.
- It applies the row level security and view checks to the served schemas the supabase pack doesn't already check. Without the supabase pack, it checks every served schema and runs the grant check too.
- By default it reports only what new or changed migrations, or a newly served schema, bring in. With `doctor.security.allMigrations: true`, it reports every migration.

When it can't tell new migrations from applied ones, it skips and reports a `security-skipped` warning instead. Listing either pack allows the `supabase` settings.

Apps that don't list `security` in `packs` see no change.
