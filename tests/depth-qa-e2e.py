# NEXORA in the real app: depth from a side photo, and the production check (PASS / FIX / FAIL / HOLD).
# python tests/depth-qa-e2e.py [url]
import asyncio, os, shutil, sys, json, re, base64
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures', 'glb')
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
def nums(t): return [float(x) for x in re.findall(r'[\d.]+', t.split('(')[0])][:3]
# a side photo drawn in the page: plain background, a dark box `w` px deep and `h` px tall
SIDE = '''([w, h]) => new Promise(ok => { const c = document.createElement("canvas"); c.width = 360; c.height = 300; const g = c.getContext("2d");
  g.fillStyle = "#e8e6e2"; g.fillRect(0, 0, 360, 300); g.fillStyle = "#7a3a28"; g.fillRect(180 - w / 2, 40, w, h); c.toBlob(ok, "image/png"); })'''
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(800)
        raw = open(os.path.join(FX, 'plain-shape.glb'), 'rb').read()
        r = await pg.evaluate('b => NEXORA.g1.build(b, "AI tag", {})', base64.b64encode(raw).decode()); gid = r.get('groupId')
        test('AI file built a printable copy', r.get('ok'), r)
        size = lambda: pg.evaluate('id => { NEXORA.select(id); return document.getElementById("realSize")?.textContent || ""; }', gid)
        label = lambda: pg.evaluate('id => { NEXORA.select(id); return NEXORA.qa.depthLabel(); }', gid)
        s0 = nums(await size()); l0 = await label()
        test('new AI model: depth labelled as the AI guess', 'AI guess' in l0, l0)
        test('side-photo button is in the Real size panel', await pg.evaluate('() => !!document.getElementById("sidePhoto")'))
        q0 = await pg.evaluate('() => NEXORA.qa.check()')
        test('production check before any check: HOLD, nothing PASSed by default', q0['digital'] == 'HOLD' and q0['listing'] == 'HOLD' and next(i for i in q0['items'] if i['id'] == 'size')['status'] == 'HOLD', q0['summary'])
        # side photo: depth : height = 150 : 50, so depth should become 3 x height (AI file is 500 deep, 100 tall)
        await pg.evaluate('() => { window.__side = null; }')
        await pg.evaluate('async a => { window.__side = await (' + SIDE + ')(a); }', [150, 50])
        res = await pg.evaluate('id => NEXORA.qa.depthFromSide(id, window.__side)', gid)
        s1 = nums(await size()); want = s0[1] * 150 / 50
        test('side photo sets the depth of the printable copy (3 x height)', res['ok'] and abs(s1[2] - want) / want < 0.04, f"{s0} -> {s1}, want depth {want:.2f}; {res['msg'][:100]}")
        test('width and height unchanged', abs(s1[0] - s0[0]) < 0.05 and abs(s1[1] - s0[1]) < 0.05, s1)
        l1 = await label(); test('depth now labelled "measured from your side photo"', 'side photo' in l1, l1)
        test('message says the original AI file is not changed and states its assumption', 'original AI file is not changed' in res['msg'] and 'level and straight' in res['msg'])
        src = await pg.evaluate('() => NEXORA.g1.assets().length'); test('original AI file still stored', src >= 1, src)
        await pg.evaluate('() => NEXORA.bench.undo()'); s2 = nums(await size()); l2 = await label()
        test('Undo restores the old depth and the "AI guess" label', all(abs(a - e) < 0.05 for a, e in zip(s2, s0)) and 'AI guess' in l2, f'{s2} {l2}')
        await pg.evaluate('() => NEXORA.bench.redo()')
        # a bad side photo is refused, nothing changes
        await pg.evaluate('async a => { window.__side = await (' + SIDE + ')(a); }', [360, 300])
        bad = await pg.evaluate('id => NEXORA.qa.depthFromSide(id, window.__side)', gid); s3 = nums(await size())
        test('side photo that fills the whole frame: refused, size unchanged', not bad['ok'] and abs(s3[2] - s1[2]) < 0.05, bad['msg'][:90])
        # run the real checks, then the production check
        await pg.evaluate('id => NEXORA.g1.quality(id)', gid)
        await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1500)
        q1 = await pg.evaluate('() => NEXORA.qa.check()'); st = {i['id']: i['status'] for i in q1['items']}
        test('after the checks ran, solid / printer / walls are measured (not HOLD)', all(st.get(k) in ('PASS', 'FIX', 'FAIL') for k in ('solid', 'bed', 'walls')), st)
        test('depth from side photo counts as PASS for size', st.get('size') == 'PASS', st)
        test('not print-tested: print HOLD, never "ready" without a real print', q1['print']['status'] == 'HOLD' and q1['listing'] != 'PASS', q1['summary'])
        await pg.evaluate('() => NEXORA.qa.record("worked")'); q2 = await pg.evaluate('() => NEXORA.qa.check()')
        test('recorded good print: print test PASS', q2['print']['status'] == 'PASS', q2['print'])
        await pg.evaluate('() => { document.querySelector("[data-tab=print]")?.click(); NEXORA.qa.render(); }'); card = await pg.evaluate('() => NEXORA.qa.card()')
        test('Print tab shows the production card with statuses and the report button', 'Production check' in card and 'Download QA report' in card and re.search(r'PASS|FIX|HOLD|FAIL', card), card[:120])
        rep = await pg.evaluate('() => NEXORA.qa.report()')
        test('QA report text has every check and the limits', 'NEXORA production check' in rep and '[PASS]' in rep and 'Limits:' in rep and 'side photo' in rep, rep[:160])
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'depth-qa-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
