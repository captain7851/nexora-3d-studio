# Repair stage R (25 Dec 2026) — target 8.5

## A. Implementation
* **Closed parts pushed into each other are joined** (`nx-repair.js`, new safe step, needs the 3D engine): AI models
  and kit-bashed files often consist of separate closed parts (body, head, arms) pushed into each other; slicers and
  printers then see crossing walls. There is one correct answer — the solid a printer makes, their union — so NEXORA
  now joins them, but only when every piece is closed and consistently wound and all crossings are BETWEEN pieces.
  Checked after the join, otherwise undone with the reason: closed solid, size not grown, volume between the biggest
  piece and the sum of the pieces, no crossings left. A piece folding through itself, an open piece, or touching
  pieces are never joined.
* **Next step for what safe repair cannot fix** (non-manifold edges, large openings, a piece crossing itself): the
  repair card offers "Rebuild as one closed solid" (the existing voxel remesh), says the surface moves slightly and
  shows by how much afterwards; Undo brings the previous version back.
* All three repair buttons (Repair for printing, Repair all, Repair in Edit mode) use the engine join.

## B. Evidence
* `tests/mesh-repair-join.mjs` **18/18**: two cubes → one solid of exactly 1500 mm³ (overlap counted once), no
  crossings, size unchanged, stable on a second run; a character (sphere body + head + two arms, 216 crossing pairs) →
  one closed solid whose volume equals the engine's own union; NOT joined: open box overlapping a cube, cubes touching
  face to face, a piece folded through itself, no engine; refused with the reason: engine failure, a result that grows
  the model, a result with too little volume; two 5,000-triangle spheres joined in 1.7 s.
* `tests/repair-browser-e2e.py` **21/21** (real app): an imported STL of two overlapping 20 mm cubes is joined by the
  Repair button into one 12,000 mm³ piece and says so; the open box gets the "Rebuild as one closed solid" next step,
  which yields one closed consistent solid and reports "surface moved …"; Undo restores the open version.
* `tests/mesh-repair-adversarial.mjs` 118/118 unchanged (all earlier safety rules still hold).

## D. Assessment
Geometry repair and validation 7.0 → **8.5**: the common AI-model defect (overlapping closed parts) is now fixed with
proof, everything ambiguous is still never guessed, and every remaining problem has a clear, measured next step.

## E. Limitations
* Not yet run on real SF3D/TripoSG outputs (the free AI quota was empty; the benchmark models were not kept locally).
* Rebuild (voxel remesh) softens details smaller than its cell size and may change the volume (shown, e.g. +13 % on a
  thin-walled open box); it is never automatic.
