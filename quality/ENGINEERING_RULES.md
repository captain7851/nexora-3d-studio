# NEXORA engineering rules (permanent)

Agreed 31 Dec 2026 between Shahid and the two assistants (ChatGPT wrote the guide, Claude implements it). Every session
that changes this repository, human or AI, reads this file, `BUG_REGISTRY.md` and the tests of the feature it touches
first. An exception to a rule is written down in `decisions/` before it is made, never made silently.

## Non-negotiable principles
1. Every discovered bug becomes a permanent regression test, registered in `BUG_REGISTRY.md`.
2. Every regression test must prove that it catches the original mistake: `tests/mutation-check.mjs` puts the old mistake
   back into a throw-away copy and the guarding test must report FAIL at the named assertion. A crash or an unrelated
   failure does not count.
3. No test may pass through sorting, rounding, shared faulty logic, ignored errors or missing assertions that hide the defect.
   Check each axis, each file and each value on its own. Expected values come from an independent source (a fixture with
   known sizes, a hand calculation, another program such as PrusaSlicer or Python's zipfile), never from the code under test.
4. The exported file is the truth for delivered sizes: README, mockups and listing read the exported geometry, not the preview.
5. No release bypasses the mandatory checks (`RELEASE_CHECKLIST.md`).
6. Existing user projects and files are protected (`DATA_SAFETY_RULES.md`).
7. Software validation is never presented as physical-print verification. PASS (ran and met the expectation), FAIL (ran and
   found a problem), HOLD (could not run or not enough evidence). HOLD is never turned into PASS to finish a release.
8. Every customer-reported defect enters the bug registry.
9. No fixed defect loses its regression protection without a written decision and replacement coverage.
10. Every release is reproducible, traceable and recoverable.
11. English market only: listing text, README and mockups are in English. No German or other language output is planned.

## What every fix must include
- A registry entry: symptom, root cause, why the old tests missed it, affected modules.
- A regression test that fails on the old code (write it first, or prove it with a mutation entry).
- A mutation entry in `tests/mutation-check.mjs` when the mistake can be put back in pure code; for browser-only code,
  the e2e test that guards it and a note that the browser mutation is not automated yet.
- The fix of the cause, not the symptom. All suites run (`node tests/run-all.mjs`). Commit hash recorded in the registry.

## Tests that cannot pass by accident
- Assert exact values with a stated tolerance; never `sorted(a) == sorted(b)` for sizes or axes.
- Missing, NaN or infinite values must fail the test.
- Every assertion names what it protects (the mutation check looks for that name).
- A test that cannot run reports that it could not run (HOLD), not PASS. If PrusaSlicer is missing, slicer tests fail.
- Never change an expected value to make a test pass without a written reason that the requirement changed.

## What an AI session must never do
Delete or weaken a failing test to get green; change expected values without evidence; report tests as passed without
running them; claim a physical print from a simulation; replace working code without checking what depends on it;
publish, deploy, create accounts or accept licences without Shahid's approval.

Each session ends with: files changed, cause fixed, tests added, tests run and their results, known limits, commit hash.
