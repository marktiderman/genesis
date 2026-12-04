# @marktiderman/genesis-extension

Build Chrome extensions (Manifest V3) with Genesis. Each extension writes only its own screens and actions; this package supplies the parts every one of them needs, done once and tested.

| Entry                                            | For                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| `@marktiderman/genesis-extension`                | the service worker, content scripts and extension pages                |
| `@marktiderman/genesis-extension/react`          | React pages (popup, side panel, options), with Genesis UI              |
| `@marktiderman/genesis-extension/testing`        | a working fake of the `chrome.*` APIs for vitest                       |
| `@marktiderman/genesis-extension/supabase`       | a Supabase session in an extension (`@supabase/supabase-js` is a peer) |
| `@marktiderman/genesis-extension/supabase/react` | `useExtensionSession` for React pages                                  |

## What's in it

- **Checked messaging.** `createRouter({ pages, content })` answers the extension's own pages and, separately, its scripts inside web pages. A hostile page can drive those scripts, so they may only send the few message types listed for them, and their handlers get only their own tab. `request()` throws the other side's error.
- **Settings.** `createPrefs(key, defaults)` stores settings in `chrome.storage.local`. Each write merges into the latest saved values under a Web Lock that every page and the service worker share, so two pages writing at once don't overwrite each other. A failed write doesn't block later ones. `subscribe` and React's `usePrefs` follow changes made from any page.
- **Three ways to open the main page.** `openSurface(tab, { page, mode })` opens it as a floating panel over the page, a top bar across it, or Chrome's side panel.
  - **Panel and bar:** the page sits in an iframe in a closed shadow root, whose host pins its own style against hiding and moving. The host and the page talk over a private `MessageChannel`. Nothing is ever posted to the page: the host offers the frame a fresh channel every 200ms, addressed to the extension's own origin (`chrome-extension://<id>`, which is where a `use_dynamic_url` page really loads), with a per-open secret. The surface page takes the first offer whose secret checks out once it calls `connectSurface()`, however late, and answers on it. Until it answers, the panel stays blank, so whatever else the frame shows first is never seen; with no answer in 30 seconds, it closes. Any later load of the frame (the page navigating it, or the surface reloading itself) closes it. The secret is minted by the service worker for each open and kept in `chrome.storage.session` (which content scripts and web pages can't read). It travels only in the host's offers, never on the frame, and the surface checks it against what the worker kept, then uses it up. Any page in a frame must be confirmed this way (its address can't opt out), so a surface a web page frames itself stays hidden, and `surface.ready` resolves `false` after 30 seconds. Await `surface.ready` before reading the tab or acting for the user. Call `connectSurface()` early, before awaiting data. `connectSurface()` returns the same surface however often it's called. The frame's address (its `params` and `tab`) is visible to the page in its Resource Timing, so don't put anything sensitive in `params`. A page can still draw over the frame to trick a click, so check `surface.visible()` (Chrome's IntersectionObserver v2) before a sensitive action.
  - **Side panel:** `syncSidePanel(mode)` hands the icon and the shortcut to Chrome, so it opens even right after the service worker wakes. `params` reach a side panel through its path, which Chrome may not have applied yet when a panel opens for the first time. Pass anything a side panel must have this time through `chrome.storage.session` instead.
  - **Side panel on chosen sites:** `sidePanelOn(patterns, { path })`, called at the top of the service worker, turns the side panel off for every tab and on for each tab whose address matches (`"https://example.com/*/items/*"`, any Chrome match pattern, or a RegExp, which matches anywhere in the address unless you anchor it), following each tab as it navigates, single-page navigation included, and as tabs are switched. It needs Chrome 114+, and the `tabs` permission or host access to those sites, so Chrome tells it the addresses; a tab on a site it can't read counts as not matching. With `syncSidePanel("side")`, the icon opens the side panel on a matching tab and does nothing on another one; `openSurface(tab, { mode: "side" })` falls back to the floating panel there. A tab keeps a path `openSurface` gave it until it leaves the matching addresses. `matchesUrl(url, patterns)` is the matcher on its own.
  - **Following the page from the side panel:** `onActiveTabUrl(listener)` (React: `useActiveTabUrl()`) gives the active tab's id and address now, and again each time it changes: the tab navigates (a single-page app's `pushState` included) or another tab is switched to. It follows the side panel's own window, or the `windowId` you pass. It reads only the address, never the page; a tab on a site it can't read (host access only, without `tabs`) comes with `url: null`. The floating panel and top bar have `surface.onPageChanged` instead.
  - **In the page itself:** `connectSurface()` says which of the three it is, closes it, and keeps a top bar as tall as its content.
- **An in-page bar.** `showPageBar(tabId, model)` draws a thin bar across a web page, such as "already in your library", with chips and buttons. It shrinks to a corner tab, is built from plain text in a closed shadow root, and reports its buttons back as `gx-page-bar` messages. Chips and buttons can carry a line icon (`check`, `download`, `captions`, `clips`, `chevron-down`, `chevron-up`, `close`) and a tooltip, a button can show only on hover (`reveal: "hover"`), and `density: "compact"` makes it one 32px row.
- **Native helper jobs.** `startNativeJob(host, message)` talks to a local helper (unpacked or private builds only) and supports progress, `waitFor("step")`, `answer("need-token", …)`, `post` and `close` (cancel). `pingNativeHost` checks the helper is installed.
- **Mac-aware shortcuts.** `shortcutKeys` and `<ShortcutKeys command="_execute_action" />` show "⌥ Option + ⇧ Shift + S" on a Mac, in the keys Chrome currently has for the command.
- **React, on Genesis UI:**
  - `<ExtensionSettings tabs={…}>` is a tabbed options page. The open tab is kept in the address (`#tab=`), and only that tab is rendered, so each tab loads its data when it's opened.
  - `<SurfaceModePicker>` chooses panel, bar or side panel.
  - `useLazyList` with `<LazyListFooter>` and `<ListSkeleton>` loads a long list a page at a time as it scrolls, with placeholders and Retry.

## Signing in with Supabase

`@marktiderman/genesis-extension/supabase` keeps a Supabase session in `chrome.storage` (an extension's service worker has no `localStorage`) and signs in through Chrome's own window with PKCE.

```ts
import { createClient } from "@supabase/supabase-js";
import {
  extensionAuthOptions,
  onExtensionSession,
  signInWithWebAuthFlow,
} from "@marktiderman/genesis-extension/supabase";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: extensionAuthOptions(),
});

// From a click in the side panel or the options page (never the toolbar popup):
await signInWithWebAuthFlow(supabase, { provider: "github" });

// In any page or the service worker: the session now, and whenever it changes anywhere.
onExtensionSession(supabase, (session) => console.log(session?.user.id));
```

- `extensionAuthOptions({ storageKey?, area? })` is `createClient`'s `auth`: the session in `chrome.storage.local` (or `session`, gone when the browser closes) through `chromeSessionStorage()`, the PKCE flow, refreshed automatically, and never read from the page's address. Before the first read or write it closes that storage area to content scripts (`setAccessLevel` `TRUSTED_CONTEXTS`), since `chrome.storage.local` is open to them by default and they run in pages a site controls: only the extension's pages and its service worker can read the refresh token. If Chrome can't close it, the session isn't read or written there at all. That covers the whole area, so a content script of yours that reads other keys in `local` should get them by message instead, or pass `trustedOnly: false` with `area: "session"`. supabase-js saves the session there on every sign-in and token refresh, and reads it from there each time, so every context with a client on the same key uses the newest refresh token.
- `signInWithWebAuthFlow(client, { provider, scopes? })` asks Supabase for the provider's address, opens it with `chrome.identity.launchWebAuthFlow`, and turns the code it comes back with into a session. Call it from the side panel, the options page or the service worker (a page can ask the worker with a message), never from the toolbar popup: Chrome's sign-in window takes the focus, which closes the popup and ends its script before the code comes back. Pass `authorizeUrl` (an address, or a function of the redirect address) to open your own instead. Tokens in the fragment (an implicit flow) are refused unless you pass `allowImplicitTokens`, since nothing binds them to this sign-in. Add the `identity` permission, and `chrome.identity.getRedirectURL()` (`https://<extension-id>.chromiumapp.org/`) to the project's allowed redirect URLs.
- `onExtensionSession(client, listener)` gives the session now and again whenever it changes, here or in another context (the service worker refreshed it, the options page signed in or out), which supabase-js doesn't report to a client by itself. It reads the saved session again on each change and never writes one back.
- `useExtensionSession(client)` (from `/supabase/react`) is the same in React: `{ session, ready }`.

## A minimal extension

```js
// background.js (the service worker)
import {
  createPrefs,
  createRouter,
  openSurface,
  syncSidePanel,
} from "@marktiderman/genesis-extension";

export const prefs = createPrefs("acme_prefs", { mode: "panel" });
prefs.get().then((p) => syncSidePanel(p.mode));
prefs.subscribe((p) => syncSidePanel(p.mode));

chrome.action.onClicked.addListener(async (tab) => {
  const { mode } = await prefs.get(); // not called in side mode: Chrome opens the side panel
  openSurface(tab, { page: "popup.html", mode });
});

createRouter({
  pages: { SAVE: async (message) => ({ saved: true }) },
  content: {
    "gx-page-bar": (message, { tab }) =>
      openSurface(tab, { page: "popup.html", mode: "panel", open: true }),
  },
});
```

```json
// manifest.json (the parts this package relies on)
{
  "manifest_version": 3,
  "permissions": ["activeTab", "scripting", "storage", "sidePanel"],
  "action": {},
  "background": { "service_worker": "background.js", "type": "module" },
  "side_panel": { "default_path": "popup.html?side=1" },
  "web_accessible_resources": [
    {
      "resources": ["popup.html"],
      "matches": ["<all_urls>"],
      "use_dynamic_url": true
    }
  ],
  "commands": {
    "_execute_action": { "suggested_key": { "default": "Alt+Shift+S" } }
  }
}
```

Build the pages with any bundler that handles several entry points (Vite works well), import Genesis's theme CSS in each page, and wrap the page in Genesis's `ThemeProvider` as any Genesis app does.

## Testing

```ts
import { installChromeFake } from "@marktiderman/genesis-extension/testing";

const fake = installChromeFake();
fake.nativeHost("com.acme.helper", (message, reply) => reply({ type: "done" }));
await fake.deliver({ type: "SAVE" }, fake.pageSender()); // as from the extension's own page
await fake.deliver({ type: "SAVE" }, fake.contentSender(7)); // as from its script in tab 7
fake.openTab({ url: "https://example.com/a" }); // tabs: navigate(id, url), activate(id), closeTab(id)
// installChromeFake({ hostAccess: ["https://example.com/*"] }) hides other sites' addresses, as Chrome does without `tabs`.
fake.sidePanelFor(1); // { enabled, path } as Chrome would apply them to tab 1
fake.webAuthFlow(() => "https://testextensionid.chromiumapp.org/?code=abc");
fake.uninstall();
```

## Chrome Web Store notes

- Keep `nativeMessaging` and any download code out of a store build. Store policy forbids downloading media from sites such as YouTube.
- Ask for broad page access (`<all_urls>`) as an optional permission, only when a feature that needs it is turned on.
- Send page addresses in request bodies rather than in URLs, and say so in the privacy policy.
