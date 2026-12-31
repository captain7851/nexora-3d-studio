# Release checklist (manual; one failed item stops the release)

Three different states, never mixed up: development build (not for customers), verified software release (all software
checks passed), physically validated product (a real print measured and fitted).

- [ ] `node tests/run-all.mjs` all suites pass (report kept)
- [ ] `node tests/mutation-check.mjs` every registered mistake is caught
- [ ] no open Critical or High bug in `BUG_REGISTRY.md`
- [ ] every fix in this release has a registry entry and a regression test
- [ ] STL and 3MF read back independently; PrusaSlicer check ran (not skipped)
- [ ] README, mockups and listing sizes match the exported files (width x height x depth order checked)
- [ ] Etsy ZIP and checksums verified; English only
- [ ] old projects open (all FORMAT_VERSION fixtures), save and reopen unchanged
- [ ] service-worker cache version bumped; previous release commit noted for rollback
- [ ] release notes list what is tested automatically, what needs manual review and what needs a physical print
- [ ] Shahid approved the release (Claude prepares, Shahid authorises)

Rollback: if a release corrupts data, breaks exports or gets sizes wrong, stop distribution and restore the previous
release commit, then follow the buyer-defect steps in `DATA_SAFETY_RULES.md`.
