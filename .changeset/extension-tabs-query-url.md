---
"@marktiderman/genesis-extension": minor
---

`ChromeLike.tabs.query` takes `url` (a match pattern or a list), as Chrome does, and the Chrome fake filters on it: a tab whose address the extension can't read never matches.

The Supabase session store (`chromeSessionStorage`, `extensionAuthOptions`) now closes its storage area to content scripts before its first read or write (`chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })`), so a content script running in a site's page can't read the refresh token. If the area can't be closed, reads and writes fail rather than keep the token where content scripts can read it. This applies to the whole area: a content script that reads other keys in `chrome.storage.local` should get them by message, or pass `trustedOnly: false` and keep the session in `area: "session"`. `StorageArea` types `setAccessLevel`.
