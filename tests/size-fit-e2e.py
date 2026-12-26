# NEXORA AI geometry: "Fit all sides" in the real app. One photo cannot show thickness, so the live benchmark (26 Dec)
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
fs.writeFileSync(process.argv[2] + '/thick-tag.stl', core.toSTL(core.meshArrays(w.Manifold.cube([30, 40, 24], true)), 'tag'));''' % (ROOT, ROOT, ROOT)
SIZE = '''() => { const t = document.getElementById("realSize")?.textContent || ""; return t; }'''
def nums(t): return [float(x) for x in re.findall(r'[\d.]+', t.split('(')[0])][:3]
async def main():
    d = tempfile.mkdtemp(); f = os.path.join(d, 'make.mjs'); open(f, 'w').write(MAKE); subprocess.run(['node', f, d], check=True)
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 900})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.set_input_files('#importFile', os.path.join(d, 'thick-tag.stl'))
        await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(800)
        oid = await pg.evaluate('() => NEXORA.project.objects.find(o => !o.parent).id')
        sel = lambda: pg.evaluate('id => NEXORA.select(id)', oid)
        await sel(); await pg.wait_for_timeout(300); s0 = nums(await pg.evaluate(SIZE))
        test('panel shows the three size boxes and the Fit button', await pg.evaluate('() => !!(document.getElementById("rsW") && document.getElementById("rsH") && document.getElementById("rsD") && document.getElementById("rsFit3"))'))
        # all three sides through the real buttons
        # the panel can sit in a closed side tab, so fill and press through the page (the same handlers a person uses)
        await pg.evaluate('() => { [["rsW","50"],["rsH","3"],["rsD","60"]].forEach(([i, v]) => document.getElementById(i).value = v); document.getElementById("rsFit3").click(); }'); await pg.wait_for_timeout(400); await sel(); await pg.wait_for_timeout(300); s1 = nums(await pg.evaluate(SIZE))
        test('all three sides fitted exactly (50 x 3 x 60 mm)', all(abs(a - e) < 0.05 for a, e in zip(s1, (50, 3, 60))), f'{s0} -> {s1}')
        await pg.evaluate('() => NEXORA.undo ? NEXORA.undo() : NEXORA.bench.undo()'); await sel(); await pg.wait_for_timeout(300); s2 = nums(await pg.evaluate(SIZE))
        test('Undo brings the old size back', all(abs(a - e) < 0.05 for a, e in zip(s2, s0)), s2)
        # only the thickness typed: other sides keep their size (scale 1 = average of the one typed? no: they follow the typed side's scale)
        r = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["", "", ""])', oid)
        test('nothing typed is refused with a clear message', not r['ok'] and 'at least one' in r['msg'], r['msg'])
        r = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["abc", "", ""])', oid)
        test('nonsense size is refused', not r['ok'], r['msg'])
        r = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["", "", "6 cm"])', oid)
        await sel(); await pg.wait_for_timeout(300); s3 = nums(await pg.evaluate(SIZE)); k = 60 / s0[2]
        test('one side typed (6 cm): that side exact, the others kept in proportion', r['ok'] and abs(s3[2] - 60) < 0.05 and abs(s3[0] / s0[0] - k) < 0.01 and abs(s3[1] / s0[1] - k) < 0.01, f"{s3}; {r['msg'][:90]}")
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'size-fit-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
