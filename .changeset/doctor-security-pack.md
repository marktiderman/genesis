---
"@marktiderman/genesis-cli": minor
---

The doctor has an opt-in `security` pack. Its first rule, `data-api-schemas`, reads `supabase/config.toml`'s `[api] schemas` when `doctor.supabase.exposedSchemas` isn't set, and applies the row level security, view and grant checks to every schema the Data API serves. It reports only new or changed migrations unless `doctor.security.allMigrations` is true. Apps that don't list `security` in `packs` see no change.
