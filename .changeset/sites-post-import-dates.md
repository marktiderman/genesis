---
"@marktiderman/genesis-sites": patch
---

Importing posts: a post imported as a draft keeps its date and goes live under it when first published (migration `0003_genesis_sites_post_dates.sql` adds `site_posts.imported_published_at`, and `publish_post` uses it), in the database and the in-memory store alike. `import_posts` checks that a date is real and from 1970 on before it brings a later one back to now.
