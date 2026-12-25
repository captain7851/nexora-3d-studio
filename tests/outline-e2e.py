# NEXORA AI stage in the real app: the missing-feature check on imported models against the benchmark mug picture.
# python tests/outline-e2e.py [url]
import asyncio, os, shutil, sys, json, subprocess, tempfile
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
MAKE = '''import fs from 'node:fs'; import * as core from '%s/core.js'; import Module from '%s/manifold.js'; import b64 from '%s/manifold-wasm.js';
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold, CS = w.CrossSection;
const body = M.cylinder(110, 55, 55, 96).subtract(M.cylinder(110, 49, 49, 96).translate([0, 0, 6]));
const ring = M.revolve(CS.circle(6, 32).translate([30, 0]), 64).rotate([90, 0, 0]).translate([62, 0, 60]);
fs.writeFileSync(process.argv[2] + '/mug-with-handle.stl', core.toSTL(core.meshArrays(body.add(ring)), 'mug'));
fs.writeFileSync(process.argv[2] + '/mug-no-handle.stl', core.toSTL(core.meshArrays(body), 'mug'));''' % (ROOT, ROOT, ROOT)
async def main():
    d = tempfile.mkdtemp(); f = os.path.join(d, 'make.mjs'); open(f, 'w').write(MAKE); subprocess.run(['node', f, d], check=True)
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 900})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        res = {}
        for name in ('mug-with-handle', 'mug-no-handle'):
            await pg.evaluate('() => NEXORA.bench.reset()'); await pg.set_input_files('#importFile', os.path.join(d, name + '.stl'))
            await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(800)
            res[name] = await pg.evaluate('() => { const o = NEXORA.project.objects.find(o => !o.parent); return NEXORA.p1.outline("./tests/ai-creative-benchmark/images/mug.png", o.id); }')
        a, c = res['mug-with-handle'], res['mug-no-handle']
        test('real app: mug WITH handle matches the picture, no warning', a and a['ok'] and not a['warn'], a and f"{a['overlap']} % overlap, {a['missingPct']} % missing")
        test('real app: mug WITHOUT handle is warned, missing part on the right', c and c['warn'] and 'right' in (c['missingWhere'] or ''), c and c['text'][:140])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'outline-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
