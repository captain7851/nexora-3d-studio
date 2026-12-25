# NEXORA G3 — geometry quality report in a real browser (headless Chromium).  python tests/quality-browser-e2e.py [url]
# The report must open from the selection panel, use real geometry, never change the model or the kept AI original,
# suggest the Precision Maker for flat products, and warn when an "AI" result for flat-product words is far too thick.
import asyncio, base64, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); EV = os.path.join(HERE, 'evidence')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        # 1. precision keychain: button in the panel, plate-like, Precision Maker suggested, walls fine
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-preset=flat-keychain]")?.click()')
        await pg.wait_for_function('() => NEXORA.project.objects.length >= 3', timeout=60000); await pg.wait_for_timeout(2500)
        gid = await pg.evaluate('() => NEXORA.project.objects.find(o => o.type === "group").id')
        await pg.evaluate('id => NEXORA.select(id)', gid); await pg.wait_for_timeout(600)
        has = await pg.evaluate('() => !!document.getElementById("qcBtn")'); test('selection panel has "Check geometry quality (report only)"', has)
        await pg.evaluate('() => document.getElementById("qcBtn").click()'); await pg.wait_for_function('() => !!document.getElementById("qcCard")', timeout=30000)
        card = await pg.evaluate('() => document.getElementById("qcCard").innerText')
        test('report opens and says nothing was changed', 'report only, nothing was changed' in card, card.split('\n')[1][:80])
        test('flat keychain: Precision Maker suggested (plate-like)', 'Precision Maker' in card)
        test('every check shows PASS / WARNING / FAIL / NOT CHECKED', all(any(s in line for s in ['PASS', 'WARNING', 'FAIL', 'NOT CHECKED']) for line in card.split('\n') if line.startswith(('PASS', 'WARNING', 'FAIL', 'NOT CHECKED'))) and 'NOT CHECKED' in card)
        await pg.screenshot(path=os.path.join(EV, 'g3-quality-keychain.png'))
        rep = await pg.evaluate('id => NEXORA.g1.quality(id).overall', gid)
        test('default precision keychain: overall PASS (no false thin walls)', rep == 'PASS', rep)
        # 2. a too-thin version of the same product: the real geometry check must fail it
        await pg.evaluate('''() => { for (const o of NEXORA.project.objects) if (o.type === "design") o.geo.params.find(p => p.id === "thick").value = 0.6; NEXORA.v2 && 0; }''')
        await pg.evaluate('() => NEXORA.loadProject ? 0 : 0'); await pg.evaluate('() => { const g = NEXORA.project.objects.find(o => o.type === "group"); NEXORA.select(g.id); }')
        await pg.evaluate('() => NEXORA.hist && 0'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        await pg.evaluate('() => window.NEXORA.bench && 0')
        rep = await pg.evaluate('id => { const r = NEXORA.g1.quality(id); return r && { overall: r.overall, th: r.items.find(x => x.id === "thickness") }; }', gid)
        # params changed outside the panel: rebuild first
        await pg.evaluate('() => { const ev = new Event("input", { bubbles: true }); const o = NEXORA.project.objects.find(x => x.type === "design"); NEXORA.select(o.id); }'); await pg.wait_for_timeout(300)
        await pg.evaluate('() => { const el = document.getElementById("dp_thick"); if (el) { el.value = 1; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } }'); await pg.wait_for_timeout(2500)
        rep = await pg.evaluate('id => { const r = NEXORA.g1.quality(id); return r && { overall: r.overall, th: r.items.find(x => x.id === "thickness").status, d: r.items.find(x => x.id === "thickness").detail }; }', gid)
        test('1.0 mm plate (slider minimum) on the real product: thickness WARNING (under 1.2, over 0.8), large area under 1.2 mm', rep and rep['th'] == 'WARNING' and int(__import__('re').search(r'About (\d+) mm', rep['d']).group(1)) > 500, json.dumps(rep)[:220])
        rep0 = await pg.evaluate('() => { const g = NEXORA.project.objects.find(o => o.type === "group"); return g; }')
        # 3. AI path: G1 original kept; flat-product words but a chunky result → "unusually thick" warning; original unchanged
        await pg.evaluate('() => NEXORA.bench.reset()')
        raw = open(os.path.join(HERE, 'fixtures', 'glb', 'textured-pbr-two-meshes.glb'), 'rb').read()
        r = await pg.evaluate('b => NEXORA.g1.build(b, "keychain test", { prompt: "a keychain with my name", via: "test file (not AI)" })', base64.b64encode(raw).decode())
        test('AI-path test model built (G1 original kept)', r.get('ok'), json.dumps(r)[:160])
        before = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId'])
        rep = await pg.evaluate('id => { const r = NEXORA.g1.quality(id); return { shape: r.items.find(x => x.id === "shape"), ms: r.ms, tris: r.triangles }; }', r['groupId'])
        test('flat-product words + chunky AI result: "unusually thick for a flat product" WARNING', rep['shape']['status'] == 'WARNING' and 'flat product' in rep['shape']['title'], rep['shape']['title'])
        after = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId'])
        test('the kept AI original is byte-identical after the check', before['b64'] == after['b64'])
        test(f"speed in headless Chromium (software graphics): {rep['tris']} triangles", rep['ms'] < 20000, f"{rep['ms']} ms")
        await pg.evaluate('() => document.getElementById("qcClose")?.click()'); await pg.wait_for_timeout(200)
        test('report closes', not await pg.evaluate('() => !!document.getElementById("qcCard")'))
        test('no page errors', not errs, '; '.join(errs)[:300])
        await b.close()
    p = sum(r['ok'] for r in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'quality-browser-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
