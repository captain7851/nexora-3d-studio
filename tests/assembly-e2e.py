# NEXORA in the real app: split a big AI model into pieces with pegs, then the assembly check measures the peg gaps in
# the assembled position, the package ships one STL per piece plus a fit-test print, and PrusaSlicer slices them.
# python tests/assembly-e2e.py [url]
import asyncio, os, shutil, sys, json, base64, io, zipfile, subprocess
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures', 'glb')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)[:300]}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d)[:220] if d != '' else ''))
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        raw = open(os.path.join(FX, 'plain-shape.glb'), 'rb').read()
        r = await pg.evaluate('b => NEXORA.g1.build(b, "Wall plaque", {})', base64.b64encode(raw).decode()); gid = r.get('groupId')
        # 360 x 40 x 120 mm: too wide for a 256 mm bed, thick enough for 5 mm pegs
        fit = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["360 mm", "40 mm", "120 mm"])', gid)
        test('AI model built and sized 360 x 40 x 120 mm', r.get('ok') and fit.get('ok'), fit.get('msg', '')[:80])
        async def split(gap):
            await pg.evaluate('g => { NEXORA.project.settings.pegD = 5; NEXORA.project.settings.pegGap = g; }', gap)
            await pg.evaluate('id => NEXORA.select(id)', gid)
            await pg.evaluate('() => document.getElementById("splitBtn").click()'); await pg.wait_for_timeout(4000)
        await split(0.2)
        n = await pg.evaluate('() => NEXORA.project.objects.filter(o => /^Piece /.test(o.name) && o.visible !== false).length')
        test('split into pieces for the bed', n >= 2, n)
        a = await pg.evaluate('() => NEXORA.qa.assembly()')
        test('assembly check runs on the pieces in the assembled position', a and len(a['pairs']) >= 1, a and a['detail'])
        gaps = [p['minGap'] for p in a['pairs'] if p['minGap'] is not None]
        test('measured peg gap is about the 0.2 mm the pegs were made with', gaps and abs(min(gaps) - 0.2) < 0.05, gaps)
        test('no overlap between pieces', all(p['overlap'] == 0 for p in a['pairs']), [p['overlap'] for p in a['pairs']])
        test('0.2 mm in PLA: HOLD (needs a real fit test), never PASS from numbers', a['status'] == 'HOLD', a['status'])
        q = await pg.evaluate('() => NEXORA.qa.check()'); st = {i['id']: i['status'] for i in q['items']}
        test('production check has the assembly item, and the printer check is per piece', 'assembly' in st and next(i for i in q['items'] if i['id'] == 'bed')['detail'].startswith('Each of the'), {k: st[k] for k in ('assembly', 'bed')})
        await pg.evaluate('() => NEXORA.qa.fit("fits")'); a2 = await pg.evaluate('() => NEXORA.qa.assembly()')
        test('recorded real fit test "It fits": assembly PASS', a2['status'] == 'PASS' and 'it fits' in a2['detail'], a2['detail'][-80:])
        # package
        p = await pg.evaluate('() => NEXORA.qa.pkg({ download: false })')
        test('Etsy package builds and passes its own checks', p['ok'], p['msg'][:140])
        zb = base64.b64decode(p['b64']); zf = zipfile.ZipFile(io.BytesIO(zb)); names = zf.namelist()
        stls = [x for x in names if x.startswith('STL/')]; mfs = [x for x in names if x.startswith('3MF/')]
        test('one STL and one 3MF per piece, plus the fit-test print', len(stls) == n and len(mfs) == n and 'FIT-TEST/fit-test-peg-and-hole.stl' in names, names)
        rd = zf.read('README.txt').decode()
        test('README has the assembly section: pieces with sizes, order, fit-test advice', 'ASSEMBLY' in rd and f'Pieces ({n})' in rd and 'FIT-TEST' in rd and '0.20 mm gap' in rd, rd[rd.find('ASSEMBLY'):rd.find('ASSEMBLY') + 200])
        zp = os.path.join(HERE, 'evidence', 'assembly-package-sample.zip'); open(zp, 'wb').write(zb)
        sc = subprocess.run([sys.executable, os.path.join(HERE, '..', 'tools', 'slice-check.py'), zp], capture_output=True, text=True, timeout=1800)
        test('PrusaSlicer slices every piece and the fit test', sc.returncode == 0 and 'ALL SLICED OK' in sc.stdout, sc.stdout.strip()[-300:])
        rp = os.path.splitext(zp)[0] + '-SLICER-REPORT.json'; rj = json.load(open(rp))
        test('slicer warning (overhang needs supports) is recorded as a warning, not hidden', rj['supports_needed'] and any(f.get('warnings') for f in rj['files']), [f.get('warnings') for f in rj['files']][:2])
        lr = await pg.evaluate('t => NEXORA.qa.slicerReport(t)', open(rp).read()); q2 = await pg.evaluate('() => NEXORA.qa.check()')
        pk2 = next(i for i in q2['items'] if i['id'] == 'package')
        test('package built before that warning: FIX, rebuild so the README tells buyers', lr['ok'] and pk2['status'] == 'FIX' and 'supports' in pk2['detail'], pk2['detail'])
        p3 = await pg.evaluate('() => NEXORA.qa.pkg({ download: false })'); rd3 = zipfile.ZipFile(io.BytesIO(base64.b64decode(p3['b64']))).read('README.txt').decode()
        q3 = await pg.evaluate('() => NEXORA.qa.check()')
        test('rebuilt v2: README says supports are needed and why; package PASS', 'Supports: needed' in rd3 and 'overhang' in rd3.lower() and next(i for i in q3['items'] if i['id'] == 'package')['status'] == 'PASS', rd3[rd3.find('Supports'):rd3.find('Supports') + 140])
        # too tight a gap is caught
        await pg.evaluate('() => NEXORA.bench.undo()'); await pg.wait_for_timeout(500)
        await split(0.1); a3 = await pg.evaluate('() => NEXORA.qa.assembly()')
        g3 = [x['minGap'] for x in a3['pairs'] if x['minGap'] is not None]
        test('re-split with a 0.1 mm peg gap: FIX, too tight for PLA', a3['status'] == 'FIX' and g3 and abs(min(g3) - 0.1) < 0.05, f"{a3['status']} {g3}")
        test('the fit test recorded for the 0.2 mm version does not count for this one', 'it fits' not in a3['detail'])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'assembly-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
