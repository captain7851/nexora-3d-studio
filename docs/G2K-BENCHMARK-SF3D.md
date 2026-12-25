# G2-K — Zero-budget benchmark, part 1: Stable Fast 3D (25 Dec 2026)

Where: Shahid's office PC, Chrome on Windows, Intel HD 4600 (no GPU used locally), **not signed in to Hugging Face**.
Engine: the free public Space `stabilityai/stable-fast-3d` (Hugging Face reports SDK gradio, hardware **zero-a10g**,
i.e. ZeroGPU). Code: NEXORA modules at commit 276f99e, loaded from GitHub. Pictures: the 12 synthetic Blender scenes in
`tests/ai-creative-benchmark/images/` (6 categories, true sizes in `index.json`). No customer pictures, no token, $0.

**TripoSG is not in this table**: its Space refused every call on this network with "ZeroGPU quota exceeded (0 s left)".
The planned Kaggle run (free) needs Shahid's own Kaggle account; it has not been done.

## D. Engineering and print validation (measured)

| Picture | Category | Time (s, wall) | Triangles | Maps | Original: open / non-manifold edges | Proportion error | Printable parts (all closed) | Rebuild (s) |
|---|---|---|---|---|---|---|---|---|
| mug | consumer product | 27.5 | 37,004 | colour+normal | 0 / 4 | 0.24 | 4 | 15.2 |
| water-bottle | consumer product | 32.0 | 15,820 | colour+normal | 0 / 3 | 0.23 | 6 | 14.7 |
| gear | mechanical | 13.1 | 14,156 | colour+normal | 0 / 0 | 0.32 | 5 | 5.1 |
| wrench | mechanical | 19.5 | 4,092 | colour+normal | 0 / 8 | 0.40 | 5 | 7.5 |
| twisted-vase | decorative | 16.6 | 33,864 | colour+normal | 0 / 5 | 0.12 | 5 | 12.6 |
| lantern | decorative | 36.0 | 23,668 | colour+normal | 0 / 7 | 0.07 | 5 | 11.7 |
| bear | character/animal | 22.1 | 27,424 | colour+normal | 0 / 16 | 0.08 | 5 | 13.5 |
| duck | character/animal | 15.6 | 35,648 | colour+normal | 0 / 10 | 0.32 | 5 | 11.2 |
| keychain | small Etsy product | 5.8 | 32,008 | colour+normal | 0 / 2 | 0.52 | 5 | 12.8 |
| planter | small Etsy product | 50.1 | 10,968 | colour+normal | 0 / 5 | 0.50 | 5 | 14.2 |
| desk-lamp | multi-part | 28.2 | 15,892 | colour+normal | 0 / 7 | 0.10 | 4 | 11.3 |
| toy-car | multi-part | 35.0 | 34,376 | colour+normal | 0 / 2 | 0.30 | 6 | 14.7 |

* **12 of 12 generated** (no failures, no quota refusals on SF3D during this run). Wall time 5.8–50.1 s, includes queue
  and upload; the GPU quota actually used was **not measured** (the Space does not report it on success).
* Every output: GLB 2.0, UVs, colour texture + normal map, valid images. **G1 kept every original byte-identical**
  (checksum verified).
* Originals: no holes (0 open edges) but **11 of 12 have a few non-manifold edges** (2–16): not print-ready as they come.
* NEXORA's printable copy (resize to 100 mm, up to 6 colours, solid rebuild with Manifold WASM, 5–15 s in the office
  PC browser): **62 colour parts, all closed** (0 open, 0 non-manifold). Every part exported to STL and 3MF; NEXORA's
  exporters read each file back and compare triangle count and size, and none failed. (A second check I wrote in the
  test script used the wrong field name and showed 0; the exporters' own checks are the evidence.)
* Not done: PrusaSlicer on these outputs (files could not be moved off the office PC in this session) and any physical
  print. **Printable is not claimed.**

## B. Geometry accuracy (measured, rough)

"Proportion error" = largest difference between the generated and the true bounding-box proportions (longest side = 1,
sides sorted, so orientation does not matter). 0 is perfect; it does not measure detail.

* Good (≤ 0.12): twisted-vase, lantern, bear, desk-lamp.
* Fair (0.23–0.32): mug, water-bottle, gear, duck, toy-car.
* Poor (≥ 0.40): wrench, keychain, planter.

**Main weakness found:** flat and thin objects (wrench 0.12 thick vs 2.4 long, keychain tag) come out far too thick, and
the planter came out squashed. A single picture does not show depth; SF3D guesses it. For flat products NEXORA should
offer the precise-product / outline tools instead of AI, or ask for a side picture.

## A. Visual quality and C. Texture/material quality

Picture grid: `tests/evidence/g2k-sf3d-grid.jpg` (a second run: generated model rendered in the browser above its
reference picture). Only 4 of 12 rendered before the free quota ran out (see below). Visual judgement, not a measurement:

| Picture | What came out |
|---|---|
| mug | body right, colour right, **handle missing** (a real feature lost) |
| water-bottle | shape and colours right, black cap kept; slightly bumpy surface |
| gear | disc with teeth around the rim; looks black only because my quick render had no reflection map for metal (render limit, not the model) |
| wrench | long handle with ends, **far too thick**; black for the same render reason |

Not enough pictures to score A/C for all 12 categories yet. To finish: rerun when the quota refills, with a reflection map.

## Free quota (measured, anonymous, office network)

* After about 19 successful SF3D generations in roughly one hour, the Space refused:
  "You have exceeded your ZeroGPU quota (60s requested vs. 89s left). Try again in 9:1x:xx" — that is **about 9 hours**, not minutes (an earlier note misread it). A retry 26 minutes later got "Try again in 8:40:00".
* So each SF3D call **reserves 60 s** of GPU quota, even though the model needs only seconds; the left-over quota then
  allowed no further call. The earlier TripoSG refusal said "0s left" while SF3D still worked, so how quotas are counted
  per Space, per network or per visitor is **still not clear**.
* Practical meaning: a buyer (or a whole office network) gets a limited number of free SF3D models, then must wait for
  the refill. NEXORA must show this message plainly and keep its non-AI tools working.

## Verdict so far

* **Stable Fast 3D is the only provider verified live** on the zero-budget route: 100 % success while quota lasted,
  textured models, fast.
* Weaknesses: loses thin features (mug handle), makes flat objects too thick, original meshes have a few non-manifold
  edges (NEXORA's rebuild fixes them), limited free quota per network.
* TripoSG: not verified (quota). Kaggle comparison: not run (needs Shahid's own free Kaggle account).

## Retry, 25 Dec 2026 17:20 Pakistan time (Priority 2 run with environment lighting)

All 12 calls were refused at once: "60s requested vs. 89s left. Try again in 8:40:06" (then 8:39:55, 8:39:50 …). No model
was made, so the improved visual benchmark (environment lighting, correct metal/roughness, identical framing) is
**ready but not run**. The free anonymous allowance on this network therefore refills roughly 9 hours after it runs out:
about 19 SF3D models, then a wait of hours. This is the provider's limit; NEXORA now shows the provider's own retry time.
