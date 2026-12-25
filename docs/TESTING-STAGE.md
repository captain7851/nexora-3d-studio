# Testing stage (26 Dec 2026) — target 8.5

## A. Implementation
* `node tests/run-all.mjs` — every automated suite in one command with one summary and `tests/run-all-report.json`
  (`--quick` = the 18 suites without a browser). Starts its own local server.
* `tests/cross-browser-smoke.py` — the app on **Chromium, Firefox and WebKit** (Safari's engine): starts, engine runs,
  a product is made, STL + 3MF export and read back, no page errors.
* **GitHub Actions** (`.github/workflows/tests.yml`, free): on every push, the fast suites (with PrusaSlicer) and the
  browser suites + cross-browser smoke run on GitHub's own machines; reports are kept as artifacts. Nothing is
  deployed or published by it.
* `scripts/build.mjs --check` is the first suite: a source change without a rebuilt `app.min.js` fails.

## B. Evidence
* Local: **31/31 suites passed** (`tests/run-all-local.log`), plus `missing-feature.mjs` 9/9 and `outline-e2e.py` 3/3
  added after that run.
* GitHub Actions: fast job **passed** (18/18 suites incl. PrusaSlicer slicing); cross-browser smoke **passed on
  Chromium, Firefox and WebKit**. The first CI runs failed and showed two real gaps in the test setup (Pillow missing;
  an old Playwright whose helper uses eval, which NEXORA's security policy correctly blocks) — fixed.
* About 700 individual checks across geometry, repair, printing (with PrusaSlicer), AI contract and providers (fake
  network, no quota), security attacks, performance, accessibility (axe), no-WebGL, phone layout and keyboard.

## D. Assessment
Testing and reliability 7.9 → **8.5**: one command, three browser engines, CI on every push, slicer-backed checks.

## E. Limitations
* No physical print; no real phone or real GPU in the test matrix (software GPU).
* Real AI generations are not in CI (they need free quota and change over time); the provider tests use a fake
  Hugging Face.
