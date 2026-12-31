# Data safety rules: users' projects and buyers' files

## Projects
- Saved projects carry `FORMAT_VERSION` (now 8); versions 1 to 7 still open. A new version must open every older one.
- Migrate a copy in memory, validate it, and keep the original untouched if anything fails.
- Never delete unknown fields, never rescale models, never change printer profiles silently. Keep object ids, colours,
  materials, transforms, assembly records (`geo.asmAt`, `gen.cuts`) and evidence logs.
- The original AI file is never changed; the printable copy is separate.
- Before a destructive operation the previous state stays in Undo and in saved versions.

## Buyer-found defects
1. Record: product ID and version, NEXORA commit, downloaded ZIP SHA-256 (from the package record), printer and slicer, expected vs actual. No unnecessary personal data.
2. Severity: Critical (corrupt files, unsafe failure) stop selling now; High (wrong size, unusable) pause the listing; Medium fix before the next release; Low schedule.
3. Reproduce with the exact file, or a minimal equivalent.
4. Fix permanently: root cause, all affected products, failing test first, registry entry, mutation entry.
5. Protect buyers: corrected files to everyone who bought the bad version, say what changed; refunds are Shahid's decision. Claude never messages buyers or issues refunds.
6. Review: why it happened, why tests missed it, why the release gate let it through, what else is affected, which new rule stops it.
