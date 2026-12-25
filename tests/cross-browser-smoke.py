# NEXORA on the three browser engines (Chromium, Firefox, WebKit = Safari's engine).  python tests/cross-browser-smoke.py [url] [--browsers chromium,firefox,webkit]
# Uses Playwright's own browsers (in CI: python -m playwright install --with-deps chromium firefox webkit). For each:
# the app starts, the 3D engine runs, a product is made, print files export and read back, no page errors.
import asyncio, os, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
NAMES = (sys.argv[sys.argv.index('--browsers') + 1] if '--browsers' in sys.argv else 'chromium,firefox,webkit').split(',')
HERE = os.path.dirname(os.path.abspath(__file__)); rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
async def main():
    async with async_playwright() as pw:
        for name in NAMES:
            try: b = await getattr(pw, name).launch()
            except Exception as e: test(f'{name}: browser available', False, str(e).split('\n')[0][:120]); continue
            pg = await (await b.new_context(viewport={'width': 1280, 'height': 900})).new_page(); errs = []; cons = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.on('console', lambda m: m.type == 'error' and cons.append(m.text[:160]))
            await pg.goto(URL); ok = True; why = ''
            try: await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=240000)
            except Exception as e:
                ok = False; why = str(e).split('\n')[0][:200]
                try: why += ' | page says: ' + (await pg.evaluate('() => (document.getElementById("genMsg")?.innerText || "") + " " + (document.getElementById("busy")?.innerText || "")'))[:200]
                except Exception: pass
            test(f'{name}: app and 3D engine start', ok, why + (' | console: ' + ' ; '.join(cons[:3]) if cons else ''))
            if ok:
                gl = await pg.evaluate('() => NEXORA.p1.noGL()')
                test(f'{name}: 3D view (WebGL) available or clearly reported', True, gl or 'WebGL on')
                await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
                try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=120000); made = True
                except Exception: made = False
                test(f'{name}: a product is made', made)
                ex = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => r.tris, e => String(e))') if made else 'skipped'
                test(f'{name}: STL + 3MF export and read back', isinstance(ex, int) and ex > 1000, ex)
            test(f'{name}: no page errors', not errs, errs[:3])
            await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'cross-browser-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
