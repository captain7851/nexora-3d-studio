# NEXORA performance features in a real browser.  python tests/perf-e2e.py [url]
# 1. The home screen opens before the 3D engine; asking for a product at once still makes it (it waits for the engine).
# 2. The engine loads from the binary manifold.wasm.
# 3. If manifold.wasm is missing (404) or damaged, the engine still starts from the base64 copy.
# 4. app.min.js is up to date with the sources (checked by scripts/build.mjs --check, run separately in run-all).
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
READY = '() => window.NEXORA && window.NEXORA.wasm'
async def page(b, wasm_route=None, cpu=1):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); await ctx.route('https://fonts.**', lambda r: r.abort())
    if wasm_route: await ctx.route('**/manifold.wasm', wasm_route)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    if cpu > 1:
        cdp = await ctx.new_cdp_session(pg); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
    return ctx, pg, errs
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        # 1. home first, then an early request
        async def slow(route):  # the engine file arrives 5 s late, like a slow phone network
            await asyncio.sleep(5); await route.continue_()
        ctx, pg, errs = await page(b, slow)
        await pg.goto(URL)
        await pg.wait_for_function('() => performance.getEntriesByName("nx:home").length > 0', timeout=180000)
        early = await pg.evaluate('() => ({ engine: performance.getEntriesByName("nx:engine").length > 0, home: !!document.getElementById("hubPrompt") && !document.getElementById("hub")?.hidden })')
        test('home screen is shown before the 3D engine is ready', early['home'] and not early['engine'], early)
        await pg.evaluate('() => { document.getElementById("hubPrompt").value = "ladybug glass marker"; document.getElementById("hubAsk").requestSubmit(); }')
        ok = True
        try: await pg.wait_for_function('() => window.NEXORA && NEXORA.project.objects.length > 0', timeout=180000)
        except Exception: ok = False
        n = await pg.evaluate('() => window.NEXORA ? NEXORA.project.objects.length : -1')
        test('a product asked for before the engine was ready is still made', ok and n > 0, f'{n} parts')
        test('engine loaded from the binary file', await pg.evaluate('() => NEXORA.p1.wasmSource()') == 'binary')
        t = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => r.tris, e => String(e))')
        test('export works after an early request', isinstance(t, int) and t > 1000, t)
        test('no page errors (early request)', not errs, errs[:3])
        await ctx.close()
        # 3. missing and damaged engine binary
        async def missing(route): await route.fulfill(status=404, body='not here')
        async def damaged(route): await route.fulfill(status=200, body=b'\x00asm' + os.urandom(5000), headers={'content-type': 'application/wasm'})
        for name, rt in (('missing (404)', missing), ('damaged', damaged)):
            ctx, pg, errs = await page(b, rt)
            await pg.goto(URL); ok = True
            try: await pg.wait_for_function(READY, timeout=180000)
            except Exception: ok = False
            src = await pg.evaluate('() => NEXORA.p1.wasmSource()') if ok else None
            test(f'engine binary {name}: engine still starts from the base64 copy', ok and src == 'base64', src)
            if ok:
                await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
                try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=90000); m = True
                except Exception: m = False
                test(f'engine binary {name}: products are still made', m)
            test(f'engine binary {name}: no page errors', not errs, errs[:3])
            await ctx.close()
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'perf-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
