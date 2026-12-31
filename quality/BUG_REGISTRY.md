# NEXORA bug registry

The permanent memory of mistakes. Each entry is guarded by a test, and the test is proven by `tests/mutation-check.mjs`
(it puts the mistake back and the test must fail). Status: Open, Fixed, Verified (mutation-proven), Released.

| ID | Found | Severity | Symptom | Root cause | Why tests missed it | Guard (test, assertion) | Fix commit | Status |
|---|---|---|---|---|---|---|---|---|
| NX-BUG-001 | 30 Dec, e2e | High | README said 12 mm while the exported STL was 10.5 mm | README read the model view; the print file has a 1.5 mm flat base cut | no test read the exported file back | `tests/etsy-package-e2e.py` "README size is the size of the STL in the ZIP" | 0d0a661 | Fixed (browser mutation not automated) |
| NX-BUG-002 | 31 Dec, looking at mockups | High | Dimensions picture and README showed height 40 / depth 10.5 for a part 10.5 high and 40 deep | the print file is Z-up; its axes were used as width, height, depth | the e2e test compared sorted sizes, which hides swapped axes | `tests/etsy-package.mjs` "NX-BUG-002 …"; `tests/etsy-package-e2e.py` and `tests/mockups-e2e.py` check the order | fed282a | Verified |
| NX-BUG-003 | 30 Dec, e2e | Medium | a 0.05 mm seam between cut faces was reported as the peg fit gap | cut faces of split pieces were sampled as fit surfaces | first real split test | `tests/assembly.mjs` "cut faces 0.05 mm apart" | d9ab6f3 | Verified |
| NX-BUG-004 | 30 Dec, unit test | High | a 400 mm part "fitted" a 256 mm bed in slice-check | Python list comparison is lexicographic | the first version had no too-big test | `tests/slice-check-test.py` "a 400 mm part on a 256 mm printer is caught" | 0d0a661 | Verified |
| NX-BUG-005 | 31 Dec, re-measure | Medium | 0.2 mm pegs reported as 0.16 mm, and wrongly blamed on 32-sided pegs | outer walls next to a cut were read as a gap; coarse sampling | no test with cut faces and walls together | `tests/assembly.mjs` "cut faces 0.05 mm apart" | 9fc1000 | Verified |
| NX-BUG-006 | 30 Dec, unit test | Medium | a flat keychain's side photo refused as "too small" | the size rule used the thin side | first test of a thin object | `tests/depth-qa.mjs` "flat keychain 20 mm thick" | c2940de | Verified |
| NX-BUG-015 | 31 Dec, CI timeout | High | the AI-source browser suite went from about 6 to over 30 minutes and timed out in CI from commit 9fc1000 | the assembly check treated a two-mesh AI model (printed as one solid) as separate pieces and, with the denser sampling, sampled its whole contact area with no limit on every change; the card was also rebuilt while hidden | the long suite was only run in CI, near its 30-minute limit, and no test covered which products are assemblies or the sample count | `tests/assembly.mjs` "NX-BUG-015: only split or marked products…" and "…stays within the sample cap…" | this fix | Verified |
| NX-BUG-016 | 31 Dec, mutation check | Medium (process) | the new sample-cap test still passed with the cap removed | the test read its limit (MAX_SAMPLES) from the code under test, so removing the cap also raised the limit | rule 3 (independent oracle) was not followed | `tests/assembly.mjs` uses a fixed number; mutation NX-BUG-015b | this fix | Verified |
| NX-BUG-014 | 31 Dec, mutation check | Low (process) | a test crashed instead of reporting FAIL when its guard was removed | the test read `p.msg` without checking it exists | crashes looked like failures | `tests/mutation-check.mjs` now requires the named assertion to FAIL | this commit | Fixed |

## Rule guards (no incident yet, kept with the same protection)
| ID | Rule | Guard |
|---|---|---|
| NX-RULE-001 | a check that did not run is HOLD, never PASS | `tests/depth-qa.mjs` "nothing checked" |
| NX-RULE-002 | README never claims an unrecorded test print | `tests/etsy-package.mjs` "never claims a test print" |
| NX-RULE-003 | one FAIL cannot be averaged away | `tests/etsy-package.mjs` "one FAIL makes it High" |
| NX-RULE-004 | a fit is never PASS from numbers alone | `tests/assembly.mjs` "HOLD, never PASS from numbers" |
| NX-RULE-005 | motion is checked along the whole path | `tests/assembly.mjs` "collision in the middle of the motion" |
| NX-RULE-006 | the side photo cannot change depth more than 20 times | `tests/depth-qa.mjs` "more than 20 times deeper" |
| NX-RULE-007 | package files are compared byte for byte after zipping | `tests/etsy-package.mjs` "does not read back the same" |

## How to add an entry
Next free IDs: NX-BUG-017, NX-RULE-008. Add the row, the guarding test, and a mutation in `tests/mutation-check.mjs`
(file, exact fixed code, the old mistake, the test, the assertion name). Run `node tests/mutation-check.mjs`.
