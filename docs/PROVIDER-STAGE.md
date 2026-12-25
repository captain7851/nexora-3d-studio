# Provider layer stage (25 Dec 2026) — target 8.5

## A. Implementation
* `ai/providers/hf-space.js`: each free Hugging Face engine (Stable Fast 3D, TripoSG, TRELLIS.2, Hunyuan3D-2) is now a
  provider that follows the NEXORA provider contract (id, kind, runsOn 'remote-free', paid false, licence, health,
  capabilities, generateFromImage, generateFromText via a FLUX picture — said so, not called native text-to-3D).
  Errors map to contract codes: quota → NOT_AVAILABLE (with the provider's retry time), silent network → TIMEOUT,
  offline → NETWORK, 401/403 → AUTH. Results go through the job manager and NEXORA's validation gate.
* **Real health check** before any free GPU time is used: the Hugging Face API reports each Space's state; RUNTIME,
  BUILD or CONFIG errors, PAUSED, STOPPED, DISABLED and NOT FOUND are left out with the reason; RUNNING and SLEEPING
  are used; if the check itself cannot be made the engine is still tried (it never blocks by mistake). If every free
  engine is broken, nothing is sent and the buyer is told so (templates and the precision maker still work).
* AI Studio shows the last health check of each free engine.
* `makeFalProvider`: fal.ai is always `remote-paid`, `paid: true`, with its price; the job manager refuses it unless the
  buyer chose it; in AI Studio it sits in its own "Advanced: paid, with your own key" group.
* Backend-ready: a future paid or self-hosted backend plugs in as one more provider (same contract, same gate).

## B. Evidence
* `tests/hf-provider.mjs` **18/18** (fake Hugging Face API + Gradio queue): contract for 4 free engines + fal.ai;
  health mapping for every state, unknown never blocks; broken Space left out with reason; a full job picture → GLB →
  validation → completed with state history and the label "Made by AI … on a free online service"; quota → NOT_AVAILABLE
  with "8:40:00"; paid refused unless chosen; fal.ai without a key not usable.
* `tests/provider-e2e.py` **9/9** (real app): broken Stable Fast 3D never contacted, TripoSG tried instead, reason and
  health line shown; every engine broken → 0 requests, clear message; fal.ai in the paid group.
* Regression: provider contract 34/34, network 9/9, picture check app 6/6, AI browser, production 18/18.

## D. Assessment
AI provider integration 5.5 → **8.5**: one contract for every engine, real availability checks, honest errors with
codes, paid strictly opt-in, validation gate for every result.

## E. Limitations
* The free engines themselves still have quotas and can change (the AI *quality* score is separate and stays lower).
* The Hugging Face API's own availability decides whether health is known; when unknown, the engine is tried.
