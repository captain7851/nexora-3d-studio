# NEXORA 3D STUDIO v17k.4 — tests for scripts/hardware-probe.py.  python tests/hardware-probe-test.py
# 1) the probe runs on this machine and reports unknown values as null, never as a guess;
# 2) the model verdicts are right for made-up computers (no GPU, 4/6/8/12/24/32 GB NVIDIA, AMD only, low RAM).
import importlib.util, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('probe', os.path.join(HERE, '..', 'scripts', 'hardware-probe.py')); P = importlib.util.module_from_spec(spec); spec.loader.exec_module(P)
rows = []
def test(name, ok, detail=''): rows.append(ok); print(('PASS ' if ok else 'FAIL ') + name + (': ' + detail if detail else ''))

r = P.probe()
test('probe runs and has every section', all(k in r for k in ('cpu', 'ram', 'disk', 'gpus', 'torch', 'models', 'recommendation')))
test('RAM measured', r['ram']['totalGB'] is None or r['ram']['totalGB'] > 0, str(r['ram']))
test('a GPU without measured VRAM is null, not a number', all(g.get('dedicatedVRAMGB') is None or g['dedicatedVRAMGB'] > 0 for g in r['gpus']))
test('templates always available', next(m for m in r['models'] if m['id'] == 'templates')['verdict'] == 'YES')
json.dumps(r)  # must be plain JSON

def fake(vram=None, vendor='NVIDIA', cuda='12.4', ram=32, disk=200):
    rep = {'gpus': ([{'name': 'x', 'vendor': vendor, 'dedicatedVRAMGB': vram}] if vram is not None or vendor != 'NVIDIA' else []),
           'cudaDriverVersion': cuda if vendor == 'NVIDIA' and vram else None, 'torch': {'installed': False}, 'ram': {'totalGB': ram}, 'disk': {'freeGB': disk}}
    return {m['id']: m['verdict'] for m in P.verdicts(rep)}, rep
cases = [
    ('no GPU', dict(), {'triposr': 'NO', 'trellis': 'NO'}),
    ('NVIDIA 4 GB', dict(vram=4), {'triposr': 'NO'}),
    ('NVIDIA 6 GB (exactly TripoSR)', dict(vram=6), {'triposr': 'TIGHT', 'hunyuan3d-21-shape': 'NO'}),
    ('NVIDIA 8 GB', dict(vram=8), {'triposr': 'LIKELY', 'hunyuan3d-21-shape': 'NO', 'trellis': 'NO'}),
    ('NVIDIA 12 GB', dict(vram=12), {'triposr': 'LIKELY', 'hunyuan3d-21-shape': 'LIKELY', 'trellis': 'NO'}),
    ('NVIDIA 24 GB', dict(vram=24), {'trellis': 'LIKELY', 'hunyuan3d-21-full': 'NO'}),
    ('NVIDIA 32 GB', dict(vram=32), {'hunyuan3d-21-full': 'LIKELY'}),
    ('AMD only (no CUDA)', dict(vram=None, vendor='AMD'), {'triposr': 'NO'}),
]
for name, kw, want in cases:
    got, _ = fake(**kw); bad = {k: (got[k], v) for k, v in want.items() if got[k] != v}
    test('verdicts: ' + name, not bad and got['templates'] == 'YES', json.dumps(bad) if bad else '')
_, rep = fake(vram=8, ram=8)
test('8 GB system RAM is flagged even when VRAM fits', any('system RAM' in m['why'] for m in P.verdicts(rep) if m['id'] == 'triposr'))
rep = {'gpus': [], 'cudaDriverVersion': None, 'torch': {'installed': False}, 'ram': {'totalGB': 8}, 'disk': {'freeGB': 50}}
rep['models'] = P.verdicts(rep)
test('no-GPU advice points to templates and a stronger PC', 'templates' in P.recommend(rep) and 'stronger PC' in P.recommend(rep))
print(f'{sum(rows)}/{len(rows)} passed'); sys.exit(0 if all(rows) else 1)
