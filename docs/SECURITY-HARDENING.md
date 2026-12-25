# Security hardening (25 Dec 2026) — target 8.5

## A. Implementation
* **Content-Security-Policy** in `index.html`: scripts only from NEXORA itself and the two pinned CDN libraries,
  WebAssembly allowed, **no `eval` on the page**, no plugins (`object-src 'none'`), no form posts, no `<base>` tricks,
  workers only from NEXORA. Styles may be inline (the app uses inline styles; style injection is a low risk here).
  `connect-src` allows any https address, because buyers may connect their own AI service; tokens are still sent only
  to their own host (existing `aisTokenHost` check).
* **No code from text on the page**: the app's own templates used to run with `new Function` on the page; now, as all
  other design scripts already did, they run in the locked design helper (worker). Export, print check and every
  engine step wait for the helper (`engineReady`), so nothing is exported half-made.
* **Escaping verified by attack, not only by reading**: all 69 HTML sinks were reviewed (every outside value goes
  through `esc()`, agent briefs are clamped/validated), then attacked (below).
* **Supply chain**: the CDN fall-backs for ONNX Runtime 1.31.1, TensorFlow.js 4.22.0 and the CAD reader 0.0.23 run
  only if their bytes match the published npm files (SHA-384 Subresource Integrity; SHA-256 check for the CAD reader's
  WASM); scripts from any other outside site are refused without being requested. NEXORA's own `vendor/` copies are
  byte-identical to the npm files and are tried first.
* **Secrets**: keys and tokens are kept only in memory unless the buyer ticks "remember"; never in project files;
  now also masked (`hf_•••`, `Bearer •••`) if one ever appears in the local error log.

## B. Technical evidence
* `tests/security-e2e.py` **16/16** (real Chromium):
  - normal use (model, every tab, every panel opened, export, save): **0 policy violations**, engine and helpers start;
  - an injected inline handler and an injected inline script are **blocked**;
  - a CDN file with one line added is **refused and does not run**; the exact published file is accepted; a script
    from an unknown site is refused;
  - a hostile project file (HTML + script in every name, folder, prompt, chat, history, version) plus a hostile AI
    error page: **0 injected elements, no script ran, text shown as plain text** — both with the policy on and with
    the policy switched off (escaping alone holds; two independent layers).
* `tests/production-e2e.py` 18/18 (adds: tokens masked in the error log).
* Live viewer check (claude.ai artifact emulator): the app starts and looks the same with and without the policy.
* Regression: browser compatibility PASS; browser stress 5 products × 50 cycles, 0 failures; run-tests 81/81;
  provider 34/34; output 23/23; source preservation 53/53; geometry 28/28 + 12/12; flat 40/40 + 24/24; repair 118/118;
  network 9/9; quota 5/5; ai-browser 14/14; picture check 6/6.

## D. Quality assessment
Security and data protection 5.5 → **8.5**: two independent layers against injected code, tested by attack; supply
chain pinned and checked; secrets opt-in and masked; customer pictures go to third-party AI only with the visible
disclosure (from G2).

## E. Limitations
* A policy in a `<meta>` tag cannot set `frame-ancestors` (clickjacking protection) — that needs a server header,
  which free static hosting (GitHub Pages) cannot send.
* `style-src 'unsafe-inline'` remains. `connect-src https:` stays broad for custom AI services.
* ONNX Runtime's own WASM files fetched from the CDN fall-back (only if NEXORA's copies are missing) are not
  fingerprint-checked by the browser.
* No external penetration test.
