# Coordinate systems (decision, 31 Dec 2026)
- App and scene: Y up, millimetres. Width = X, height = Y, depth = Z.
- Print files (STL, 3MF) and the solid engine: Z up, millimetres. Width = X, depth = Y, height = Z.
- Convert print-file sizes for people with `zUpToWHD` (nx-package.js). Never infer axes from sorted sizes (NX-BUG-002).
