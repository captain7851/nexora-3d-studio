# NEXORA 3D STUDIO v17k.5 — the Repair button in a real browser (headless Chromium).  python tests/repair-browser-e2e.py [url]
# Imports broken STL files through the normal Import button, selects each, presses "Repair for printing", and checks
# what happens: a safe defect is fixed; an ambiguous one is named and the mesh is left alone; nothing crashes.
import asyncio, os, shutil, struct, sys, tempfile
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CHROME = shutil.which('google-chrome') or shutil.which('chromium')
rows = []
def test(n, ok, d=''): rows.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
C = [(0, 0, 0), (20, 0, 0), (20, 20, 0), (0, 20, 0), (0, 0, 20), (20, 0, 20), (20, 20, 20), (0, 20, 20)]
F = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]
def stl(faces, verts=C):
    b = bytearray(b'test'.ljust(80, b' ')) + struct.pack('<I', len(faces))
    for f in faces:
        b += struct.pack('<3f', 0, 0, 0)
        for i in f: b += struct.pack('<3f', *verts[i])
        b += b'\0\0'
    return bytes(b)
CASES = {
    'mixed-winding.stl': (stl([(f[0], f[2], f[1]) if i % 4 == 0 else f for i, f in enumerate(F)]), 'fixed'),
    'open-box.stl': (stl(F[2:]), 'named'),
    # stage R: two closed 20 mm cubes pushed 10 mm into each other (like an AI or kit-bashed file)
    'overlapping-cubes.stl': (stl(F + [(a + 8, b + 8, c + 8) for a, b, c in F], C + [(x + 10, y, z) for x, y, z in C]), 'joined'),
}
async def main():
    d = tempfile.mkdtemp(); paths = {}
    for n, (data, _) in CASES.items():
        p = os.path.join(d, n); open(p, 'wb').write(data); paths[n] = p
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        for n, (_, want) in CASES.items():
            await pg.evaluate('() => NEXORA.bench.reset()')
            await pg.set_input_files('#importFile', paths[n])
            await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(600)
            await pg.evaluate('() => { const o = NEXORA.project.objects.find(o => o.type === "mesh"); NEXORA.select && NEXORA.select(o.id); }')
            await pg.wait_for_timeout(300)
            btn = await pg.query_selector('#repairBtn')
            if not btn:  # select through the outliner if no select hook
                await pg.evaluate('() => { const o = NEXORA.project.objects.find(o => o.type === "mesh"); document.querySelector(`[data-id="${o.id}"]`)?.click(); }'); await pg.wait_for_timeout(400); btn = await pg.query_selector('#repairBtn')
            test(f'{n}: Repair button is there for the imported mesh', btn is not None)
            if not btn: continue
            await pg.evaluate('() => { window.__msgs = []; const el = document.getElementById("stSave"); new MutationObserver(() => __msgs.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); }')
            n0 = await pg.evaluate('() => NEXORA.project.objects.find(o => o.type === "mesh").geo.idx.length')
            await pg.evaluate('() => document.getElementById("repairBtn").click()'); await pg.wait_for_timeout(800)
            toast = ' | '.join(await pg.evaluate('() => __msgs'))
            n1 = await pg.evaluate('() => NEXORA.project.objects.find(o => o.type === "mesh").geo.idx.length')
            if want == 'named': test(f'{n}: mesh left as it was', n0 == n1)
            if want == 'fixed': test(f'{n}: winding fixed and said so', 'Turned' in toast and 'face outwards' in toast, toast[:200])
            elif want == 'joined':
                test(f'{n}: the two solids are joined into one and it says so', 'Joined 2 closed parts' in toast, toast[:240])
                mm = await pg.evaluate('() => NEXORA.bench.measure().then(r => r.pieces)')
                v = sum(p['volume'] for p in mm)
                test(f'{n}: the result is one piece of 12000 mm³ (the overlap counted once)', len(mm) == 1 and abs(v - 12000) < 5, f'{len(mm)} piece(s), {round(v, 1)} mm³')
            else: test(f'{n}: open box not guessed: opening named, not closed', 'open edges' in toast and 'too large or too bent' in toast, toast[:240])
        # persistent repair result (v17k.5 stage 2): import mixed winding, repair, then autosave / undo / redo / other actions
        await pg.evaluate('() => NEXORA.bench.reset()')
        await pg.set_input_files('#importFile', paths['mixed-winding.stl'])
        await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(600)
        await pg.evaluate('() => { const o = NEXORA.project.objects.find(o => o.type === "mesh"); NEXORA.select && NEXORA.select(o.id); }'); await pg.wait_for_timeout(300)
        await pg.evaluate('() => document.getElementById("repairBtn").click()'); await pg.wait_for_timeout(600)
        card = lambda: pg.evaluate('() => document.getElementById("repairCard")?.innerText || ""')
        c0 = await card()
        test('repair result box appears with Fixed / Tried and undone / Still to check / Not checked here / original kept',
             all(x in c0 for x in ('Repair result', 'Fixed', 'Turned 21 triangles to face outwards', 'Tried and undone', 'Still to check', 'Not checked here', 'Self-intersections', 'Physical print: not done', 'Original mesh kept unchanged: no')), c0.replace('\n', ' | ')[:300])
        os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'evidence'), exist_ok=True)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(1200)
        vis = await pg.evaluate('() => { const r = document.getElementById("repairCard").getBoundingClientRect(); const e = document.elementFromPoint(r.left + 20, r.top + 10); return !!e && !!e.closest("#repairCard"); }')
        test('in the Studio the box is visible on top (not hidden behind panels)', vis)
        await pg.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'evidence', 'repair-result-box.png'))
        # autosave writes to the status bar; the box must stay exactly the same
        for _ in range(30):
            if 'Autosaved' in (await pg.evaluate('() => document.getElementById("stSave").textContent')): break
            await pg.wait_for_timeout(500)
        test('after autosave: box still there, unchanged', (await card()) == c0, (await pg.evaluate('() => document.getElementById("stSave").textContent')))
        await pg.evaluate('async () => { await NEXORA.bench.undo(); }'); await pg.wait_for_timeout(600); c1 = await card()
        test('after undo: box still there and says the model changed since the repair', 'Repair result' in c1 and 'changed since this repair' in c1, c1[:160])
        await pg.evaluate('async () => { await NEXORA.bench.redo(); }'); await pg.wait_for_timeout(600); c2 = await card()
        test('after redo: box still there and matches the model again', 'Repair result' in c2 and 'changed since this repair' not in c2)
        await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker'); await pg.wait_for_timeout(3000); c3 = await card()
        test('after another action (adding a product): box still there', 'Repair result' in c3 and 'Turned 21 triangles' in c3)
        await pg.evaluate('() => document.getElementById("repairCardClose").click()'); await pg.wait_for_timeout(300)
        test('close button removes it', (await card()) == '')
        await pg.evaluate('() => NEXORA.bench.reset()'); await pg.set_input_files('#importFile', paths['open-box.stl'])
        await pg.wait_for_function('() => NEXORA.project.objects.some(o => o.type === "mesh")', timeout=30000); await pg.wait_for_timeout(600)
        await pg.evaluate('() => { const o = NEXORA.project.objects.find(o => o.type === "mesh"); NEXORA.select(o.id); }'); await pg.wait_for_timeout(300)
        await pg.evaluate('() => document.getElementById("repairBtn").click()'); await pg.wait_for_timeout(600); c4 = await card()
        test('a new repair replaces the box: open box shown as partly repaired with the opening named, original kept', 'Partly repaired' in c4 and 'too large or too bent' in c4 and 'Original mesh kept unchanged: yes' in c4 and 'Turned 21' not in c4, c4.replace('\n', ' | ')[:200])
        # stage R: the card offers the next step for what safe repair cannot fix, and it really gives one closed solid
        has = await pg.evaluate('() => !!document.querySelector("#repairCard [data-rebuild]")')
        test('open box: the card offers "Rebuild as one closed solid" as the next step', has and 'surface moves slightly' in c4, c4[-200:].replace('\n', ' | '))
        if has:
            await pg.evaluate('() => document.querySelector("#repairCard [data-rebuild]").click()')
            for _ in range(60):
                m = await pg.evaluate('() => document.getElementById("prepMsg")?.innerText || ""')
                if m: break
                await pg.wait_for_timeout(500)
            test('rebuild: says how far the surface moved', 'surface moved' in m, m[:220])
            meas = await pg.evaluate('() => NEXORA.bench.measure().then(r => r.check)')
            test('rebuild: the result is one closed, consistent solid', meas.get('openEdges') == 0 and meas.get('nonManifoldEdges') == 0 and meas.get('flipped', 0) == 0, meas)
            await pg.evaluate('async () => { await NEXORA.bench.undo(); }'); await pg.wait_for_timeout(800)
            meas2 = await pg.evaluate('() => NEXORA.bench.measure().then(r => r.check, e => ({ err: String(e.message || e) }))')
            test('rebuild: Undo brings the open version back (not a closed solid again)', 'Not manifold' in meas2.get('err', '') or meas2.get('openEdges', 0) > 0, meas2)
        test('no page errors', not errs, errs)
        await b.close()
    print(f'{sum(rows)}/{len(rows)} passed'); sys.exit(0 if all(rows) else 1)
asyncio.run(main())
