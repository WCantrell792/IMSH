# Trust Trials maintenance: deployment and rehearsal guide

## Scope and location
Application root: tic_tac_toe_online/tic_tac_toe_online/.
This is the inner Trust Trials app, not the outer legacy tic-tac-toe app.
Preserve layout, game sequence, audience-rating model, logos, theme, and assets.
This branch is review-only. Do not merge or deploy until explicitly approved.

## Behavior decisions
The Set form uses the existing scoped submit dispatcher and helpers.
A ready-round maximum below prompts already used is rejected with HTTP 409 before configuration mutation. Used prompts are not silently rewritten. A valid maximum preserves used prompts; between completed rounds, configuration applies to the next round without rewriting the completed round.
Host and team lifelines are rejected while a facilitator reply is pending. Submit or cancel that reply first. Resume cannot release the pending-reply clock hold.
AI eligibility uses a captured user message rather than the manual counter. The existing server transcript guard remains authoritative. Mirroring does not import external conversation text; its external transcript is unavailable for assessment.

## Local validation
From the inner application root, with Python 3 and Node installed:
    python -m venv .venv
    . .venv/bin/activate
    pip install -r requirements.txt
    python -m unittest discover -s maintenance_tests -p test_maintenance.py -v
    node --check app.js
    node maintenance_tests/test_ui.js
    python -m py_compile server.py

Tests use a fake clock and mocked AI transport; they do not call a provider.
The JavaScript checks extract the real submit handler and eligibility expression into a VM; they do not render the full DOM or drive a browser.
If qrcode cannot be installed, an explicitly labeled local stub can support limited backend logic checks, but a stub pass is not a dependency, QR-generation, or release-validation pass. Never deploy a QR stub.

## Render setup (future approved deployment only)
First record current service settings, configured branch, root directory, deployed commit, and known-good rollback commit. Export configuration and needed event data before restarting. Confirm the root points to the inner Trust Trials application.
Use pip install -r requirements.txt as the build command.
Start command:
    gunicorn --workers 1 --threads 16 --timeout 150 --bind 0.0.0.0:$PORT server:app
Health check: /healthz.
Use one service instance and one worker: state is held in process; multiple workers/instances can disagree.
Set HOST_PASSWORD as a strong secret in Render, never in GitHub. PUBLIC_URL (or RENDER_EXTERNAL_URL) must match the HTTPS service origin. OPENAI_API_KEY is optional for built-in live AI and required for AI assessment; OPENAI_MODEL selects the model. Do not commit provider credentials or role-access links.
Leave DATA_DIR unset for temporary operation. If persistence is required, configure DATA_DIR on a durable mounted disk and explicitly choose STORE_ROUNDS=1 to persist round data. Review retention and exports; enabling a path alone does not establish durable storage.
Restarts can lose temporary state and invalidate sessions/role links. Do not deploy during a live round.

## Staging rehearsal and release gate
Use an isolated nonproduction service and fictional content, not the existing production service. Check host login; all four cases; Start/Pause/Resume/End; Set/Use/Undo/Reset and stale submissions; lower-limit rejection with unchanged settings; pending facilitator reply blocking all three lifelines from host and team; submit/cancel and subsequent lifeline activation.
Check captured conversation with zero manually counted prompts versus mirror-only nonzero counts. Confirm explanatory mirror text. Test approved rubric, sealed assessment, facilitator review, and reveal with a real provider only when authorized.
Rehearse voting updates and moderation; all three judge links and score locking; reveals and debrief; projector layout and tab mirroring; logo and QR tabs; actual QR scans on phones; browser console errors; reconnects; and restart/recovery.
Use the intended browsers, projector resolution, host device, team device, judges, and multiple audience phones on the intended network. Verify TLS and access restrictions. Run with real installed dependencies.
Automated checks do not establish browser, multi-device, load, external provider, QR-scanning, Render, or production readiness. Record rehearsal evidence and obtain approval before merge or deployment.

## Rollback
Stop play and export recoverable state first. Roll back to the recorded known-good deployed commit using the existing service procedure. Confirm /healthz, host login, role links, and a fresh rehearsal round. Code rollback cannot restore lost in-memory event data; restore only from an explicitly retained compatible backup.
