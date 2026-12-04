---
"@marktiderman/genesis-sites": minor
---

A redirect can match everything under its old address (`match: "prefix"`, so `/people` takes `/people/ana`), optionally keeping the rest of the address (`keepRest`). A page or post under the prefix still shows, an exact redirect beats a prefix one, and the longest prefix wins. A redirect to a site path keeps the query string. The editor's redirect dialog gets a Matches choice and a "Keep the rest of the address" option. A release refuses a prefix redirect from `/`, one that points into its own prefix, and `keepRest` on an exact redirect. New exports: `matchPrefixRedirect`, `isUnderPrefix` and `RedirectMatch`.
