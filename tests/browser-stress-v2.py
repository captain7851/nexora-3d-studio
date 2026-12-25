# NEXORA 3D STUDIO — Gate 4 browser stress and recovery test (v17k.2).
# Needs Python 3, Playwright (pip install playwright) and Chrome or Chromium.
# Serve the project first:  python -m http.server 8765   then run:  python tests/browser-stress-v2.py [url] [cycles]
# For each of the 5 benchmark products: N create/delete cycles (default 50), 20 exports (STL + 3MF, each read back
# inside the app), 10 undo/redo round trips. Then: reload recovery (autosave brings the project back), and a failed
# AI request (all outside websites blocked) must leave the app usable. Memory after the run must be within +20%
# of the memory after the first product is made (plus 8 MB slack for the browser's own caches).
# Writes tests/browser-stress-report.json. Exit code 1 if anything fails.
import asyncio, json, sys, shutil, time, os
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CYCLES = int(sys.argv[2]) if len(sys.argv) > 2 else 50
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or None
PRODUCTS = ['ladybug glass marker', 'moon lantern', 'flexi axolotl', 'plant label that says BASIL', 'lucky pig with a clover 60 mm tall']

async def main():
    out = {'url': URL, 'cycles': CYCLES, 'products': [], 'checks': {}}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                    '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
        host = URL.split('/')[2]
        # only this page's own server: every other website fails, as on a cut connection
        await ctx.route('**/*', lambda r: r.continue_() if r.request.url.split('/')[2] == host else r.abort())
        pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(URL)
        await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(1500)
        mem = lambda: pg.evaluate('async () => { window.gc && window.gc(); await new Promise(r => setTimeout(r, 300)); return NEXORA.mem(); }')
        count = lambda: pg.evaluate('() => NEXORA.project.objects.length')
        async def make(t):
            await pg.evaluate('t => NEXORA.bench.generate(t)', t)
            try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
            except Exception: pass
            await pg.wait_for_timeout(400)
        base = None
        for prod in PRODUCTS:
            t0 = time.time(); row = {'prompt': prod, 'cycleFails': 0, 'exportFails': [], 'undoFails': 0}
            for i in range(CYCLES):
                await make(prod)
                n = await count()
                await pg.evaluate('() => NEXORA.bench.reset()')
                if n == 0 or await count() != 0: row['cycleFails'] += 1
            await make(prod); row['objects'] = await count()
            if base is None: base = await mem(); out['baseline'] = base
            for i in range(20):
                try:
                    r = await pg.evaluate('() => NEXORA.bench.exportOnce()')
                    if not (r['stl'] > 84 and r['tmf'] > 0 and r['tris'] > 0): row['exportFails'].append('empty')
                except Exception as e: row['exportFails'].append(str(e)[:200])
            before = await count()
            for i in range(10):
                ok = await pg.evaluate('async () => { const b = NEXORA.bench; if (!b.canUndo) return false; await b.undo(); await new Promise(r => setTimeout(r, 150)); await b.redo(); await new Promise(r => setTimeout(r, 150)); return true; }')
                if not ok or await count() != before: row['undoFails'] += 1
            row['seconds'] = round(time.time() - t0, 1); row['mem'] = await mem()
            print(json.dumps(row)); out['products'].append(row)
            await pg.evaluate('() => NEXORA.bench.reset()')
        end = await mem(); out['end'] = end
        # reload recovery: make one product, wait for autosave, reload, the page must offer or restore it
        await pg.evaluate('() => NEXORA.bench.reset()')
        t_mark = await pg.evaluate('() => new Date().toISOString()')
        await make(PRODUCTS[0])
        want = await count()
        # wait for an autosave written after this product was made (not an older one)
        saved_ok = False
        for k in range(120):  # up to 2 minutes; a plain loop because an async check counts as true at once in wait_for_function
            saved_ok = await pg.evaluate('async t => { const a = await NEXORA.PS.getAuto(); return !!(a && a.at > t && a.id === NEXORA.project.id && JSON.parse(a.data).objects?.length === NEXORA.project.objects.length); }', t_mark)
            if saved_ok: break
            await pg.wait_for_timeout(1000)
        out['checks']['autosave'] = {'ok': saved_ok, 'detail': f'autosave of the new product written {"after " + str(k) + " s" if saved_ok else "NOT within 2 minutes"}'}
        await pg.reload(); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(2500)
        try: await pg.wait_for_function('() => document.getElementById("restoreBanner")?.classList.contains("on")', timeout=30000); banner = True
        except Exception: banner = False
        await pg.evaluate('() => document.getElementById("restoreYes")?.click()')
        try: await pg.wait_for_function('n => NEXORA.project.objects.length === n', arg=want, timeout=30000)
        except Exception: pass
        got = await count()
        out['checks']['reloadRecovery'] = {'ok': got == want and want > 0, 'detail': f'{want} parts before reload, restore banner {"shown" if banner else "NOT shown"}, {got} parts after Restore'}
        # failed AI request: outside websites blocked, so the AI route must fail with a message and leave the app working
        await pg.evaluate('() => NEXORA.bench.reset()')
        await pg.evaluate('async () => { try { await Promise.race([NEXORA.bench.ai("a small red dragon"), new Promise(r => setTimeout(r, 45000))]); } catch (e) { } }')
        msg = await pg.evaluate('() => NEXORA.bench.msg()')
        await make(PRODUCTS[3]); after = await count()
        out['checks']['failedAI'] = {'ok': after > 0 and len(msg) > 0, 'detail': f'message: {msg[:160]!r}; template still builds: {after} parts'}
        await b.close()
    limit = base['heapMB'] * 1.2 + 8
    out['checks']['memory'] = {'ok': end['heapMB'] <= limit, 'detail': f"{base['heapMB']} MB after first product, {end['heapMB']} MB at the end (limit {limit:.0f})"}
    out['checks']['cycles'] = {'ok': all(r['cycleFails'] == 0 for r in out['products']), 'detail': f'{CYCLES} create/delete cycles per product'}
    out['checks']['exports'] = {'ok': all(not r['exportFails'] for r in out['products']), 'detail': '20 exports per product, each read back'}
    out['checks']['undoRedo'] = {'ok': all(r['undoFails'] == 0 for r in out['products']), 'detail': '10 undo/redo round trips per product'}
    out['checks']['pageErrors'] = {'ok': not errs, 'detail': f'{len(errs)} page errors' + (': ' + ' | '.join(errs[:3]) if errs else '')}
    out['pass'] = all(c['ok'] for c in out['checks'].values())
    with open(os.path.join(os.path.dirname(__file__), 'browser-stress-report.json'), 'w') as f: json.dump(out, f, indent=2)
    print(json.dumps(out['checks'], indent=2)); print('PASS' if out['pass'] else 'FAIL')
    sys.exit(0 if out['pass'] else 1)

asyncio.run(main())
