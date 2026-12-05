---
"@marktiderman/genesis-sites": patch
---

The Form section (`form-embed`) takes optional `params`: up to six name and value pairs that one form reads as its link on each page. A framed form gets them in its URL's query; a form drawn on the page passes them as `<Form linkParams>`, so a choice question with `props.prefill` starts picked.
