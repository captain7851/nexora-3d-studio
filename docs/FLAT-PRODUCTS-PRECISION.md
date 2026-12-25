# Flat products — precision maker (G2-K Part 2, Priority 1)

Why: on the zero-budget benchmark, single-picture AI (Stable Fast 3D) made flat objects far too thick (wrench, keychain:
proportion error ≥ 0.40) because one picture shows no depth. Flat products are therefore made from exact 2D outlines and a
set thickness. Labelled **"Procedural / precision-generated" — not AI**. The AI workflow is unchanged and one click away.

## What was built

| Part | File |
|---|---|
| One generator + five ready products: **Keychain, Coaster, Plant label, Nameplate, Flat gift tag** | `presets-flat.js` |
| Settings (all in mm): shape (rounded rectangle, pill, circle/oval, hexagon, heart, garden stake), width, height, plate thickness, corner radius, hole (ring tab left/top, hole inside, two screw holes), hole diameter, border width, window cut-out (heart, star, round), text + optional second line, largest letter height, text style (raised, or inlaid flush in a second colour), raised height / inlay depth | `presets-flat.js` |
| Printability warnings (thin plate, border under 2 nozzle lines, hole too small for a key ring, screw hole too close to the edge, letters too small, inlay too deep, stake too short) — shown live in Product settings, red = will likely fail, amber = risky | `flatWarnings()` |
| "Made by: Procedural / precision-generated — exact outline and sizes, not AI" in the settings panel and on the group | `app.js` |
| Two-colour products keep their colour parts in step: changing a setting on one part changes it on the other (this also fixes the older two-colour templates, which could drift apart) | `app.js` |
| Typing a flat product (keychain, coaster, plant label, nameplate, gift/pet/bag tag, bookmark, badge) on the home prompt opens the precision maker, fills in a quoted name, and offers **Use AI instead** | `flatRoute()` in `app.js` |

Text is fitted inside the plate (never larger than the chosen letter height), cut to stay inside the border margin,
and an inlay always leaves at least 0.6 mm of plate under it. "No text and no border" gives a clear message instead of
an empty colour part.

## Evidence

* `node tests/flat-products.mjs` → **40/40** (letters as blocks, since Node has no fonts): all five products build; both
  colour parts closed solids; STL/3MF export with read-back; defaults give no warnings; plate is exactly the typed
  70 × 25 mm and 3.2 mm thick, raised detail adds exactly 1 mm; inlay is flush and does not overlap; inlay depth capped;
  ring-tab hole, screw holes and windows go through (genus); **all 360 shape × hole × window × text-style combinations
  build as closed solids**; each warning fires; routing words go to the right product and other requests stay with AI.
* `python tests/flat-products-e2e.py` → **18/18** in headless Chromium with real fonts: each product added through the
  normal button as 2 colour parts labelled precision-generated, built with real letters, exported STL + 3MF; panel label;
  "too thin" warning appears at once for a 1 mm plate; setting kept in step on both colour parts; `a keychain that says
  "Shahid"` opens the precision maker with "Shahid" filled in and a "Use AI instead" button; non-flat requests not
  routed; no page errors. Screenshot: `tests/evidence/flat-keychain-panel.png`.
* Real-font inspection (added after review): the setting is now the **capital letter height** (font size is not the
  same: a 10 mm font gave a 9.3 mm capital, so text is scaled by a measured "H"). Browser test now **24/24**: capitals
  measured **12.00 mm** for 12 mm typed; text inside the plate margin; raised text sits exactly on the plate; inlay flush
  with 0 mm³ overlap; a pin passes through both nameplate screw holes; a 14-letter name on a 40 mm plate shrinks to
  2.65 mm capitals and is warned about. The letter-size warning now uses widths measured from the font (a capital is
  about as wide as it is tall, a small letter about 0.65 of that).
* Limitations: one font (Fredoka); letter-size warnings are estimates before building (the real size is shown by the
  build); no automatic check of stroke width inside individual letters; two-colour prints still need a filament swap
  or a multi-colour printer.
* Not done: physical prints. "Printable" is not claimed beyond the automatic checks.
