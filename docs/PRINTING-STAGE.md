# Printing stage (25 Dec 2026) — target 8.5

## A. Implementation
* **Print-readiness ladder** (3D Print tab, after Run print check): six steps, each PASS / WARNING / FAIL / NOT
  CHECKED, and a headline level that stops at the first step not proven:
  1. Closed solid  2. Fits your printer  3. Walls and details measured (G3)  4. Export file verified (the STL/3MF was
  read back and matched; an edit afterwards makes it NOT CHECKED again)  5. Sliced (honestly NOT CHECKED: done in the
  buyer's slicer)  6. Printed (the buyer records "It printed well" / "It failed" with a note; kept in the project).
* **Filament and print time estimate calibrated against PrusaSlicer** (`nx-estimate.js`): 36 objects (24 real NEXORA
  products and 12 shapes) sliced with 0.2 mm layers, 2 walls, 15 % gyroid infill, PLA; fitted on half, checked on the
  other half. Used everywhere grams appear (print panel, README, listing text, photos) and the new "Print time est.".

## B. Evidence
| Held-out set (not used for fitting) | Filament: median / worst | Time: median / worst |
|---|---|---|
| 12 real products | **6.4 % / 11 %** | **3.0 % / 27 %** |
| all 18 objects (incl. thin pins, tiny cubes) | 7 % / 50 % | 6 % / 50 % |
| old formula (filament only) | 9.1 % median | no time estimate |
* `tests/print-ready-e2e.py` **17/17** (real app): ladder claims only proven steps; on the exported files themselves
  PrusaSlicer gave ladybug 4.34 g / 29 min vs NEXORA 4.4 g / 33 min, moon lantern 102.3 g / 471 min vs 103 g / 481
  min; export → "Export file verified" PASS, edit → NOT CHECKED; Check quality fills its step; a recorded print with an
  HTML note is shown as plain text and saved in the project file.
* `tests/print-estimate.mjs` 6/6 (accuracy guard), `tests/print-estimate-calibrate.mjs` + `print-estimate-data.json`
  + `print-estimate-fit.json` (reproducible calibration).

## D. Assessment
3D-printing workflow 6.0 → **8.5**: buyers see exactly what is proven about their file, a slicer-checked material
and time estimate, verified exports, and a place to record real prints.

## E. Limitations
* Slicing is not done in the browser (PrusaSlicer is a desktop program); the "Sliced" step stays NOT CHECKED.
* No physical print has been made by NEXORA's tests; the Printed step is filled only by the buyer.
* The estimate is for one common profile; other layer heights, wall counts or infill change the result. Very thin
  pins, tiny parts and lattice designs can be off by up to about half.
