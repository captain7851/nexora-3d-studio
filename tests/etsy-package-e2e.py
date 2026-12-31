# NEXORA in the real app: print profile, slicer record, Etsy package (ZIP read back by Python), versions and evidence
# linked to the exact design version. python tests/etsy-package-e2e.py [url]
import asyncio, os, shutil, sys, json, base64, io, zipfile, hashlib, struct
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures', 'glb')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)[:300]}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d)[:200] if d != '' else ''))
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        raw = open(os.path.join(FX, 'plain-shape.glb'), 'rb').read()
        r = await pg.evaluate('b => NEXORA.g1.build(b, "Heart tag", {})', base64.b64encode(raw).decode()); gid = r.get('groupId')
        fit = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["60 mm", "12 mm", "40 mm"])', gid)
        test('AI model built and fitted to 60 x 12 x 40 mm (depth typed)', r.get('ok') and fit.get('ok'), fit.get('msg', '')[:80])
        pf = await pg.evaluate('() => NEXORA.qa.profile()'); test('default profile 0.4 mm PLA', pf['label'] == '0.4 mm nozzle, PLA', pf['label'])
        await pg.evaluate('id => NEXORA.g1.quality(id)', gid); await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1200)
        q = await pg.evaluate('() => NEXORA.qa.check()'); st = {i['id']: i['status'] for i in q['items']}
        test('checks ran: solid, printer, walls measured; slicer and package HOLD', all(st[k] != 'HOLD' for k in ('solid', 'bed', 'walls')) and st['slicer'] == 'HOLD' and st['package'] == 'HOLD', st)
        test('walls detail names the profile it was checked for', '0.4 mm nozzle, PLA' in next(i for i in q['items'] if i['id'] == 'walls')['detail'])
        # changing the nozzle makes the old quality result invalid (it was measured for 0.4 mm)
        await pg.evaluate('() => { const s = document.getElementById("nozzle"); s.value = "0.8"; s.onchange(); }')
        q2 = await pg.evaluate('() => NEXORA.qa.check()'); w2 = next(i for i in q2['items'] if i['id'] == 'walls')['status']
        note = await pg.evaluate('() => document.getElementById("profNote").textContent')
        test('0.8 mm nozzle: wall check goes back to HOLD until re-run, rule text updated', w2 == 'HOLD' and '1.6 mm' in note, f'{w2} / {note[:80]}')
        await pg.evaluate('id => NEXORA.g1.quality(id)', gid); q3 = await pg.evaluate('() => NEXORA.qa.check()')
        test('re-run for 0.8 mm: measured with the new profile', '0.8 mm nozzle, PLA' in next(i for i in q3['items'] if i['id'] == 'walls')['detail'] and await pg.evaluate('() => NEXORA.qa.lastQualityProfile()') == '0.8/PLA')
        await pg.evaluate('() => { const s = document.getElementById("nozzle"); s.value = "0.4"; s.onchange(); }'); await pg.evaluate('id => NEXORA.g1.quality(id)', gid)
        # slicer record
        await pg.evaluate('() => NEXORA.qa.sliced("ok")'); q4 = await pg.evaluate('() => NEXORA.qa.check()')
        test('"Sliced OK" recorded for this version: slicer PASS', next(i for i in q4['items'] if i['id'] == 'slicer')['status'] == 'PASS')
        # package
        p = await pg.evaluate('() => NEXORA.qa.pkg({ download: false })')
        test('Build Etsy package: all its own checks pass', p['ok'] and all(c['ok'] for c in p['checks']), p['msg'][:120])
        zb = base64.b64decode(p['b64']); zf = zipfile.ZipFile(io.BytesIO(zb)); names = zf.namelist()
        open(os.path.join(HERE, 'evidence', 'etsy-package-sample.zip'), 'wb').write(zb)
        import subprocess; zp = os.path.join(HERE, 'evidence', 'etsy-package-sample.zip'); rp = os.path.join(HERE, 'evidence', 'etsy-package-sample-SLICER-REPORT.json')
        sc = subprocess.run([sys.executable, os.path.join(HERE, '..', 'tools', 'slice-check.py'), zp, '--out', rp], capture_output=True, text=True, timeout=900)
        test('real PrusaSlicer slices the STL and the 3MF of the package', sc.returncode == 0 and 'ALL SLICED OK' in sc.stdout, sc.stdout.strip()[-200:])
        rtext = open(rp).read(); rj = json.loads(rtext)
        test('slicer layers match the height (10.5 mm / 0.2 mm)', all(abs(f['layers'] - 52.5) <= 2 for f in rj['files']), [f['layers'] for f in rj['files']])
        lr = await pg.evaluate('t => NEXORA.qa.slicerReport(t)', rtext); qs = await pg.evaluate('() => NEXORA.qa.check()'); sli = next(i for i in qs['items'] if i['id'] == 'slicer')
        test('slicer report loaded into NEXORA: slicer PASS with the real evidence', lr['ok'] and sli['status'] == 'PASS' and 'layers' in sli['detail'] and 'package v1' in sli['detail'], sli['detail'][:150])
        fake = json.dumps({**rj, 'zip_sha256': '0' * 64})
        fr = await pg.evaluate('t => NEXORA.qa.slicerReport(t)', fake); test('a report for a ZIP this project did not build is refused', not fr['ok'] and 'did not build' in fr['msg'])
        test('Python opens the ZIP; test() finds no bad file', zf.testzip() is None, names)
        test('buyer ZIP holds STL, 3MF, README, checksums; the seller QA passport is kept out of it', any(n.startswith('STL/') and n.endswith('.stl') for n in names) and any(n.endswith('.3mf') for n in names) and {'README.txt', 'SHA256SUMS.txt'} <= set(names) and 'QA-PASSPORT.txt' not in names and 'NEXORA production check' in p['rec']['passport'], names)
        sums = dict((l.split('  ')[1], l.split('  ')[0]) for l in zf.read('SHA256SUMS.txt').decode().strip().splitlines())
        test('every SHA-256 in SHA256SUMS.txt matches the file', all(hashlib.sha256(zf.read(n)).hexdigest() == h for n, h in sums.items()) and len(sums) == len(names) - 1, len(sums))
        stl = zf.read(next(n for n in names if n.endswith('.stl'))); ntri = struct.unpack('<I', stl[80:84])[0]
        test('STL is a valid binary STL (size matches triangle count)', 84 + 50 * ntri == len(stl) and ntri > 0, ntri)
        xs = struct.unpack('<%df' % (ntri * 12), stl[84:].replace(b'', b'')[:0]) if False else None
        mins = [1e9] * 3; maxs = [-1e9] * 3
        for t in range(ntri):
            o = 84 + 50 * t + 12
            for v in range(3):
                pnt = struct.unpack('<3f', stl[o + 12 * v:o + 12 * v + 12])
                for k in range(3): mins[k] = min(mins[k], pnt[k]); maxs[k] = max(maxs[k], pnt[k])
        ext = sorted(round(maxs[k] - mins[k], 1) for k in range(3))
        test('STL is in millimetres at the fitted size less the 1.5 mm flat base cut (10.5 / 40 / 60 mm)', all(abs(a - e) < 0.3 for a, e in zip(ext, [10.5, 40, 60])), ext)
        mf = zipfile.ZipFile(io.BytesIO(zf.read(next(n for n in names if n.endswith('.3mf')))))
        model = mf.read('3D/3dmodel.model').decode()
        test('3MF inside opens and is in millimetres', 'unit="millimeter"' in model and '<triangle ' in model)
        rd = zf.read('README.txt').decode()
        import re as _re; m = _re.search(r'([\d.]+) x ([\d.]+) x ([\d.]+) mm', rd); rs = sorted(float(v) for v in m.groups()) if m else []
        test('README gives width x height x depth in that order (60 wide, 10.5 high after the base cut, 40 deep)', '60.0 x 10.5 x 40.0 mm (width x height x depth)' in rd, rd[rd.find('SIZE'):rd.find('SIZE') + 80])
        test('README size is the size of the STL in the ZIP (what the buyer really gets) and mentions the base cut', rs and all(abs(a - e) < 0.15 for a, e in zip(rs, ext)) and '1.5 mm was cut flat' in rd, f'{rs} vs {ext}')
        test('README: digital only, size in mm, depth source, profile, not test-printed, licence', all(s in rd for s in ['No physical item is shipped', 'units: millimetres', 'typed by you', '0.4 mm nozzle, PLA', 'not been test-printed', 'LICENCE']), rd[:150])
        test('package is under Etsy\'s 20 MB per file', len(zb) <= 20 * 1024 * 1024, f'{len(zb) / 1048576:.2f} MB')
        test('file name is versioned v1 and Etsy-safe', p['rec']['name'] == 'Heart_tag_v1.zip' and len(p['rec']['name']) <= 70, p['rec']['name'])
        q5 = await pg.evaluate('() => NEXORA.qa.check()'); test('after the package: package PASS, print still HOLD, not ready to list', next(i for i in q5['items'] if i['id'] == 'package')['status'] == 'PASS' and q5['print']['status'] == 'HOLD' and q5['listing'] != 'PASS', q5['summary'])
        p2 = await pg.evaluate('() => NEXORA.qa.pkg({ download: false })'); test('second build is v2; v1 record kept', p2['rec']['version'] == 2 and await pg.evaluate('() => NEXORA.project.packages.length') == 2)
        # a change to the design: slicer, package and print evidence no longer count
        await pg.evaluate('() => NEXORA.qa.record("worked")'); q6 = await pg.evaluate('() => NEXORA.qa.check()'); test('recorded good print counts for this exact version', q6['print']['status'] == 'PASS')
        await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["70 mm", "", ""])', gid)
        q7 = await pg.evaluate('() => NEXORA.qa.check()'); st7 = {i['id']: i['status'] for i in q7['items']}
        test('after resizing: print, slicer, package and walls go back to HOLD (old evidence is for another version)', q7['print']['status'] == 'HOLD' and st7['slicer'] == 'HOLD' and st7['package'] == 'HOLD' and st7['walls'] == 'HOLD', st7)
        stale = await pg.evaluate('t => NEXORA.qa.slicerReport(t)', rtext); test('old slicer report after the change is refused (made before the model changed)', not stale['ok'] and 'before the model changed' in stale['msg'], stale['msg'][:100])
        last = await pg.evaluate('() => NEXORA.project.printLog.slice(-1)[0]')
        test('print record stores printer, profile, material and package version', last.get('printer') and last.get('profile') and last.get('material') == 'PLA' and last.get('pkgVersion') == 2, last)
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'etsy-package-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
