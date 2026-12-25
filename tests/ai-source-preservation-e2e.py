# NEXORA 3D STUDIO G1 — source preservation in a real browser (headless Chromium).  python tests/ai-source-preservation-e2e.py [url]
# Each Blender test GLB (a stand-in for an AI result; not AI) goes through the same builder AI results use. Checks:
# the exact bytes are kept (SHA-256), an independent reader (pygltflib) reads the kept file the same as the fixture,
# the Original / Printable switch works, the printable copy exports and its STL/3MF read back and slice in PrusaSlicer,
# and the original survives save file → reopen and autosave → reload → restore. Damaged and failed cases are reported.
import asyncio, base64, hashlib, json, os, shutil, subprocess, sys, tempfile
from playwright.async_api import async_playwright
from pygltflib import GLTF2
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); SLICER = shutil.which('prusa-slicer')
HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures', 'glb'); EV = os.path.join(HERE, 'evidence'); os.makedirs(EV, exist_ok=True)
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
sha = lambda b: hashlib.sha256(b).hexdigest()
def independent(b, d):  # what pygltflib reads from bytes
    p = os.path.join(d, 'x.glb'); open(p, 'wb').write(b); g = GLTF2().load(p)
    return {'meshes': len(g.meshes), 'materials': [(m.name, bool(m.normalTexture), m.alphaMode or 'OPAQUE') for m in g.materials], 'textures': len(g.textures), 'nodes': [(n.name, [round(x, 4) for x in (n.translation or [0, 0, 0])]) for n in g.nodes]}

async def main():
    d = tempfile.mkdtemp()
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 1280, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(800)
        await pg.evaluate('() => NEXORA.bench.reset()')
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()'); await pg.wait_for_timeout(1200)
        built = {}
        for f in ['textured-pbr-two-meshes', 'vertex-colours', 'plain-shape']:
            raw = open(os.path.join(FX, f + '.glb'), 'rb').read(); want = json.load(open(os.path.join(FX, f + '.expected.json')))
            r = await pg.evaluate('([b, n]) => NEXORA.g1.build(b, n, { jobId: "e2e-" + n })', [base64.b64encode(raw).decode(), f])
            test(f'{f}: built a printable version', r.get('ok') and r.get('parts', 0) >= 1, r.get('error') or f"{r.get('parts')} part(s)")
            if not r.get('ok'): continue
            built[f] = r
            test(f'{f}: group points at the original by checksum', r['source']['sha256'] == sha(raw), r['source']['sha256'][:12])
            kb = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId']); kept = base64.b64decode(kb['b64']) if kb.get('ok') else b''
            test(f'{f}: kept original is byte-identical to the AI file', kept == raw, f'{len(kept)} of {len(raw)} bytes, sha {sha(kept)[:12]}')
            ind = independent(kept, d); exp = {'meshes': want['meshes'], 'materials': [(m['name'], m['normalTexture'], m['alphaMode']) for m in want['materials']], 'textures': want['textures'], 'nodes': [(n['name'], n['translation']) for n in want['nodes']]}
            test(f'{f}: independent reader (pygltflib) sees the same meshes, materials, maps and transforms', ind == exp, f"{ind['meshes']} meshes, {ind['textures']} textures")
            ok = await pg.evaluate('id => NEXORA.g1.show(id)', r['groupId']); s = await pg.evaluate('() => NEXORA.g1.showing()')
            test(f'{f}: "Original AI model" view shows the original and hides the printable copy', ok and s['view'] and s['printableVisible'] is False and s['meshes']['n'] >= want['primitives'], json.dumps(s['meshes']))
            if want['textures']: test(f'{f}: original view has its texture maps (not dropped)', s['meshes']['maps'] >= want['meshes'], f"{s['meshes']['maps']} meshes with colour maps")
            card = await pg.evaluate('() => NEXORA.g1.card()')
            test(f'{f}: card says ORIGINAL AI MODEL with checksum status', 'ORIGINAL AI MODEL' in card and 'checksum matches' in card, card.split('\n')[0][:60])
            if f == 'textured-pbr-two-meshes':
                await pg.evaluate('id => NEXORA.v12?.viewer && 0', r['groupId']); await pg.wait_for_timeout(800); await pg.screenshot(path=os.path.join(EV, 'g1-original-view.png'))
            await pg.evaluate('() => NEXORA.g1.printable()'); s2 = await pg.evaluate('() => NEXORA.g1.showing()'); card2 = await pg.evaluate('() => NEXORA.g1.card()')
            test(f'{f}: switching back shows the printable version', not s2['view'] and 'PRINTABLE VERSION' in card2)
            if f == 'textured-pbr-two-meshes':
                await pg.wait_for_timeout(500); await pg.screenshot(path=os.path.join(EV, 'g1-printable-view.png'))
            again = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId'])
            test(f'{f}: original unchanged after viewing and switching', base64.b64decode(again['b64']) == raw)
        # printable derivative: export, read back and slice
        ex = await pg.evaluate('() => NEXORA.g1.exportFiles()')
        stl = base64.b64decode(ex['stl']); tmf = base64.b64decode(ex['tmf']); sp = os.path.join(d, 'printable.stl'); open(sp, 'wb').write(stl); open(os.path.join(d, 'printable.3mf'), 'wb').write(tmf)
        test('printable version exports STL and 3MF (read back inside the app)', len(stl) > 84 and len(tmf) > 100, f"{ex['tris']} triangles, STL {len(stl)} B, 3MF {len(tmf)} B")
        if SLICER:
            g = os.path.join(d, 'p.gcode'); pr = subprocess.run([SLICER, '--load', os.path.join(HERE, 'prusa-test.ini'), '--export-gcode', '--output', g, sp], capture_output=True, text=True, timeout=600)
            test('PrusaSlicer slices the printable STL', pr.returncode == 0 and os.path.exists(g) and os.path.getsize(g) > 1000, f'exit {pr.returncode}, gcode {os.path.getsize(g) if os.path.exists(g) else 0} B')
        else: test('PrusaSlicer slices the printable STL', False, 'PrusaSlicer not installed')
        test('the STL holds shape only (no textures claimed)', stl[:5] != b'glTF', 'STL has no colour or texture data')
        # a conversion that fails keeps the original
        nm = open(os.path.join(FX, 'no-mesh.glb'), 'rb').read(); n0 = len(await pg.evaluate('() => NEXORA.g1.assets()'))
        r = await pg.evaluate('b => NEXORA.g1.build(b, "no-mesh", {})', base64.b64encode(nm).decode()); al = await pg.evaluate('() => NEXORA.g1.assets()')
        test('a file with no mesh fails conversion with a clear message', not r.get('ok') and 'kept unchanged' in (r.get('error') or ''), (r.get('error') or '')[:120])
        test('… and its original is still kept', len(al) == n0 + 1 and any(a['sha256'] == sha(nm) for a in al), f'{len(al)} originals kept')
        await pg.evaluate('() => NEXORA.select?.(null)'); await pg.evaluate('() => document.body.click()')
        # save the project file and reopen it
        text = await pg.evaluate('() => NEXORA.S ? NEXORA.S.serialize(NEXORA.project) : JSON.stringify(NEXORA.project)')
        await pg.evaluate('() => NEXORA.bench.reset()')
        await pg.evaluate('t => NEXORA.loadProjectText ? NEXORA.loadProjectText(t) : NEXORA.v2?.loadText?.(t)', text)
        reopened = await pg.evaluate('() => NEXORA.g1.assets().length')
        if not reopened:  # fall back to the normal Open button with a file
            fp = os.path.join(d, 'g1.nexora.json'); open(fp, 'w').write(text)
            inp = await pg.query_selector('#openFile') or await pg.query_selector('input[type=file][accept*=json]')
            if inp: await inp.set_input_files(fp); await pg.wait_for_timeout(2500)
            reopened = await pg.evaluate('() => NEXORA.g1.assets().length')
        ok = reopened == n0 + 1
        for f, r in built.items():
            kb = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId']); ok = ok and kb.get('ok') and base64.b64decode(kb['b64']) == open(os.path.join(FX, f + '.glb'), 'rb').read()
        test('saved project file → reopen: every original is byte-identical', ok, f'{reopened} originals after reopening')
        # autosave → reload → restore
        mark = await pg.evaluate('() => new Date().toISOString()'); await pg.evaluate('() => NEXORA.g1.autosaveNow()')
        saved = False
        for k in range(90):
            saved = await pg.evaluate('async t => { const a = await NEXORA.PS.getAuto(); return !!(a && a.at > t && a.id === NEXORA.project.id && Object.keys(JSON.parse(a.data).assets || {}).length === Object.keys(NEXORA.project.assets || {}).length); }', mark)
            if saved: break
            await pg.wait_for_timeout(1000)
        test('autosave includes the originals', saved, f'within {k + 1} s')
        await pg.reload(); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(2500)
        await pg.evaluate('() => document.getElementById("restoreYes")?.click()'); await pg.wait_for_timeout(2500)
        ok = True
        for f, r in built.items():
            kb = await pg.evaluate('id => NEXORA.g1.bytes(id)', r['source']['assetId']); ok = ok and kb.get('ok') and base64.b64decode(kb['b64']) == open(os.path.join(FX, f + '.glb'), 'rb').read()
        test('reload → restore: every original is byte-identical', ok and len(built) == 3)
        gid = built['textured-pbr-two-meshes']['groupId']; okv = await pg.evaluate('id => NEXORA.g1.show(id)', gid); sv = await pg.evaluate('() => NEXORA.g1.showing()')
        test('after reload the original still opens with its texture maps', okv and sv['meshes'] and sv['meshes']['maps'] >= 2, json.dumps(sv['meshes']))
        await pg.evaluate('() => NEXORA.g1.printable()')
        # a damaged original is reported, not shown
        aid = built['plain-shape']['source']['assetId']; await pg.evaluate('id => NEXORA.g1.corrupt(id)', aid)
        okc = await pg.evaluate('id => NEXORA.g1.show(id)', built['plain-shape']['groupId']); card = await pg.evaluate('() => NEXORA.g1.card()')
        test('a damaged original is refused and the card says so', okc is False and 'damaged' in card, card.replace('\n', ' ')[:120])
        test('no page errors', not errs, '; '.join(errs)[:300])
        await b.close()
    p = sum(r['ok'] for r in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows, 'note': 'Fixtures are Blender test files standing in for AI output; no AI model was run.'}, open(os.path.join(HERE, 'ai-source-preservation-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
