# NEXORA in the real app: moving parts checked along the whole motion path, hardware list, and the README.
# python tests/motion-e2e.py [url]
import asyncio, os, shutil, sys, json, base64, io, zipfile
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)[:300]}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d)[:220] if d != '' else ''))
# a 20 mm cube post and a 10 mm slider moving from x = -40 to x = +40 at height y; post top at y = 10
def spec(y): return {'name': 'Slider toy', 'len': 4, 'parts': [{'name': 'Post', 'size': [20, 20, 20], 'p': [0, 0, 0]}, {'name': 'Slider', 'size': [10, 10, 10], 'p': [-40, y, 0]}],
                     'keys': {'1': [{'t': 0, 'p': [-40, y, 0]}, {'t': 4, 'p': [40, y, 0]}]}}
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        # 1. path straight through the post: clear at start and end, collision in the middle
        await pg.evaluate('s => NEXORA.qa.scene(s)', spec(0)); m = await pg.evaluate('() => NEXORA.qa.motion()')
        test('slider passing through the post: FAIL with the time of the hit (start and end are clear)', m and m['status'] == 'FAIL' and 'hit each other at' in m['detail'], m and m['detail'])
        test('the whole path is sampled (at least 48 moments)', m and m['steps'] >= 48, m and m['steps'])
        # 2. 0.3 mm above the post top: no collision, plausible gap -> HOLD
        await pg.evaluate('s => NEXORA.qa.scene(s)', spec(15.3)); m2 = await pg.evaluate('() => NEXORA.qa.motion()')
        test('slider 0.3 mm above the post: no collision, tightest about 0.30 mm, HOLD until moved for real', m2['status'] == 'HOLD' and m2['tight'] and abs(m2['tight']['minGap'] - 0.3) < 0.03, m2['detail'])
        await pg.evaluate('() => NEXORA.qa.move("free")'); m3 = await pg.evaluate('() => NEXORA.qa.motion()')
        test('recorded "Moves freely" for this version: PASS', m3['status'] == 'PASS', m3['detail'][-60:])
        # 3. 0.1 mm above: rubs -> FIX
        await pg.evaluate('s => NEXORA.qa.scene(s)', spec(15.1)); m4 = await pg.evaluate('() => NEXORA.qa.motion()')
        test('slider 0.1 mm above the post: FIX (may rub or fuse in PLA)', m4['status'] == 'FIX' and abs(m4['tight']['minGap'] - 0.1) < 0.03, m4['detail'])
        test('the movement test of the other version does not count here', 'moves freely' not in m4['detail'])
        q = await pg.evaluate('() => NEXORA.qa.check()'); ids = [i['id'] for i in q['items']]
        test('production check has the moving-parts item', 'motion' in ids, ids)
        # hardware
        await pg.evaluate('() => NEXORA.qa.hardware([{ name: "Magnet", qty: 4 }])'); q2 = await pg.evaluate('() => NEXORA.qa.check()'); hw = next((i for i in q2['items'] if i['id'] == 'hardware'), None)
        test('hardware without a size: FIX', hw and hw['status'] == 'FIX', hw)
        await pg.evaluate('() => NEXORA.qa.hardware([{ name: "Magnet", size: "6 x 3 mm", qty: 4 }])'); q3 = await pg.evaluate('() => NEXORA.qa.check()'); hw3 = next(i for i in q3['items'] if i['id'] == 'hardware')
        test('hardware with sizes: HOLD until fitted for real', hw3['status'] == 'HOLD' and '4 × Magnet 6 x 3 mm' in hw3['detail'], hw3['detail'])
        card = await pg.evaluate('() => { document.querySelector("[data-tab=print]")?.click(); NEXORA.qa.render(); return NEXORA.qa.card(); }')
        test('card shows the movement test buttons and the hardware list', 'Moves freely' in card and 'Hardware the buyer must buy (1)' in card, card[:200])
        await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1500)
        p = await pg.evaluate('() => NEXORA.qa.pkg({ download: false })')
        test('package builds', p['ok'], p['msg'][:120])
        if p['ok']:
            rd = zipfile.ZipFile(io.BytesIO(base64.b64decode(p['b64']))).read('README.txt').decode()
            test('README lists the hardware (not included, sizes, quantities) and the moving parts', 'HARDWARE YOU NEED (not included)' in rd and '4 × Magnet, 6 x 3 mm' in rd and 'MOVING PARTS' in rd and 'Slider' in rd, rd[rd.find('HARDWARE'):rd.find('HARDWARE') + 160])
        await pg.evaluate('() => document.querySelector("[data-tab=model]")?.click()'); await pg.evaluate('id => NEXORA.select(id)', (await pg.evaluate('() => NEXORA.project.objects[1].id')))
        await pg.evaluate('() => document.querySelector("[data-tab=print]").click()'); await pg.wait_for_timeout(1200)
        vis = await pg.evaluate('() => document.getElementById("prodQA").innerText')
        test('opening the Print tab shows the production card by itself (no test hook)', 'Production check' in vis, vis[:80])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'motion-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
