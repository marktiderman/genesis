---
"@marktiderman/genesis-sites": patch
---

Show dates: a page's cache never outlasts its next show date. The lifetime rounds down to whole seconds (0 under a second), is measured when the response goes out rather than when the request came in, and keeps the usual header only when its stale allowance also ends before the date; otherwise it is capped with no stale serving (pages, the 404 answer, a prefix redirect over a hidden page, and the sitemap). The publish check now warns about a menu link to a dated page written with a trailing slash or capitals (`/SALE/`). The docs say the no-purge guarantee covers what the package answers: with the default `unknownPath: "fall-through"` the host's own 404 and its cache are the host's.
