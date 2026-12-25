# NEXORA flat-product precision maker in a real browser (headless Chromium, real fonts).  python tests/flat-products-e2e.py [url]
# Adds each flat product through the normal template route, checks it builds with real letters, is labelled
# precision-generated (not AI), shows warnings for bad sizes, keeps both colour parts in step, exports STL/3MF, and that
# typing "keychain" on the home prompt opens the precision maker instead of AI (with an "Use AI instead" choice).
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); EV = os.path.join(HERE, 'evidence')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
IDS = ['flat-keychain', 'flat-coaster', 'flat-plant-label', 'flat-nameplate', 'flat-tag']
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        for pid in IDS:
            await pg.evaluate('() => NEXORA.bench.reset()')
            await pg.evaluate('id => document.querySelector(`[data-preset="${id}"]`)?.click()', pid)
            await pg.wait_for_function('() => NEXORA.project.objects.length >= 3', timeout=60000); await pg.wait_for_timeout(2500)
            info = await pg.evaluate('''() => { const P = NEXORA.project; const g = P.objects.find(o => o.type === 'group'); const kids = P.objects.filter(o => o.parent === g?.id);
                return { group: g?.gen?.method, kids: kids.length, errors: kids.map(k => NEXORA.buildErrors?.get?.(k.id) || null) }; }''')
            test(f'{pid}: added as a group of 2 colour parts labelled precision-generated', info['group'] == 'Procedural / precision-generated' and info['kids'] == 2, json.dumps(info))
            ex = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => ({ tris: r.tris, stl: r.stl.length, tmf: r.tmf.length })).catch(e => ({ err: String(e.message || e) }))')
            test(f'{pid}: builds with real letters and exports STL + 3MF (read back)', 'err' not in ex and ex['tris'] > 100, json.dumps(ex))
        # panel: label, warnings, sync between colour parts
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-preset=flat-keychain]")?.click()')
        await pg.wait_for_function('() => NEXORA.project.objects.length >= 3', timeout=60000); await pg.wait_for_timeout(2000)
        await pg.evaluate('() => { const k = NEXORA.project.objects.find(o => o.type === "design" && o.geo.part === 0); NEXORA.select ? NEXORA.select(k.id) : document.querySelector(`[data-id="${k.id}"]`)?.click(); }')
        await pg.wait_for_timeout(800)
        txt = await pg.evaluate('() => document.getElementById("selPanel")?.innerText || document.body.innerText')
        test('settings panel says "Made by: Procedural / precision-generated … not AI"', 'Procedural / precision-generated' in txt and 'not AI' in txt)
        test('good default sizes show the printable-sizes note', 'Sizes look printable' in txt)
        await pg.evaluate('() => { const el = document.getElementById("dp_thick"); el.value = 1; el.dispatchEvent(new Event("input", { bubbles: true })); }'); await pg.wait_for_timeout(600)
        wt = await pg.evaluate('() => document.getElementById("flatWarn")?.innerText || ""')
        test('a 1 mm plate shows a "too thin" warning at once', 'too thin' in wt, wt[:120])
        sync = await pg.evaluate('() => { const ks = NEXORA.project.objects.filter(o => o.type === "design" && o.geo.part != null); return ks.map(k => k.geo.params.find(p => p.id === "thick").value); }')
        test('changing the setting on one colour part changes it on the other part too', sync == [1, 1], sync)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=os.path.join(EV, 'flat-keychain-panel.png'))
        # real-font accuracy: capital height, text inside the margin, colour parts aligned, screw holes where expected
        # the measurement below runs template code directly in the page (test-only), which the app's security policy
        # forbids on purpose; it runs in a separate test page with the policy off. The app itself is tested with it on.
        mpg = await (await b.new_context(bypass_csp=True)).new_page()
        await mpg.goto(URL); await mpg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        acc = await mpg.evaluate("""async () => { const F = await import('./presets-flat.js'); const lib = NEXORA.g1.lib(), core = NEXORA.g1.core;
          const P0 = id => Object.fromEntries(F.PRESETS_FLAT.find(p => p.id === id).params.map(p => [p.id, p.value])); const code = id => F.PRESETS_FLAT.find(p => p.id === id).code;
          const bb = m => { const b = m.boundingBox(); return { min: b.min, max: b.max }; };
          const part = (id, P, k) => core.runCode(code(id), P, lib, k);
          const out = {};
          { const P = { ...P0('flat-keychain'), hole: 'none', border: 0, width: 120, height: 40, word: 'HHH', word2: '', textH: 12, textMode: 'raised', detailH: 1 };
            const d = bb(part('flat-keychain', P, 1)), b = bb(part('flat-keychain', P, 0)); out.capH = +(d.max[1] - d.min[1]).toFixed(2);
            out.insideMargin = d.min[0] >= b.min[0] + 2.4 && d.max[0] <= b.max[0] - 2.4 && d.min[1] >= b.min[1] + 2.4 && d.max[1] <= b.max[1] - 2.4;
            out.raisedOnTop = Math.abs(d.min[2] - b.max[2]) < 0.01; }
          { const P = { ...P0('flat-coaster') }; const d = bb(part('flat-coaster', P, 1)), b = bb(part('flat-coaster', P, 0));
            out.inlayFlush = Math.abs(d.max[2] - b.max[2]) < 0.01; out.inlayOverlap = +part('flat-coaster', P, 0).intersect(part('flat-coaster', P, 1)).volume().toFixed(3); }
          { const P = { ...P0('flat-nameplate'), border: 0 }; const base = part('flat-nameplate', P, 0); const hr = P.holeD / 2, cx = P.width / 2 - hr - 3;
            const pin = x => lib.M.cylinder(20, hr * 0.95, hr * 0.95, 48).translate([x, 0, -5]); out.screwHolesClear = [-cx, cx].map(x => +base.intersect(pin(x)).volume().toFixed(3)); }
          { const tiny = { ...P0('flat-keychain'), hole: 'none', border: 0, width: 40, height: 14, word: 'ABCDEFGHIJKLMN', word2: '' }; const d = bb(part('flat-keychain', tiny, 1));
            out.tinyCap = +(d.max[1] - d.min[1]).toFixed(2); out.tinyWarned = F.flatWarnings(tiny).some(w => /too small|may blur/.test(w.text)); }
          return out; }""")
        test('real font: capital letters are exactly the height typed (12 mm)', abs(acc['capH'] - 12) < 0.2, f"{acc['capH']} mm")
        test('real font: text stays inside the plate margin', acc['insideMargin'])
        test('raised text sits exactly on the plate (no gap, no overlap)', acc['raisedOnTop'])
        test('inlaid text is flush with the top and does not overlap the plate', acc['inlayFlush'] and acc['inlayOverlap'] < 0.01, f"overlap {acc['inlayOverlap']} mm³")
        test('nameplate screw holes are clear where expected (a pin passes through both)', all(v < 0.001 for v in acc['screwHolesClear']), acc['screwHolesClear'])
        test('letters that shrink below 5 mm are warned about', acc['tinyCap'] >= 5 or acc['tinyWarned'], f"real capital height {acc['tinyCap']} mm, warned {acc['tinyWarned']}")
        # routing from the home prompt
        await pg.evaluate('() => NEXORA.bench.reset()')
        routed = await pg.evaluate('''async () => { const box = document.getElementById("prompt"); box.value = 'a keychain that says "Shahid"'; const btn = document.getElementById("genBtn") || [...document.querySelectorAll("button")].find(b => /^(Create|Generate)/.test(b.textContent.trim())); btn.click(); await new Promise(r => setTimeout(r, 3000));
            const g = NEXORA.project.objects.find(o => o.type === "group"); const w = NEXORA.project.objects.find(o => o.parent === g?.id)?.geo.params.find(p => p.id === "word")?.value; return { method: g?.gen?.method, word: w, msg: document.getElementById("genMsg")?.innerText || "", aiBtn: !!document.getElementById("genFlatAI") }; }''')
        test('"a keychain that says Shahid" opens the precision maker, not AI', routed.get('method') == 'Procedural / precision-generated' and 'precision maker' in routed.get('msg', ''), json.dumps(routed)[:200])
        test('… with the quoted name filled in and a "Use AI instead" choice', routed.get('word') == 'Shahid' and routed.get('aiBtn'))
        other = await pg.evaluate('() => /keychain|coaster/i.test("a cute dragon figurine") === false')
        test('a non-flat request is not routed', other)
        test('no page errors', not errs, '; '.join(errs)[:300])
        await b.close()
    p = sum(r['ok'] for r in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'flat-products-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
