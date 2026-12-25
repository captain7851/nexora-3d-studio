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
            else: test(f'{n}: open box not guessed: opening named, not closed', 'open edges' in toast and 'too large or too bent' in toast, toast[:240])
        test('no page errors', not errs, errs)
        await b.close()
    print(f'{sum(rows)}/{len(rows)} passed'); sys.exit(0 if all(rows) else 1)
asyncio.run(main())
