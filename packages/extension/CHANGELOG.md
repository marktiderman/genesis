# @marktiderman/genesis-extension

## 0.3.0

### Minor Changes

- eb9ffa6: The side panel on chosen sites, the active tab's address, and a Supabase session for extensions.

  - `sidePanelOn(patterns, { path })` shows the side panel only on tabs whose address matches (Chrome match patterns or RegExps), following navigation, single-page navigation included, and tab switches. It works alongside `syncSidePanel` and keeps a path `openSurface` set. `matchesUrl` is the matcher on its own.
  - `onActiveTabUrl(listener)` and React's `useActiveTabUrl()` follow the active tab's address in the side panel's window as it navigates or another tab is switched to. They read only the address.
  - New entry `@marktiderman/genesis-extension/supabase` (`@supabase/supabase-js` is an optional peer, `>=2.81.0 <3`): `extensionAuthOptions()` keeps the session in `chrome.storage` with PKCE, `signInWithWebAuthFlow(client, { provider })` signs in through `chrome.identity.launchWebAuthFlow`, and `onExtensionSession(client, listener)` follows the session as it's signed in, refreshed or signed out in any page or the service worker. `useExtensionSession(client)` is in `@marktiderman/genesis-extension/supabase/react`.
  - The Chrome fake (`/testing`) adds `sidePanel.setOptions` with `sidePanelFor(tabId)`, tabs you open, navigate, switch between and close (`onCreated`, `onRemoved`, and `hostAccess` to model host-only access), a scriptable `chrome.identity`, and storage that doesn't report a write of an unchanged value.

- 2dc6e12: `ChromeLike.tabs.query` takes `url` (a match pattern or a list), as Chrome does, and the Chrome fake filters on it: a tab whose address the extension can't read never matches.

  `matchesUrl` (and so `sidePanelOn` and `tabs.query`) now matches a pattern's port as Chrome does: a pattern with an explicit port (`http://localhost:8080/*`) matches only that port, where it used to ignore it and match any port; a pattern without a port, or with `:*`, still matches any port.

  The Supabase session store (`chromeSessionStorage`, `extensionAuthOptions`) now closes its storage area to content scripts before its first read or write (`chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })`), so a content script running in a site's page can't read the refresh token. If the area can't be closed, reads and writes fail rather than keep the token where content scripts can read it. This applies to the whole area: a content script that reads other keys in `chrome.storage.local` should get them by message, or pass `trustedOnly: false` and keep the session in `area: "session"`. `StorageArea` types `setAccessLevel`.

## 0.2.3

### Patch Changes

- 13f6d59: The peer range on `@marktiderman/genesis-ui` now takes 3.x as well as 2.x (`>=2.x <4.0.0`), so this package works with genesis-ui 3 without a new major of its own.

## 0.2.2

### Patch Changes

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

## 0.2.1

### Patch Changes

- 9a254df: Each package declares what `genesis doctor` enforces for it in its package.json (`genesis.doctor`): "use X instead" rules such as `core/direct-data-access` (no `supabase.from` / `.rpc` in screens), `ui-native/lists-use-native-resource-view`, `forms-react/forms-use-genesis-forms`, `notifications/notify-through-notifier`, `chat/chat-uses-genesis-chat`, `studio/raw-tables-use-studio`, `studio-server/handler-on-server`, `supabase/client-from-genesis`, `native/app-root`, `connect/secrets-use-connect`, `extension/checked-messaging`, `features/no-env-feature-switches`, `support/feedback-uses-support` and `forms/server-check-on-server`, plus primitives for the catalog; packages with nothing to enforce say why. Apps get the rules on install, with no config. Every rule ships as a warning. `forms/server-check-on-server` and `studio-server/handler-on-server` (a server-only import in a `.tsx`/`.jsx` screen) skip route modules whose server code never reaches the browser: ones that export a `loader` or `action` (declared or in an `export { … }` list), call `createServerFn(`, or start with a `"use server"` directive (`clientLoader` and `loaderData` don't count); they become errors in a later minor release.

  Features: doctor-package-rules

## 0.2.0

### Minor Changes

- 85fa85e: Page bar: line icons on chips and buttons (`PageBarIcon`), tooltips (`PageBarChip.title`, `PageBarModel.titleTip`), a hover-only button (`reveal: "hover"`), a green "saved" lead (`leadTone: "success"`), icon-and-text marks (`bare` chips), the corner tab's accessible name (`collapsedTitle`), a 32px `density: "compact"`, and a × to shrink (`shrinkIcon: "close"`). All optional; a model without them draws as before, except the shrink control is now an SVG chevron instead of `▴`.

  `isFromExtensionPage` now requires the sender's address to be this extension's own (its static origin, or the per-session one `runtime.getURL` gives with `use_dynamic_url`), not any `chrome-extension://` address.

## 0.1.1

### Patch Changes

- 0156f89: The top bar starts as one 32px row with a light shadow, and `autoResize` reports the body's height, so a bar shrinks as well as grows. The small window `openSurface` falls back to carries the open's secret, and `surface.ready` is false for a `?tab=` window opened without it.
- 0156f89: Surfaces: a frame confirming its open secret only removes it if it still holds that secret (re-read, under a Web Lock where shared), so a reopen's new secret is never deleted. The floating panel's host lets the page's clicks through (`pointer-events: none`) until the surface is confirmed.
- 0156f89: Surfaces: each open's secret is stored under a key of its own (`genesis-extension:surface:<tab>:<nonce>`), and confirming a frame removes only that key, so a reopen's secret minted meanwhile is never deleted. A new open clears the tab's earlier secrets.
