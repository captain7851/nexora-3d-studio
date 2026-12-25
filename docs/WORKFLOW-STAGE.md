# Product workflow stage (25 Dec 2026) — target 8.5

## A. Implementation
* `presets-precision.js`: three precision products people print and sell every day, every size in mm, labelled
  "Procedural / precision-generated, not AI":
  - **Storage box with lid**: exact inside size; the lid's lip has the gap you set on every side; 0–8 dividers.
  - **L-bracket with screw holes**: both legs, width, thickness, screw size, 1–3 holes per leg, countersinks that open
    toward the screw head, optional gusset; holes are only placed where 2 mm of material stays between them.
  - **Organiser tray**: outside size and a grid of equal compartments (1–8 × 1–8) with rounded corners.
* Words go straight to them, with the sizes typed: "storage box with lid 100x50x30 mm", "shelf bracket 80x60 mm with
  5 mm screw holes", "drawer organiser tray 200x120x40 with 4x3 compartments". Other requests are not caught.
* Live printability warnings in Product settings (thin walls and floors, lid gap too tight or loose, holes too close
  to the edge or to each other, tiny compartments); sliders stop below printable minimums.

## B. Evidence
* `tests/precision-products.mjs` **34/34** (geometry, no browser): box inside exactly 80 × 60 × 40 (a 79.9 mm block
  fits, an 80.2 mm block does not); the lid placed on the box touches no wall, and a lid made 0.1 mm too big does
  (control); lip = inside − 2 × gap; dividers → compartments; bracket holes go straight through, countersinks widen at
  the surface; tray compartments exactly (150 − 4 × 1.6) / 3 = 47.87 mm; impossible grids give a message; all closed,
  measured quality without FAIL, all sliced by PrusaSlicer.
* `tests/precision-e2e.py` **10/10** (real app): words → product with the typed sizes; live warning; box and lid keep
  the same settings; tray exports; a dragon figurine is not routed here.
* Two real bugs found by these tests and fixed before release: the countersink was upside down (a 0.03 mm lip that
  would not print and would not seat a screw head — found by the G3 quality check), and two countersinks could run
  into each other (0 mm wall between holes). One regression of my own (a variable out of scope that would have broken
  every product's settings) was caught by the browser test and fixed.

## D. Assessment
Product creation workflow 6.8 → **8.5**: 27 tested templates incl. 8 precision products with proven fit, requests in
plain words with sizes, live warnings, calibrated estimate, readiness ladder, safe repair and verified export.

## E. Limitations
* Not physically printed; real fit also depends on the printer's accuracy (the lid gap is adjustable for that).
* Three new product families; many functional parts (hinges, threads, snap fits) are still not generated.
