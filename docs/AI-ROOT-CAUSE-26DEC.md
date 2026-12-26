# Why the AI models had the defects seen on 26 Dec: root-cause audit

**Sources:**
- `docs/AI-BENCHMARK-26DEC.md` (commit fa6fd68)
- The code path: picture → `nx-prep.js` → `nx-gen.js` (SF3D call) → `aisBuild` in `app.js` (kept original + printable copy)
- A new measurement of NEXORA's own conversion step: `tests/audit/remesh-detail-audit.mjs`, with results in `tests/audit/remesh-detail-audit.json`

**Important:** the 26 Dec numbers were measured on the **raw SF3D GLB**, before NEXORA touched it. So defects in those numbers cannot have come from NEXORA's conversion. The conversion was measured on its own, below.

## E. NEXORA's printable-copy step (voxel remesh): measured, not the cause
These are the same settings `aisBuild` uses: fitted to 100 mm, cell = longest side ÷ 160, balanced memory, thicken 1.2, simplify.

| Shape | Cell | Holes kept (genus) | Size change | Volume change | Mean / max surface move |
|---|---|---|---|---|---|
| Gear, 3 mm teeth, 5 mm hole | 0.53 mm | 1 → 1 | 0 % | +0.3 % | 0.03 / 0.51 mm |
| Mug with handle | 0.71 mm | 2 → 2 | ≤ 0.1 % | −2.4 % | 0.03 / 0.61 mm |
| Flat tag 3 mm with hole (keychain-like) | 0.50 mm | 1 → 1 | **0 % (stays 3 mm)** | −0.3 % | 0.02 / 0.42 mm |
| Plate with 0.6 / 0.4 mm ridges | 0.63 mm | 0 → 0 | −0.8 % in Z | −8.7 % | 0.04 / 0.55 mm |

What this shows:
- NEXORA's conversion does **not** make flat things thick, and it does not change proportions.
- It keeps handles and holes.
- It does soften relief finer than about one cell (0.5–0.7 mm at 100 mm). The thin plate lost 8.7 % volume, which is worth a closer look later.
- The printable step already measures these numbers (`remeshCheck`), but the AI Studio did not show them to the buyer. This is now fixed (see `aisBuild` notes).

## The cause of each defect
| Defect | Main cause | Evidence |
|---|---|---|
| Proportion error, median 35 % | **A, the AI model:** one picture cannot show depth, so SF3D guesses it. **B, the input:** the benchmark pictures look down from about 20°, which shortens the depth | Raw GLB measured; E keeps size within 0.1 % |
| Flat keychain and wrench 4–5× too thick | **A:** SF3D gives flat objects a rounded "pillow" depth | The raw GLB was already thick; the tag test above stays 3 mm |
| Models lean 10–20° | **A + B:** SF3D keeps the camera's view angle, and the pictures were taken from above. **H:** NEXORA did not stand models up | The lean matches the camera height of the pictures. Fixed: Stand upright, plus a note after the build |
| Soft, blotchy texture | **A:** SF3D bakes a single-view texture, so the back is invented. **C:** NEXORA asks for a 1024 texture unless "best" is chosen (2048). **G:** the benchmark grid used one corner camera with simple lighting | Grid of the raw GLBs. The printable copy **by design** keeps only up to 12 flat print colours (F). The full texture stays in the kept original |
| Fine detail lost (gear teeth, wrench jaws) | **A** mostly: already soft in the raw GLB. **E** adds softening below about 0.6 mm. **F:** SF3D's normal map (fine bumps) cannot be printed, so the printable copy drops it | Grid; the audit above |
| Preparation helps some pictures, hurts others | **B:** NEXORA crops with a 12 % margin and enlarges, then SF3D crops again (foreground 0.85), so it is mostly redundant. It helps thin objects (more pixels on the wrench) and hurt the planter (outline 92 → 86 %) | Benchmark pairs |
| TripoSG returns RuntimeError | **Provider side:** the free Space fails inside its own code. Nothing in NEXORA's request can fix this | 14/14 failed at the Space; SF3D worked from the same browser in the same session |
| D, GLB conversion | Not a cause of the shape defects. The printable copy samples one colour per triangle from a texture of at most 1024 px. The original file is kept byte for byte | `glbTriangles`, `keepOriginal` |

## So what can NEXORA fix at $0?
- **H, orientation:** done (Stand upright, plus a note after the build).
- **Scale:** done (Fit all sides). For flat products, NEXORA now points to the precision maker.
- **C, texture resolution:** ask SF3D for 2048 when the free quota allows. This costs the same quota (about 5 s of GPU). To be tested live.
- **E, conversion detail:** show the shape-change report to the buyer (done). Offer a finer cell for small detailed models (for later; it costs memory).
- **B, input:** tell the buyer to photograph the object from the side, at object height, because a picture taken from above causes both the lean and the depth error. This is now in the picture check advice.
- **A, depth and detail:** cannot be fixed inside NEXORA. It needs a better free model (see the research in `docs/AI-FREE-OPTIONS-26DEC.md`) or more than one picture.
