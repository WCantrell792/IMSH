# Trust Trials v3 release / deployment runbook

## Scope and status
This release replaces the separate audience/judge/AI score-card game with live audience perception feedback and a post-debrief timeline. Source branch: release/live-audience-v3. Review PR: #3. Do not claim a production rollout from a successful source commit or CI run alone. The Render integration is administrator-disabled in this session; no production deployment has been performed or verified.

## Changed architecture and files
- server.py retains the Render-compatible server:app entrypoint and exports LiveTrialsApp as TrialsApp.
- v2_core.py preserves the previous reviewed timing, signed-session, capability-link, CSRF, prompt-counter, lifeline and manual-response implementation. Its numeric evaluator and judge router are not used by the v3 entrypoint.
- feedback.py defines six draft video-character adaptations; two explicitly different perception questions; no-default, latest-browser-session aggregation; sequence validation, withdrawal, descriptive spread and step-series data.
- v3_app.py integrates live-only ratings, post-end graph reveal, transcript timestamps, external transcript import, sanitized export, schema migration and exact-quote qualitative AI review.
- v3.html / v3.css / v3.js replace the audience, projector, faculty and private group screens.
- feedback_ui.js implements keyboard/pointer dial geometry, serialized rating outbox with idempotent uncertain retries, step paths with missing-data gaps, CSV and escaping.
- v3_tests/test_live.py and ui.test.js cover the new contract. maintenance_tests runs against v2_core as retained-engine regression coverage, not as evidence that old judge-score behavior remains enabled.
- v3_tests/browser_qa.py runs real Chromium desktop/mobile workflows and stores screenshots. .github/workflows/live-audience-v3.yml runs the tests and attaches artifacts.

## Workshop flow
1. Open /host privately and sign in with HOST_PASSWORD. Never project this private view or its capability link.
2. Play the approved shared simulation video on /screen using a compatible local file, or the approved mctools-my.sharepoint.com embed. Local files stay in the browser; playback is not synchronized. SharePoint authentication, source authorization and embedding restrictions remain outside this application's control.
3. Prepare a fresh group and one of six characters: RRT RN (rapid response nurse), Pharmacist, Learner, ICU RN, Senior Resident, Junior Resident. Draft scenarios are NOT verified transcripts. Review the final video and approve each draft in settings before non-rehearsal use.
4. Choose the question before starting. Default: conditions for an open and honest debrief. Optional: confidence in the fictional character. These are different constructs and are never silently relabeled mid-round.
5. Start the debrief. Ratings open only while live and unpaused. The audience explicitly moves the dial; no default 50 is submitted. One latest active rating per signed browser session contributes to the mean. A participant can withdraw without submitting zero. Arrow keys adjust by one, Shift+arrow by ten, Home/End select endpoints.
6. Use built-in dialogue for automatic capture; or use the manual counter for external role-play. Manual counter changes do not fabricate dialogue. Use reviewed transcript import after external play if qualitative review is desired. Imported messages have unknown times, not invented exchange timestamps.
7. Use the audience/friend/toolkit lifelines once each per round. A pending manual reply blocks lifelines. Countdown pauses during responses; elapsed graph time includes response wait and faculty pauses.
8. End the debrief. Ratings close and elapsed time freezes. Reveal the timeline, discuss exchange markers and evidence, show learning notes, then complete. A fresh round clears current feedback and reveals.
9. Export event JSON, setup JSON, dialogue, six external-character fallback prompts and aggregate timeline CSV.

## Interpretation and privacy
The graph is a descriptive audience-perception series, NOT measured actual trust, validated competence, psychometric assessment or a causal effect estimate. It is an aggregate step function: ratings are carried forward until changed or withdrawn; no interpolation is implied. The contributing-browser count, sampled range and descriptive population SD are not confidence intervals. Multiple browsers, cookie clearing or session expiry can create additional identities. This is not a verified-person voting system.

Phones do not receive the live mean, to reduce anchoring. Faculty can choose whether the projector and group controller show it. The timeline is not delivered publicly until the host reveals it after play.

Only approved audience observations are public and exported. No comment upvote/reaction contest remains. Event exports omit current audience identities, member values, sequence maps, auth cookies and private links. Data persistence necessarily contains raw session IDs and votes: protect the disk and backup files. Signed audience sessions expire after a day; private access sessions expire after twelve hours.

AI behavior review is optional and qualitative. It requires configured provider access, approved faculty guidance and real captured/imported group text. Every cited quote must match a group-message turn. Invalid evidence is rejected without overwriting the prior review. It does not generate numeric trust marks or infer gaze, tone, actual emotion, clinical competence or causation. Provider responses are mocked in automated QA; production API credentials/billing must be verified separately.

## Render settings (operator must verify)
Repository: WCantrell792/IMSH. Root directory: trust_trials.
Build: pip install -r requirements.txt
Start: gunicorn --workers 1 --threads 16 --timeout 150 --bind 0.0.0.0:$PORT server:app
Health path: /healthz (must report 3.0.0-live-audience).
Exactly ONE worker and ONE instance: in-memory locking/state is not a multi-worker database.
PUBLIC_URL must match the actual HTTPS origin (RENDER_EXTERNAL_URL is an accepted fallback).
HOST_PASSWORD is required for faculty access. Keep provider credentials only in Render environment variables.
OPENAI_API_KEY and OPENAI_MODEL are optional until live AI is used.
DATA_DIR must point to the service's actual mounted persistent disk, not an assumed path.
STORE_ROUNDS=1 persists event state; otherwise only configuration persists if DATA_DIR exists.
Without DATA_DIR everything is memory-only and restart loses the event.
Rating writes are coalesced to at most one persistence flush every five seconds; an abrupt crash can lose the newest unflushed ratings. Other state changes also flush. Export at round end.

## Migration and rollback
Before deployment export the current v2 event/setup, and back up its config.json and event.json privately. On first v3 startup, an existing schema-less/v2 setup receives config.json.pre-v3 and event.json.pre-v3 backups if those source files exist. A loaded v2 round is archived and labeled legacy. New six-character drafts replace the four-case configuration, rehearsal is enabled, rubric approval is reset, and a fresh ready round is created. Existing duration/toolkit settings persist. Unsupported schemas or incompatible stored rounds fail closed.

A restored v3 live round always pauses, clears in-flight replies, and requires explicit faculty review/resume. It does not silently resume a countdown.

Rollback requires BOTH the known-good v2 code commit AND the matching pre-v3 configuration/event files. Do not run v2 against the six-character v3 event/configuration. Stop the service before file replacement; retain a copy of v3 state before restoring. Do not assume changing the Git branch alone restores the data schema.

## Acceptance / go-live gates
- Python integration, legacy-engine regressions, JS helper regressions and Chromium desktop/mobile CI must pass on the exact candidate commit.
- Inspect phone, projector and faculty screenshots; test physical touch and keyboard on intended devices.
- Rehearse with the actual room's expected simultaneous audience count and Wi-Fi. The 100-session concurrent rating test is not a room-scale latency benchmark.
- Verify authenticated source-video playback with the actual projector account; no source video was supplied or verified by this release.
- Confirm faculty-approved character content, toolkit and guidance against source materials.
- Deploy to a staging Render service first with separate data and approved configuration; verify health/version, login, private group link, live ratings, freeze/reveal, exports, disk restart and provider failure.
- Only then promote the verified commit. No merge/deploy is implied by this document.
