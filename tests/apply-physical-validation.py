# NEXORA 3D STUDIO v17k.3 — put real print results (from tests/product-physical-validation.html) into
# tests/product-physical-validation.json.  python tests/apply-physical-validation.py result.json
# Re-checks every size against the tolerance itself; a product not printed stays NOT_TESTED. Nothing is ever invented.
import json, sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); F = os.path.join(HERE, 'product-physical-validation.json')
rec = json.load(open(F)); got = json.load(open(sys.argv[1]))
for k, p in rec['products'].items():
    g = got.get('products', {}).get(k)
    if not g or not g.get('printed'): continue
    m = g.get('measuredSizeMM') or []
    sizes_ok = len(m) == 3 and all(v is not None and abs(v - e) <= max(0.3, e * 0.01) for v, e in zip(m, p['expectedSizeMM']))
    for cid in p['checks']: p['checks'][cid]['result'] = g.get('checks', {}).get(cid)
    p['geometry'] = {k2: g.get('geometry', {}).get(k2) for k2 in p['geometry']}
    for f in ('printer', 'nozzle', 'filament', 'layerHeight', 'slicer', 'supports', 'failureNotes'): p[f] = g.get(f)
    p['photos'] = g.get('photos') or []; p['measuredSizeMM'] = m; p['tester'] = got.get('tester'); p['date'] = got.get('date')
    checks_ok = all(c['result'] == 'pass' for c in p['checks'].values()); geo_ok = all(v is False for v in p['geometry'].values())
    anything = any(v is not None for v in m) or any(c['result'] for c in p['checks'].values())
    p['status'] = 'PASS' if sizes_ok and checks_ok and geo_ok else ('FAIL' if anything else 'NOT_TESTED')
st = [p['status'] for p in rec['products'].values()]
rec['status'] = 'PASS' if all(s == 'PASS' for s in st) else 'FAIL' if 'FAIL' in st else 'NOT_TESTED' if all(s == 'NOT_TESTED' for s in st) else 'PARTLY_TESTED'
json.dump(rec, open(F, 'w'), indent=2)
for k, p in rec['products'].items(): print(f"{k:14} {p['status']}")
print('Gate 2:', rec['status'])
