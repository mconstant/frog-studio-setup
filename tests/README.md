# Studio tutor browser checks

The optional Playwright suite exercises the actual tutor page with synthesized WAV data in a fresh browser context. It submits an invalid recording, grades a first attempt, retries the groove and reloads the stored take. It checks the audio, downloadable review brief, lesson isolation, mobile layout and local-only requests.

## Setup and acceptance

Use Node 20 or later and Python 3.12 on Linux or macOS. From the project root:

```sh
npm ci --prefix tests --ignore-scripts
(cd tests && npx --no-install playwright install --with-deps --only-shell chromium)
python3 -m venv /tmp/frog-tutor-bdd
/tmp/frog-tutor-bdd/bin/pip install behave==1.3.3
/tmp/frog-tutor-bdd/bin/behave tests/acceptance
```

The acceptance suite serves this checkout's `docs/` at an ephemeral loopback port. It runs both video settings, exercises the disabled suite with an unavailable browser, and tests expiration. The default acceptance uses disposable private directories. Set `FROG_TUTOR_ACCEPTANCE_STORE` to an owner-only directory outside the checkout to keep the two successful runs for review.

## Run one journey

Running the browser test opts in. For a single run, serve the portal with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. In a second terminal:

```sh
node tests/tutor.cjs http://127.0.0.1:8000/
FROG_TUTOR_VIDEO=off node tests/tutor.cjs http://127.0.0.1:8000/
FROG_TUTOR_BROWSER=off node tests/tutor.cjs http://127.0.0.1:8000/
```

The first run records a WebM and decodes its first frame with Chromium. The second keeps the screenshot, trace and result with video disabled. Disabling the suite exits 2 and reports `disabled` before loading Playwright or writing files. A failed journey exits 1. Success exits 0. CI requiring a passing browser gate should require exit 0 and a result whose `status` is `passed`. Each successful run prints a JSON result containing the artifact directory, browser version and recording status.

Evidence lives in `~/.local/state/frog-tutor` by default. Override with `FROG_TUTOR_EVIDENCE` to select an owner-only (0700) directory outside the checkout. One directory per run contains `tutor.png`, `trace.zip`, `result.json` and the optional `tutor.webm`. The trace viewer can be opened locally with `tests/node_modules/.bin/playwright show-trace /path/to/trace.zip`. Media and trace archives stay on the authorized runner.

Runs prune marked evidence directories older than three days on collection. On a persistent runner, schedule `node /path/to/tests/tutor.cjs --prune` daily with the same store to expire old media during idle periods. The retention scenario verifies that other directories survive cleanup. This developer suite does not run as part of a Pages deployment.
