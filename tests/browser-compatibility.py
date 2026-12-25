# NEXORA 3D STUDIO v17k.3 — browser compatibility test.
# Needs Python 3 and Playwright (pip install playwright; python -m playwright install chromium firefox).
# Serve the project first:  python -m http.server 8765   then:  python tests/browser-compatibility.py [url]
# For each browser that can be started here (Chromium, Firefox, WebKit): app start, WebGL, WASM, the 5 benchmark
# products, undo/redo, STL + 3MF export with read-back, painted 3MF export with read-back, reload recovery,
# a failed AI request (outside websites blocked), console errors and unhandled promise rejections.
# A browser that cannot be started is recorded as NOT_TESTED, never as PASS. Writes tests/browser-compatibility-report.json.
import asyncio, json, sys, os, shutil, time
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
PRODUCTS = ['ladybug glass marker', 'moon lantern', 'flexi axolotl', 'plant label that says BASIL', 'lucky pig with a clover 60 mm tall']
CATCH = '''window.__nxErrors = []; window.addEventListener('error', e => window.__nxErrors.push('error: ' + (e.message || e.type)));
window.addEventListener('unhandledrejection', e => window.__nxErrors.push('unhandled rejection: ' + String(e.reason && (e.reason.message || e.reason)).slice(0, 300)));'''
# known harmless lines: the page's own outside requests failing because this test blocks every other website
IGNORE = ('Failed to load resource', 'net::ERR_FAILED', 'NS_ERROR', 'blocked', 'GL Driver', 'GPU stall', 'WebGL warning', 'CORS', 'Content-Security-Policy')

async def run(p, name):
    res = {'browser': name, 'status': 'NOT_TESTED', 'checks': {}}
    kind = getattr(p, name)
    try:
        args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if name == 'chromium' else []
        exe = (shutil.which('google-chrome') or shutil.which('chromium')) if name == 'chromium' else None
        b = await kind.launch(executable_path=exe, args=args)
    except Exception as e:
        res['reason'] = 'could not start here: ' + str(e).splitlines()[0][:200]; return res
    res['version'] = b.version
    ck = res['checks']
    try:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800}); host = URL.split('/')[2]
        await ctx.route('**/*', lambda r: r.continue_() if r.request.url.split('/')[2] == host else r.abort())
        await ctx.add_init_script(CATCH)
        pg = await ctx.new_page(); console = []
        pg.on('console', lambda m: m.type == 'error' and console.append(m.text[:300]))
        pg.on('pageerror', lambda e: console.append('page error: ' + str(e)[:300]))
        t0 = time.time(); await pg.goto(URL)
        try:
            await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm && window.NEXORA.bench', timeout=180000)
            ck['startup'] = {'ok': True, 'detail': f'ready in {time.time() - t0:.1f} s'}
        except Exception as e:
            ck['startup'] = {'ok': False, 'detail': 'app did not become ready: ' + str(e)[:160]}; raise
        gl = await pg.evaluate('() => { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }')
        ck['webgl'] = {'ok': gl, 'detail': 'WebGL available' if gl else 'no WebGL: the 3D view cannot draw (the app should say so)'}
        ck['wasm'] = {'ok': await pg.evaluate('() => typeof WebAssembly === "object" && !!NEXORA.wasm'), 'detail': 'Manifold geometry engine loaded'}
        async def make(t):
            await pg.evaluate('t => NEXORA.bench.generate(t)', t)
            try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=90000)
            except Exception: pass
            await pg.wait_for_timeout(400); return await pg.evaluate('() => NEXORA.project.objects.length')
        made, exp, painted, undo = [], [], [], []
        for prod in PRODUCTS:
            await pg.evaluate('() => NEXORA.bench.reset()'); n = await make(prod); made.append(n > 0)
            try:
                r = await pg.evaluate('() => NEXORA.bench.exportOnce()'); exp.append(r['stl'] > 84 and r['tmf'] > 0)
            except Exception as e: exp.append(False); console.append('export failed: ' + str(e)[:200])
            try:
                ok = await pg.evaluate('async () => { const m = await NEXORA.bench.measure(); return !!(m.files && m.files.paint); }'); painted.append(ok)
            except Exception as e: painted.append(False); console.append('painted export failed: ' + str(e)[:200])
            u = await pg.evaluate('async () => { const b = NEXORA.bench, n = NEXORA.project.objects.length; if (!b.canUndo) return false; await b.undo(); await new Promise(r => setTimeout(r, 200)); await b.redo(); await new Promise(r => setTimeout(r, 200)); return NEXORA.project.objects.length === n; }')
            undo.append(u)
        ck['products'] = {'ok': all(made), 'detail': f'{sum(made)}/5 products built'}
        ck['stl3mf'] = {'ok': all(exp), 'detail': f'{sum(exp)}/5 STL + 3MF exports read back'}
        ck['painted3mf'] = {'ok': all(painted), 'detail': f'{sum(painted)}/5 painted 3MF files made (each read back inside the app)'}
        ck['undoRedo'] = {'ok': all(undo), 'detail': f'{sum(undo)}/5 undo + redo round trips kept the project'}
        # reload recovery
        await pg.evaluate('() => NEXORA.bench.reset()'); t_mark = await pg.evaluate('() => new Date().toISOString()'); want = await make(PRODUCTS[0]); saved = False
        for k in range(120):
            saved = await pg.evaluate('async t => { const a = await NEXORA.PS.getAuto(); return !!(a && a.at > t && a.id === NEXORA.project.id && JSON.parse(a.data).objects?.length === NEXORA.project.objects.length); }', t_mark)
            if saved: break
            await pg.wait_for_timeout(1000)
        await pg.reload(); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        try: await pg.wait_for_function('() => document.getElementById("restoreBanner")?.classList.contains("on")', timeout=30000)
        except Exception: pass
        await pg.evaluate('() => document.getElementById("restoreYes")?.click()')
        try: await pg.wait_for_function('n => NEXORA.project.objects.length === n', arg=want, timeout=30000)
        except Exception: pass
        got = await pg.evaluate('() => NEXORA.project.objects.length')
        ck['reloadRecovery'] = {'ok': saved and got == want and want > 0, 'detail': f'autosaved: {saved}; {want} parts before reload, {got} after Restore'}
        # failed AI request
        await pg.evaluate('() => NEXORA.bench.reset()')
        await pg.evaluate('async () => { try { await Promise.race([NEXORA.bench.ai("a small red dragon"), new Promise(r => setTimeout(r, 45000))]); } catch (e) { } }')
        msg = await pg.evaluate('() => NEXORA.bench.msg()'); after = await make(PRODUCTS[3])
        ck['failedAI'] = {'ok': bool(msg) and after > 0, 'detail': f'message shown: {bool(msg)}; app still builds: {after} parts'}
        errs = await pg.evaluate('() => window.__nxErrors')
        real = [c for c in console if not any(s in c for s in IGNORE)] + errs
        ck['noErrors'] = {'ok': not real, 'detail': f'{len(real)} uncaught errors or unhandled rejections' + (': ' + ' | '.join(real[:3]) if real else '')}
        ck['memory'] = {'ok': True, 'detail': json.dumps(await pg.evaluate('() => NEXORA.mem()'))}
    except Exception as e:
        ck.setdefault('run', {'ok': False, 'detail': 'test stopped: ' + str(e)[:200]})
    finally:
        await b.close()
    res['status'] = 'PASS' if ck and all(c['ok'] for c in ck.values()) else 'FAIL'
    return res

async def main():
    out = {'url': URL, 'when': time.strftime('%Y-%m-%d %H:%M'), 'browsers': []}
    async with async_playwright() as p:
        for name in ('chromium', 'firefox', 'webkit'):
            r = await run(p, name); out['browsers'].append(r)
            print(name, r['status'], r.get('reason', ''))
            for k, c in r['checks'].items(): print(f"   {'ok ' if c['ok'] else 'BAD'} {k}: {c['detail']}")
    tested = [b for b in out['browsers'] if b['status'] != 'NOT_TESTED']
    out['status'] = 'FAIL' if any(b['status'] == 'FAIL' for b in tested) else 'PASS' if tested else 'NOT_TESTED'
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'browser-compatibility-report.json'), 'w'), indent=2)
    print('overall (tested browsers only):', out['status'])
    sys.exit(1 if out['status'] == 'FAIL' else 0)

asyncio.run(main())
