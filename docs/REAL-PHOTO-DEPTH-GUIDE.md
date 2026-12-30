# Real photos for the depth check (P0)

NEXORA's "Depth from side photo" is only tested on drawn pictures so far. To prove it on real photos, take photos of
10 to 30 everyday objects whose sizes you measure with a ruler. No money, no account, no upload: the photos stay on your PC
or in the repo.

For each object:
1. Measure height and depth (front to back) with a ruler, in mm.
2. Good photo: put it on a plain table against a plain wall or white sheet, step back 1-2 m, zoom in a little, hold the
   phone level at the middle height of the object, straight from the side. The whole object in the picture with space around.
3. Bad photo (for 5 of them): tilt the phone, or shoot from close up, or use a busy background, or cut part of the object off.

Name the files, for example `mug-side.jpg`, `mug-tilted.jpg`, and list them in `tests/real-photos/manifest.json`:

```json
[{"file": "mug-side.jpg", "height_mm": 95, "depth_mm": 82, "kind": "good"},
 {"file": "mug-tilted.jpg", "height_mm": 95, "depth_mm": 82, "kind": "bad"}]
```

Then run `python tests/depth-real-photos.py`. It writes `tests/evidence/depth-real-photos.json` with the median error,
how many are within 10 % and 20 %, and how many bad photos were refused. Only this result can raise the AI geometry score.
