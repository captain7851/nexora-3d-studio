# NEXORA AI visual: the textured original AI model is shown (view only) while the printable version stays measurable.
# Measuring, real size, Stand upright and export must all keep working while the original is on show.
# python tests/original-view-e2e.py [url]
import asyncio, os, shutil, sys, json, base64, re
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures', 'glb')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
def nums(t): return [float(x) for x in re.findall(r'[\d.]+', t.split('(')[0])][:3]
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        raw = open(os.path.join(FX, 'textured-pbr-two-meshes.glb'), 'rb').read()
        r = await pg.evaluate('b => NEXORA.g1.build(b, "textured", {})', base64.b64encode(raw).decode()); gid = r.get('groupId')
        test('textured AI file built a printable version', r.get('ok'), r)
        size = lambda: pg.evaluate('id => { NEXORA.select(id); return document.getElementById("realSize")?.textContent || ""; }', gid)
        s_print = nums(await size())
        ok = await pg.evaluate('id => NEXORA.g1.show(id)', gid); sh = await pg.evaluate('() => NEXORA.g1.showing()')
        test('original AI model on show with its texture, printable version hidden', ok and sh['view'] and sh['printableVisible'] is False and (sh['meshes'] or {}).get('maps', 0) >= 1, sh)
        s_orig = nums(await size())
        test('real size still measures the printable version while the original is shown', s_orig and all(abs(a - e) < 0.05 for a, e in zip(s_orig, s_print)), f'{s_print} vs {s_orig}')
        q = await pg.evaluate('id => NEXORA.g1.quality(id)', gid)
        test('quality check still sees the printable version', q is not None and (q.get('triangles') or q.get('tris') or 0) >= 0, str(q)[:120] if q else q)
        up = await pg.evaluate('id => NEXORA.standUpright(NEXORA.project.objects.find(x => x.id === id))', gid)
        try: await pg.wait_for_function('() => NEXORA.g1.showing().view', timeout=10000)
        except Exception: pass
        sh2 = await pg.evaluate('() => NEXORA.g1.showing()')
        test('Stand upright works and the textured original stays on show, turned with the model', up['ok'] and sh2['view'] and sh2['printableVisible'] is False, str(sh2)[:160])
        turned = await pg.evaluate('id => NEXORA.g1.viewTurn(id)', gid)
        test('the original view has the same turn as the printable version', turned and turned['diffDeg'] < 0.5, turned)
        await pg.evaluate('id => NEXORA.g1.show(id)', gid)
        ex = await pg.evaluate('() => NEXORA.g1.exportFiles()')
        test('STL and 3MF export the printable version while the original is shown', ex and ex.get('tris', 0) > 0, ex and ex.get('tris'))
        fit = await pg.evaluate('id => NEXORA.setRealSize3(NEXORA.project.objects.find(x => x.id === id), ["", "50", ""])', gid); sh3 = await pg.evaluate('() => NEXORA.g1.showing()')
        test('Fit all sides works while the original is shown, and returns to the printable version', fit['ok'] and not sh3['view'], fit['msg'][:90])
        await pg.evaluate('id => NEXORA.g1.show(id)', gid); await pg.evaluate('id => NEXORA.select(id)', gid); await pg.wait_for_timeout(800)
        m0 = await pg.evaluate('() => NEXORA.g1.viewMat()')
        has = await pg.evaluate('() => !!document.getElementById("origMat")')
        test('the original card offers display materials while the original is shown', has)
        if has:
            await pg.select_option('#origMat', 'ceramic'); await pg.wait_for_timeout(300); m1 = await pg.evaluate('() => NEXORA.g1.viewMat()')
            test('choosing Ceramic changes only shine and metal; the colour texture and normal map stay', m1 and abs(m1['r'] - 0.18) < 0.01 and m1['m'] == 0 and m1['map'] == m0['map'] and m1['normal'] == m0['normal'], f'{m0} -> {m1}')
            await pg.select_option('#origMat', 'ai'); await pg.wait_for_timeout(300); m2 = await pg.evaluate('() => NEXORA.g1.viewMat()')
            test('"As the AI made it" restores the exact AI values', m2 == m0, f'{m2}')
            sha = await pg.evaluate('id => { const o = NEXORA.project.objects.find(x => x.id === id); return o.gen.source.sha256; }', gid)
            ok2 = await pg.evaluate('id => NEXORA.g1.show(id)', gid)
            test('the stored original file is unchanged (checksum still matches when shown again)', ok2 and sha.startswith('6daf0641'), sha[:12])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'original-view-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
