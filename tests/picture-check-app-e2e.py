# NEXORA Stage 1 — the picture check inside AI Studio (headless Chromium).  python tests/picture-check-app-e2e.py [url]
# A blurred photo must be stopped BEFORE any call to the free AI service, with the reasons and a "Send this photo
# anyway" button; a good photo must go straight to the service. Network calls to hf.space are intercepted (no quota used).
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); calls = []
        async def block(route): calls.append(route.request.url); await route.fulfill(status=503, body='{"error":"test: service blocked"}')
        await ctx.route('**/*.hf.space/**', block)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        async def add_photo(blur):
            await pg.evaluate('''async blur => { (NEXORA.project.refs || []).splice(0); const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = './tests/ai-creative-benchmark/images/duck.png'; });
                const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); if (blur) x.filter = 'blur(6px)'; x.drawImage(img, 0, 0, 512, 512);
                const blob = await new Promise(ok => c.toBlob(ok, 'image/png')); await NEXORA.v7.addRefs([new File([blob], blur ? 'blurred-duck.png' : 'duck.png', { type: 'image/png' })]); }''', blur)
            await pg.wait_for_timeout(500)
        async def press_photo():
            await pg.evaluate('() => { const d = document.getElementById("aisBox"); if (d) d.open = true; }')
            await pg.evaluate('() => document.getElementById("aisPhoto").click()')
            for _ in range(60):
                await pg.wait_for_timeout(500)
                m = await pg.evaluate('() => document.getElementById("aisMsg")?.innerText || ""')
                if m and 'working' not in m.lower() and not m.startswith('1 of 3'): break
            return m
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        await add_photo(True); n0 = len(calls); m = await press_photo()
        test('blurred photo: stopped with the reason before sending', 'Check the photo before sending' in m and 'blurred' in m, m[:160])
        test('blurred photo: no call reached the free AI service', len(calls) == n0, f'{len(calls) - n0} calls')
        test('blurred photo: "Send this photo anyway" offered', await pg.evaluate('() => !!document.getElementById("aisForce")'))
        await pg.evaluate('() => document.getElementById("aisForce").click()'); await pg.wait_for_timeout(4000)
        test('"Send anyway" really sends it (service contacted)', len(calls) > n0, f'{len(calls) - n0} calls')
        await add_photo(False); n1 = len(calls); m = await press_photo()
        test('sharp photo: goes straight to the service, no photo warning', len(calls) > n1 and 'Check the photo' not in m, m[:160])
        test('no page errors', not errs, errs[:2])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'picture-check-app-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
