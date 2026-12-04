---
"@marktiderman/genesis-sites": minor
---

An editable 404 page per site: the site's page at `/404` (`NOT_FOUND_PATH`), made in the editor's new Page not found section (from `notFoundPageDoc()`) and edited with the site's sections. With `unknownPath: "not-found"`, `handleSiteRequest` serves it for every unknown path, and at `/404` itself, with status 404, `noindex`, no canonical URL or structured data; a site without one keeps the built-in "Page not found" text. It stays out of the sitemap and the menu's suggestions. New exports: `NOT_FOUND_PATH`, `isNotFoundPage`, `notFoundPageDoc`, and `SiteRenderer`'s `notFound` prop.
