---
"@marktiderman/genesis-sites": patch
---

Site builder, second walk:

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
