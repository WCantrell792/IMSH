# Debriefing Experiment theme - review only

Based on main commit f962d3c7e56ca9f079bb7a6fea191b64a3aa2f2f. Only app.js and index.html presentation additions; server.py, routes, permissions, scoring, API actions, cookies and exports are unchanged.

All existing role pages share the navy/cyan/gold experiment theme and flask identity. The original supplied Mayo asset is unchanged. Projector alone gains a four-tab workspace: Simon, Peanut Gallery, Voting Results, QR Code. Results retain audience trust, all three judges and the existing AI meter. Original media-sharing/video nodes stay mounted; QR retains the existing /qr.png source. Scores are still populated only by existing render helpers and server reveal permissions. Case text remains visible on the left.

Validation: JS syntax and existing UI logic checks passed against the local supplied review package with this additive layer. Backend tests were blocked by missing qrcode dependency. Full browser, responsive layout, media sharing, live polling/reveal/debrief, QR scan, and multi-device regression tests have NOT been completed. This PR is draft, not production-ready. No merge or deployment was performed. Test in isolated staging with installed dependencies before approval.
