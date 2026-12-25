# Mesh repair reliability (v17k.5)

NEXORA's **Repair for printing** button (and Repair all, and Repair in Edit mode) now uses `nx-repair.js`. Its rule:
**fix only what has one correct answer; name everything else; never invent or delete geometry it is unsure about.**

## What happens to each defect

Tested on 22 synthetic broken meshes (`tests/mesh-fixtures.mjs`) and on every exported STL of the 5 benchmark products.
Results: `tests/mesh-repair-adversarial.mjs` (118/118) and `tests/mesh-repair-report.json`.

| Defect | Detected | Outcome | Export |
|---|---|---|---|
| Repeated corners (STL soup) | yes | **fixed**: corners joined (tolerance = 1 millionth of the model's size) | allowed |
| Triangle using one corner twice | yes | **fixed**: removed (it has no surface) | allowed |
| Zero-area sliver (T-junction) | yes | **fixed**: folded into its neighbour, mesh stays closed | allowed |
| Same triangle twice | yes | **fixed**: one copy removed | allowed |
| Inside-out or mixed winding | yes | **fixed**: winding made consistent, closed pieces face outwards | allowed |
| Small, nearly flat hole | yes | **fixed**: closed (only if under 5% of the surface, under 64 edges, corners within 15% of one plane) | allowed |
| Large or bent opening, open box, single sheet | yes | **reported**, not closed: it may be meant to be open, or the shape has no inside | allowed, with a warning |
| Non-manifold edge (3+ triangles) | yes | **reported**, no triangle deleted: NEXORA cannot know which are wanted | allowed, with a warning |
| Two solids touching on an edge | yes | **reported** as separate pieces; joining them is undone because it would make a non-manifold edge | allowed |
| Separate pieces / tiny loose crumbs | yes | **reported** with how many are crumbs; nothing deleted | allowed |
| Over 1000 mm or under 1 mm | yes | **reported** (probably another unit); never rescaled by itself | allowed |
| Thinner than 0.8 mm overall | yes | **reported** | allowed |
| NaN / infinite corner | yes | **blocked**: the right position cannot be known | **blocked** |
| Triangle pointing to a missing corner | yes | **blocked**: the file is damaged | **blocked** |
| No triangles / every triangle flat | yes | **blocked** | **blocked** |

## Safety rules the code enforces

- The input mesh is never changed; if nothing was fixed safely, the original is kept exactly.
- After every step NEXORA checks the mesh again. A step is **undone** if it makes the mesh worse, makes the model
  bigger than it was (over 0.1% of its size), or changes a closed, consistently-wound solid's volume by more than 1%.
- At most 3 passes; it stops as soon as a pass changes nothing (no endless loops). A 19,200-triangle soup takes well
  under 10 s.
- Every step is logged (kept or undone, with the reason), and every remaining problem is listed in plain words.
- A second repair of a repaired mesh changes nothing (tested for every case).

## What the audit found in the old repair (`nx-mesh.js` `repair()`, still in the code, no longer used by the buttons)

- A NaN corner: deleted its triangles, invented a patch, and the result was called clean.
- Two cubes touching on an edge: deleted 2 good triangles and called the result clean.
- A single flat sheet: "closed" it into a zero-thickness shape that the checks called clean.
- An open box: closed the opening without asking.
- No size check, no undo of a bad step, a fixed 1e-9 mm² flat-triangle limit that ignored the model's scale.
- The export gate let a model whose every triangle had zero area through with only a warning; now it is blocked.

Raw results: `tests/mesh-repair-audit.json` (`node tests/mesh-repair-audit.mjs`).

## How printability is judged, and what is still separate

1. **Mesh valid**: closed, consistent, no flat or doubled triangles (this repair and `core.meshCheck`).
2. **Slicer accepted**: PrusaSlicer reads and slices it (`tests/run-tests.mjs`, `tests/product-benchmark.py`).
3. **Physically printed**: only a real print can say (`tests/product-physical-validation.json`, all NOT_TESTED).

A watertight mesh is not automatically printable: thin features, overhangs and small details are judged by the print
check (wall thickness by slicing, overhangs, bridges), which runs separately.

## Remaining limitations

- Thin walls are only detected for the whole model's thinnest direction here; local thin features need the print check.
- Self-intersecting triangles are not detected by this repair (the Manifold engine rebuilds such meshes when a model
  is turned into a printable solid).
- Hole closing uses a fan from the hole's centre: good for small flat holes only, which is why larger ones are reported.
- The repair message appears in the status bar, where the next autosave note can replace it after a few seconds.
