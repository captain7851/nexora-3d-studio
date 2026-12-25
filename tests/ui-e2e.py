# NEXORA UI stage in a real browser.  python tests/ui-e2e.py [url]
# 1. Without WebGL the app still opens, says why the 3D view is off, and can still make, check and export a model.
# 2. Phone width (412 px): no page is wider than the screen on the main screens.
# 3. Keyboard: Tab moves through the home screen with a visible focus outline.
# 4. The studio shows the guided steps and the next step for the current model.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
NOGL = '''(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a); }; })();'''
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        # ---- 1. no WebGL
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); await ctx.add_init_script(NOGL); await ctx.route('https://fonts.**', lambda r: r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); ok = True
        try: await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        except Exception: ok = False
        test('no WebGL: the app still starts (engine ready)', ok, errs[:2])
        if ok:
            ban = await pg.evaluate('() => document.getElementById("noGLBanner")?.innerText || ""')
            test('no WebGL: a clear message says why the 3D view is off and what still works', 'could not start WebGL' in ban and 'export' in ban, ban[:120])
            test('no WebGL: home screen is shown', await pg.evaluate('() => !!document.getElementById("hubPrompt")'))
            await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
            await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
            try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=90000); made = True
            except Exception: made = False
            test('no WebGL: a product is still made', made)
            ex = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => r.tris, e => String(e))')
            test('no WebGL: print files still export (STL + 3MF read back)', isinstance(ex, int) and ex > 1000, ex)
            await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1200)
            test('no WebGL: print check still runs', 'Closed solid' in await pg.evaluate('() => document.getElementById("readyLadder")?.innerText || ""'))
        test('no WebGL: no page errors', not errs, errs[:3])
        await ctx.close()
        # ---- 2. phone width: nothing wider than the screen
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True, device_scale_factor=2); await ctx.route('https://fonts.**', lambda r: r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        over = {}
        over['home'] = await pg.evaluate('() => document.documentElement.scrollWidth - window.innerWidth')
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        for t in ['create', 'model', 'print', 'projects']:
            await pg.evaluate('t => document.querySelector(`[data-tab="${t}"]`)?.click()', t); await pg.wait_for_timeout(300)
            over[t] = await pg.evaluate('() => document.documentElement.scrollWidth - window.innerWidth')
        test('phone 412 px: no screen scrolls sideways', all(v <= 1 for v in over.values()), over)
        test('phone: no page errors', not errs, errs[:3]); await ctx.close()
        # ---- 3. keyboard
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); await ctx.route('https://fonts.**', lambda r: r.abort())
        pg = await ctx.new_page(); await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(600)
        seen = []
        for _ in range(12):
            await pg.keyboard.press('Tab')
            seen.append(await pg.evaluate('''() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return { tag: e.tagName, name: (e.getAttribute('aria-label') || e.textContent || e.id || '').trim().slice(0, 30), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none' }; }'''))
        f = [x for x in seen if x]
        test('keyboard: Tab reaches controls on the home screen', len(f) >= 8, [x['name'] for x in f][:8])
        test('keyboard: every focused control shows a visible focus outline', all(x['outline'] for x in f), [x['name'] for x in f if not x['outline']][:5])
        # ---- 4. guided steps
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
        await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=90000); await pg.wait_for_timeout(1200)
        st = await pg.evaluate('() => document.getElementById("flowSteps")?.innerText || ""')
        test('studio: guided steps Create → Inspect → Improve → Check → Export are shown', all(x in st for x in ('Create', 'Inspect', 'Improve', 'Check', 'Export')), st.replace('\n', ' ')[:140])
        nx = await pg.evaluate('() => document.getElementById("flowNext")?.innerText || ""')
        test('studio: the next step for this model is suggested', len(nx) > 10, nx[:120])
        await pg.evaluate('() => document.getElementById("flowNext")?.querySelector("button")?.click()'); await pg.wait_for_timeout(1500)
        st2 = await pg.evaluate('() => document.getElementById("flowSteps")?.innerText || ""')
        test('studio: following the suggestion moves the steps forward', st2 != st, st2.replace('\n', ' ')[:140])
        cov = await pg.evaluate('''() => { const chips = ["vinfo", "vpStats"].map(id => document.getElementById(id)).filter(e => e && e.offsetParent).map(e => e.getBoundingClientRect()); return [...document.querySelectorAll(".vtools button")].filter(b => { const r = b.getBoundingClientRect(); return r.width && chips.some(v => r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top); }).map(b => b.textContent.trim()); }''')
        test('studio: no toolbar button is hidden under the info chips (selection and statistics)', not cov, cov)
        await ctx.close(); await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'ui-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
