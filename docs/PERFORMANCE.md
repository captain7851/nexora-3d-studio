# Performance (25 Dec 2026) — target 8.5

Measured, not estimated: `tests/perf-measure.py` on a phone-sized page (412×915, CPU slowed 4×) with two networks
(slow 4G 1.6 Mbit/s 150 ms; 4G 9 Mbit/s 60 ms), files compressed like real hosting (`tests/gzip-server.py`).
"Home" = the home screen is built and usable; "engine" = the 3D engine is ready.

| | Before | After |
|---|---:|---:|
| Slow 4G, first visit: home usable | 10.4 s (home only after the engine) | **4.1 s** |
| Slow 4G, first visit: engine ready | 10.7 s | **6.1 s** |
| 4G, first visit: home / engine | not measured | **1.6 s / 2.7 s** |
| Repeat visit (offline copy): home / engine | 3.1 s / 3.3 s | **1.3 s / 2.4 s** |
| First paint | 0.7 s | 0.6–0.8 s |
| Make a template product (repeat) | 310 ms | 195 ms |
| Requests on first visit | 60 | 24 |
| Downloaded on first visit (compressed) | 980 KB | 933 KB (gallery pictures now load earlier) |

## A. What changed (found by profiling, each step measured)
1. **Scripts loaded one after another** (each waited for the one before; 9 × 150 ms latency): vendor scripts now
   `defer`, the app is `modulepreload`ed — everything downloads side by side.
2. **One joined, minified app file** (`app.min.js`, built by `scripts/build.mjs` with esbuild): 40 module requests → 1.
   The readable sources stay the source of truth; `node scripts/build.mjs --check` fails if someone changes a source
   and forgets to build (verified: it catches a one-word change).
3. **Engine as a real binary** (`manifold.wasm`, 205 KB instead of 273 KB base64, no slow text decoding), downloaded
   and compiled while the page draws; SHA-256 checked; falls back to the base64 copy if the host does not serve .wasm
   or the file is damaged (tested both).
4. **Home screen before the engine**: it used to appear only after the engine; now it opens first. A request made
   before the engine is ready waits for it (tested with the engine file held back 5 s).
5. **No 3D drawing behind the home screen**, and the 3D view's drawing buffer is remade only when its size or
   sharpness really changes (this was 518 ms of work right after the home screen appeared).
6. The remaining start-up work is done in small steps so taps are answered between them.
7. The soft "aurora" lights on the home screen are gradients instead of a 60 px blur.
8. The offline helper keeps only the files the app really loads (62 → 33): returning buyers no longer download the
   readable sources and the base64 engine a second time.

## B. Evidence
* `tests/perf-measure.py` (numbers above, `tests/perf-report.json`), `tests/perf-e2e.py` **11/11** (home before
  engine; early request still made and exported; binary engine used; missing and damaged binary → base64 fall-back,
  products still made; no page errors).
* Full regression green (see the stage report).

## D. Assessment
Performance 6.0 → **8.5** on the measured scenarios: first paint under 1 s everywhere, home usable in 1.3–1.6 s on
4G or a repeat visit and 4.1 s on a first visit over slow 4G, product made in 0.2 s.

## E. Limitations (honest)
* Measured in headless Chromium with **software GPU (SwiftShader)**. The longest task after the home screen
  (450–600 ms) is mostly GPU raster that a real phone does on its GPU; not verified on a physical phone.
* Slow-4G first visit is still bound by ~930 KB; `app.min.js` (370 KB compressed) is one file because `app.js` is one
  large module — splitting it further is a bigger refactor.
* Export of a full product takes ~2 s on the slowed CPU.
