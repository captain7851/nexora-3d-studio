# NEXORA provider stage in the real app (headless Chromium).  python tests/provider-e2e.py [url]
# The Hugging Face API is faked: a broken Space must be skipped without being contacted, the reason shown; when every
# free engine is broken nothing is sent at all; fal.ai sits in a separate "paid" group. No real AI call is made.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
async def run(b, stages):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 900}); calls = []
    async def api(route):
        sid = route.request.url.split('/api/spaces/')[1]
        await route.fulfill(status=200, content_type='application/json', body=json.dumps({'id': sid, 'disabled': False, 'runtime': {'stage': stages.get(sid, 'RUNNING')}}), headers={'access-control-allow-origin': '*'})
    async def space(route): calls.append(route.request.url); await route.fulfill(status=503, body='test: blocked')
    await ctx.route('https://huggingface.co/api/spaces/**', api); await ctx.route('**/*.hf.space/**', space); await ctx.route('https://fonts.**', lambda r: r.abort())
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(600)
    await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
    await pg.evaluate('''async () => { const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = './tests/ai-creative-benchmark/images/duck.png'; });
        const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(img, 0, 0, 512, 512);
        const blob = await new Promise(ok => c.toBlob(ok, 'image/png')); await NEXORA.v7.addRefs([new File([blob], 'duck.png', { type: 'image/png' })]); }''')
    await pg.wait_for_timeout(500)
    await pg.evaluate('() => { const d = document.getElementById("aisBox"); if (d) d.open = true; document.getElementById("aisPhoto").click(); }')
    m = ''
    for _ in range(80):
        await pg.wait_for_timeout(500); m = await pg.evaluate('() => document.getElementById("aisMsg")?.innerText || ""')
        if m and ('None of the free' in m or 'No AI 3D model worked' in m or 'did not' in m or 'Left out' in m): break
    panel = await pg.evaluate('() => document.getElementById("aisBox")?.innerText || ""')
    groups = await pg.evaluate('() => [...document.querySelectorAll("#aisSvc optgroup")].map(g => g.label + ": " + [...g.querySelectorAll("option")].map(o => o.value).join(","))')
    await ctx.close(); return calls, m, panel, groups, errs
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        calls, m, panel, groups, errs = await run(b, {'stabilityai/stable-fast-3d': 'RUNTIME_ERROR', 'VAST-AI/TripoSG': 'RUNNING'})
        test('broken Stable Fast 3D: its Space is never contacted', not any('stabilityai-stable-fast-3d' in c for c in calls), [c.split('/')[2] for c in calls][:4])
        test('working TripoSG is tried instead', any('vast-ai-triposg' in c.lower() for c in calls), [c.split('/')[2] for c in calls][:4])
        test('the reason is shown: left out, broken right now', 'Stable Fast 3D' in (m + panel) and 'broken right now' in (m + panel), m[:200])
        test('panel shows the last health check of each free engine', 'Free services last checked' in panel and '✕' in panel and '✓ working' in panel, [l for l in panel.split('\n') if 'last checked' in l][:1])
        test('fal.ai is in its own "paid, with your own key" group', any(g.startswith('Advanced: paid') and 'fal' in g for g in groups) and any(g.startswith('Free') and 'hf' in g for g in groups), groups)
        test('no page errors (partly broken)', not errs, errs[:3])
        calls, m, panel, groups, errs = await run(b, {'stabilityai/stable-fast-3d': 'RUNTIME_ERROR', 'VAST-AI/TripoSG': 'PAUSED', 'trellis-community/TRELLIS': 'CONFIG_ERROR', 'microsoft/TRELLIS.2': 'BUILD_ERROR', 'tencent/Hunyuan3D-2': 'STOPPED'})
        test('every free engine broken: nothing at all is sent', len(calls) == 0, len(calls))
        test('every free engine broken: clear message, templates still offered', 'None of the free AI 3D services is working right now' in m and 'templates' in m, m[:220])
        test('no page errors (all broken)', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'provider-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
