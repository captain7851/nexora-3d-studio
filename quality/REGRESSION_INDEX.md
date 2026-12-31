# Regression index: what each suite protects

| Suite | Protects | Independent oracle |
|---|---|---|
| tests/run-tests.mjs | modelling, mesh, export basics (81 checks) | known primitive sizes |
| tests/depth-qa.mjs | side-photo depth, production check statuses | drawn photos of known size |
| tests/etsy-package.mjs | package checks, README, risk status, Z-up axes | core STL writer, fixed boxes |
| tests/assembly.mjs | gaps, overlaps, seams, motion and hardware rules | exact gaps of built meshes, analytic polygon minimum |
| tests/slice-check-test.py | slicer tool catches open surfaces and too-big parts | real PrusaSlicer |
| tests/etsy-package-e2e.py | package in the real app, read back by Python zipfile, sliced by PrusaSlicer | Python, PrusaSlicer |
| tests/assembly-e2e.py, tests/motion-e2e.py | pieces, fit test, motion sweep in the real app | known split and slider scenes |
| tests/mockups-e2e.py | mockups from the print file, sizes in order, labels | known model sizes, pixel checks |
| tests/mutation-check.mjs | that the suites above still catch every registered mistake | the registry |

The full list runs with `node tests/run-all.mjs`; the quick set (`--quick`) runs on every push in CI.
