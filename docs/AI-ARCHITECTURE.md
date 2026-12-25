# NEXORA AI architecture (v17k.4)

```
                         ┌───────────────────────── browser: NEXORA (app.js) ─────────────────────────┐
  words / photo ───────► │  Route chooser                                                              │
                         │   ├─ exact tested template ──► templates (deterministic, "not AI")         │
                         │   ├─ AI Studio (existing) ───► Hugging Face Spaces (free account)          │
                         │   │                            fal.ai (paid per run, only with your key)   │
                         │   └─ AI on this computer ────► ai/jobs/job-manager.js                      │
                         │                                  │  every provider passes                  │
                         │                                  │  ai/contracts/provider.js               │
                         │                                  ▼                                         │
                         │                         ai/providers/local-server.js ──(same address)──┐   │
                         │                                                                        │   │
                         │  ai/validate-output.js: generation ✓ → mesh ✓ → printable? → (physical: │   │
                         │  never decided here) → aisBuild rebuilds closed solids → Check print    │   │
                         └────────────────────────────────────────────────────────────────────────│───┘
                                                                                                  │ http://127.0.0.1:8777/api/...
                         ┌──────────── optional, on this computer only: python ai/server/app.py ──▼───┐
                         │  security.py: 127.0.0.1 only · Host check · own-origin only · session token │
                         │              · size + file-type checks · safe names · no shell, no CORS    │
                         │  jobs.py: one GPU job at a time · cancel · states shared with the browser   │
                         │  providers/triposr.py  (written, not yet run on a GPU)                      │
                         │  providers/test_shape.py (tests only, "not AI")                             │
                         │  also serves the NEXORA files, so page and API share one address            │
                         └─────────────────────────────────────────────────────────────────────────────┘
```

## Job states (same in browser and service)

`queued → (preprocessing) → generating → (postprocessing) → validating → completed`, or `failed` / `cancelled` from any
unfinished state. The service stops at `validating`; only NEXORA's own mesh check in the browser can move a job to
`completed`. A finished job never changes again.

## Rules the code enforces (each has a test)

| Rule | Where | Test |
|---|---|---|
| A template is never labelled AI | `originLabel`, `kind: 'template'` | ai-provider-contract.mjs, ai-browser-e2e.py |
| No silent template when AI fails | job-manager `run` (fallback only if asked, as a separate labelled job) | ai-provider-contract.mjs |
| Nothing completes without passing NEXORA's check | `advance()`, service `validating` hand-off | ai-provider-contract.mjs, ai-security-test.py |
| Paid providers never run unless chosen | job-manager `allowPaid` | ai-provider-contract.mjs |
| Service reachable only from this computer and this page | `security.py` | ai-security-test.py (42 checks) |
| Live API answers are never cached offline | `sw.js` `decide()` | ai-browser-e2e.py |
| Unknown units are not reported as millimetres | `analyseOutput` | ai-output-validation.mjs |
| GitHub Pages copy works with AI unavailable | `sameOriginService`, `noService` | ai-browser-e2e.py, browser-compatibility.py |
