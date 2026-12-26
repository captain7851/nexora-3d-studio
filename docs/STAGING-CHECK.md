# Staging readiness check (26 Dec 2026, evening)

Roadmap item 1 from `docs/ROADMAP-8.5.md`. Nothing was published and no account was created.

## What was added
| File | What it does |
|---|---|
| `tests/staging-check.mjs` | Checks the 7 deployment risks. Without arguments it serves this folder the way Cloudflare Pages would (it applies `_headers`). With `--url https://…/` it checks a real staging address. Writes `tests/staging-check-report.json`. Also part of `tests/run-all.mjs`. |
| `privacy.html` | Privacy and data page: what stays in the browser, what is sent and only when an AI button is pressed, third-party loads (jsDelivr, Google Fonts, host logs), licences, how to delete everything. Every statement was checked against the code (storage keys, the 1024 px upload, the local-only error log, token "remember"). |
| `_headers` | Cloudflare Pages headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (camera and microphone only for NEXORA itself), `X-Frame-Options`, no-cache for `sw.js` and the start page, `application/wasm` type. The CSP stays in the HTML so every host gets the same policy. |
| `index.html` | "Privacy" link in the status bar. |

The AI Studio note could not get its own privacy link yet: `app.min.js` must be rebuilt with esbuild, which was not installable in this session (no network). Next session with esbuild: add the link in `app.js` next to the "not private processing" note and run `npm run build`.

## Local result (Cloudflare headers emulated)
21 pass, 0 fail, 1 warn, 5 manual.

- **Warn:** `connect-src` allows any `https:` host. That is needed today because buyers can type their own AI service address and fal.ai returns files from changing hosts. Narrow it when those hosts are fixed.
- **Manual (only a hosted HTTPS address can prove these):** https and http→https redirect; a real Hugging Face model from the hosted origin (CORS and queue); the quota message on the hosted site; save, export and offline reload under HTTPS; one rollback and roll-forward.

A mutation run (privacy link and `_headers` removed) turned 4 checks to FAIL, so the checks do catch what they claim to catch.

Browser tests after the change: `ui-e2e.py` 15/15, `security-e2e.py` 16/16, `deployment-smoke.mjs` all pass.

## When the Cloudflare account exists (needs Shahid's approval)
1. Deploy to a private preview address.
2. `node tests/staging-check.mjs --url https://<preview>.pages.dev/`
3. Do the 5 manual items in Chrome and save screenshots to `tests/evidence/`.
4. Only then think about a public launch.
