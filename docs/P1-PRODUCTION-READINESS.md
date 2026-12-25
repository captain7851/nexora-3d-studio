# P1 — production readiness at $0 (25 Dec 2026)

ChatGPT's review: production readiness (3.0) must not be ignored while the free AI quota is exhausted. This step
fixes the failures a buyer would actually hit on a weak or lost connection, or after an unexpected error. Nothing that
already worked was rewritten.

## A. Implementation
* **No endless waits on the free AI** (`nx-gen.js`): every request must answer within 60 s (photo upload 180 s);
  a result stream that sends nothing for 120 s is stopped ("the connection was probably lost") — before, a silent
  network left the app waiting for ever, because the time limit was only checked when data arrived. The overall
  limit still applies when only heartbeats arrive. The optional fal.ai service has the same request limit.
* **Offline is said plainly**: with no internet, the AI answers at once "This device is offline … everything else in
  NEXORA works offline", sends nothing and does not wait 8 s for an automatic retry.
* **Model download time limit** (`aisFetchBytes`): 3 minutes for the finished GLB, with a clear message.
* **Safety net for unexpected errors** (`app.js`): an uncaught error or promise rejection autosaves the project at
  once and shows one short note with "Download project file"; at most one note per 15 s; the last 20 error texts stay
  in this browser only (nothing is sent anywhere). The app keeps working.
* **Saved projects protected from automatic clean-up**: after the first save, NEXORA asks the browser to keep its
  storage (never on page load). The Projects panel says honestly whether it is protected; if not, it advises keeping a
  downloaded project file.
* Offline helper cache renamed `nexora-v17p1` so every buyer gets the new files.

## B. Technical evidence
* `tests/network-resilience.mjs` **9/9** (fake network, no quota): normal result still works; silent first request,
  silent queue join, silent result stream, heartbeats-without-result, silent upload, silent fal.ai request all end
  with clear messages in 0.3–0.9 s at test limits; offline makes 0 requests and fails in 0 ms; a new try after a lost
  connection works.
* `tests/production-e2e.py` **17/17** (real headless Chromium): crash note shown, autosave really holds the 5 parts at
  the moment of the error, the note's button downloads a 15 KB project file, a second error is logged without a second
  note, the app makes a new model afterwards, storage status stated ("Not protected yet" in headless Chromium — the
  browser decides), stuck download and offline download end with clear messages and are not treated as crashes, the
  app **opens again with no internet** from its kept copy and modelling works offline, no other page errors.
* Regression: run-tests 81/81, provider contract 34/34, output validation 23/23, source preservation 53/53 + 36/36,
  geometry quality 28/28 + 12/12, flat 40/40 + 24/24, repair 118/118, quota 5/5, ai-browser 14/14, picture check 6/6.

## C. Visual evidence
Not applicable (no visual change except the error note).

## D. Quality assessment
Production architecture and resilience 3.0 → **4.0**. Still no backend, accounts or guaranteed AI availability; the
honest ceiling at $0 stays about 5. Testing and reliability 7.7 → **7.9**.

## E. Limitations
* Real phone networks and older browsers not tested (headless Chromium only).
* Whether a browser grants storage protection is its own decision; Firefox may ask the user.
* The free AI itself can still be busy, out of quota or changed by its owners.

## F. Budget
$0.

## G. Next priority
26 Dec 08:43 scheduled SF3D before/after-preparation comparison (needs Shahid's PC on), then the missing-feature
warning (Stage 2).
