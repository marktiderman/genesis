---
"@marktiderman/genesis-core": minor
"@marktiderman/genesis-ui": minor
"@marktiderman/genesis-cli": minor
---

Site contents: every list an app has in one place, with no list written by hand, the way a SharePoint site has its "Site contents" and "Site settings".

- genesis-cli: `genesis registry build` also writes the site manifest, `site.json` beside the registry (`toSiteManifest`): each view is a list, one per table (its other views named on it), with its menu entries, routes, record views, actions and feature (exact when the code names it, else a marked guess), and each table with no view is a default list. `genesisRegistry()` serves it as `virtual:genesis/site` (an empty manifest before the first build) and reloads it when it changes. A view's literal `copy.title` is its registry node's `title`.
- genesis-core: the site model in `resource-view`. `defineSite` is the app's crafted layer (titles, descriptions, groups, hidden lists, the app's own plumbing patterns over `SYSTEM_PATTERNS`); `resolveSiteLists(manifest, site, visibility)` puts the manifest, that layer and an admin's choices (`SiteVisibility`) together, files plumbing and other schemas as `system`, and tells two lists with one title apart. `siteCounts`, `isSiteManifest`, `plainDescription`.
- genesis-core: `toDefaultView` shows a few telling columns (`defaultColumns`: what a row is called, its lifecycle, its date and when it last changed, up to five) rather than every field; an app's `columns` still win, and a contract with nothing that reads as a column keeps every field.
- genesis-ui: `<SiteContents manifest>` lists them in tabs (Lists, No view yet, System, Hidden) and hides or shows one list or many, controlled (`visibility`, `onVisibilityChange`) or kept in the browser (`useStoredSiteVisibility`); `<SiteSettings manifest>` is the site's settings page; `ListSettings` takes `siteVisibility` for a "Show in Site contents" switch under Navigation. Hiding is presentation only: a hidden list stays in the app, its menus and its access.
