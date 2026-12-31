NEXORA 3D STUDIO v17k.5 - complete source (all 88 files of the live artifact)

Latest (31 Dec 2026): production checks for Etsy files (PASS / FIX / FAIL / HOLD), real PrusaSlicer check, Etsy package,
assembly, moving parts, mockups, and a permanent quality system: see docs/ROADMAP-8.5.md and quality/. The version line
above names the last numbered release; the newest code is the latest commit on main.

Everything the live app uses is in this ZIP: NEXORA's own code, the vendor libraries (three.js, Manifold WASM,
cannon-es, OCCT CAD reader, ONNX Runtime, TensorFlow.js) with their licences, the in-browser AI model weights
(models/), and the gallery pictures. Each file matches the live artifact byte for byte (SHA-256 checked).

To run: serve this folder with any static web server, for example
    python -m http.server 8000
then open http://localhost:8000/ in Chrome. Opening index.html straight from the disk (file://) will not work,
because the app loads ES modules, workers and WASM.

Changes in v17i (compared with v17h): AI calls have time limits and Stop buttons, the Hugging Face token goes only
to NEXORA's own Spaces, Hunyuan3D is opt-in (its licence excludes the EU, the UK and South Korea), Etsy photo
previews no longer leak memory, the STL header says NEXORA, and the service-worker cache is renamed nexora-v17i.

Changes in v17j (fixes from the ChatGPT code audit): design scripts can no longer build code from text
(eval, Function and every function constructor are removed in the design helper) or load code with import();
the 3D engine start fails with a clear message (or after 60 s) instead of hanging; STL and 3MF exports are checked
first (broken numbers or triangles are refused, open or non-manifold edges are reported); the time limit and Stop
work on browsers without AbortSignal.any; voxel remesh frees every piece it splits off; the 3MF metadata says
NEXORA 3D Studio instead of HeartForge; service-worker cache renamed nexora-v17j.

Changes in v17j.1 (from ChatGPT's second review): the import check ignores comments and '...'/"..." text but
still checks template strings; exports leave out triangles that use the same corner twice, and the export check
also reports flat triangles and triangles facing the wrong way; the old-browser abort listeners are removed after
each request; the 60-second engine start timer is cleared; the acceptance report says v17j. Design scripts were
already stopped by nx-sandbox.js after 25 seconds (the helper is terminated).

Changes in v17j.2 (ChatGPT's third review, top 5):
1. Script check uses a real JavaScript parser (acorn, MIT, vendor/acorn/) in the design helper: every import() or
   import.meta is found exactly, and text in strings, templates, comments or regular expressions no longer causes
   false alarms. A script with a mistake is refused with a clear message.
2. Mesh check also finds duplicate triangles, counts separate pieces, judges flat triangles against the model's size,
   and checks the mesh again after flat triangles are taken out of an export.
3. Remesh frees every temporary solid even when something fails (union or simplify), and reports how much the shape
   changed: size and volume before and after, how far the surface moved both ways, and whether thin details vanished.
   The report is shown in the Remesh message.
4. and 5. tests/run-tests.mjs: 52 repeatable tests (sandbox attacks, parser edge cases, mesh checks, Boolean results,
   STL and 3MF read-back, PrusaSlicer reading and slicing both files, 100 remeshes with a leak counter). Run
   `node tests/run-tests.mjs`; it writes tests/report.json and tests/report.html.

Changes in v17k (Stage 1: reliable exports, honest claims, memory):
1. Every export path reports problems: Etsy bundle (no longer fails silently), per-colour STL set, bed pieces,
   painted slicer 3MF and the Etsy pack. Broken geometry stops the file with a message; open, flipped, flat or
   duplicate triangles are named per file after saving.
2. Painted (multi-colour) 3MF: the union of colour parts left 19 to 32 empty sliver shells; PrusaSlicer counted each as
   a part. They are dropped; panda, bear and fox are now one manifold part with all 7 colours. Tested in PrusaSlicer
   2.7.2: the 7-filament G-code uses every colour (T0 to T6, wipe tower off). Known: with the wipe tower on, this
   headless PrusaSlicer crashes on the 7-colour characters (a 2-colour cube works); not yet tested in Bambu Studio,
   OrcaSlicer or the PrusaSlicer app.
3. Home page and AI route no longer promise Meshy-like results in 1 to 3 minutes. Inside the Claude preview the AI
   route says plainly that the AI services cannot be reached there.
4. Memory: Stats chip tooltip shows GPU shapes and pictures, 3D engine MB and page MB (Chrome); a warning appears at
   80% of the page's limit. The shape cache now has a size limit (96, 192 or 384 MB by quality mode): before, each
   remesh + undo kept about 9 MB until 500 entries piled up. Remesh volume report now counts overlapping parts once.
Tests: node tests/run-tests.mjs (71 tests) and python tests/browser-stress.py (memory in a real browser).

Changes in v17k.5 (Stage 3.3: geometry reliability and safe repair; ChatGPT's plan):
- Office PC GPU not confirmed (its browser reports Intel HD Graphics 4600 only); no AI model installed. Shahid runs
  scripts\hardware-probe.bat there to confirm whether an NVIDIA card exists.
- Audit of the old repair (tests/mesh-repair-audit.mjs): it invented geometry for a NaN corner, deleted good triangles
  where two solids touched, closed open sheets and open boxes, and had no size check or undo. The export gate let an
  all-flat model through. Details in docs/MESH-REPAIR-RELIABILITY.md.
- New nx-repair.js (safeRepair): fixes only defects with one right answer (repeated corners, collapsed triangles,
  zero-area slivers, doubled triangles, winding, small flat holes); reports the rest (non-manifold edges, large openings,
  open sheets, separate pieces and crumbs, scale, thinness); blocks NaN, missing corners, empty and all-flat models.
  Every step is re-checked and undone if it makes things worse, grows the model or changes a closed solid's volume;
  at most 3 passes; the original is always kept. All three Repair buttons use it.
- core.js: an all-flat model is now blocked at export.
- Tests: mesh-repair-adversarial.mjs 118/118 (22 broken meshes plus every benchmark STL), repair-browser-e2e.py 14/14.
- Stage 2: nx-intersect.js self-intersection detection (report only, never repair; NONE / FOUND / INCONCLUSIVE /
  NOT_CHECKED; 5-micron touching tolerance; grid acceleration; 1.5 s budget in the app), used by safe repair and AI
  output validation. tests/mesh-self-intersection.mjs 65/65 incl. false-positive cases and all product STLs.
  Persistent "Repair result" box (Fixed / Tried and undone / Still to check / Checked / Not checked here / original
  kept); survives autosave, undo/redo and other actions, says when the model changed since; screenshot in
  tests/evidence/repair-result-box.png.

Changes in v17k.4 (Stage 3.2: free open-source AI architecture; ChatGPT's plan):
- No AI model is installed or claimed to work. This step builds the path a free local model will use, and tests it.
- Hardware check: scripts/hardware-probe.bat (Windows, double-click), hardware-probe.ps1, hardware-probe.py. Reports CPU,
  RAM, dedicated VRAM (separate from shared GPU memory), CUDA, PyTorch, disk, and which free models fit
  (YES / LIKELY / TIGHT / NO). docs/HARDWARE-COMPATIBILITY.md explains it. tests/hardware-probe-test.py: 14/14.
- Provider contract and jobs: ai/contracts/provider.js (health, capabilities, generateFromImage/Text, getJobStatus,
  cancelJob, dispose; 8 job states; error codes; "template, not AI" labels), ai/jobs/job-manager.js (no silent
  template fallback, nothing completes without NEXORA's check, paid providers only when chosen, timeouts, cancel).
- Optional local AI service: python ai/server/app.py (standard library only). Serves NEXORA and the API on one
  address, 127.0.0.1 only; Host and origin checks, per-start session token, size and file-type checks, no CORS, no
  shell. Providers: TripoSR (written, not yet run on a GPU; reports "not installed" honestly) and a test pyramid
  that is clearly "not AI". docs/LOCAL-AI.md is the setup guide.
- App: new "AI on this computer" box. States: AI unavailable, service disconnected, model not installed, downloading,
  loading, running, validating, success, failed, cancelled. Every result shows provider, model, where it ran, AI or
  template, the mesh check, and that the print check and a physical print are still to do.
- AI output checks: ai/validate-output.js reads STL/OBJ (GLB through the app's reader), welds, and reports generation,
  mesh, printability (watertight, non-manifold, shells, degenerate, scale) and physical status separately.
- Fixed while building: the offline helper (sw.js) would have cached live AI job answers; /api/ is now never cached.
- Tests added: ai-provider-contract.mjs 34/34, ai-output-validation.mjs 23/23, ai-security-test.py 42/42,
  ai-server-smoke.py 5/5, ai-browser-e2e.py 14/14. docs/AI-MODEL-MATRIX.md (licences and requirements, with sources),
  docs/AI-ARCHITECTURE.md (diagram and the rule-to-test table).

Changes in v17k.3 (Stage 3.1: real-world product validation; ChatGPT's plan):
- No app code changed in this step; it adds the validation tools and records. All earlier tests still pass.
- Gate 1, visual review: tests/product-review-sheet.html (six straight views per product, score boxes, a critical-defect
  tick, reviewer name, "Copy scores as JSON"); tests/apply-visual-review.py puts the scores into
  tests/product-visual-review.json (status PENDING until a person scores; reviewer, date, comments, evidence files).
- Gate 2, physical prints: tests/product-physical-validation.html (form to fill next to the printer; checks each
  measured size against +/-max(0.3 mm, 1%) itself) and tests/apply-physical-validation.py into
  tests/product-physical-validation.json. Every product is NOT_TESTED until a real print is measured.
- Browsers: tests/browser-compatibility.py tests Chromium, Firefox and WebKit where they can start (start-up, WebGL,
  WASM, 5 products, undo/redo, STL/3MF/painted 3MF read back, reload recovery, failed AI, no uncaught errors or
  unhandled rejections). Here: Chromium PASS; Firefox and WebKit NOT_TESTED (cannot be installed in this workspace).
- Free hosting: tests/deployment-smoke.mjs checks GitHub Pages readiness without publishing anything (relative paths,
  exact letter case, sizes, file types, no keys in files, no COOP/COEP needed, service worker scope) and serves the
  app from a /nexora-3d-studio/ sub-folder. All checks pass, and the browser test passes on that sub-folder too.

Changes in v17k.2 (Stage 3, Gates 3 and 4: exports you can trust, and a stress test in a real browser):
- Every STL, 3MF, painted 3MF, plate 3MF and zip is read back inside the app before it is called saved: triangle count,
  size, every corner and triangle in the 3MF, a colour on every painted triangle, every zip entry at full size. A file
  that does not read back the same is an error with a plain message; nothing is downloaded and the project is unchanged.
- An empty file is never handed to the browser as a download.
- Painted 3MF files carry a purge table for every pair of colours. Without it PrusaSlicer 2.7.2 crashed (segfault) on
  7-colour files with the wipe tower on. Now tested: panda, bear and fox slice with the wipe tower on, all colours used.
- Autosave fix: a reload no longer replaces your last session with an empty project before you can restore it.
- tests/run-tests.mjs: 81 tests (adds 100 STL + 100 3MF exports in a row, broken files caught, failed export leaves the
  mesh unchanged, wipe-tower slicing of 7-colour files).
- tests/browser-stress-v2.py (Gate 4): for each of the 5 products, 50 create/delete cycles, 20 exports, 10 undo/redo;
  autosave and reload recovery; a failed AI request with every outside website blocked; memory within +20%.
  Result on 25 Dec 2026 (headless Chromium): all checks passed, 0 page errors, memory 13 MB -> 19 MB.
- tests/render_review.py --six and tests/make-review-sheet.py (Gate 1 prep): six straight views of each product and a
  scoring sheet (tests/product-review-sheet.html). Scores are for a person to give; nothing is scored by the computer.
- Not done yet (needs a person or a decision): Gate 1 human scores, Gate 2 physical prints, free hosting.

Changes in v17k.1 (Stage 2: the 5-product benchmark ChatGPT specified):
- New free templates: ladybug glass marker, moon phase lantern, flexi axolotl (print-in-place, 4 captured joints),
  plant label with an inlaid name; characters can hold a four-leaf clover ("lucky pig"). The prompts now find them.
- A request that a tested free template covers completely is made by it even on the AI route (instant and free).
- Fixes found by the benchmark: the print step cut 1.5 mm off every model (now only round-bottomed ones; a 2 mm label
  was coming out 0.5 mm); colours made inside a template were lost in exports; lathe() left a 0.3 mm ledge inside the
  rim of vessels that narrow at the top, so slicers supported it from the floor; round windows needed supports;
  sliver and zero-length-edge triangles are now repaired on export; the wall check treats pointed tips under the
  0.8 mm detail rule instead of calling them thin walls; "60 mm tall" is now exact.
- Speak: clear message when the Claude preview blocks the microphone, and Windows Win + H voice typing as the way
  that works everywhere (NEXORA cannot start it; you press the keys).
- tests/product-benchmark.py: each product typed as a prompt into the real app, then size, mesh, colours, STL/3MF
  read-back, PrusaSlicer slicing (automatic supports, and strict 45° as information), multi-colour slicing,
  mechanical checks (tests/product-mech.mjs) and review pictures. Result: all 5 pass all automated checks (58/58).
  The 42 visual marks wait for a person (tests/product-visual-review.json). No physical print has been made.

## File map (for code review)

| File | What it does |
|---|---|
| index.html | Page shell, UI layout, loads app.js |
| app.js | Main app: UI wiring, AI panels (text-to-3D, agent), Etsy photo tools, Stop buttons |
| core.js | Mesh core: STL / 3MF export, geometry helpers |
| nx-scene.js | Three.js scene, camera, lights, viewer |
| sw.js | Service worker (offline cache `nexora-v17i`) |
| *.js (others) | Feature modules (generators, CAD import, AI helpers) |
| vendor/ | Third-party libraries (three.js, Manifold, cannon-es, OCCT, ONNX Runtime, TF.js) - not NEXORA code |
| models/ | AI model weights packed as JS - data, not code; skip when reviewing |
| gallery/ | Preview pictures |
| tests/ | Regression tests and their last report |
