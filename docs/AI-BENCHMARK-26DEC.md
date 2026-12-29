# Live AI benchmark, 26 December 2026

The run used the buyer's own browser and the free Hugging Face quota. It cost $0 and used no server.

## How it was run
- **Code:** `tests/live/bench-runner.js` at commit 18b86fc, loaded from jsDelivr in Shahid's Chrome.
- **Model:** Stable Fast 3D (`stabilityai/stable-fast-3d`), seed 0, same settings for every run.
- **Pictures:** the 12 benchmark pictures in `tests/ai-creative-benchmark/images/`. Each has a known true size.
- **Two versions of each picture:**
  - **original:** the picture as it is.
  - **prepared:** after NEXORA's picture check and preparation (cropped with a 12 % margin, centred on a 1024 square).
- **Measurements:** every returned GLB was measured in the page. They are:
  - triangles
  - separate pieces
  - open and non-manifold edges after welding
  - proportion error (the three sides sorted, compared with the true object)
  - NEXORA's missing-feature outline check (overlap with the picture, missing area)
- **Raw numbers:** `tests/evidence/ai-benchmark-26dec.csv`
- **Not measured:**
  - The rendered look. The grid screenshot step failed because Chrome disconnected, so there is no visual evidence in this run.
  - TripoSG was not run.

## Results (24 of 24 runs returned a model)
| | original | prepared |
|---|---|---|
| Models returned | 12 / 12 | 12 / 12 |
| Median time | 6.2 s | 7.6 s |
| One piece | 11 / 12 | 11 / 12 (toy car 2 pieces, was 4) |
| Open edges after welding | 0 in all | 0 in all |
| Median outline overlap | 89 % | 89.5 % |
| Missing-feature warning (> 6 %) | none | none |
| Proportions within 10 % | 5 / 12 | 5 / 12 |
| Median proportion error | 35 % | 35 % |

What the results show:
1. **Shape outline is good; depth and thickness are not.**
   - In 10 of 12 pictures the outline seen from the camera matched 84–94 %.
   - The worst outlines were the gear and the desk lamp, both at 77 %.
   - The errors are in the side the photo cannot see:
     - The flat keychain came out about 4–5 times too thick (442 %).
     - The flat wrench came out 400 % off; after preparation it was 167 %.
     - Round things came out about 30–40 % off in depth: the mug, bottle, duck and car.
2. **Preparation helps a little, not a lot.**
   - It clearly helped the wrench (proportions 400 % → 167 %, outline 87 → 93 %) and the toy car (4 pieces → 2).
   - It made the planter worse: outline 92 → 86 %, missing area 0.4 → 4.4 %.
   - Everything else changed by under 2 points. Preparation stays on, and the original picture is still kept.
3. **The meshes are clean.** No open edges, and nearly always one piece. A few non-manifold edges remain (0–16 per model); NEXORA's repair step handles these.

## Fix made from this evidence
The real-size panel gained **Fit all sides** (`setRealSize3` in `app.js`):
- You type the width, height and depth you know, and each side is stretched on its own.
- If you leave a box empty, that side keeps the average scale of the sides you typed.
- Undo works, and nonsense input is refused.
- Test: `tests/size-fit-e2e.py`, 7/7.

When the buyer types the real sizes, this removes the depth and thickness error by construction. For example, a thick tag of 30 × 24 × 40 mm became 50 × 3 × 60 mm exactly. It does not change the shape of a side, only its size. That is why the outline check remains the measure of shape.

## Honest scores after this run (evidence only)
- **AI geometry:**
  - The score moves from 4.5 to 6.0. Models returned 24/24, the mesh was clean, the outline matched 84–94 % in 10/12 pictures, and the buyer can now fix depth exactly.
  - It is held below 8.5 for two reasons. The free model's own proportions are 35 % off at the median. Fine features (gear teeth, lamp arms) are soft at 77 % outline.
- **AI visual quality:** stays 4.0. It was not measured in this run, because the grid render failed. No score change without seeing renders.
- **Production readiness:** stays 4.0. It needs a public deployment, which needs Shahid's approval, plus real buyers and physical prints. Neither of these can be proven from this workspace.

## Second session, same morning
- **TripoSG** (`VAST-AI/TripoSG`): 14 of 14 runs failed with "RuntimeError" from the Space (7 pictures, both versions); then stopped by hand. The free TripoSG Space is not usable today, so NEXORA's provider order keeps SF3D first.
- **Picture grid:** 8 prepared pictures were sent to SF3D again (mug … duck); then the free ZeroGPU quota ran out ("Try again in 23:55"). Rendered models: `tests/evidence/ai-grid-26dec-1.jpg` … `-4.jpg` (left: the input picture, right: the SF3D model).
- **What the pictures show (looked at, not measured):**
  - Overall shape and colour are right for all 8 (mug, bottle, gear, wrench, vase, lantern, bear, duck).
  - **Models come out tilted** (mug, bottle, vase, lantern lean 10–20°): SF3D keeps the camera's angle. A buyer has to stand them up before printing.
  - **Surface colour is soft and blotchy**, nothing like a clean product photo; fine detail is lost: gear teeth are uneven, the gear face is noisy, the wrench jaws are round blobs.
  - The render camera looks from one corner, so the back of the bear and the duck are seen and their faces are not; this grid cannot say whether the mug handle came out.
- **Visual quality score:** 4.0 → 4.5 (the colours and shapes are recognisable; texture detail and surface finish are well below Meshy or Tripo paid output). Not 8.5.

## Fix 2 from the pictures: Stand upright
- `nx-upright.js` + **Stand upright** button (Print tab, next to Best print orientation): finds the flattest base within 40° of the bottom and stands the model straight on it. Never turns a model on its side; leaves straight models alone; Undo works.
- Tests: `tests/upright.mjs` 9/9 (leans of 12–22°, bumpy AI-like surface found within 2°), `tests/upright-e2e.py` 6/6 in the real app (a 15° leaning mug → 80 × 90 × 80 mm, straight).
- Bug found and fixed on the way: the Real size panel measured a turned part by the box around its turned local box, so a 15° turned mug read 20 % too big. It now measures the true outer size (`m9Box` precise).
- Not yet proven on the real SF3D models: their bottoms are bumpy; checked only on a 0.4 mm-noise test shape. Next free-quota run should press Stand upright on the leaning mug, bottle, vase and lantern.

## 27 Dec 2026 (21:00 PKT): own-outline cut-out A/B, home PC, SF3D 1024, seed 0
**What was compared:** the same prepared picture sent to SF3D in two ways. In the *plain* run, SF3D removes the background itself. In the *cutout* run, the background is already transparent from NEXORA's outline.
**Measured:** in the page, one fixed studio. Raw numbers are in `tests/evidence/cutout-ab-27dec.csv`.

| Picture | Outline match, plain → cutout | Colour ΔE, plain → cutout |
|---|---|---|
| Planter | 86.8 → **97.0 %** | 29.3 → **18.0** |
| Bottle | 90.2 → **98.4 %** | 26.8 → **18.1** |
| Toy car | 90.2 → 91.1 % | 20.2 → 20.3 |
| Mug | 89.0 → 89.7 % | 12.2 → 12.1 |
| Wrench | 93.8 → 92.0 % | 10.1 → 9.5 |
| Desk lamp | 93.3 → 90.1 % | 24.0 → 23.7 |

What the numbers show:
- **Two clear wins:**
  - The planter's missing white pot is the case that started this test.
  - The bottle's colour came out much closer to the photo.
- **Two small losses:** the desk lamp (−3.2 points) and the wrench (−1.8 points).
- Close-up detail did not change in a meaningful way.

**Caveats:**
- The outline is compared with NEXORA's own mask. That slightly favours the cut-out by construction.
- No grid was rendered: Chrome on the home PC disconnected mid-run, so the pictures were not looked at.
- The gear failed twice on a network error.
- The vase, lantern, keychain, bear and duck did not finish.
- Stand upright on real models and the TRELLIS/TripoSG retries were **not done** because of the disconnect.

**Decision:** the cut-out is now **on** in the AI Studio, for confident outlines only. Off-switch: `ais.cutout = false`.

**Scores unchanged** until the remaining pictures, the visual grid and Stand upright are checked.

### Second session the same evening (21:05 PKT): all 12 pictures done
- **Cut-out A/B:** 12 pairs are now complete (`tests/evidence/cutout-ab-27dec.csv`, grid `cutout-ab-grid-27dec.jpg`).

  | Measure | Better with cut-out | Worse with cut-out |
  |---|---|---|
  | Outline match | 8 of 12 | 3 (lamp −3.2, wrench −1.8, bear −0.8) |
  | Colour ΔE | 8 of 12 | — |

  Median change: outline **+1.3 points**, colour ΔE **−1.3**. The biggest gains:
  - planter +10.2 points (the white pot is back)
  - keychain +8.6
  - bottle +8.2
  - vase +6.7
  - gear: colour error 32 → 22
- **What the grid shows:**
  - With the cut-out, the gear reads as a gear (silver face and teeth) instead of a crumpled foil disc.
  - The vase's twist is deeper.
  - The keychain is the soft pink of the photo instead of chrome-pink.
  - **Problem:** the keychain's thin metal ring was lost. NEXORA's outline misses thin parts with low contrast against the background. This is a known issue to fix in `nx-image.js` (thin-part recovery); until then the cut-out can drop such parts.
- **Stand upright on real SF3D models** (`upright-real-models-27dec.jpg`). Each model was rendered before and after from the side and the front.

  | Model | Turn found | Result |
  |---|---|---|
  | Leaning lantern | 31.6° | now stands straight |
  | Twisted vase (plain) | 22.3° | straight |
  | Bear | 20.8° | sits upright |
  | Gear (on edge) | 39.8° | lies flat |
  | Duck | 0° | left alone, correctly |
  | Vase (cut-out version) | 38.7° | still looks partly tilted |

  Each search took 0.45–1.0 s in the browser.
- **Scores:**
  - AI asset visual **4.5 → 5.0**: colour and outline closer to the photo in 8 of 12, the planter pot is restored, and the gear is clearly better.
  - AI geometry stays **6.0**: upright works on real models, but the keychain ring was lost and proportions were not re-measured.
- TRELLIS v1 and TripoSG were not retried this session.

## 29 Dec 2026: thin-part recovery and the unsure-outline fallback (Sprint 3, part 1)
**Cause of the lost key ring:** the ring was found by measuring the mask itself (`tests/evidence/thin-part-recovery-masks.png`).
- The silver ring is only 11–40 colour steps from the grey background, so the plain-background outline left it out completely (0 of the ring's pixels).
- The same happens with the desk lamp's silver arm and with reflections inside the gear (holes in its outline).

**Fix** (`recoverThinParts` in `nx-image.js`; the `recovered` option of `preparePicture`):
1. **Recover.** Parts are added back when they meet all of these:
   - they are not plain background;
   - they have strong local contrast (edges or highlights);
   - they have highlights brighter than the background (soft shadows are only darker and stay out);
   - they lie within 12 px of the object and are at least 60 px.

   Nothing is ever removed.
2. **Unsure outline: no NEXORA cut-out.** If more than 1.5 % of the object had to be recovered, the outline is not trusted, and SF3D removes the background itself (its own mask kept the ring). The same applies if more than half the object is close to the background colour.
3. Both decisions are written into the "what NEXORA did to your picture" list.

**What the rule picks on the 12 benchmark pictures:**
- Cut-out: planter, bottle, vase, lantern, mug, toy car, bear, duck.
- SF3D's own removal: keychain, gear and desk lamp (unsure outline), and the wrench (close to the background colour).

Test: `tests/thin-parts.mjs` 12/12 (synthetic ring, shadow and grey-on-grey cases, plus all 12 real pictures).

**Result of the rule, using the paired live runs of 27 Dec** (same seed, same pictures; a projection, not a new run):

| Measure | All plain | New rule |
|---|---|---|
| Median outline match | 90.2 % | **93.55 %** |
| Median colour ΔE | 21.05 | **18.8** |

- Only the bear is slightly worse than plain (−0.8).
- The keychain ring is kept, because it goes the plain way.
- The trade-off: the gear loses its cut-out gain (ΔE 32 → 22), because its outline has holes.

## 29 Dec 2026: presentation (Sprint 3, part 2)
1. **The textured original follows Stand upright and Best print orientation.** Before, it switched back to the flat print colours. Test `original-view-e2e.py` 13/13: the original's turn equals the printable version's turn, with 0° difference.
2. **Display material for the view-only original** (the "Look as" menu on the original card): ceramic, plastic, matte PLA, brushed metal, wood, fabric and glassy. A suggestion comes from the model's name.
   - The preset changes only the shine and metal values of the view.
   - Colour texture, normal map, the stored GLB (its checksum is checked) and the printable version stay as they are.
   - "As the AI made it" restores the exact AI values.
   - Live check on the office PC, same studio (`tests/evidence/display-material-29dec.jpg`):
     - **Keychain:** the AI had set metal 0.71 with roughness 0.09, so the heart looked like chrome-pink foil. "Plastic" makes it the soft pink of the photo.
     - **Gear:** "Metal" calms the foil look, but the gear's blotchy painted reflections remain. The cause is the AI texture, so it is not fixed.
     - **Mug and duck:** only a small change.

**Scores (evidence only):**
- AI presentation **7.0 → 7.5**: the default textured view, upright following, material presets, and 97 fps on the HD 4600. It is not 8.5 yet, because there is no ambient occlusion, no test by real users, and no full 12-model before/after through the app's own viewer.
- AI asset visual stays **5.0**: presentation does not change the asset.
- AI geometry stays **6.0**: the keychain ring is now kept by the unsure-outline rule, but the median proportion error (35 %) is unchanged.

## 29 Dec 2026: Sprint 4 (presentation): ambient occlusion and material suggestions
1. **Baked ambient occlusion for the view-only original** (`nx-ao.js`):
   - **How it works:** the model is drawn from 48 directions into 256 px depth maps. Each vertex gets its open share of sky over its own hemisphere, smoothed one step. The shader darkens **only indirect light** (environment and ambient), like a glTF occlusion map.
   - **What stays the same:** colours, textures and the direct key light.
   - **Behaviour:** baked once per original file and cached. Switchable on the original card ("Soft shading in corners and folds"). Skipped above 400k vertices.
   - **Tests** (`tests/ao-bake-e2e.py` 7/7):
     - cup inside floor open 0.15 vs outside wall 0.997;
     - lone sphere 0.998 (no dirty look);
     - with only the key light the picture is identical (difference 0);
     - with ambient light the difference is visible;
     - no frame-time cost.
   - **Live on the office PC, Intel HD 4600, real SF3D models** (`tests/evidence/ao-real-models-hd4600-29dec.jpg`):

     | Model | Bake time |
     |---|---|
     | Mug (22k vertices) | 138 ms |
     | Vase | 122 ms |
     | Lantern | 84 ms |
     | Bear | 89 ms |

     At 1280×720 with soft shadows the frame rate is unchanged: AO off 115/130 fps, AO on 129/122 fps. JS heap 24 MB.
   - **Visible effect:** deeper inside of the vase, the lantern's roof edge, and the bear's limb joints. No black halos.
2. **Material suggestions use evidence, not only the name:**
   - The AI's own metal value and how colourful the texture is are both checked.
   - A colourful part that the AI called metal is suggested as plastic or painted metal (the keychain heart).
   - A grey metallic one is suggested as metal.
   - The suggestion says why. New presets: painted metal and glossy plastic.
   - It is a suggestion only. "As the AI made it" is always available. Test `original-view-e2e.py` 16/16.

**Scores:**
- AI presentation **7.5 → 8.0**.
- **Still missing for 8.5:**
  - The 12-model before/after through NEXORA's **own** viewer. That needs NEXORA on its own website (a Cloudflare staging site, Shahid's approval), because the Claude preview cannot reach the AI service.
  - A test with real users (Shahid's approval).
- AI asset visual stays 5.0. AI geometry stays 6.0.
