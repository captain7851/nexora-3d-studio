NEXORA 3D STUDIO v17k - complete source (all 88 files of the live artifact)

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
