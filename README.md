# Trust Trials

The active application is in `trust_trials/`. Legacy game files have been removed from this release tree; prior versions remain in Git history.

## Existing Render service

Keep the existing IMSH service and its hostname. Do not create a replacement service or rename its public hostname.

Coordinate deployment before merging: disable automatic deploys, merge this release, set Root Directory to `trust_trials`, keep the existing build/start commands and environment variables, then manually deploy the merged commit. Verify `/healthz`, `/host`, `/screen`, `/team`, and judge views before re-enabling automatic deploys. Changing the repository directory does not require changing faculty links.

## Checks

From `trust_trials/`:

```sh
python -m unittest discover -s maintenance_tests -v
node maintenance_tests/test_ui.js
```

The application files and tests are preserved byte-for-byte from maintenance commit 5c05c0e1bf9e56486613f0c2f07087b98a704d58. Existing maintenance notes may reference the historical nested path; run commands from `trust_trials/` instead.
