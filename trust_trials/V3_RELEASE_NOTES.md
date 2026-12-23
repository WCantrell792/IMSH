# Trust Trials v3: live audience feedback

Release branch: release/live-audience-v3. Production hostname and Render service must remain unchanged.

## Requested experience
Six video characters, in order: Nephrologist, EM Attending, EM Resident, Dialysis RN, Paramedic, RRT RN. RRT RN means rapid-response team nurse. The audience gets two top tabs: Trust Meter and Peanut Gallery. Each browser session contributes one latest rating; repeated adjustments replace that value rather than adding votes. The projector shows a circular live aggregate and approved comments alongside a large read-only bot workspace. Workspace tabs are Bot Window, QR Code, and Trust Score Graph. The graph is revealed only after the host ends the debrief. Separate judges, numeric AI scores, and comment voting are retired.

## Measurement boundaries
Audience perception is not a validated trust or competence assessment. Both wording options discussed are supported as separately versioned questions. The default follows the final email: How effectively is this conversation creating the conditions for an open and honest debrief? The alternative is confidence that the fictional character will respond constructively to a concern. Fix the selected question for each round and do not pool the two constructs. Ratings are pseudonymous browser sessions, not verified unique people. A last rating remains until withdrawn or the round ends; the count means contributing ratings, not verified attendance.

## Release gate
Do not merge or deploy merely because code exists. Require backend, UI logic, and actual browser checks, plus a rehearsal on the intended devices. Character personas are reviewable drafts, not reconstructed transcripts. Faculty must approve final-video facts. Live AI, external tab sharing, Microsoft sign-in and video playback require separate rehearsal. No credentials, private group links, or permissioned video tokens belong in this public repository.

## Preserved engine
v2_core.py is the original server blob 722feed173e4755a7cf7384464203b9157d3038b. It preserves authentication, CSRF, timer, prompt, lifeline, and role-play behavior. New behavior is isolated in the v3 adapter. This file is not a second public service.

## Deployment invariants
Keep the existing IMSH service and imsh.onrender.com hostname. Root directory remains trust_trials. Build: pip install -r requirements.txt. Start: gunicorn --workers 1 --threads 16 --timeout 150 --bind 0.0.0.0:$PORT --access-logfile /dev/null server:app. One worker and one instance remain required. Export event/configuration before any restart. DATA_DIR is durable only when attached to an actual persistent mount; STORE_ROUNDS=1 explicitly enables event retention. No deployment during a live round.

Implementation and QA evidence are added in subsequent commits on this branch. Until final release verification, this is a draft, not a production release.
