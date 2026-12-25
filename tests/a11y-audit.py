# NEXORA accessibility audit with axe-core (WCAG 2.1 A/AA rules) on every main screen, desktop and phone size.
# python tests/a11y-audit.py [url] [--axe path/to/axe.min.js]
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
AXE = sys.argv[sys.argv.index('--axe') + 1] if '--axe' in sys.argv else next((p for p in (os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'node_modules', 'axe-core', 'axe.min.js'), '/tmp/esb/node_modules/axe-core/axe.min.js') if os.path.exists(p)), '')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
SCREENS = ['home', 'studio:create', 'studio:model', 'studio:materials', 'studio:print', 'studio:projects', 'studio:library']
async def audit(pg, name):
    await pg.add_script_tag(content=open(AXE).read()) if not await pg.evaluate('() => !!window.axe') else None
    r = await pg.evaluate('() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] })')
    return [{'screen': name, 'id': v['id'], 'impact': v['impact'], 'help': v['help'], 'nodes': len(v['nodes']), 'example': (v['nodes'][0]['target'][0] if v['nodes'] else '')} for v in r['violations']]
async def main():
    out = []
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        for vp in ({'width': 1280, 'height': 900}, {'width': 412, 'height': 915}):
            ctx = await b.new_context(viewport=vp, bypass_csp=True); await ctx.route('https://fonts.**', lambda r: r.abort())
            pg = await ctx.new_page(); await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
            for s in SCREENS:
                if s == 'home': await pg.evaluate('() => NEXORA.v11?.hub?.open?.("home") ?? document.querySelector("[data-hub=home], .rail [data-page=home]")?.click()')
                else:
                    await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click() || NEXORA.v11?.hub?.close?.()')
                    await pg.evaluate('t => document.querySelector(`[data-tab="${t}"]`)?.click()', s.split(':')[1])
                await pg.wait_for_timeout(500)
                v = await audit(pg, f"{s} @{vp['width']}px"); out += v
            await ctx.close()
        await b.close()
    by = {}
    for v in out: k = (v['id'], v['impact']); by.setdefault(k, [0, v['help'], set(), v['example']]); by[k][0] += v['nodes']; by[k][2].add(v['screen'].split(' @')[0])
    for (i, imp), (n, h, scr, ex) in sorted(by.items(), key=lambda x: ['critical', 'serious', 'moderate', 'minor'].index(x[0][1] or 'minor')):
        print(f'{imp:9} {i:32} {n:4} nodes  {h[:60]}  e.g. {ex[:60]}  [{", ".join(sorted(scr))[:60]}]')
    summ = {imp: sum(n for (i, im), (n, *_ ) in by.items() if im == imp) for imp in ['critical', 'serious', 'moderate', 'minor']}
    print('TOTAL nodes by impact', summ)
    json.dump({'summary': summ, 'violations': out}, open(os.path.join(HERE, 'a11y-report.json'), 'w'), indent=1)
asyncio.run(main())
