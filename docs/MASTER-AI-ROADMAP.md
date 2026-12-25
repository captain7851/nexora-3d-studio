# NEXORA 3D Studio — Master AI roadmap (v17k.5, planning only)

Baseline audited: branch `main`, commit `c9beecc` (v17k.5 stage 2). Nothing in this document has been run on a real AI
model yet. **No AI 3D generation has been shown to work on Shahid's hardware or anywhere else in this project.**

## 1. What the code actually does today (audited file by file)

Legend: **REAL** = implemented and tested here · **REAL, UNTESTED LIVE** = code exists and talks to a real service, never
run end to end in our tests · **TEST ONLY** = a stand-in for tests, never AI · **MISSING** = not built.

### Creative generation

| Capability | Status | Where | Notes |
|---|---|---|---|
| Deterministic product templates (ladybug, lantern, axolotl, label, pig and ~30 older ones) | REAL | `presets*.js`, `nx-scene.js`, `app.js generate()` | 58/58 automated benchmark each for the 5 products; labelled templates, not AI |
| Image → 3D via free Hugging Face Spaces (TRELLIS.2, TRELLIS, Hunyuan3D-2) | REAL, UNTESTED LIVE | `nx-gen.js makeGradio/imageTo3D`, `app.js aisMake` | Needs the person's HF account; free ZeroGPU quota is minutes per day (see §3) — TRELLIS.2 needs about 6 GPU-minutes per model by the app's own error text, more than a free day |
| Image → 3D via fal.ai | REAL, UNTESTED LIVE, **PAID** | `nx-gen.js makeFal` | Charges per run with the person's own key; price shown. Not part of the zero-budget plan |
| Words → 3D | REAL, UNTESTED LIVE | `nx-gen.js wordsToImage` then `imageTo3D` | This is **text → image → 3D**, not native text-to-3D. The UI shows "Picture → 3D shape" steps |
| Local AI service (127.0.0.1, token, job states) | REAL | `ai/server/*` | 42 security + 5 smoke tests |
| TripoSR provider (local) | REAL CODE, NEVER RUN | `ai/server/providers/triposr.py` | Reports "not installed" honestly; never ran on a GPU |
| Test pyramid provider | TEST ONLY | `ai/server/providers/test_shape.py` | Labelled "not AI"; only with `--test-provider` |
| Provider contract + job manager | REAL | `ai/contracts/provider.js`, `ai/jobs/job-manager.js` | 34 tests; no silent template fallback |
| "AI on this computer" box | REAL | `app.js` (v17k.4) | 14 browser tests (with the test provider only) |
| Native text-to-3D model | **MISSING** | — | No native model wired anywhere |
| Generation history / reproducible metadata per job | PARTIAL | job records in memory; `gen` field on objects | Not saved as files; no seed/settings record |

### Appearance

| Capability | Status | Notes |
|---|---|---|
| PBR viewer (MeshStandard/Physical, roughness/metal maps, bump, clearcoat, env map, soft shadows, tone mapping) | REAL | `app.js` ~lines 180–370 |
| Import GLB/glTF/OBJ/STL/PLY/STEP | REAL | GLB loader keeps textures for imported files |
| **AI GLB appearance preserved** | **MISSING** | `aisBuild` turns the AI GLB straight into voxel-remeshed, palette-coloured printable solids. The original GLB, its textures and PBR maps are **not kept** |
| GLB/OBJ/STL/3MF export | REAL | GLB via three.js GLTFExporter; roughness maps can be left out (`exportGLB.roughLeftOut`) |
| Independent-viewer check of exported GLB | MISSING | Never opened in an outside viewer by a test |

### Printability (engineering engine)

| Capability | Status | Evidence |
|---|---|---|
| Mesh checks, safe repair, self-intersection detection | REAL | `core.meshCheck`, `nx-repair.js` 118 tests, `nx-intersect.js` 65 tests |
| Export read-back (STL/3MF/zip) | REAL | 100+100 export test |
| Wall thickness, overhangs, bridges | REAL | `core.wallCheck`, `nx-print.js` |
| Multi-colour 3MF with purge table | REAL | PrusaSlicer slicing tested |
| Slicer validation | REAL | PrusaSlicer 2.7.2 CLI in tests |
| Separate "source asset" vs "printable derivative" | **MISSING** | see Appearance gap above |
| Physical print validation | NOT_TESTED | forms ready (`tests/product-physical-validation.*`) |

## 2. Gaps that block "Meshy/Tripo-class"

1. No AI model has produced a single verified output in this project.
2. No native text-to-3D.
3. AI appearance is thrown away at import (only a printable, palette-coloured derivative is kept).
4. No creative benchmark with real outputs and human scores.
5. Office PC GPU unknown (its browser reports Intel HD Graphics 4600 only).

## 3. Execution modes and the hardware decision tree

```
Run scripts\hardware-probe.bat on the machine
│
├─ NVIDIA, ≥ 16 GB VRAM ............ LOCAL GPU: TRELLIS-image / TRELLIS-text (licence check), TripoSG, Hunyuan3D shape
├─ NVIDIA, 10–16 GB ................ LOCAL GPU: TripoSG (>8 GB), Hunyuan3D-2.1 shape (10 GB), TripoSR; TRELLIS is TIGHT/NO
├─ NVIDIA, 6–10 GB ................. LOCAL GPU: TripoSR (6 GB), SF3D (7 GB, licence registration); others → REMOTE-FREE
├─ NVIDIA < 6 GB, AMD, Intel only .. no local AI → REMOTE-FREE (Kaggle) ; LOCAL CPU only for TripoSR/Shap-E tests (slow)
└─ probe fails / unknown ........... treat as "no local AI"; never guess
```

- **LOCAL GPU** — `ai/server/app.py` with a real provider. Results labelled "on this computer".
- **REMOTE-FREE** — first choice: **Kaggle Notebooks** (free, about 30 GPU-hours a week, P100 16 GB or 2× T4, no card,
  phone-verified account, quota floats). A notebook, not an API: the person runs it, then downloads the GLB and imports
  it into NEXORA, which validates it. Labelled "remote-free (Kaggle)". Pictures leave the computer: the person must agree
  each time. Second: free Hugging Face ZeroGPU Spaces (already wired) — only a few GPU-minutes a day for a free account,
  so mostly unusable for TRELLIS.2.
- **LOCAL CPU** — only TripoSR and Shap-E are realistic, very slow; never presented as GPU speed.
- The 8 GB laptop stays the editor and test machine. Nothing loads weights by itself.

## 4. Stages and exact acceptance criteria

Every stage keeps: 81/81 run-tests, 5 products 58/58, all AI/security/repair tests passing, no paid dependency, no
weights in Git, no template ever labelled AI.

| Stage | Goal | Done only when (all true) |
|---|---|---|
| **G0 Hardware gate** | know the machines | probe JSON for laptop and office PC saved in `tests/evidence/`; model chosen from the tree above; Shahid approves the install |
| **G1 Source preservation** — DONE (see docs/G1-SOURCE-PRESERVATION.md; 53/53 + 36/36 tests, test files not AI) | keep AI appearance | every AI/import job stores the original file unchanged next to a separate printable derivative; GLB re-exported with its textures opens in an independent viewer (three.js + Blender bpy) with the same texture count and triangle count ±0; tested with 3 sample GLBs of known content |
| **G2 First real image-to-3D** | one model works | 10 different reference images, each job: real model inference (log shows model id + version + seed), output file saved, mesh validation report, time and peak VRAM/RAM recorded; 0 template fallbacks; failures listed with reasons; Shahid has seen all 10 outputs |
| **G3 Text-to-3D** | words work | native text-to-3D model run on the 15-prompt benchmark **or** a documented "not feasible" plus a text→image→3D pipeline that is labelled as two steps in the UI and in metadata |
| **G4 Creative benchmark** | measure quality | 15 prompts × chosen route; human scores filled (shape, detail, realism, colour, material, prompt adherence, completeness, each 0–5); printability scored separately |
| **G5 Appearance engine** | premium look | PBR maps (base colour, roughness, metallic, normal) survive import → view → GLB export, checked by pixel/texture comparison; transparency and multi-material cases tested |
| **G6 Printability conversion** | AI → print | pipeline: source kept → inspect → optional safe repair → scale → parts → walls → colours → STL/3MF → read-back → PrusaSlicer; every step logged; 10 AI outputs through it with slicer results |
| **G7 Competitor benchmark** | honest comparison | same 15 prompts/images in Meshy and Tripo (free tiers, by Shahid), files kept, scored on the same sheet; no claim without the scores |
| **G8 UI redesign** | premium workspace | only after G2; plan in §5 |

## 5. Interface plan (implement after G2)

Large viewport with studio lighting · prompt and reference-image workspace · model selector showing where it runs and
its licence · live progress with cancel · Quality panel and Printability panel side by side (never merged) · materials
and colours · export workspace · generation history with metadata and recovery · a clear badge on every asset:
**AI (model, where)**, **Template**, or **Imported**.

## 6. Zero-budget strategy

- Kaggle free GPU for heavy models; local GPU only if the probe allows; no paid API in the default path.
- One model at a time: install, run the 10-image set, record, decide, then the next.
- Prefer MIT/Apache-licensed weights; models with extra conditions (Stability Community, Tencent Hunyuan, Meta DINOv3)
  only with the condition written into the UI.
- Shahid's time is the scarce resource: each stage ends with one short approval question.

## 7. Next approval needed from Shahid

1. Run `scripts\hardware-probe.bat` on the office PC (or confirm it has no NVIDIA card).
2. ~~Approve G1~~ G1 is done: originals are kept byte-identical with checksums; Original / Printable switch in the viewer.
3. Approve (or not) using a free Kaggle account for the first real model test, accepting that test pictures are uploaded
   to Kaggle.
