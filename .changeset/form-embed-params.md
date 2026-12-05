---
"@marktiderman/genesis-sites": patch
---

The Form section (`form-embed`) takes optional `params`: up to six name and value pairs that one form reads as its link on each page. A framed form gets them in its URL's query, where a parameter the host's resolver already set wins; a form drawn on the page passes them as `<Form linkParams>`, so a choice question with `props.prefill` starts picked, and the page loads the form stylesheet for it. `SiteEditor` takes `onPageChange({ id, path })`, called with the page the editor has open.
