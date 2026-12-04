---
"@marktiderman/genesis-sites": patch
---

Site builder: sample content is flagged until it's replaced, and the editor shows what the live page shows.

- A section added in the editor from a preset of made-up content (a timetable, a map, prices, a team, downloads, quotes, numbers, steps, a hero's "Say what you do") is sample content: the publish check holds it until it's edited or hidden, as it already did for a template's sample sections. Presets say so with `sample: true`; `nodeFromPreset` marks their nodes too. A section stays flagged through a save and a reopen, until it changes.
- In a sample section nobody has edited, the text fields show the sample as a greyed hint: a click starts empty and typing replaces it, instead of landing in the middle of it. The Photo grid's sample photos ask for alt text with a hint instead of a stored "Describe the photo".
- The canvas no longer draws a preset's copy a page doesn't have: a hero with no subtitle, or a footer with no links, looks in the editor as it does live.
- The one-page starter's header is the one with a menu, so a page added to the menu shows in it.
- On a landing page, the sample content message says the landing page can be deleted to publish the rest of the site.
