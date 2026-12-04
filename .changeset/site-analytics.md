---
"@marktiderman/genesis-sites": minor
---

First-party, server-side analytics. `handleSiteRequest`'s new `analytics` option makes every live page send a small beacon to its own `/_gs/e` (a page view, and clicks on `data-gs-event` links, outbound links and downloads), handed to the host's `collect`. A new entry, `@marktiderman/genesis-sites/analytics`, forwards events to GA4 (Measurement Protocol) and Meta (Conversions API): `forwardEvent`, `ga4Request`, `metaRequest`, `beaconEvent`, `readBeacon`, `visitorId` (a daily hash, nothing stored on the device), `hashEmail`, `hashPhone` and `sendsGpc`. Personal data goes only with the person's consent; Meta gets only events with consent and nothing under Global Privacy Control. No third-party script, and the Content-Security-Policy is unchanged.
