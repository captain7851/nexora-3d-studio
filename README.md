NEXORA 3D STUDIO v17j - complete source (all 88 files of the live artifact)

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
