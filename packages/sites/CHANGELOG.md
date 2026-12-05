# @marktiderman/genesis-sites

## 0.9.2

### Patch Changes

- 858e651: The Form section (`form-embed`) takes optional `params`: up to six name and value pairs that one form reads as its link on each page. A framed form gets them in its URL's query, where a parameter the host's resolver already set wins; a form drawn on the page passes them as `<Form linkParams>`, so a choice question with `props.prefill` starts picked, and the page loads the form stylesheet for it. `SiteEditor` takes `onPageChange({ id, path })`, called with the page the editor has open.

## 0.9.1

### Patch Changes

- Updated dependencies [fd2f186]
  - @marktiderman/genesis-config@0.14.0

## 0.9.0

### Minor Changes

- 6a80937: First-party, server-side analytics. `handleSiteRequest`'s new `analytics` option makes every live page send a small beacon to its own `/_gs/e` (a page view, and clicks on `data-gs-event` links, outbound links and downloads), handed to the host's `collect`. A new entry, `@marktiderman/genesis-sites/analytics`, forwards events to GA4 (Measurement Protocol) and Meta (Conversions API): `forwardEvent`, `ga4Request`, `metaRequest`, `beaconEvent`, `readBeacon`, `visitorId` (a daily hash, nothing stored on the device), `hashEmail` and `hashPhone` (as Meta normalises them; GA4 gets its own normalisation), and `sendsGpc`. Personal data goes only with the person's consent: email and phone hashed, the IP address and browser as they are; Meta gets only events with consent and nothing under Global Privacy Control. A beacon reaches `collect` only from the site's own pages (by `Origin` and `Sec-Fetch-Site`), as sent and at most 2 KB. The page's loader sends the page address with only its campaign tags (`utm_*`, `gclid`, `gbraid`, `wbraid`) and links without their query or fragment, but `collect` gets the beacon unfiltered: `beaconEvent` keeps only the campaign tags (`campaignPath`) and drops the referrer's and the link's query and fragment, so a host that stores beacons itself filters them the same way. No third-party script, and the Content-Security-Policy is unchanged.
- ae1056f: Pages get show dates: `showFrom`/`showUntil` on a page's root props, set in the editor's Publish tab. Outside its window, a published page is as if it weren't there (the 404 page, and out of the sitemap); the editor's preview still shows it. The page, its 404 answer and the sitemap are cached only until the next boundary (`s-maxage` up to it, with no `stale-while-revalidate`), so the switch needs no publish and no purge. `handleSiteRequest` takes a `now` clock. A publish refuses an end before its start, and show dates on the home page, the 404 page or the post page, and warns when the menu links a page with show dates (a broken link outside them). New exports: `isPageShown`, `nextPageBoundary`, `pageWindow` and `pageWindowProblems`.

### Patch Changes

- 633b78f: Site editor fixes from a walk-through:

  - The canvas lays a page out at the device's width (desktop 1280, tablet 768, phone 390) and scales it to fit; the device toggles work, and the section toolbar stays readable.
  - A list item still being filled in no longer shows a raw validation error: the rest of the section draws, with a note naming the unfinished item; problems read in plain words ("Items › 3 › Question: fill this in.").
  - The Photo grid and Logo row start with sample pictures drawn inline instead of broken images; the check flags a sample picture left in a section.
  - A form section picks from the host's forms (`listForms`), and `checkSite`/`publishSite` flag a form that doesn't exist.
  - The app chooses what those two checks do (`checks: { sampleImages, missingForms }`): block, warn or off; left out, they warn.
  - A Blog page template (the post page with its Post section and the latest posts).
  - The editor's panels follow the theme's light and dark tokens; check messages drop developer terms; a page titled with the site's name isn't named twice in its title.
  - Form embeds served over http from this computer are framed, for local development.
  - genesis-ui: `BreadcrumbLink` with `asChild` renders its child instead of nesting an anchor.

- 55de218: Site builder: sample content is flagged until it's replaced, and the editor shows what the live page shows.

  - A section added in the editor from a preset of made-up content (a timetable, a map, prices, a team, downloads, quotes, numbers, steps, a hero's "Say what you do") is sample content: the publish check holds it until it's edited or hidden, as it already did for a template's sample sections. Presets say so with `sample: true`; `nodeFromPreset` marks their nodes too. A section stays flagged through a save and a reopen, until it changes.
  - In a sample section nobody has edited, the text fields show the sample as a greyed hint: a click starts empty and typing replaces it, instead of landing in the middle of it. The Photo grid's sample photos ask for alt text with a hint instead of a stored "Describe the photo".
  - The canvas no longer draws a preset's copy a page doesn't have: a hero with no subtitle, or a footer with no links, looks in the editor as it does live.
  - The one-page starter's header is the one with a menu, so a page added to the menu shows in it.
  - On a landing page, the sample content message says the landing page can be deleted to publish the rest of the site.

- 31f1f9f: Site builder, second walk:

  - A release keeps the brand it was published with, so a brand change goes live with the next publish and a rollback brings back the old look. The publish panel says when the look has changed since the live release.
  - Images from a local stack's storage (http on this computer) load.
  - The README's Vite note pre-bundles `react-dom/server`.
  - The image picker clears an old problem when you switch tabs or files, and names a library file that has no thumbnail.
  - A section reopens as its layout's preset, so the Outline keeps the layout's name.
  - A page keeps its undo history when you open another page and come back.
  - The menu's add buttons say what they do.
  - A new Look section in the Pages tab links to the host's brand settings (`brandSettingsHref`).
  - A section in the Add list is no longer a button inside a button.
  - A section's toolbar on the header sits above it, off the header's buttons; a section at its limit in the Add list keeps readable text.
  - The Outline names the page's areas Header, Page and Footer, in that order.
  - The editor's Preview draws drafts again: the editor is the viewer.
  - A brand colour that's too light to read as text stays the brand's colour for fills, rings and large display. Where it's used as text, it's darkened (or lightened, in dark mode) until it reads at 4.5:1 on both the page and the muted fill (`--primary-text`). A heading's highlighted phrase uses `--primary-display`: the true colour wherever it reaches 3:1, else the nearest shade that does.

- 63e036f: Editor: the component drawer's Add button keeps a 44px minimum width, so a long section label no longer shrinks it below the touch target.
- 63e036f: Show dates: a page's cache never outlasts its next show date. The lifetime rounds down to whole seconds (0 under a second), is measured when the response goes out rather than when the request came in, and keeps the usual header only when its stale allowance also ends before the date; otherwise it is capped with no stale serving (pages, the 404 answer, a prefix redirect over a hidden page, and the sitemap). The publish check now warns about a menu link to a dated page written with a trailing slash or capitals (`/SALE/`). The docs say the no-purge guarantee covers what the package answers: with the default `unknownPath: "fall-through"` the host's own 404 and its cache are the host's.

## 0.8.0

### Minor Changes

- df41afa: An editable 404 page per site: the site's page at `/404` (`NOT_FOUND_PATH`), made in the editor's new Page not found section (from `notFoundPageDoc()`) and edited with the site's sections. With `unknownPath: "not-found"`, `handleSiteRequest` serves it for every unknown path, and at `/404` itself, with status 404, `noindex`, no canonical URL or structured data; a site without one keeps the built-in "Page not found" text. It stays out of the sitemap and the menu's suggestions. New exports: `NOT_FOUND_PATH`, `isNotFoundPage`, `notFoundPageDoc`, and `SiteRenderer`'s `notFound` prop. No other page can take `/404`: Add page and a new address refuse it (`pathProblems`, with `notFoundPage: true` for the 404 page itself). And a host can choose where landing pages go on a site that hasn't chosen: `SiteEditor`'s `landingDirectory` (and `defaultDirectory` on `createLandingPage`, `moveLandingPage` and `setLandingDirectory`, `landingDirectory(site, fallback)`); `/go` stays the default.
- 2b3348d: A redirect can match everything under its old address (`match: "prefix"`, so `/people` takes `/people/ana`), optionally keeping the rest of the address (`keepRest`). A page or post under the prefix still shows, an exact redirect beats a prefix one, and the longest prefix wins. A redirect to a site path keeps the query string. The editor's redirect dialog gets a Matches choice and a "Keep the rest of the address" option. A release refuses a prefix redirect from `/`, one that points into its own prefix, and `keepRest` on an exact redirect. New exports: `matchPrefixRedirect`, `isUnderPrefix` and `RedirectMatch`.

  A publish (and the Redirects editor) refuses redirects that loop through each other as the handler follows them, an address that grows on every hop included (`redirectLoops`). The rest of the address a prefix redirect keeps is escaped segment by segment, and the destination's own query and fragment stay after it.

- fa026f5: A Redirects section in the site editor (Pages tab): list, add, edit and remove the site's redirects, permanent (301) or temporary (302). The destination comes from a picker of the site's pages and landing pages plus the places the host passes as `SiteEditor`'s new `destinations` prop (`{ group, label, path }`), or any other link. It refuses an address a page or another redirect has, the home page and reserved paths, and a destination that redirects again; adding one points earlier redirects to its address straight at its destination. Redirects already on a site show up there and stay editable. The publish check no longer warns that a redirect to a reserved path (the host app's, such as a form) goes to a missing page. New exports: `redirectDestinations`, `redirectFromProblems`, `redirectToProblems`, `upsertRedirect`, `removeRedirect`, `RedirectDestination`, `RedirectContext`.

  - A redirect cannot start from `/404`, since that is the site's 404 page.

- e00ad88: Section options. Eyebrows on `cta`, `faq`, `testimonials`, `gallery`, `logos`, `stats` and `rich-text`. A highlighted phrase in a heading (`headingAccent` on `hero`, `cta` and `rich-text`; `withAccent` and `HeadingAccent` for sections of your own). Figures in the hero (`stats`, two to five). A `split` variant of `rich-text` (heading left, copy right). Two `cta` variants: `image-bg` (over an image behind a scrim) and `sticky` (a bar fixed to the bottom on phones). Included and not-included lists on `features` (`compare`, with or instead of items), and an `anchor` per `features` item and `pricing` plan. Rich-text FAQ answers: `faq` is now version 2, and version 1's plain answers move on read (`answerToRichText`); a site saved by this version needs it to render. The header's `tagline`, `ctaShortLabel` and `drawerContact`; the footer's `cta` and a `{year}` token in `copyright`.
- bb51a94: Structured data for a business and its questions. `seo.localBusiness` on a site (a schema.org LocalBusiness type, address, telephone, email, founding date, price range, geo, opening hours and the extra `pages` that carry it) adds that business's JSON-LD to the home page and those pages, with the organization's logo and `sameAs`. A page's visible `faq` sections become one `FAQPage`. New exports: `localBusinessJsonLd` and `faqPageJsonLd`.

  The editor's Pages tab gets a Search and sharing section that edits all of `site.seo` but the share image (set per page in the Publish tab): the title pattern, the description, keeping the site out of search, the organization's name and profile links, and the business at an address with every field above and the pages that carry it. It keeps the organization's logo and the business's picture as they are.

### Patch Changes

- e871241: Importing posts: a post imported as a draft keeps its date and goes live under it when first published (migration `0003_genesis_sites_post_dates.sql` adds `site_posts.imported_published_at`, and `publish_post` uses it), in the database and the in-memory store alike. `import_posts` checks that a date is real and from 1970 on before it brings a later one back to now.

## 0.7.6

### Patch Changes

- Updated dependencies [c9541ac]
  - @marktiderman/genesis-config@0.13.0

## 0.7.5

### Patch Changes

- Updated dependencies [02a51b9]
- Updated dependencies [11219ef]
- Updated dependencies [8f49de2]
- Updated dependencies [4acea0b]
- Updated dependencies [ec8a3ba]
- Updated dependencies [22bfd48]
  - @marktiderman/genesis-config@0.12.0

## 0.7.4

### Patch Changes

- 4b7af48: Depends on `@marktiderman/genesis-config` (the new name of `@marktiderman/genesis-features`)
  instead of genesis-features. No change to what the package exports. `@marktiderman/genesis/features`
  now re-exports genesis-config.
- Updated dependencies [818908b]
- Updated dependencies [4b7af48]
- Updated dependencies [f4e39b1]
- Updated dependencies [6c40ccc]
- Updated dependencies [95bab84]
- Updated dependencies [71cb0e2]
  - @marktiderman/genesis-config@0.11.0

## 0.7.3

### Patch Changes

- 13f6d59: The peer range on `@marktiderman/genesis-ui` now takes 3.x as well as 2.x (`>=2.x <4.0.0`), so this package works with genesis-ui 3 without a new major of its own.
- Updated dependencies [13f6d59]
  - @marktiderman/genesis-features@0.9.1

## 0.7.2

### Patch Changes

- Updated dependencies [3dc9f4c]
  - @marktiderman/genesis-media@0.3.0

## 0.7.1

### Patch Changes

- b6f4de1: The optional `@puckeditor/core` peer now accepts 0.24 as well as 0.23 (`^0.23.0 || ^0.24.0`). The editor source is unchanged from the version tested on 0.23, and CI builds and tests it on 0.24.0. Puck 0.24 lists no breaking changes (new field types, field groups and tabs, an opt-in drag handle, and fixes), so an app on 0.23 keeps working and can move to 0.24 when it likes.

## 0.7.0

### Minor Changes

- 0e15a65: Landing pages get their own place in the site editor, on the same builder. The Pages tab has a
  Landing pages section listing the site's `landing` pages (address, Published or Draft), with
  **New landing page** (a title and an address; the landing page from the brand at
  `<directory>/<address>`, opened in the same canvas, not added to the menu), a new address within
  the directory (the old one redirects) and delete. The directory is a new optional site setting,
  `SiteDoc.landing.directory` (default `/go`, `DEFAULT_LANDING_DIRECTORY`; never `/`); changing it offers to
  move the landing pages under the old one, with redirects. Landing pages are edited, checked,
  previewed and published like any page, in the same release.

  A one-click landing site's home page (`/`, kind `landing`) stays among the pages. The Add page
  dialog no longer offers the landing template: landing pages come from New landing page.

  Upgrade every app that edits a site at once: an older genesis-sites drops `landing` when it saves
  the site document, so the directory would fall back to `/go`.

  New in the root: `DEFAULT_LANDING_DIRECTORY`, `LANDING_SLUG`, `isLandingPage`, `landingDirectory`, `landingPath`,
  `landingSlugOf`, `landingSlugProblems`, `landingDirectoryProblems`, `landingPages`,
  `landingMoves`. New in `/editor`: `createLandingPage`, `moveLandingPage`, `setLandingDirectory`,
  `LandingDirectoryError` (what moved before a directory change stopped),
  and `movePageInList` takes `{ within }` to reorder a subset of the pages. The Pages list and the
  menu editor's suggestions now leave landing pages out. No database change: each landing page's
  path is checked by the existing page functions.

## 0.6.2

### Patch Changes

- Updated dependencies [234414b]
  - @marktiderman/genesis-features@0.9.0

## 0.6.1

### Patch Changes

- 6996d4a: A new theme role, `primary-text`: the primary as text or an icon on the page, readable for every brand.

  `primary` is a fill colour, and a light brand primary (a gold `#FFC402` on white is 1.6:1) made every link, active tab, stat and icon coloured with `text-primary` unreadable. `--primary-text` (the `text-primary-text` class on web and in the NativeWind preset) is now declared in both modes for every brand: the primary where it reads at 4.5:1 on that mode's background, otherwise the primary's hue darkened (light mode) or lightened (dark mode) until it does. The gold above becomes `#947100` (4.54:1) on white. Genesis's own indigo already reads, so nothing changes for the default theme.

  - **design-system:** `brandRoleVariables`, `themeFromBrand`, the NativeWind preset, `themes/genesis.css`, the Tailwind v4 bridge and the design-system colour engine all emit `--primary-text`. A brand can pick the exact shade with the new optional `primaryText` and `dark.primaryText` fields. `brandContrastProblems` checks primary text on the page at 4.5:1.
  - **ui, ui-native, chat, forms, sites, support:** components that coloured text or icons with `text-primary` now use `text-primary-text`. Fills (`bg-primary`), borders and rings are unchanged. `brandThemeStyle` and the sites theme set `--primary-text` too.

  `themes/genesis.css` declares `--primary-text: var(--primary)`, so an app that sets only `--primary` in its own CSS looks exactly as before. If that primary is light, set `--primary-text` beside it (or take the role variables from `brandRoleVariables` / `themeFromBrand`) and drop any app-side "readable primary" token. Use `text-primary-text` in your own screens wherever you colour text with the primary.

## 0.6.0

### Minor Changes

- fcf81d4: Opt-in brand roles, backward compatible: `CanonicalBrand` gains optional `dark` (dark-mode roles that `brandRoleVariables`, `resolveTokens` and sites themes resolve from), `signal`, `accents` (`--brand-accent-<name>`, `theme.accents`), `gradients.primary` (`--brand-gradient-primary`, `theme.buttonGradient`) and `typography.display` (`--font-display`, `--font-weight-display`, `--font-numeric-display`, `theme.display`). New `brandExtraVariables`, `brandGradientCss` and `useOptionalTheme`. `Button` / `NativeButton` gain `variant="gradient"` (falls back to the primary), and new `TierBadge` / `NativeTierBadge` take a tone from `accents`. A brand that sets none of these renders exactly as before.

### Patch Changes

- Updated dependencies [5813132]
  - @marktiderman/genesis-features@0.8.2

## 0.5.3

### Patch Changes

- 00ac05c: Text links (footer, cards) are 44px tall on a touch screen, up from 24px.

## 0.5.2

### Patch Changes

- d2b8125: Blocks pass the app's own checks as soon as `genesis add` copies them in.

  - genesis-supabase: the `genesis-apple-revoke` function writes the PEM armour as `-{5}BEGIN PRIVATE KEY-{5}`, so gitleaks' private-key rule no longer flags it in every app that installs the account block. It reads keys exactly as before. The pgTAP tests the `events` and `support-feedback` blocks copy are tagged with those blocks' ids (`@feat:events`, `@feat:support-feedback`), the features the app registers.
  - genesis-sites: the pgTAP tests `genesis add sites` copies are tagged `@feat:sites`, the feature the block registers, not `sites-store` and `sites-blog`, which an app doesn't have. `pnpm features check` passes after the add.
  - genesis-cli: a test reads every block in the workspace as `genesis add` ships it and fails on a `@feat:` tag the app wouldn't register (the block's own id, or a block it requires), or on a file gitleaks' private-key rule matches.

## 0.5.1

### Patch Changes

- Updated dependencies [eeedad0]
- Updated dependencies [6e306e1]
- Updated dependencies [b564bfd]
  - @marktiderman/genesis-features@0.8.1
  - @marktiderman/genesis-media@0.2.0

## 0.5.0

### Minor Changes

- 1ed0cba: Package layers. Every package's package.json now says where it sits: `genesis.layer`
  (`foundation`, `primitive`, `module` or `tooling`), `genesis.group` (`core`, `data`, `ai`,
  `forms`, `collaboration`, `shells` or `modules`) and, on the foundation packages, `essential`.
  Dependencies only point down, and the repo's CI fails when one doesn't (docs/PACKAGE-STRATEGY.md,
  "Layers").

  - genesis-features: `PackageMeta`, `ModuleMeta`, `PACKAGE_LAYERS`, `PACKAGE_GROUPS`,
    `readPackageMeta` and `packageLayerProblems` (also from `/blocks`). The feature `layer` that
    meant one component is now `"element"`; `"primitive"` is still accepted as its deprecated name,
    and `findFeatures(…, { layer: "element" })` finds both, until the next major.
  - genesis-sites, genesis-support and genesis-product are modules: each declares a
    `genesis.module` card (name, summary, blocks, schema, install line, docs) and ships a
    `SKILL.md`. genesis-product gains a `product-board` block (`genesis add product-board`), and
    marks `/node` and its `genesis-product` bin as tooling.
  - genesis-cli: `genesis features find --layer element` (`--layer primitive` still works).

- c2ba64f: Sites render from the brand's design system. `SiteBrand` takes `designSystem` (`{ id, density?, corners?, motion? }`) and an optional `colors.secondary`; `siteTheme(brand, theme, { designSystem })` themes through genesis-design-system's `themeFromBrand`, uses the colour engine's roles and contrast pairs when the design system has surfaces, and reports `theme.designSystem`. Sections draw tokens: heading sizes from the fluid ramp (the hero can reach the design system's display size instead of stopping at 60px), heading weight, tracking and case by font class, eyebrows and lead copy, section padding by density, same-surface neighbours sharing their padding instead of doubling it, corners and button corners, a photo filter, the least wash over a photo that keeps text at 4.5:1 (instead of 80%), and a scroll-driven reveal below the fold that skips the hero and honours reduced motion. Each rule falls back to today's value, so `classic@1` (the default) renders exactly as before and keeps its release hash; the markup gains only `data-gs-size`, `data-gs-text`, `data-gs-spacing` and `data-gs-scrim` hooks and a tokenised button radius. Swapping design systems changes only the theme's variables, never the HTML. `/templates` adds the `forge@1` and `studio@1` design systems (`industryDesignSystems`, to register with `registerDesignSystem`) and `IndustryTemplate.designSystems`. `FONT_CHOICES` and the self-hosted font list now come from genesis-design-system (still exported here).
- e7c4e20: The core is neutral: no section, preset, default, example or doc names an industry. The team presets show a person and their role, the timetable's presets a session and its host, and the timetable reads "sessions" where it said "classes" (its table caption, the type legend's name "Session types", the phone day picker's legend). A new optional `labels` prop (`{ items, types }`, default "sessions" and "Session types") sets those nouns per timetable, with no version bump; the fitness template sets "classes" and "Class types". `exampleBrands` are now "Riverside Works" and "Hilltop Collective". Industry flavour moves to a new `/templates` entry: `industryTemplates` and a first `fitness` template, plain data on the sections' own preset shape (presets per section, a sample brand and message), with no code paths. Stored timetables are unchanged: the older host key still renders and still moves into `host`.
- 176bb8b: Responsive images through genesis-media. `handleSiteRequest` and `SiteRenderer` take `imageUrl` (an `ImageUrlBuilder`, such as `supabaseImageUrl({ url })`); with it every section image gets a `srcset` no wider than the file and `sizes` for its layout (capped at the 1280px column). The default is pass-through, so images load from the same URLs as before; `sizes` is now sent only with a `srcset`. Only the page's first large image (a hero, a post cover, a half-width photo) loads eagerly at high priority; every other image loads lazily, and the header logo loads at once at normal priority. `RenderContext.media` carries the builder and that claim. `Image` takes an optional `phone` crop (shown under 640px through `<picture>`, with its own focal point) and `placeholder` (a small base64 data URI, shown while the image loads). `/import`'s guard, fetch and sniffer now come from `@marktiderman/genesis-media/server`; its exports are unchanged.
- 5e0b4c0: Published sites load every font, style and script from the site itself.

  - Fonts are self-hosted. Each font choice is served from `/_gs/` as latin woff2 files (the weights it lists), declared with `@font-face` and `font-display: swap` in the page's inline style, and the heading font is preloaded. Google Fonts is gone from the page and from the Content-Security-Policy (`font-src 'self'`). The files come from `@fontsource/*` at build time; their OFL licences ship in `dist/assets/fonts/LICENSES.txt`. They add about 1.1 MB (base64) to the server bundle, in a chunk loaded only on a font request; that chunk ships without a sourcemap.
  - New font choices: Barlow, Barlow Condensed, Oswald, Roboto Condensed and Bebas Neue. Bebas Neue has one weight, so it is a heading font only: `bodyFont` (and a brand's `fonts.body`) is now `BodyFontChoice`, which leaves it out.
  - A new publish check, `asset-host`: an image, file or brand logo that loads from a host other than the site and the store's asset origin is a warning, and an error on a site with `images: "own"`. That site's `img-src` narrows to `'self' data:` plus the store's asset origin. `SiteStore.assetOrigin` names that origin (the Supabase store's is its storage origin), `PublishOptions.assetOrigins` adds more (pass the same list to `handleSiteRequest`'s `assetOrigins`), and `checkPost` takes the same options as a third argument. Sites without `images: "own"` keep `img-src 'self' https: data:`.

  Breaking, for code that used them: `googleFontHref` and the `fontHref` renderer prop are removed, `FontInfo.google` is replaced by `id`, `family` and `weights`, and the handler's `fonts` option is now a boolean (`false` loads no font files).

### Patch Changes

- e34d9c4: Fix CodeQL alerts. Sites: `checkHtmlOutline` skips `<script>` and `<style>` content with one linear, case-insensitive pass that matches end tags like `</script >`, instead of regex stripping; `absoluteUrl` trims trailing slashes without a backtracking regex. Switchboard (gitdata): single-quoted frontmatter escapes backslashes before quotes (and reads `''` as `'`), and the `# Title` heading match is linear and no longer expands `$&` in a new title.
- 84dc6c8: Package housekeeping, no code changes. genesis-ui and genesis-design-system ship a README (their
  npm pages were empty). chat, collab, native, notifications, sites and supabase ship the MIT
  LICENSE. core, design-system, ui, ui-native, the umbrella and genesis-cli export
  `./package.json`, so tools can read a package's metadata through `exports`. genesis-switchboard's
  repository folder is now `packages/switchboard` (the package name is unchanged). genesis-studio and
  genesis-forms-studio no longer call themselves a "workspace", which in Genesis means where the
  viewer is working.
- Updated dependencies [6eb984b]
- Updated dependencies [b11005b]
- Updated dependencies [b028861]
- Updated dependencies [176bb8b]
- Updated dependencies [60f8f0d]
- Updated dependencies [222df94]
- Updated dependencies [c9b2640]
- Updated dependencies [4240f39]
- Updated dependencies [c0c573f]
- Updated dependencies [37972e2]
- Updated dependencies [1ed0cba]
- Updated dependencies [f9a11f2]
  - @marktiderman/genesis-features@0.8.0
  - @marktiderman/genesis-media@0.1.1

## 0.4.1

### Patch Changes

- b8b760f: The site editor no longer crashes in a production build with "Could not find component config for footer". The section registry's registrations are split into shared chunks, which `sideEffects` didn't list, so a bundler dropped those it saw no use for (the footer among them). The chunks are now marked as having side effects.

## 0.4.0

### Minor Changes

- 9a254df: The `schedule` section's sessions take `host` (shown as "with …"). `coach` is still accepted and still rendered when `host` is left out, but it is deprecated: the editor no longer shows it, and the section is now version 2, whose migration moves a session's `coach` into `host` (when `host` is empty) on read, in the editor and on publish. A node saved at version 2 can't be read by an older genesis-sites, which reports it as newer.

  The editor hides any prop marked `.meta({ deprecated: true })`, and opens a node at its section's current version (the section's migrations run first), so an edit saves today's fields.

  Behaviour change: the default `emptyText` is "Nothing scheduled" (was "No classes"); a site that set its own keeps it.

  Features: sites-sections

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

- Updated dependencies [9a254df]
- Updated dependencies [9a254df]
  - @marktiderman/genesis-features@0.7.0

## 0.3.3

### Patch Changes

- Updated dependencies [7cdf0fe]
  - @marktiderman/genesis-features@0.6.0

## 0.3.2

### Patch Changes

- Updated dependencies [bc5a348]
  - @marktiderman/genesis-features@0.5.0

## 0.3.1

### Patch Changes

- Updated dependencies [d67b516]
  - @marktiderman/genesis-features@0.4.0

## 0.3.0

### Minor Changes

- 1bc3e37: Add the visual editor, `@marktiderman/genesis-sites/editor`: `<SiteEditor siteId store brand forms? assets? onPublish? />`.

  - The Puck config is generated from the section registry: fields from each section's JSON Schema (text, textarea, rich text, links, the image picker, selects for variants and enums, lists, slots), one Add-picker entry per preset grouped by category, and each section's `limit` enforced in the picker.
  - The canvas is an iframe drawn by the sections' own renderers with the site stylesheet and the brand's theme; Preview runs the real `/web` request handler in a sandboxed frame.
  - Pages panel: open, add (blank, the landing page from the brand, the starter site's pages), change an address (a 301 is written; reserved paths are refused), delete, and the header menu. Reordering uses the store's optional `reorderPages`.
  - Autosave by compare-and-swap (`Autosaver`): edits made during a save or a conflict are kept; a conflict offers loading the other version or keeping yours. Undo and redo come from Puck's history.
  - Publish panel: the publish checks (errors block), preview, publish with a note, release history and rollback, and per-page SEO (title, description, share image, noindex).
  - Image picker over the store's `putAsset` (or the host's upload), with alt text required unless the image is decorative.
  - Styled with Genesis UI through Puck's overrides. Puck (`@puckeditor/core` ^0.23) is an optional peer dependency: install it where the editor runs. Apps import everything from `/editor`; the root, `/web` and `/sections` never load it.

### Patch Changes

- 7765add: The site editor no longer saves over another editor's work after a publish: a change made while publishing is saved on the new revision only when the store still holds what the publish left; otherwise it meets the conflict dialog. While a publish runs (or in view-only mode) the Add, Up, Down and Remove buttons and the menu editor are off too. A slot inside an object or a list item is reported as "can't be edited here" instead of being treated as a top-level slot.
- e4f1d0a: Editor fixes from review:

  - `@puckeditor/core` is an optional peer dependency instead of a dependency: install it where `/editor` runs. The root, `/web`, `/sections`, `/supabase` and `/blocks` never import it.
  - A publish no longer re-saves every draft: `migrateNode` reports a change only when a node's version or variant moves or a migration step changes its props, compared by content (`stableHash`), not by key order or zod's defaults. `migratePage` and `migrateSite` always return the parsed nodes. The editor saves the parsed page, `Autosaver`'s default `equals` is `stableHash`, and placeholder detection ignores key order and empty values.
  - While a publish runs, the canvas is read-only and autosave is paused (`Autosaver.pause()` and `resume()`); afterwards the editor adopts the new revisions and saves what waited.
  - Unmounting with unsaved changes saves them, best effort. `onDirtyChange(dirty)` tells the host when there are unsaved changes, so it can ask before a route change.
  - `readOnly`: view only, with no Add picker, page actions, Publish or Roll back, no autosave, and a "View only" note.
  - "Load their version" keeps the header's and footer's sample sections marked as samples.
  - The canvas's fallback theme uses the design system's default brand, and library images get the same address check as links.

## 0.2.0

### Minor Changes

- 2586999: Sites V1: the sections, blog and import a real multi-page site needs.

  - Seven new sections, each with variants, presets, a JSON Schema for the editor, and axe checks: `schedule` (a weekly timetable: an accessible table on wider screens, a day picker that needs no script on a phone, chips per class type, empty slots said aloud), `team` (photo, role, credentials, a long bio that opens in place, a quote, a link to a person's page), `blog-list` and `post-body` (the blog), `map` (OpenStreetMap or Google Maps behind a click: no provider frame on the page until the visitor asks, a picture and the address until then, and the page's Content-Security-Policy frames only that provider), `timeline` (an ordered programme) and `file` (downloads that say their type and size).
  - Inside existing sections: `Link` takes `external` (an outbound booking link: http(s) only, `rel="noopener noreferrer"`, `data-gs-outbound`), `target` and an analytics `event`; pricing takes plan groups with their own headings and anchors, up to 12 plans each; features takes a `steps` variant and `numbered`, with a button and a note per item; logos takes text badges and a `trust-bar` variant with a short claim.
  - The blog: `PostDoc`, a post page kind (`post`, the template every post renders in: the index at its path, each post at `<path>/<slug>`), pages of posts (`?page=`), `Article` JSON-LD, `og:type` article, a breadcrumb, sitemap entries and `rss.xml`. Stores gain `listPosts`, `getPost`, `savePost` (compare-and-swap), `publishPost` (checks alt text and headings, then publishes the checked revision), `unpublishPost`, `deletePost`, `listLivePosts`, `getLivePost` and the one-time `importPosts` (keeps slugs and dates; a post that fails a check comes in as a draft). Migration `0002_genesis_sites_posts.sql` adds `site_posts` (a draft and a published copy, RLS through `can_edit` and `can_view`) with `live_posts` and `live_post` for anon, and its pgTAP test.
  - Forms: the resolver also answers `{ kind: "mailto", email }`, a button that writes an email (nothing posted or stored), beside a genesis-forms form posted to the app's endpoint or another service's, and a hosted form.
  - `@marktiderman/genesis-sites/import` (Node): `importAssets(store, siteId, urls)` re-hosts an old site's images and PDFs behind a guard against server-side request forgery (http(s), ports 80 and 443, public addresses only, checked when the socket connects, every redirect checked, a size and time cap, the type from the bytes), and `rewriteUrls` points imported documents at the copies. `putAsset` stores a PDF under `sites/<site_id>/files/`.

  Features: sites-sections, sites-blog, sites-import, sites-renderer, sites-store

### Patch Changes

- fe8fca4: Sites and landing pages: the MVP of `@marktiderman/genesis-sites`.

  New package `@marktiderman/genesis-sites` (first version published by hand, see docs/RELEASING.md "A brand-new package"):

  - Core: zod 4 documents (`SiteDoc`, `PageDoc`, `SectionNode`, SEO, menus, redirects) in Puck's `{ root, content }` shape; `defineSection` and the section registry (one per process, frozen manifests, `sectionJsonSchema` and `sectionManifests` for the editor); `migrateNode` for props versions; SEO (meta, Open Graph and Twitter, canonical, sitemap.xml, robots.txt, JSON-LD for Organization, WebSite and BreadcrumbList, redirects on a page move); publish checks that block on the heading outline, alt text, brand colour pairs under 4.5:1 and template placeholders; the theme from the brand through design-system `themeFromBrand`; `landingPage`, `starterSite` and `onePageSite`; the `SiteStore` and `BrandSource` contracts and `createMemorySiteStore`.
  - `/sections`: 13 server-rendered sections on Genesis UI (nav, hero, features, CTA, testimonials, FAQ, pricing, logos, stats, gallery, rich text, form embed, footer), each with 2 to 4 variants and presets.
  - `/web`: `handleSiteRequest(request, { store, brand, siteId, reserved, forms })` returns a `Response`, or null for reserved and unknown paths so the host app answers. Redirects first, no hydration, an inline theme style, a Content-Security-Policy, `Cache-Control` and `Vercel-Cache-Tag: site:<id>`, preview with noindex and no-store. One script under 5 KB for the phone menu and plain HTML forms.
  - `/supabase`: `createSupabaseSiteStore`, over migration `0001_genesis_sites.sql` (the `genesis_sites` schema with RLS through the app's `can_edit` and `can_view` hooks, compare-and-swap drafts, publish, rollback, and `live_release` for anon) with its pgTAP test.
  - `/blocks`: `sitesBlock`, also declared under `genesis.blocks`, so `genesis add sites` installs the migration.

  `@marktiderman/genesis-ui`: `Band`, `BandLead` and `Display` (`@marktiderman/genesis-ui/band`), a full-bleed marketing band with surfaces and a display type scale, server-safe.

  Features: genesis-sites, sites-sections, sites-renderer, sites-store, sites-landing

- f8df732: A redirect can't start on one of the app's reserved paths: `save_site_draft` and `publish_site` refuse one (any case, with a query string or not), and `isReservedPath` compares case-insensitively. The README says to pass `reserved` to `handleSiteRequest` (anon can't read `reserved_paths()`) and that a public assets bucket needs random file names.
  A host that reserves `/` reserves the root page only, in the database as in `isReservedPath`.
- dc237f0: Review fixes for the V1 sections.

  - Preview needs a signed-in viewer: `handleSiteRequest` takes `viewer` (the viewer's user id) and, in preview without one, answers null before reading any draft, page or post. Drafts are never read as anon.
  - A failed read of the published posts no longer breaks the live page: the list renders empty (and logs), and a post that can't be read is not found.
  - The timetable tells class types apart without colour: each chip names its type in text, the legend lists every type the shown days use (described or not), and the outline tone is dashed where plain is solid. An unnumbered timeline marker shows a dot.
  - The contrast check adds a 3:1 warning for the brand's primary colour as a border or marker on the page.
  - `import_posts` publishes a post only when it asks for `published`; with no status it comes in as a draft.
  - `importAssets` names a file "file" when its URL has a malformed escape, instead of failing it.
  - An absolute logo link gets `rel="noopener noreferrer"`; pricing group and plan headings derive from the section's level.

- Updated dependencies [73fb1f5]
  - @marktiderman/genesis-features@0.3.0
