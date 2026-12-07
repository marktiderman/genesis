---
"@marktiderman/genesis-core": minor
"@marktiderman/genesis-ui": minor
"@marktiderman/genesis-cli": minor
---

Site contents: every list an app has in one place, with no list written by hand, the way a SharePoint site has its "Site contents" and "Site settings".

- genesis-cli: `genesis registry build` also writes the site manifest, `site.json` beside the registry (`toSiteManifest`): each view is a list, one per table (its other views named on it), with its menu entries, routes, record views, actions and feature (exact when the code names it, else a marked guess), and each table with no view is a default list. `genesisRegistry()` serves it as `virtual:genesis/site` (an empty manifest before the first build) and reloads it when it changes, with the crafted layer (genesis.config.json's `site`, as `siteDefinition`) and, in `vite dev`, `setListsHidden`, which saves Site contents' switches to that file through the dev server (`/__genesis/site`, same origin only); `null` in a build. A view's literal `copy.title` is its registry node's `title`.
- genesis-core: the site model in `resource-view`. `SiteDefinition` (`defineSite`) is the crafted layer (titles, descriptions, groups, which lists are on, the app's own plumbing patterns over `SYSTEM_PATTERNS`); `resolveSiteLists(manifest, site)` puts it over the manifest, files plumbing and other schemas as `system` (off by default), and tells two lists with one title apart. `withListsHidden` and `listHiddenChange` write the switches; `siteCounts`, `isSiteManifest`, `plainDescription`.
- genesis-core: `toDefaultView` shows a few telling columns (`defaultColumns`: what a row is called, its lifecycle, its date and when it last changed, up to five) rather than every field; an app's `columns` still win, and a contract with nothing that reads as a column keeps every field.
- genesis-ui: `<SiteContents manifest>` shows the lists that are shown, filtered by type; Edit visibility opens an editor over every list (All, Shown, Hidden) with a switch per row and Show/Hide for many, saved together with Save (`onHiddenChange`; no editor without it) or dropped with Cancel; `<SiteSettings manifest>` is the site's settings page; `ListSettings` takes `siteVisibility` for a "Show in Site contents" switch under Navigation. Off is presentation only: a hidden list stays in the app, its menus and its access.
