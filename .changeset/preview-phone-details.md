---
"@marktiderman/genesis-native": minor
---

The preview screen shows what this phone has: its installed build, the runtime a preview must be published for, and whose code runs now (`previewPhoneLines`). A phone that already runs a preview's newest update no longer reads the server's "no update" as the preview missing: Load the newest now says "You have the newest" instead of "isn't on this phone yet". When a newer update of the same preview was downloaded since the app launched and waits for a restart, it says "Preview ready" and offers Restart now; an older download that may not launch again never counts.
