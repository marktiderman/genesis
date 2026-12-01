---
"@marktiderman/genesis-cli": patch
---

Preview router: no framing, git timeouts hold, localOnly reads every URL form; doctor knows `preview`. The router's pages send `frame-ancestors 'none'` and `X-Frame-Options: DENY`, and a control request sent from a frame, object or embed is refused, so another site can't frame the previews page and have its Start or Stop clicked. An editor's iframe-based browser (VS Code's Simple Browser) can't show the previews page either; open it in a browser. A fetch, `gh` or `ls-remote` past its time limit has its whole process group killed and settles once it exits, even while `git-remote-https` still holds its output open. Closing the router (Ctrl+C) stops a fetch in progress and the build after it. `localOnly` reads `http:evil.com`, `http:\\evil.com`, `https:/evil.com`, `file:\\evil.com\share` and values with tabs or newlines as a URL parser does, so each is refused. `genesis doctor` no longer warns `genesis-config-unknown-key` on a `preview` block.
