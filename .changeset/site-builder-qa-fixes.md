---
"@marktiderman/genesis-sites": patch
"@marktiderman/genesis-ui": patch
---

Site editor fixes from a walk-through:

- The canvas lays a page out at the device's width (desktop 1280, tablet 768, phone 390) and scales it to fit; the device toggles work, and the section toolbar stays readable.
- A list item still being filled in no longer shows a raw validation error: the rest of the section draws, with a note naming the unfinished item; problems read in plain words ("Items › 3 › Question: fill this in.").
- The Photo grid and Logo row start with sample pictures drawn inline instead of broken images; the check flags a sample picture left in a section.
- A form section picks from the host's forms (`listForms`), and `checkSite`/`publishSite` flag a form that doesn't exist.
- The app chooses what those two checks do (`checks: { sampleImages, missingForms }`): block, warn or off; left out, they warn.
- A Blog page template (the post page with its Post section and the latest posts).
- The editor's panels follow the theme's light and dark tokens; check messages drop developer terms; a page titled with the site's name isn't named twice in its title.
- Form embeds served over http from this computer are framed, for local development.
- genesis-ui: `BreadcrumbLink` with `asChild` renders its child instead of nesting an anchor.
