# P0: NEXORA's depth-from-side-photo measured on REAL photos with ruler-measured sizes. Nothing is invented: with no
# photos the script says so and fails. python tests/depth-real-photos.py
# Put photos in tests/real-photos/ and list them in tests/real-photos/manifest.json:
#   [{"file": "mug-side.jpg", "height_mm": 95, "depth_mm": 82, "kind": "good"},          kind: good = should be measured
#    {"file": "mug-tilted.jpg", "height_mm": 95, "depth_mm": 82, "kind": "bad"}]          kind: bad = tilted/busy/cut off, should be refused or flagged
import json, os, statistics, subprocess, sys
from PIL import Image, ImageOps
HERE = os.path.dirname(os.path.abspath(__file__)); DIR = os.path.join(HERE, 'real-photos'); MAN = os.path.join(DIR, 'manifest.json')
if not os.path.exists(MAN): sys.exit('No real photos yet: add photos and tests/real-photos/manifest.json (see docs/REAL-PHOTO-DEPTH-GUIDE.md). Nothing was measured.')
rows = []; man = json.load(open(MAN))
for e in man:
    im = ImageOps.exif_transpose(Image.open(os.path.join(DIR, e['file']))).convert('RGBA'); im.thumbnail((640, 640))
    p = subprocess.run(['node', os.path.join(HERE, '..', 'tools', 'depth-one.mjs'), str(im.width), str(im.height), str(e['height_mm'])], input=im.tobytes(), capture_output=True, timeout=120)
    r = json.loads(p.stdout); err = None
    if r['ok'] and r['target']: err = (r['target'] - e['depth_mm']) / e['depth_mm'] * 100
    rows.append({**e, **r, 'error_pct': err}); print(f"{e['file']:32s} {e['kind']:4s} {'measured %.1f mm (true %s, %+.0f %%)' % (r['target'], e['depth_mm'], err) if err is not None else 'refused: ' + r['msg'][:70]}")
good = [r for r in rows if r['kind'] == 'good']; bad = [r for r in rows if r['kind'] == 'bad']
errs = [abs(r['error_pct']) for r in good if r['error_pct'] is not None]
rep = {'photos': len(rows), 'good': len(good), 'good_measured': len(errs), 'median_abs_error_pct': statistics.median(errs) if errs else None,
       'within_10pct': sum(e <= 10 for e in errs), 'within_20pct': sum(e <= 20 for e in errs),
       'bad_photos': len(bad), 'bad_refused_or_flagged': sum((not r['ok']) or len(r['notes']) > 1 for r in bad), 'rows': rows}
json.dump(rep, open(os.path.join(HERE, 'evidence', 'depth-real-photos.json'), 'w'), indent=1)
print(json.dumps({k: v for k, v in rep.items() if k != 'rows'}, indent=1))
