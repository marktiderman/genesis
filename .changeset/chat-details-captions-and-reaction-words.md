---
"@marktiderman/genesis-chat": minor
---

Native chat: the conversation details list you first as "You", so the members match the count under the name, and each round button (Search, Pin or Unpin, Scheduled) has its word under it. A bubble reads "1 reaction" for one, and a tapback chip reads "🎉, 2 reactions, including you" with a hint, its touch area the 44pt minimum. A pinned conversation's unread dot sits clear of its face. New optional copy keys (`reactionsOne`, `moreReactionsCountOne`, `reactionChip`, `includingYou`, `addReactionHint`, `removeReactionHint`, `searchCaption`, `scheduledCaption`) and `countText` for a `{count}` phrase with its singular.

The long press's lifted bubble keeps its tapbacks on its corner, and its tail no longer paints a page-colored block over the dimmed screen (`ChatBubbleShape floating`, a new optional prop). The glass menu's rows are buttons to VoiceOver on iOS, which has no menu item trait. The "You" member row shows your photo or the person glyph rather than initials, and the Hide Alerts switch is named for a screen reader.
