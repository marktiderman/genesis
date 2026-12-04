---
"@marktiderman/genesis-sites": minor
---

Pages get show dates: `showFrom`/`showUntil` on a page's root props, set in the editor's Publish tab. Outside its window, a published page is as if it weren't there (the 404 page, and out of the sitemap); the editor's preview still shows it. The page, its 404 answer and the sitemap are cached only until the next boundary (`s-maxage` up to it, with no `stale-while-revalidate`), so the switch needs no publish and no purge. `handleSiteRequest` takes a `now` clock. A publish refuses an end before its start, and show dates on the home page, the 404 page or the post page, and warns when the menu links a page with show dates (a broken link outside them). New exports: `isPageShown`, `nextPageBoundary`, `pageWindow` and `pageWindowProblems`.
