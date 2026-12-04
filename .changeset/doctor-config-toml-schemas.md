---
"@marktiderman/genesis-cli": patch
---

The doctor's supabase pack reads `supabase/config.toml`'s `[api] schemas` when `doctor.supabase.exposedSchemas` isn't set, so the RLS, grants and view checks cover every schema the Data API serves.
