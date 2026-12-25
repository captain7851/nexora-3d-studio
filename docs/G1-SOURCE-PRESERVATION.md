# G1 — Source preservation (NEXORA 3D STUDIO)

Status: **implemented and tested** with test GLB files made in Blender. **No AI model was installed or run in G1.**
The test files stand in for AI output; the real providers (TripoSG, SF3D, TripoSR) come in G2 and later, after approval.

## The problem before G1 (audit)

| Where | What happened to the AI file |
|---|---|
| `aisBuild` (app.js), used by AI Studio photo/words, re-texture, and "AI on this computer" | The GLB was read once (`glbTriangles`), then welded, crumbs dropped, resized, palette-reduced and voxel-remeshed into solid colour parts. **The original bytes were thrown away.** |
| Textures, UVs, normal / roughness / metal maps, transparency, node transforms | Lost. Only per-vertex colour was sampled for the palette. |
| Project save, autosave, reload | Only the converted parts were stored, so the original could not be recovered. |
| Conversion failure | Nothing was kept at all. |

## Data flow after G1

```
AI provider → GLB bytes
   │
   ├─► 1. kept first: project.assets[src-<sha256 prefix>]  (exact bytes, SHA-256, metadata beside it; never changed)
   │
   └─► 2. a copy is converted: weld → clean → resize → rebuild as solids  =  PRINTABLE VERSION (the group's parts)
              │
              └─► 3. validation (closed surface, repair, intersections) → STL / 3MF export, read back inside the app
```

If step 2 fails, step 1 has already happened: the original stays in the project and the message says so.

## What was built

| Part | File | What it does |
|---|---|---|
| Asset store | `ai/assets/asset-store.js` | `addSourceAsset` keeps a private copy of the exact bytes, SHA-256 checksum, a stable id from the checksum, and metadata (provider, model, input method, prompt, job id, file name, MIME, time) kept apart from the bytes. Same bytes again → the first record is kept and the extra use is noted. Different bytes → a new asset (a new version). An id clash with different contents is refused, never overwritten. Empty output is refused. `getSourceBytes` returns bytes only if size and checksum still match; otherwise it says *missing* or *damaged*. |
| GLB inspector | `ai/assets/glb-inspect.js` | Reads the GLB container itself (no three.js): meshes, primitives, triangles, materials with base colour / normal / roughness-metal / occlusion / glow maps and factors, alpha mode, images (checks PNG/JPEG signatures), UV sets, vertex colours, node transforms. Unsupported features (required extensions, external images, points/lines, rigs, animations) are listed one by one, never hidden. |
| Project format | `nx-scene.js` | `project.assets` is saved in the project file and in autosave, and cleaned on load (malformed records dropped). Older files without it still open. Undo snapshots do **not** copy the originals, and undo never removes them. |
| Builder | `app.js` `keepOriginal` + `aisBuild` | The original is stored before anything converts it; the group gets `gen.source = { assetId, sha256 }`. "AI on this computer" passes its job id. |
| Viewer | `app.js` `renderOrigCard` | For a selected AI model: **PRINTABLE VERSION / ORIGINAL AI MODEL** switch. The original view loads the stored file (after the checksum check) with its textures and materials, scaled to the printable version's height for comparison, and hides the printable parts without changing them. Buttons: *Download original GLB*, *Make printable version again* (from the kept original; the old version is left as it is). Kept originals with no printable version (failed or deleted) are listed with a download button. |
| Offline | `sw.js` | New files cached; cache name `nexora-v17g1`. |

## What is kept, and what is not

| Feature | Original (kept file) | Printable version | STL | 3MF |
|---|---|---|---|---|
| Exact bytes, checksum | yes | — | — | — |
| Base colour, normal, roughness/metal maps, UVs, transparency | yes (shown in the Original view) | no | no | no |
| Vertex colours | yes | turned into up to 12 solid colour parts | no | colour parts |
| Several meshes, node transforms | yes | merged into colour parts | — | — |
| Watertight solid for printing | not guaranteed | yes when the rebuild works | yes | yes |

The app does not claim STL keeps textures. The card says so in plain words.

## Evidence

* `node tests/ai-source-preservation.mjs` → **53/53**. The in-app inspector agrees with an independent reader (pygltflib 1.16.5) on every fixture: meshes, triangles, materials, maps, factors, alpha mode, images, UVs, vertex colours, node names and transforms. Store immutability, versions, metadata, project save → reopen (twice), old files, damaged / truncated / missing originals, malformed records, undo.
* `python tests/ai-source-preservation-e2e.py` → **36/36** in headless Chromium:
  * each fixture built through the same builder AI results use; the kept file is **byte-identical** (SHA-256) and pygltflib reads it the same as the fixture;
  * the Original view shows both meshes with their colour maps; the printable parts are hidden; switching back works; the original is unchanged after viewing;
  * printable version exported to STL and 3MF (read back in the app) and **sliced by PrusaSlicer 2.7.2** (exit 0);
  * a GLB with no mesh fails conversion with a clear message, and its original is still kept;
  * project file → reopen, and autosave → reload → Restore: every original byte-identical; textures still open after reload;
  * a damaged original is refused and the card says it is damaged; no page errors.
* Screenshots: `tests/evidence/g1-original-view.png`, `tests/evidence/g1-printable-view.png`.
* Fixtures: `tests/fixtures/glb/*.glb` with `*.expected.json` from pygltflib; remake with `python tests/make-glb-fixtures.py` (Blender bpy).

## Limits (honest)

* Originals are stored inside the project as base64 (about 1.33× the file size). Browser storage (IndexedDB) is fine for normal AI outputs (a few MB); very large files (50 MB+) will make autosave slow. A separate blob store is a later step if it is needed.
* The Original view is view-only. Painting textures onto the printable version is not part of G1.
* Only GLB originals are kept. STL/OBJ results from "AI on this computer" are added as they come (they have no materials to lose).
* Tested in Chromium. Not yet tested on the user's laptop or office PC.
