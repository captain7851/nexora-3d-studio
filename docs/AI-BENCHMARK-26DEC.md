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
