# NEXORA AI geometry: "Stand upright" in the real app (picture models lean like the camera did).
# Based on size-fit-e2e.py. Original header: NEXORA AI geometry: "Fit all sides" in the real app. One photo cannot show thickness, so the live benchmark (26 Dec)
# found flat things (keychain, wrench) 4-5x too thick. This checks that typed real sizes fix each side on its own.
# python tests/size-fit-e2e.py [url]
import asyncio, os, shutil, sys, json, subprocess, tempfile, re
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
MAKE = '''import fs from 'node:fs'; import * as core from '%s/core.js'; import Module from '%s/manifold.js'; import b64 from '%s/manifold-wasm.js';
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup();
fs.writeFileSync(process.argv[2] + '/leaning-mug.stl', core.toSTL(core.meshArrays(w.Manifold.cylinder(90, 40, 40, 64).rotate([15, 0, 0])), 'tag'));''' % (ROOT, ROOT, ROOT)
SIZE = '''() => { const t = document.getElementById("realSize")?.textContent || ""; return t; }'''
def nums(t): return [float(x) for x in re.findall(r'[\d.]+', t.split('(')[0])][:3]
async def main():
    d = tempfile.mkdtemp(); f = os.path.join(d, 'make.mjs'); open(f, 'w').write(MAKE); subprocess.run(['node', f, d], check=True)
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 900})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.set_input_files('#importFile', os.path.join(d, 'leaning-mug.stl'))
        await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(800)
        oid = await pg.evaluate('() => NEXORA.project.objects.find(o => !o.parent).id')
        sel = lambda: pg.evaluate('id => NEXORA.select(id)', oid)
        await sel(); await pg.wait_for_timeout(300); s0 = nums(await pg.evaluate(SIZE))
        n1 = await pg.evaluate('id => { const n = []; NEXORA.aisAfterNotes(NEXORA.project.objects.find(x => x.id === id), "heart keychain", n); return n; }', oid)
        test('after an AI build: the lean is reported with the Stand upright hint', any('leans about 1' in x and 'Stand upright' in x for x in n1), n1[:1])
        test('after an AI build of a flat product: points to the precision maker', any('precision maker' in x for x in n1))
        n2 = await pg.evaluate('id => { const n = []; NEXORA.aisAfterNotes(NEXORA.project.objects.find(x => x.id === id), "coffee mug", n); return n; }', oid)
        test('other products: a reminder to check the depth, no precision-maker hint', any('Check its depth' in x for x in n2) and not any('precision maker' in x for x in n2))
        test('panel has the Stand upright button', await pg.evaluate('() => !!document.getElementById("uprightBtn")'))
        await pg.evaluate('() => document.getElementById("uprightBtn").click()'); await pg.wait_for_timeout(500)
        msg = await pg.evaluate('() => document.getElementById("prepMsg")?.textContent || ""')
        test('leaning model found and stood up (about 15 deg)', 'leaned' in msg and re.search(r'leaned 1[3-7]', msg), msg[:140])
        await sel(); await pg.wait_for_timeout(300); s1 = nums(await pg.evaluate(SIZE))
        test('now 80 mm wide and 90 mm tall (a straight cylinder)', abs(s1[1] - 90) < 1.5 and abs(s1[0] - 80) < 1.5, f'{s0} -> {s1}')
        again = await pg.evaluate('id => NEXORA.standUpright(NEXORA.project.objects.find(x => x.id === id))', oid)
        test('pressing again leaves it alone', again['ok'] and not again['changed'], again['msg'][:100])
        await pg.evaluate('() => NEXORA.bench.undo()'); await sel(); await pg.wait_for_timeout(300); s2 = nums(await pg.evaluate(SIZE))
        test('Undo brings the lean back', all(abs(a - e) < 0.3 for a, e in zip(s2, s0)), s2)
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'upright-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
