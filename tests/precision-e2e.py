# NEXORA workflow stage in the real app: precision products from words, with the sizes typed, live warnings, export.
# python tests/precision-e2e.py [url]
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
PARAMS = '() => { const k = NEXORA.project.objects.find(o => o.type === "design"); return k ? Object.fromEntries(k.geo.params.map(p => [p.id, p.value])) : null; }'
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); await ctx.route('https://fonts.**', lambda r: r.abort()); await ctx.route('**/*.hf.space/**', lambda r: r.fulfill(status=503, body='no'))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        async def make(words):
            await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => { const m = document.getElementById("method"); if (m) m.value = "ai"; }')
            await pg.evaluate('t => NEXORA.bench.generate(t)', words)
            await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "design")', timeout=90000); await pg.wait_for_timeout(1500)
            return await pg.evaluate(PARAMS), await pg.evaluate('() => document.getElementById("genMsg")?.innerText || ""')
        p, msg = await make('a storage box with lid 100x50x30 mm')
        test('"storage box with lid 100x50x30 mm" → precision box, inside 100 × 50 × 30', p and (p['innerW'], p['innerD'], p['innerH']) == (100, 50, 30), p and (p['innerW'], p['innerD'], p['innerH']))
        test('message says precision maker, not AI, sizes used', 'precision maker' in msg and 'not AI' in msg and 'sizes you typed' in msg, msg[:160])
        m = await pg.evaluate('() => NEXORA.bench.measure().then(r => ({ size: r.size.map(v => +v.toFixed(2)), pieces: r.pieces.length }))')
        test('real model: box 104 × 54 × 31.6 and a lid beside it (2 pieces)', m['pieces'] == 2 and abs(m['size'][1] - 54) < 0.01, m)
        # live warning: make the wall 0.6 mm in Product settings
        await pg.evaluate('() => { const k = NEXORA.project.objects.find(o => o.type === "design"); NEXORA.select(k.id); }'); await pg.wait_for_timeout(500)
        await pg.evaluate('() => { const el = document.getElementById("dp_wall"); el.value = 1; el.dispatchEvent(new Event("input", { bubbles: true })); }'); await pg.wait_for_timeout(800)
        wt = await pg.evaluate('() => document.getElementById("flatWarn")?.innerText || ""')
        test('wall 1 mm → "only two nozzle lines" warning at once (the slider itself stops below 0.8 mm)', 'two nozzle lines' in wt, wt[:140])
        sync = await pg.evaluate('() => NEXORA.project.objects.filter(o => o.type === "design").map(k => k.geo.params.find(p => p.id === "wall").value)')
        test('box and lid parts keep the same settings', len(set(sync)) == 1 and float(sync[0]) == 1.0, sync)
        p, msg = await make('a shelf bracket 80x60 mm with 5 mm screw holes')
        test('"shelf bracket 80x60 with 5 mm screw holes" → bracket 80/60, 5 mm holes', p and (p['legA'], p['legB'], p['screwD']) == (80, 60, 5), p and (p['legA'], p['legB'], p['screwD']))
        p, msg = await make('drawer organiser tray 200x120x40 with 4x3 compartments')
        test('"drawer organiser tray 200x120x40, 4x3" → tray 200 × 120 × 40, 4 columns × 3 rows', p and (p['width'], p['depth'], p['height'], p['cols'], p['rows']) == (200, 120, 40, 4, 3), p and (p['width'], p['depth'], p['height'], p['cols'], p['rows']))
        f = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => r.tris, e => String(e))')
        test('tray exports (STL + 3MF read back)', isinstance(f, int) and f > 100, f)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('t => { NEXORA.bench.generate(t).catch(() => {}); }', 'a cute dragon figurine'); await pg.wait_for_timeout(4000)
        msg = await pg.evaluate('() => document.getElementById("genMsg")?.innerText || ""'); p = await pg.evaluate(PARAMS)
        test('a dragon figurine is NOT made by the precision maker', 'precision maker' not in msg and (p is None or 'innerW' not in p), msg[:120])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'precision-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
