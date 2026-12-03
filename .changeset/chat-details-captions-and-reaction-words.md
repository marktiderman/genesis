---
"@marktiderman/genesis-chat": minor
---

Native chat: the conversation details list you first as "You", so the members match the count under the name, and each round button (Search, Pin or Unpin, Scheduled) has its word under it. A bubble reads "1 reaction" for one, and a tapback chip reads "🎉, 2 reactions, including you" with a hint, its touch area the 44pt minimum. A pinned conversation's unread dot sits clear of its face. New optional copy keys (`reactionsOne`, `moreReactionsCountOne`, `reactionChip`, `includingYou`, `addReactionHint`, `removeReactionHint`, `searchCaption`, `scheduledCaption`) and `countText` for a `{count}` phrase with its singular.

The long press's lifted bubble sits exactly on the original, with its tapbacks where the original's are, with the reaction bar raised clear of them (`ChatContextOverlay aboveGap`, a new optional prop), and its tail no longer paints a page-colored block over the dimmed screen (`ChatBubbleShape floating`, a new optional prop). The glass menu's rows are buttons to VoiceOver on iOS, which has no menu item trait. The "You" member row shows your photo or the person glyph rather than initials, and Hide Alerts is one switch to a screen reader: the row, with the drawn switch hidden (`NativeSwitchLabel owned`, from genesis-ui-native's next minor). The members in the details are plain rows to VoiceOver, not dimmed buttons.
