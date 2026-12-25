# G3 — Geometry quality control (report only)

Status: **implemented and tested**. $0, no AI quota used. It never changes a model or the kept AI original.

## What it does (`nx-quality.js`, button "Check geometry quality (report only)" in the selection panel)

| Check | How | Result kinds |
|---|---|---|
| Local wall thickness | **Measured**: up to 2,500 points spread evenly over the surface; from each, 3 rays go inward (one straight, two tilted 20°) through a BVH ray tracer; the longest, slant-corrected, is the wall there (near corners a tilted ray leaves early, which is not a thin wall). Thin points are grouped into regions on a 3D grid. | PASS ≥ 1.2 mm · WARNING under 1.2 mm ("below recommended thickness", or "likely fragile" when the region sticks out) · FAIL under 0.8 mm ("too thin to print") over more than max(2 mm², 0.2 % of the surface) · "tiny sliver or sharp edge (prints as nothing)" for 1–2 isolated points under the 0.4 mm nozzle |
| Separate pieces | **Exact** (welded vertices, connected triangles). | WARNING for tiny loose pieces (under 2 mm, under 1 mm³, or under 0.2 % of the main part); PASS with the count for real multi-part objects |
| Overall shape | **Measured** along the object's own principal directions (from the surface samples). | "Plate-like product" → Precision Maker suggested · "Unusually thick for a flat product" when an AI result for flat-product words has its thinnest side over 25 % of its middle side · "Very flat for a 3D model" (depth may be missing) |
| Small raised/engraved surface details | Not measured. | **NOT CHECKED** (never shown as PASS) |
| Open or inside-out surfaces | If under 70 % of the points can be measured. | thickness **NOT CHECKED**, repair first |

* Colour parts that print together are **joined with Manifold before the check**, so the faces where parts touch are
  not mistaken for paper-thin walls. If a part is not a closed solid, the report says the parts were checked separately.
* Overall = the worst measured result; NOT CHECKED items are listed but do not hide a PASS.
* Advice is context-aware and never applied automatically: flat product → Precision Maker; thin parts sticking out →
  review the printable copy (characters: ears, tails, legs); thin walls → rebuild the printable copy thicker or scale up;
  several parts → keep them separate and check where they connect; tiny pieces → remove on the printable copy if crumbs.

## Evidence

* `node tests/geometry-quality.mjs` → **28/28** on Manifold fixtures with known sizes: solid 20 mm cube PASS (measured
  20.00 mm); 0.6 mm plate FAIL (measured 0.58–0.60 mm); **1.6 mm card (intentionally thin) PASS** and recognised as
  plate-like; 0.5 mm curved shell FAIL; 2 mm shell PASS (2.06 mm); 0.8 mm pin on a block flagged at the pin; 0.7 mm neck
  between blocks flagged at the neck; 1 mm loose crumb WARNING; gear + separate shaft = 2 parts, walls PASS (3.00 mm, no
  false thin spots at tooth corners); character with 0.6 mm ears and 0.9 mm tail: both found as separate regions, 4 mm
  legs not reported; 2 mm vase PASS (2.00 mm), with 0.5 mm ornament fins FAIL (0.50 mm); keychain words + 14 mm slab
  "unusually thick"; 3 mm plate no complaint; open box → NOT CHECKED, never PASS; input arrays unchanged; 32,768
  triangles in 373 ms (2-core cloud machine).
* `python tests/quality-browser-e2e.py` → **12/12** in headless Chromium: button in the panel; report says nothing was
  changed; Precision Maker suggested for the keychain; default keychain overall PASS; 1.0 mm plate → WARNING with a large
  area under 1.2 mm; AI-path model built through G1 with keychain words → "unusually thick for a flat product"; the kept
  AI original byte-identical after the check; 41,752 triangles in 447 ms with software graphics; report closes; no
  page errors. Screenshot `tests/evidence/g3-quality-keychain.png`.

## Before / after found by the analyzer itself

The first browser run showed the precision **keychain and gift tag with 0.05 mm knife-thin wedges** in the raised
border where the ring tab meets the plate, and pixel slivers in the traced letters. These were real geometry, not
false alarms. Fix: the border and letters are "opened" (shrunk and grown back) so wedges thinner than 0.8 mm (border)
and 0.4 mm (letters) disappear. After: keychain thinnest spot 0.56 mm at a point (was 0.05), all five flat products
overall PASS; flat tests still 40/40 and 24/24.

## Known limitations and false positives

* Thickness is sampled: a thin spot smaller than the spacing between points can be missed (the report gives the count).
* Points near sharp tips always measure thin; small areas (under max(2 mm², 0.2 %)) are not counted as failures, so a
  genuinely broken tiny tip could be under-reported.
* "Likely fragile" uses distance from the part's centre; a thin wall in the middle of a part is reported as "below
  recommended thickness" instead.
* "Unusually thick for a flat product" depends on the words given; without them, a chunky result cannot be judged.
* Surface detail height (lettering, fur, texture) is NOT CHECKED. Overhangs and bed contact stay in the existing print check.
* Performance on the office PC (Intel HD 4600) not measured yet; cloud CPU and software graphics numbers are above.
* No physical prints.
