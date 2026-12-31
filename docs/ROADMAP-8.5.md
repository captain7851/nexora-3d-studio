# NEXORA: roadmap to 8.5 in every category, and deployment risk report (26 Dec 2026)

This is the agreed plan: ChatGPT's roadmap with Claude's checks of the facts. Budget: **$0**. Scores change only with evidence.

## Scorecard
| # | Category | Now | Target | Honest $0 ceiling | Work still needed | Evidence needed | Needs Shahid's approval |
|---|---|---|---|---|---|---|---|
| 1 | **AI presentation** (how NEXORA shows an AI model) | 7.0 | 8.5 | **8.5** | Studio lighting preset, material presets for loaded originals, ambient occlusion that stays fast, turntable and product-shot export, Stand upright also turning the textured original, multi-angle and close-up inspection | The same 12 models: before/after renders in one studio; FPS and memory on the HD 4600 office PC; 3 browsers | No |
| 2 | **AI geometry** | 6.0 | 8.5 | **8.5 only for supported product types** (hybrid AI + precision); about 6–7 for any random single photo | Cut-out A/B (planter pot), Stand upright on real models, Fit all sides, flat products → precision maker, optional 2nd/3rd photo (side view) for depth, separate audit of the original and the printable copy | Dimensional error against the known true sizes of all 12; surface/volume deviation; feature checks (handles, holes); STL/3MF read-back; slicer check | No (local). Sending buyers' photos to HF needs clear disclosure (already shown in the app) |
| 3 | **AI asset visual** (the AI model itself) | 4.5 | 8.5 | **About 5.5–6.5 with SF3D** | Own-outline cut-out; baked-light and metal-foil detection with an honest warning; per-region material only where it can be measured; keep watching for a free model with real PBR | Original vs NEXORA copy in one studio, front/side/back/close-up, colour ΔE, texture detail | No |
| 4 | Provider reliability | 8.5 (provisional) | 8.5 | 8.5 for NEXORA's handling; **HF's free availability cannot be guaranteed** | Quota-aware messages, cancel, fallback to precision tools, repeated real sessions from the hosted site | Real sessions from the hosted origin: success, quota, outage, network loss | Hosting (see risk report) |
| 5 | Security | 8.5 (provisional) | 8.5 | 8.5 for engineering; no certification claim without an outside audit | Dependency review, upload validation, privacy and retention text, re-check CSP on the hosted origin | Security test reports; the hosted site's headers | No |
| 6 | Repair | 8.5 (provisional) | 8.5 | 8.5 | More hostile mesh tests, thin features, self-intersections | A large and varied mesh benchmark | No |
| 7 | Digital print readiness | 8.5 (provisional) | 8.5 | 8.5 | Printer and material profiles, thin-wall and overhang checks | PrusaSlicer comparisons (already in CI) | No |
| 8 | **Physical print success** | not scored | 8.5 | **Cannot be proven at $0 without a printer** | Print the Gate 2 products and fill in the form | Calipers, fit tests, photos | **Yes:** printing, filament and time |
| 9 | Product workflow | 8.5 (provisional) | 8.5 | 8.5 for supported products | More precision products, better wording | Real buyer task completion | Beta testers |
| 10 | UI/UX | 8.5 (provisional) | 8.5 | 8.5 | Guided first project, mobile layout, real user tests | Task completion, accessibility audit, feedback | Beta testers |
| 11 | Performance | 8.5 (provisional) | 8.5 | 8.5 for a stated range of devices | Large GLBs, texture compression, slow devices | Load times, FPS, memory on real devices | No |
| 12 | Testing | 8.5 (provisional) | 8.5 | 8.5 | Real-provider tests from the hosted site; corrupted-file and round-trip tests | CI plus live reports | No |
| 13 | **Production readiness** | 4.0 | 8.5 | **About 6–7 at $0** (7.5 with real users and prints). 8.5 needs dependable AI capacity and real production use | Staging site, privacy page, monitoring, rollback, limited beta, real prints | Working URL, real sessions, crash reports, buyer tasks, print records | **Yes:** hosting account, public launch, beta |

## Deployment risk report
**Why AI does not work in the Claude preview:**
- The artifact sandbox has no network capability. Every capability the preview can declare was checked: downloads, db, assets, mcp, sample, camera and so on. None of them reaches outside websites.
- So the Hugging Face Spaces can only be reached when NEXORA runs on its own website. The app already says so.

**GitHub Pages is not the right home for a product:**
- GitHub's own limits page says Pages is not intended or allowed to be used as free hosting for an online business, e-commerce site or commercial SaaS.
- It also has a soft bandwidth limit of 100 GB a month.
- It is fine for a non-commercial demo. It is not fine for the product.

**Cloudflare Pages is the proposed staging host:**
- The free plan allows unlimited sites, requests and bandwidth, 500 builds a month, and rollbacks.
- It needs a **Cloudflare account**, which only Shahid can create, and its terms of service apply.

**Risks to check on a private staging URL before anything is public:**
1. The browser can reach HF Spaces from the hosted origin (CORS and queue protocol), and the CSP allows exactly those hosts.
2. No token is ever in public JavaScript. The HF token stays a field the buyer types, kept in their own browser only.
3. Buyers see, before upload, that their photo goes to Hugging Face, and agree to it. The app already asks; this must be re-checked on the hosted site.
4. Quota messages are honest: "free GPU time used up, try again in ~N h", never fake progress.
5. Licences are shown:
   - SF3D: Stability Community Licence. Selling its outputs needs a free registration.
   - Hunyuan: not licensed in the EU, UK or South Korea; it is opt-in.
   - Others as listed in `docs/AI-FREE-OPTIONS-26DEC.md`.
6. Saving, export and the service worker still work under HTTPS on the new origin.
7. Rollback to a previous deployment is tested once.

## Order of work
1. **Deployment readiness (local, now):** a staging checklist script that runs the risks above against any URL, plus a privacy and data page. *Approval for later: a Cloudflare account and a private staging deploy.*
   - **Done 26 Dec (evening):** `tests/staging-check.mjs` (local run emulates Cloudflare `_headers`; `--url` checks a real staging address), `privacy.html` (linked in the status bar), `_headers` (nosniff, referrer, permissions, no-cache for sw.js and index). Local result: 21 pass, 0 fail, 1 warn (connect-src allows any https host), 5 MANUAL items that only a hosted address can prove. Details: `docs/STAGING-CHECK.md`. Production readiness stays **4.0** until the staging address exists and the MANUAL items pass.
2. **Presentation 7.0 → 8.5:** studio renderer, material presets, AO, turntable and product shots, upright original view, and the 12-model before/after renders with FPS on the office PC.
3. **Asset visual:** cut-out A/B, honest warnings for baked light and foil metal, and a watch on free models.
4. **Geometry:** live checks on real models, the side-photo option, dimensional validation of all 12.
5. **Engineering categories:** independent and real-user evidence.
6. **Production:** limited beta, real prints, monitoring and recovery. Each step needs Shahid's approval.

Already scheduled: the live run on 27 Dec, 20:41 Pakistan time (cut-out A/B, Stand upright on real models, desk lamp and toy car).

## 30 Dec: ChatGPT audit, Phase 1 and Phase 2 started

ChatGPT audited the source ZIP (commit 7662ddb) and asked, in this order: AI geometry quality (side photo, real sizes, no guessed depth shown as measured), then a Production Mode with PASS / FIX / FAIL / HOLD per product.

Done in this commit:
- **Depth from a side photo** (`nx-depth.js`, Real size panel → "Depth from side photo"). NEXORA measures depth : height in a photo taken from the side and changes only the depth of the printable copy. The original AI file is not changed; Undo works. It refuses busy backgrounds, objects cut off at the edge, tiny objects and changes over 20 times. It always states its assumption (level camera, straight to the side) and warns when the thin side is only a few pixels.
- **Depth label**: every AI model now says where its depth comes from: "AI guess (not measured)", "measured from your side photo" or "typed by you".
- **Production check** (`nx-qa.js`, Print tab): one card per product with PASS / FIX / FAIL / HOLD for closed solid, fits printer, walls and thin parts, right method (flat AI → Precision Maker), real size and depth, original AI file kept, print file verified, and the real print. A check that did not run is HOLD, never PASS. "Ready to list" needs a recorded good print. "Download QA report" saves a text report to keep with the product files.
- Tests: `tests/depth-qa.mjs` 19/19, `tests/depth-qa-e2e.py` 18/18. Regression: size-fit 7/7, original-view 16/16, upright 9/9, quality-browser 12/12, a11y 0 issues, all node suites green.

Scores are NOT raised by this commit. The side-photo fix has been measured only on drawn test pictures. AI geometry stays 6.0 until it is measured on real side photos of the 12 benchmark objects. Production readiness stays 4.0 until there is hosted, real-user and physical-print evidence.

## 30 Dec (evening): ChatGPT P0-P5, buyer protection

ChatGPT's answer to "can we use NEXORA for Etsy product development now?": yes, as controlled development; not yet as an automatic product factory. Its plan: P0 real-photo depth validation, P1 real slicer validation, P2 printer profiles, P3 print evidence per version, P4 versioning and integrity, P5 Etsy package, plus Product Risk Score and a Buyer Protection system (Shahid: buyers of a $1,000/month shop must not have problems).

| Requirement | Status | Evidence |
|---|---|---|
| P0 real-photo depth | **Blocked on photos** | Harness `tests/depth-real-photos.py` and `docs/REAL-PHOTO-DEPTH-GUIDE.md` ready; it refuses to report anything without real photos. Needs Shahid's ruler-measured photos. |
| P1 real slicer | **Done** (for package files) | `tools/slice-check.py` runs free PrusaSlicer 2.7.2 on every STL/3MF in a package, checks manifold, bed fit, layer count against height, filament and time. On the sample package: STL and 3MF 52 layers for 10.5 mm at 0.2 mm, 29 min. `tests/slice-check-test.py` 3/3: catches an open surface and a 400 mm part on a 256 mm bed. "Load slicer report" in NEXORA links the report to the exact package by SHA-256; a report for another ZIP or an older design is refused. |
| P2 printer profiles | **Done** | Nozzle 0.2/0.4/0.6/0.8 and PLA/PETG/ABS/TPU. Wall limits 2 and 3 nozzle lines (rule of thumb, labelled so). The wall check goes back to HOLD when the profile changes. |
| P3 print evidence | **Done** (needs real prints) | Each print record stores printer, profile, material, measured size, design fingerprint and package version; it counts only for that exact version. |
| P4 versions and integrity | **Done** | Product ID, package version v1, v2…, SHA-256 of every file and of the ZIP, all records kept in the project; a change to the design makes old package, slicer and print evidence HOLD. |
| P5 Etsy package | **Done** (no mockups or listing text yet) | One ZIP: STL/, 3MF/ (3MF is not an Etsy file type), README.txt for the buyer, QA-PASSPORT.txt, SHA256SUMS.txt. Checked against Etsy's limits (5 files, 20 MB each). README sizes come from the exported file itself (the e2e test found the 1.5 mm flat base cut made the file 10.5 mm while the view said 12 mm; fixed). |
| Risk scores | **Done** | Technical and buyer risk from status counts only; one FAIL is High, missing evidence is "Unknown", never Low. |
| Mockups, listing text (EN/DE), assembly checks, support log, analytics | Not done yet | Next. |

Tests: `tests/etsy-package.mjs` 22/22, `tests/etsy-package-e2e.py` 29/29, `tests/slice-check-test.py` 3/3; regression suites green. Scores unchanged: no real photos, real users or real prints yet.

ChatGPT's review of 0d0a661 (same evening): P1-P5 complete; next priority Assembly and clearance QA, then real photos, mockups, EN/DE listing text, support log. Changes it asked for and that are now done: the risk is called "risk status" (counts of real checks, not a probability); the QA passport stays with the seller and is no longer in the buyer ZIP; the slicer check also fails on empty layers and on G-code without perimeters, checks bed fit turned 90 degrees, and labels filament and time as estimates.

## 30 Dec (night): Assembly and clearance QA (ChatGPT's next P0)

- `nx-assembly.js`: for products printed as several pieces, the pieces are checked in the assembled position (split pieces remember where they sat). For each pair that comes within 2 mm: the smallest gap at sample points (vertices, edge middles, triangle centres, exact point-to-triangle distance), overlap volume from the solid engine, and flat joints. Cut faces of split pieces are recognised as a flat seam, not as a fit gap.
- Rules: overlap → FAIL; gap tighter than 75 % of the material gap (PLA 0.2, PETG/ABS 0.3, TPU 0.4 mm) → FIX; a gap that looks right → HOLD until a real fit test is recorded ("It fits / Too tight / Too loose", linked to the exact design version). Nothing is called a good fit from numbers alone.
- Fit-test print: split products with pegs get `FIT-TEST/fit-test-peg-and-hole.stl` (one peg and one hole with the same size and gap) in the package, so a buyer can check the fit in minutes before printing hours of pieces. README gets an ASSEMBLY section: pieces with sizes, order (bottom first), fit-test advice.
- Multi-piece packages: one STL and one 3MF per piece; the printer check is per piece.
- Slicer warnings: PrusaSlicer's "print stability" warnings (for example "Collapsing overhang, consider supports") are recorded as warnings, not hidden and not counted as failures. If the slicer says supports are needed and the package README does not say so, the package becomes FIX until rebuilt; the rebuilt README says "Supports: needed" and why.
- Correction (31 Dec): the 30 Dec run measured 0.16 mm for pegs made with a 0.2 mm gap and blamed the 32-sided pegs. That was wrong: it came from the coarse sampling reading outer walls next to the cut as a gap. With the 31 Dec sampling the same pegs measure 0.199 mm.
- Tests: `tests/assembly.mjs` 16/16 (exact gaps 0.1/0.2/0.35 mm measured to 0.01 mm; overlap, flat joint, seam, order), `tests/assembly-e2e.py` 18/18 (split a 360 mm AI model, measure the peg gap, fit test record, package with per-piece files, PrusaSlicer slices every piece and the fit test, supports warning flows into the README, a 0.1 mm re-split is FIX and the old fit test does not count). Regression suites green.

## 31 Dec: moving parts, hardware, sampling review (ChatGPT's P0)

- **Moving parts** (`motionQA` in `nx-assembly.js`, sweep in the app with Manifold): for a product whose parts have animation keys, NEXORA checks at least 49 moments across the whole motion (plus every key time), not only start and end. At each moment: overlap volume between each moving part and every other part, and the sampled gap. Hit at any moment → FAIL with the time; tighter than 75 % of the material gap → FIX with the time; clear → HOLD until a real movement test is recorded ("Moves freely / It sticks / Parts hit", linked to the exact version). Browser test: a slider passing through a post is caught at 1.50 s although start and end are clear; 0.3 mm above the post measures 0.30 mm (HOLD); 0.1 mm above is FIX.
- **Hardware**: a list in the production check (name, size, how many). The README gets "HARDWARE YOU NEED (not included)". The product name or prompt mentioning a magnet, screw, bearing, chain… with no hardware listed → FIX; an item without a size → FIX; with sizes → HOLD until the real fit is recorded.
- **Sampling review**: gaps are now sampled on a grid on every nearby triangle (points at most 0.6 mm apart), not only vertices and centres, and every card says "sampled minimum, not a guaranteed exact minimum". New unit tests: round peg in a round hole (96 sides) within 0.01 mm of the true polygon minimum; bars crossing with big triangles (closest points inside faces) within 0.02 mm; a 0.4 mm bump 0.15 mm above a 60 mm plate is found. Outer walls next to a cut are no longer read as fit gaps.
- Not done: motion paths for physics, gears meshing over a turn without keys, exploded views and mockups, EN/DE listing text, support log.
- Tests: `tests/assembly.mjs` 28/28, `tests/motion-e2e.py` 13/13; regression green. Scores unchanged.
- ChatGPT's review of 9fc1000 (31 Dec): start P1 next; first four small corrections, now done: the motion card says it is a sampled check, not a guarantee against every collision; a hardware size needs a unit or standard (M3 x 10 mm, 6 x 3 mm, 608 bearing), and a screw needs diameter and length; a product whose name sounds like it moves (gear, hinge, spinner…) but has no motion keys gets HOLD "movement not checked", never PASS; physical movement results stay linked to the exact version. Tests: assembly 33/33.

## 31 Dec: ChatGPT P1, model-based mockups and exploded view

- "Make mockups" in the production check renders listing pictures from the print file of this exact design version: hero, front, side, back, top, close-up, and a dimensions picture (width and height arrows, depth line, sizes from the exported file, base cut noted). Multi-piece products also get an exploded view: the pieces in the assembled position pulled apart, one colour each, with a legend (pieces, order, hardware not included).
- The printable copy is rendered, never the view-only AI original. Every picture says "3D render of the print file (package vN): not a photo of a printed item". Etsy size 2000 × 2000, JPG under 1 MB. MOCKUPS.txt records the design version, package version and SHA-256 of every picture.
- Production check: "Listing pictures match the file" is HOLD until mockups are made for this version and goes back to HOLD when the model changes.
- Bug found by looking at the pictures: the print file is Z-up, and its axes were read as width, height, depth, so the dimensions picture said height 40 / depth 10.5 for a 10.5 mm high, 40 mm deep part. The README had the same mistake since 30 Dec (the earlier test compared sorted sizes, so it did not catch it). Fixed in both; the tests now check the order (60.0 x 10.5 x 40.0 mm, width x height x depth).
- Tests: `tests/mockups-e2e.py` 16/16, `tests/etsy-package-e2e.py` 30/30; regression green. Samples: `tests/evidence/mockup-hero-sample.jpg`, `mockup-dimensions-sample.jpg`, `mockup-exploded-sample.jpg`.
- Not done: real print photos (need prints), EN/DE listing text, support log.

## 31 Dec: permanent quality system (ChatGPT guide, Shahid's decisions)
- Shahid: English market only (no German listing text). Mistakes, once fixed, must never return.
- `quality/` holds the permanent rules (ENGINEERING_RULES, BUG_REGISTRY, REGRESSION_INDEX, RELEASE_CHECKLIST, DATA_SAFETY_RULES, decisions/). `CLAUDE.md` makes every AI session read them first.
- `tests/mutation-check.mjs` puts each registered mistake back into a throw-away copy of the code and requires the guarding test to report FAIL at the named assertion (a crash does not count): 12/12 caught (6 past bugs, 6 rule guards that had no incident). It runs in CI on every push. It already found one weak test (it crashed instead of failing, NX-BUG-014), now fixed.
- Waiting on Shahid: branch protection on GitHub (require the CI checks before merging into main) is a repository setting he has to approve.

## 31 Dec: CI timeout found and fixed (NX-BUG-015, NX-BUG-016)
- From commit 9fc1000 the browser CI job failed: `tests/ai-source-preservation-e2e.py` passed the 30-minute limit (before: about 28 minutes in CI, 6 locally). Cause: the assembly check treated a two-mesh AI model (printed as one solid) as separate pieces and, after the denser sampling, sampled its whole contact area with no limit, on every change, even while the card was hidden. That was also a logic error: it could report a false "overlap FAIL".
- Fix: assembly applies only to split (or marked) multi-piece products; sample points capped per side (spacing grows, and the card states the spacing used); the card is built only when the Print tab is open. The suite now takes 368 s locally (36/36).
- The mutation check caught a weak new test the same hour (its limit came from the code under test, NX-BUG-016); fixed with a fixed number. Mutation check 14/14.
