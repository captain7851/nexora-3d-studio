# AI visual quality sprint, 26 December 2026 (office PC)

Extra money spent: **$0**. The recovery checkpoint is branch `checkpoint-before-visual-sprint` at fce4f6a.

## 1. Hardware of the office PC (read in Chrome; the PC's shell was not reachable)
| Item | Result |
|---|---|
| CPU | 4 logical cores, Intel (the GPU's generation points to a Haswell-era chip) |
| RAM | at least 8 GB. Browsers cap this figure at 8, so it may be more |
| GPU | **Intel HD Graphics 4600**, integrated, shared memory (no VRAM of its own), Direct3D 11 through ANGLE |
| WebGL / WebGPU | WebGL2 yes (max texture 16384, MSAA 8). **WebGPU: no adapter** |
| OS / browser | Windows 10/11 (platform 10.0.0), Chrome 159, screen 1920×1080 |
| Viewer speed, measured | SF3D duck model (38k triangles, 1024 textures), 1280×720: **97 fps with soft shadows**, 54 fps at 1.5× sharpness, 119 fps without shadows; JS heap 30 MB |
| Local AI | **Not realistic.** There is no CUDA and no WebGPU, and Intel dropped Vulkan for Haswell on Windows. Real-ESRGAN x4plus (RRDBNet, 23 blocks, 67 MB) on 4 CPU cores would take minutes per 1024 texture, and it would invent detail |

## 2. Why the models look cartoonish: each stage checked
| Stage | Finding | Responsible |
|---|---|---|
| **What the buyer saw after an AI build** | The **printable copy**: up to 6 flat print colours, matte, with NEXORA's +15 % "vivid" saturation. The textured original was one click away. This is the biggest cartoon effect on NEXORA's side | **NEXORA. Fixed** (see 4) |
| SF3D texture | Base colour + normal map at 1024. Only about 26–58 % of the texture area is used. Detail is soft. Lighting from the photo is partly baked in (the bottle's glow, the gear's reflections) | SF3D |
| Materials | **One roughness and one metallic value for the whole object** (no roughness/metal texture). Gear, wrench and keychain are metallic 0.71–1.0, with reflections painted into the colour, so they look like crumpled foil | SF3D |
| Geometry | Faceted, lumpy surfaces. Gear teeth and wrench jaws are blobs. Vertex normals are already smooth, so the facets are real geometry | SF3D |
| Normal map | Turning it to 0 % barely changes the look (`visual-normal-map-strength.jpg`). It is not the cause of the foil look | — |
| Back of the model | Invented, and often smeared (vase, planter) | SF3D (single view) |
| **Background removal** | **The planter model lost its whole white pot.** NEXORA's own outline had the pot (`planter-mask-vs-sf3d.jpg`). SF3D's own background removal cut a white pot off a light grey background | SF3D's cut-out step (input stage) |
| Printable copy | Flat print colours by design (for multi-colour printing). The original texture is kept untouched | By design |
| Viewer | Already PBR, room environment, tone mapping, soft shadows, anti-aliasing, turntable. It runs at 97 fps on the HD 4600 | OK |

## 3. 1024 vs 2048 texture (same prepared picture, seed 0, one fixed studio)
**Sample:** 9 complete pairs (mug, bottle, gear, wrench, vase, lantern, bear, duck, keychain).
- The planter got 1024 only.
- The desk lamp and toy car were not run, because the free quota ran out after 20 runs.
- Raw numbers: `tests/evidence/visual-1024-vs-2048-26dec.csv`.
- Grids: `visual-1024-rows1-5.jpg`, `visual-2048-rows1-5.jpg`, `visual-1024-rows6-10.jpg`.

| Measure (median, 2048 ÷ 1024) | Result |
|---|---|
| Texture file size | **2.6×** |
| Whole GLB size | **1.3×** |
| Detail per texel | 0.57× (the same picture content spread over 4× the pixels) |
| Close-up detail on screen | **1.06×** (range 0.99–1.17) |
| Outline match, colour ΔE | Identical (±0.1) |
| Looking at the grids | No visible difference |

**Decision: keep 1024 as the default.** 2048 costs more file size and gives no visible gain. SF3D's texture detail is limited by the model, not by the texture size.

## 4. Improvements made (tested)
1. **After a picture build, NEXORA now shows the model as the AI made it, with its own texture** (view only, labelled). The flat print-colour version is one click away. Measuring, Real size, Fit all sides, Stand upright, the quality check and STL/3MF export all keep using the printable version. Turning or resizing switches back to it, because the view-only original does not follow turns. Test `original-view-e2e.py` 8/8.
2. **Own-outline cut-out** (`preparePicture(..., { cutout: true })`): NEXORA can send the picture with its own outline as transparency, so SF3D does not cut the background again (the planter case). Unit test 7/7. It is **off by default in the app** until the live A/B on the 12 pictures shows it helps. The visual runner supports `cutouts: [false, true]` for that test.
3. A visual benchmark runner, `tests/live/visual-runner.js`. It reads texture size and detail, material values and normal maps, finds the front view automatically, renders front, side, back, three-quarter and close-up in one fixed studio, and measures outline IoU, colour ΔE against the picture, and close-up detail.

Regression: quick suite 20/20. These browser suites passed: AI source preservation 36/36, upright 9/9, size-fit 7/7, repair 21/21, print-ready 17/17, UI 15/15, original view 8/8.

## 5. Free visual enhancement: what is worth it at $0
| Method | Licence | Runs on this PC? | Verdict |
|---|---|---|---|
| Real-ESRGAN x4plus texture upscaling | BSD-3 (weights from the official release) | Only very slowly on the CPU; no WebGPU | **Not now.** 2048 already shows that more pixels add no visible detail. Upscaling would add *invented* detail, which would have to be labelled as such |
| SF3D 2048 texture | Same as SF3D | Server side | Measured: no visible gain (see 3) |
| Lower normal-map strength | — | Yes | Measured: not the cause of the foil look |
| Own-outline cut-out before SF3D | Ours | Yes | **Promising** (planter). Needs the live A/B |
| Stronger free model (TRELLIS.2 PBR, Hunyuan 2.1 PBR) | MIT / Tencent | Not free on HF; 24–29 GB VRAM | Not reachable at $0 |

## 6. Honest visual scores (rubric: shape from all sides, texture and colour, material realism, artefacts, missing parts; 1–10)
**A. The AI asset itself**, judged by Claude from the renders and the measurements:

| Model | Score |
|---|---|
| Mug | 6 |
| Bottle | 4.5 |
| Gear | 3 |
| Wrench | 4 |
| Vase | 5 |
| Lantern | 5.5 |
| Bear | 5.5 |
| Duck | 5 |
| Keychain | 3.5 |
| Planter | 2 (pot missing) |
| **Mean** | **≈ 4.4, so 4.5** |

No NEXORA processing changes the asset, so A stays **4.5**.

**B. Presentation in NEXORA:** before, the AI result was shown as flat print colours (about 4). Now the textured original is shown in a PBR viewer at 97 fps on weak graphics, so B is **7.0**. It is not 8.5 because:
- there is no ambient occlusion;
- the original view does not follow Stand upright;
- there are no material presets for loaded originals;
- it has not been tested with real users.

## 7. Exact gap to 8.5
- **A (asset):** needs a stronger image-to-3D model with real PBR maps and better geometry. None is free within Hugging Face's free quota today. The own-outline cut-out may fix missing parts like the planter pot, but not texture or material realism.
- **B (presentation):**
  - stand the textured original upright together with the printable version;
  - ambient occlusion that stays fast on weak GPUs;
  - a fair turntable check on real buyers' screens.
- **Next live run** (scheduled 27 Dec, 20:41 PKT, on the home PC's quota): cut-out A/B on all 12 pictures, Stand upright on real models, and the missing desk lamp and toy car.
