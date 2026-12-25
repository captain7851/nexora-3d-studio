# NEXORA 3D STUDIO — Master Upgrade, Stage 0 audit (25 Dec 2026)

Audited at commit `543f80b` (branch `main`, the only branch; working tree clean, GitHub in sync). No code was changed
for this audit. Budget used: $0.

## 1. Current architecture

| Layer | Files | Size | Notes |
|---|---|---|---|
| App shell + almost all UI | `index.html`, `app.js` | 5,738 lines / 588 KB in one ES module | Grown by "VERSION n" sections (v8, v9, v11, v12, v17k…). Loaded up front. 35 static imports, 2 lazy imports. |
| Geometry core | `core.js` (meshCheck, STL/3MF/zip with read-back, Manifold lib), `nx-geom.js`, `nx-mesh.js`, `nx-print.js` (orientation, supports, voxel remesh, split to bed), `nx-repair.js` (safe repair), `nx-intersect.js` (self-intersections), `nx-quality.js` (G3), `nx-trace.js` (BVH ray tracer, image tracing) | ~300 KB | Manifold WASM (706 KB) is the solid kernel. |
| Scene / project | `nx-scene.js` (project format, history, parse/clean), `nx-store.js` (IndexedDB, localStorage fallback) | 89 KB | Project format versioned, backward compatible; G1 assets inside the project. |
| AI | `nx-gen.js` (Hugging Face Gradio client, fal.ai client, engines SF3D/TripoSG/TRELLIS/Hunyuan), `nx-ai.js`, `nx-agent.js`, `ai/` (provider contract, job manager, local Python service, output validation, G1 asset store, GLB inspector) | ~110 KB | Browser calls public Spaces directly; no NEXORA backend. |
| Templates | `presets.js`, `presets-v17k.js`, `presets-flat.js` | 45 KB | Code-string generators run in a checked sandbox (`nx-sandbox.js`, acorn). |
| Other studios | motion, rig, cloth, particles, physics, mocap, textures, images, hub | ~200 KB | Outside the 3D-print core; kept. |
| In-browser small AI | `models/` (depth, pose, cut-out; ONNX/TF.js as JS chunks) | 47 MB | Loaded only when those tools are used (not precached by the service worker). |
| Vendor | three r147, loaders, OCCT (STEP), onnxruntime, tfjs, cannon, acorn | 25 MB | Licences in `THIRD_PARTY_LICENSES.txt`. |
| Offline | `sw.js` | — | Network-only for `/api/`; precaches the app files. |
| Tests | 32 scripts (Node + Playwright/Chromium + Blender + PrusaSlicer) | 47 MB tracked, 128 MB on disk | `tests/product-benchmark-out` alone is 122 MB on disk (82 files tracked). |

## 2. What already works (verified by tests at `543f80b`)

| Area | Evidence |
|---|---|
| Core modelling, scenes, undo, save/autosave/restore | run-tests 81/81; browser-stress 50 cycles PASS |
| STL/3MF export with read-back, multi-colour 3MF, PrusaSlicer slicing of the 5 product templates | product-benchmark 5 × 58/58 |
| Safe repair (undo on worse, bbox/volume guards) | mesh-repair-adversarial 118/118; repair-browser-e2e 14/14 |
| Self-intersection report | 65/65 |
| G1 original AI GLB kept byte-identical, Original/Printable switch | 53/53 + 36/36 |
| Remote AI: SF3D live on a weak PC (Intel HD 4600), no account | G2-A: 12/12 generated; real output → 62 closed printable parts |
| Honest quota handling, no wasted calls after a refusal | quota 5/5 |
| Precision flat products (keychain, coaster, plant label, nameplate, tag) | 40/40 + 24/24 |
| Geometry quality control (measured thickness, pieces, shape) | 28/28 + 12/12 |
| Local AI service security (127.0.0.1, token, origin checks) | ai-security 42/42 |

## 3. Weak areas and known defects (most important first)

1. **AI visual quality** — only SF3D is verified. Its outputs lose features (mug handle), make flat things too thick,
   get proportions wrong on 3 of 12 test pictures, and arrive with non-manifold edges. TripoSG never ran (quota). No
   native text-to-3D. Free quota: ~19 SF3D models, then a wait of ~9 hours per network.
2. **The printable copy throws away textures.** It keeps at most 12 flat colours sampled from the texture; the
   original keeps everything (G1). Fine for single-colour printing; weak for multi-colour or painted prints.
3. **No production backend.** Buyers' browsers call public Spaces directly. No accounts, per-buyer quota, job history
   on a server, or outage fallback beyond honest messages. Cannot be fixed with reliability at $0 (see §7).
4. **`app.js` is a 588 KB monolith** loaded before first paint; hard to test UI pieces separately; repeated patterns.
5. **No Content-Security-Policy** in `index.html`; 61 `innerHTML` assignments (most use `esc()`, all need an audit).
6. **Paid option still visible:** AI Studio offers fal.ai (paid, the buyer's own key). It is labelled as charging, but
   it conflicts with the zero-budget product story; it should be a clearly marked optional advanced choice.
7. **Physical printing never verified**; slicer checks run only in the test suite, not for buyers.
8. **Missing-feature detection** (handles, thin parts the AI dropped) does not exist; G3 only measures what is there.
9. **Repo weight:** 122 MB of benchmark output on disk; tracked outputs make clones slow.
10. **Viewer:** no environment-lit material preview in the main viewport for originals (the benchmark render had it;
    the app view does not use RoomEnvironment for originals), no turntable/inspection modes for AI originals.

## 4. Duplicated code

* Three ways to turn scene/GLB geometry into triangles: `glbTriangles` (AI import), `m9WorldTris` (scene), `meshArrays`
  (Manifold) — plus a fourth copy in the benchmark scripts.
* Two GLB readers: three.js `GLTFLoader` (viewer) and `ai/assets/glb-inspect.js` (independent check) — intentional.
* Status cards (repair card, original/printable card, quality card) are three separate hand-built panels with the same
  styling and behaviour.
* Several "VERSION n" blocks in `app.js` re-implement small helpers (formatting, save buttons, toasts).

## 5. Security review (baseline)

| Item | Status |
|---|---|
| Secrets in code / repo | None found. Tokens are the buyer's own, kept in memory or (opt-in) localStorage; sent only to the matching host (`aisTokenHost`). |
| Third-party processing disclosure | Shown before sending in AI Studio (since today). Home-prompt AI path should show it too — **to check**. |
| Upload limits | Pictures 25 MB, video 300 MB, 3D models 120 MB / 2 M triangles, CAD 40 MB, HDR 60 MB, AI result 200 MB. Project JSON files: **no size limit** — to add. |
| Malformed GLB | Inspector refuses bad headers/lengths; GLTFLoader errors are caught. Fuzz test: **missing**. |
| Code execution | Template/script code runs through an acorn-checked sandbox; no `eval`/`new Function` outside it. |
| XSS | 61 `innerHTML`; no CSP. **Needs a full audit + CSP.** |
| Local AI service | 127.0.0.1 only, session token, origin/Host checks, no CORS (42/42). |
| Multi-user isolation | Not applicable yet (no backend); projects live in each buyer's browser. |

## 6. Performance (baseline)

* Works on the office PC (Intel HD 4600, 4 threads, 8 GB, no WebGPU): SF3D generation + G1 + printable rebuild of a
  25k-triangle model ran in that browser (rebuild 5–15 s).
* Quality modes exist (`PR.pickQuality` from device memory/cores; pixel ratio and shadow size adapt).
* First load: ~2.5 MB of app JS/WASM before the 3D view (588 KB app.js, 706 KB Manifold, 608 KB three, vendor
  loaders). Not yet measured on a slow connection.
* G3 check: 42k triangles in 0.45 s (software graphics). Autosave of projects with large originals (base64 in the
  project) will be slow above ~50 MB.

## 7. Zero-budget production reality

A reliable, always-available commercial AI service cannot be built at $0: free Spaces have per-network quotas, queues
and can change. The best $0 design is: browser-direct calls to free Spaces (each buyer's own anonymous quota), honest
quota messages, the provider contract ready for a paid backend later, and non-AI tools (precision maker, modelling,
repair, printing) that always work. This is what NEXORA does now.

## 8. Baseline scorecard (evidence-based, not targets)

| Category | Now | Why (evidence) | Realistic at $0 |
|---|---:|---|---:|
| AI visual generation quality | 4.0 | SF3D only; missing features, proportion errors (G2-K) | 6–7 (better inputs, model choice, TripoSG when quota) |
| Geometry accuracy and detail | 4.5 | proportion error ≥ 0.4 on 3/12; handle lost | 6–7 |
| Texture and material quality | 5.0 | original keeps PBR maps; printable keeps ≤ 12 colours; main viewer not environment-lit | 7.5–8.5 |
| AI provider integration | 5.5 | contract, job states, honest errors, quota stop; one verified engine | 7–8 |
| Geometry repair and validation | 7.0 | safe repair, intersections, G3 measured thickness | 8.5 |
| 3D printing workflow | 6.0 | closed solids + export read-back; slicer only in tests; no physical prints | 7.5–8 (8.5 needs real prints) |
| UI/UX and buyer experience | 5.0 | many panels, monolithic UI, not user-tested | 7.5–8.5 |
| Performance on ordinary hardware | 6.0 | runs on HD 4600; heavy first load not measured | 8–8.5 |
| Production architecture and resilience | 3.0 | no backend; free Spaces only | 5 (honest ceiling at $0) |
| Security and data protection | 5.5 | no CSP, innerHTML audit pending, consent note partial | 8–8.5 |
| Product creation workflow | 6.5 | templates, precision maker, AI routing, G1, G3 | 8–8.5 |
| Testing and reliability | 7.5 | 15 suites, adversarial + browser + slicer; no physical | 8.5 |

8.5 in every category is **not** reachable at $0 for AI quality and production reliability; it is reachable for
repair/validation, testing, security, performance, texture viewing and the product workflow.

## 9. Staged plan (stop and report after each)

| Stage | Highest-value work | Proof required |
|---|---|---|
| 1 AI quality | (a) input preparation: auto-crop, centre, square-pad, contrast/size normalisation, background check before sending; (b) finish the SF3D visual benchmark with environment lighting when quota refills; (c) TripoSG retry; (d) research free text-to-3D candidates (licence, hosting, hardware) — document, integrate only if a free hosted endpoint really works | same 12 pictures before/after preprocessing, scored separately |
| 2 Geometry intelligence | missing-feature warning (silhouette of the result vs the input picture), bad scale/normals/size checks in G3, repair log with undo on the printable copy | adversarial tests + real SF3D outputs |
| 3 Printing | buyer-visible print-readiness ladder (validated → closed → export verified → slicer checked → physically printed), multi-part export, orientation/overhang report | PrusaSlicer runs, read-back |
| 4 Precision modelling | a few high-value parametric generators (containers/organisers, brackets, holders) with real dimensions | geometry + slicer tests |
| 5 Viewer and UI | environment-lit original viewer, inspection modes, one shared status-card component, progressive Create → Generate → Inspect → Improve → Validate → Export flow | screenshots, browser tests, accessibility checks |
| 6 Architecture | provider adapters cleaned up; paid fal.ai moved to a clearly marked optional advanced setting; backend-ready interface | contract tests |
| 7 Security/performance | CSP, innerHTML audit, project-file size limit, malformed-GLB fuzzing; load-time and memory measurements on weak hardware | security tests, timings |
| 8 Final benchmark | rerun everything, compare with this baseline | full report |
