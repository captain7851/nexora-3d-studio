# Mesh repair reliability (v17k.5, stages 1 and 2)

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

## Self-intersection detection (stage 2, `nx-intersect.js`)

Detects triangles that pass through each other. **It never changes or repairs the mesh.**

- Method: triangle boxes in a uniform grid; each candidate pair is tested by the plane-interval method: both triangles
  must reach strictly to both sides of the other's plane, and their pieces along the planes' meeting line must overlap.
  Triangles in one plane facing the same way overlap if their insides overlap; faces pressed together from opposite
  sides are contact, not crossing. Neighbours along an edge are skipped.
- Tolerance: overlaps shallower than **5 microns** (or 0.1% of a smaller model) count as touching. That is float32
  STL rounding, far below a 0.2 mm layer. Tested: a 0.002 mm poke counts as touching; a 0.1 mm poke and a 0.05 mm
  overlap are found.
- Results: `NONE` (every pair checked), `FOUND` (with the count, and whether it is within one piece or between pieces),
  `INCONCLUSIVE` (time or pair budget reached: what was checked was clean, but this is **not a pass**), `NOT_CHECKED`
  (empty, NaN or bad corners). Default budget in the app: 1.5 s.
- Accuracy on the defined cases (`tests/mesh-self-intersection.mjs`, 65/65): found X-crossing triangles, a surface
  folded through itself, overlapping cubes (10 mm and 0.05 mm), a fin through a face, a 0.1 mm poke; not flagged:
  cubes touching at a corner, along an edge or face to face, separate cubes, adjacent coplanar triangles, a closed
  cube, a hollow cube, a cube inside a cube, STL soup, a T-junction, a 0.002 mm rounding poke.
- Performance (this 2-core workspace): 43,200-triangle soup fully checked in about 0.6 s; product colour files of
  1,000–24,000 triangles in 3 ms to about 3 s. With a 1 ms budget the same mesh correctly says INCONCLUSIVE.
- On the five products' exported STLs: none found.
- Two bugs found while building it: a crossing exactly on a face's diagonal was missed; a "touching" T-junction was
  flagged. Both are covered by tests now.
- Used in: safe repair (reported under "Still to check", never repaired) and AI output validation.

## Repair result box (stage 2)

After any repair, a **Repair result** box stays on screen with: the time, Fixed, Tried and undone (with the reason),
Still to check, Checked, Not checked here, and whether the original mesh was kept. Autosave and other messages never
replace it. After an undo, an edit or a new import, it stays and says the model has changed since the repair. A new
repair replaces it; the ✕ closes it. Tested in a real browser (`tests/repair-browser-e2e.py`, 14/14); screenshot:
`tests/evidence/repair-result-box.png`.

## Remaining limitations

- Thin walls are only detected for the whole model's thinnest direction here; local thin features need the print check.
- Self-intersections are detected and reported, never repaired (the Manifold engine can rebuild such meshes when a
  model is turned into a printable solid). Very large meshes may end INCONCLUSIVE within the 1.5 s budget.
- Hole closing uses a fan from the hole's centre: good for small flat holes only, which is why larger ones are reported.
