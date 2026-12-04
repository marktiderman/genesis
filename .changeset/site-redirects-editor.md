---
"@marktiderman/genesis-sites": minor
---

A Redirects section in the site editor (Pages tab): list, add, edit and remove the site's redirects, permanent (301) or temporary (302). The destination comes from a picker of the site's pages and landing pages plus the places the host passes as `SiteEditor`'s new `destinations` prop (`{ group, label, path }`), or any other link. It refuses an address a page or another redirect has, the home page and reserved paths, and a destination that redirects again; adding one points earlier redirects to its address straight at its destination. Redirects already on a site show up there and stay editable. The publish check no longer warns that a redirect to a reserved path (the host app's, such as a form) goes to a missing page. New exports: `redirectDestinations`, `redirectFromProblems`, `redirectToProblems`, `upsertRedirect`, `removeRedirect`, `RedirectDestination`, `RedirectContext`.

- A redirect cannot start from `/404`, since that is the site's 404 page.
