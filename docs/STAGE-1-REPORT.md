# Master upgrade — Stage 1 (AI creative quality), report part 1 (25 Dec 2026)

## A. Implementation
* **Picture check before sending** (`nx-prep.js`, used by AI Studio and the home prompt): warns about blur, very dark or
  washed-out pictures, the object touching or cut off at the edge, a tiny object, low resolution (< 200 px across),
  several objects, busy background, no clear subject. Nothing is blocked: "Send this photo anyway" is one click. No free
  GPU time is spent on a warned photo unless the person chooses to.
* **Picture preparation**: when the object was found clearly, it is cropped with a 12 % margin, centred on a
  1024 × 1024 square of the background colour and scaled; the original photo is not changed; the result note says what
  was done.
* **Bug fixed**: after adding a photo, AI Studio's "from my photo" button stayed disabled until the panel was redrawn.
* **Native text-to-3D research**: `docs/TEXT-TO-3D-CANDIDATES.md` — none integrated (no working free endpoint for the
  native candidate; Shap-E is native but low quality).

## B. Technical evidence
* `tests/picture-check-e2e.py` **12/12**: the 12 clean benchmark pictures give **no false warnings**; blurred 12/12,
  dark 12/12, washed out 12/12, cut off 12/12, tiny 12/12, two objects 12/12, 96-px pictures 12/12 warned; preparation
  centres the object (0.507, 0.503) at 81 % of the square; original untouched.
* `tests/picture-check-app-e2e.py` **6/6** (free AI calls intercepted, no quota used): blurred photo stopped before
  any call, reason shown, "Send anyway" offered and works; sharp photo goes straight to the service.
* Calibration found and fixed three real errors in the first version: Laplacian-variance blur measure flagged smooth
  white objects (replaced by a scale-free edge-steepness ratio: crisp 128–154 %, blurred 0–92 %, threshold 110 %);
  washed-out check failed when the subject was lost; thin parts split one object into "two objects".
* Regression: run-tests 81/81, geometry-quality 28/28, flat 40/40 + 24/24, quota 5/5, source preservation 53/53,
  repair 118/118, provider contract 34/34, output validation 23/23, quality browser 12/12, ai-browser 14/14.

## C. Visual evidence
None new: the improvement is to inputs; its effect on generated models needs the free quota (scheduled run 26 Dec).

## D. Quality assessment (change from baseline)
AI visual quality stays **4.0** — no new generated evidence. Product creation workflow 6.5 → **6.8** (fewer wasted
generations, clearer guidance). Reliability/testing 7.5 → **7.7**. Others unchanged.

## E. Limitations
* Whether cropping/centring improves SF3D/TripoSG output is **not proven** (SF3D also crops itself to a 0.85
  foreground ratio, so the gain may be small). To be measured on the 12 pictures, before vs after, when quota allows.
* The checks are tuned on synthetic renders; real phone photos may need different thresholds.
* SF3D visual benchmark and TripoSG: still waiting for quota. Native text-to-3D: not available at $0 yet.

## F. Budget
$0.

## G. Next priority
When the quota refills: SF3D 12-picture before/after-preparation comparison with environment-lit renders, then TripoSG.
Without quota: Stage 2 missing-feature warning (silhouette of the result vs the input picture).
