# NEXORA 3D STUDIO v17k.3 — enter a person's Gate 1 scores into tests/product-visual-review.json.
# python tests/apply-visual-review.py scores.json   (scores.json = the text from the review sheet's "Copy scores as JSON")
# Works out each total and pass/fail by the rule in the file. It never invents a score: a product left blank stays PENDING.
import json, sys, os, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); F = os.path.join(HERE, 'product-visual-review.json')
rev = json.load(open(F)); got = json.load(open(sys.argv[1])); who = got.get('reviewer') or 'unknown'
rule = rev['passRule']; today = datetime.date.today().isoformat()
for k, p in rev['products'].items():
    s = got.get('scores', {}).get(k) or {}
    vals = [s.get('shape'), s.get('detail'), s.get('look')]
    if any(v is None for v in vals): continue
    shape, detail, look = (max(0, min(m, int(v))) for v, m in zip(vals, (25, 12, 5)))
    crit = bool(s.get('critical'))
    p.update(shape=shape, detailVisual=detail, appearance=look, total=shape + detail + look, criticalDefect=crit,
             reviewer=who, date=got.get('date') or today, comments=s.get('notes') or None)
    p['status'] = 'PASS' if p['total'] >= rule['perProduct'] and not crit else 'FAIL'
done = [p for p in rev['products'].values() if p['status'] != 'PENDING']
if len(done) == len(rev['products']):
    rev['overall'] = sum(p['total'] for p in done)
    rev['status'] = 'PASS' if rev['overall'] >= rule['overall'] and all(p['status'] == 'PASS' for p in done) else 'FAIL'
else:
    rev['overall'] = None; rev['status'] = 'PENDING'
json.dump(rev, open(F, 'w'), indent=2)
for k, p in rev['products'].items(): print(f"{k:14} {p['status']:8} {p['total']}")
print('Gate 1:', rev['status'], rev['overall'])
