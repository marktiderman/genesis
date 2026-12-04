---
"@marktiderman/genesis-extension": minor
---

The side panel on chosen sites, the active tab's address, and a Supabase session for extensions.

- `sidePanelOn(patterns, { path })` shows the side panel only on tabs whose address matches (Chrome match patterns or RegExps), following navigation, single-page navigation included, and tab switches. It works alongside `syncSidePanel` and keeps a path `openSurface` set. `matchesUrl` is the matcher on its own.
- `onActiveTabUrl(listener)` and React's `useActiveTabUrl()` follow the active tab's address in the side panel's window as it navigates or another tab is switched to. They read only the address.
- New entry `@marktiderman/genesis-extension/supabase` (`@supabase/supabase-js` is an optional peer, `>=2.81.0 <3`): `extensionAuthOptions()` keeps the session in `chrome.storage` with PKCE, `signInWithWebAuthFlow(client, { provider })` signs in through `chrome.identity.launchWebAuthFlow`, and `onExtensionSession(client, listener)` follows the session as it's signed in, refreshed or signed out in any page or the service worker. `useExtensionSession(client)` is in `@marktiderman/genesis-extension/supabase/react`.
- The Chrome fake (`/testing`) adds `sidePanel.setOptions` with `sidePanelFor(tabId)`, tabs you open, navigate, switch between and close (`onCreated`, `onRemoved`, and `hostAccess` to model host-only access), a scriptable `chrome.identity`, and storage that doesn't report a write of an unchanged value.
