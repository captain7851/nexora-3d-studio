# NEXORA 3D STUDIO v17k.1: 5-product benchmark (Stage 2).
# Each product is made by typing its prompt into the real app (headless Chrome), on the default route, exactly as a
# user would. Then: mesh and size checks, colour parts, exports read back by PrusaSlicer, slicing with automatic
# supports at 45 degrees, multi-colour slicing, mechanical checks, and review pictures.
# Run from the project folder:  python tests/product-benchmark.py      (needs Chrome, Playwright, Node, PrusaSlicer, bpy)
# Writes tests/product-benchmark-out/<id>/ and tests/product-benchmark-report.json / .html.
# Automated parts are scored here (58 of 100). Shape (25), visual detail (12) and appearance (5) need a person:
# they stay "pending" until tests/product-visual-review.json is filled in. A physical print is never assumed.
import asyncio, base64, json, os, re, shutil, subprocess, sys, time, glob, html
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = os.path.join(ROOT, 'tests'); OUT = os.path.join(T, 'product-benchmark-out')
SPECS = [json.load(open(f)) for f in sorted(glob.glob(os.path.join(T, 'product-benchmarks', '*.json')))]
ORDER = ['ladybug', 'moon-lantern', 'flexi-axolotl', 'plant-label', 'lucky-pig']; SPECS.sort(key=lambda s: ORDER.index(s['id']) if s['id'] in ORDER else 99)
SLICER = shutil.which('prusa-slicer'); CHROME = shutil.which('google-chrome') or shutil.which('chromium')
PORT = 8766

def tol(t): return max(0.3, 0.01 * t)

async def make_all():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    res = {}
    try:
        time.sleep(1)
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            pg = await b.new_page(viewport={'width': 1280, 'height': 800})
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
            await pg.goto(f'http://127.0.0.1:{PORT}/index.html')
            await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm && window.NEXORA.bench', timeout=180000)
            await pg.wait_for_timeout(1500)
            for s in SPECS:
                await pg.evaluate('() => NEXORA.bench.reset()')
                method = await pg.evaluate('() => document.getElementById("method").value')
                t0 = time.time()
                await pg.evaluate('t => NEXORA.bench.generate(t)', s['prompt'])
                try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
                except Exception: pass
                await pg.wait_for_timeout(2500)
                msg = await pg.evaluate('() => NEXORA.bench.msg()')
                n = await pg.evaluate('() => NEXORA.project.objects.length')
                r = {'method': method, 'message': msg, 'objects': n, 'seconds': round(time.time() - t0, 1)}
                if n:
                    m = await pg.evaluate('() => NEXORA.bench.measure()'); r.update(m)
                res[s['id']] = r; print(s['id'], 'made' if n else 'NOT MADE', '-', msg[:140], flush=True)
            res['_pageErrors'] = errs
            await b.close()
    finally:
        srv.terminate()
    return res

def prusa(args):
    p = subprocess.run([SLICER] + args, capture_output=True, text=True, timeout=900)
    return p.returncode, p.stdout + p.stderr

def files_and_slicer(s, r):
    d = os.path.join(OUT, s['id']); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    F = r.pop('files'); w = lambda name, b: open(os.path.join(d, name), 'wb').write(base64.b64decode(b))
    w('model.stl', F['stl']); w('model.3mf', F['tmf'])
    if F.get('paint'): w('painted.3mf', F['paint'])
    for i, c in enumerate(F['colours']): w(f'colour-{i + 1}.stl', c['stl'])
    json.dump([{'color': c['color']} for c in F['colours']], open(os.path.join(d, 'colours.json'), 'w'))
    sl = {'available': bool(SLICER)}
    if not SLICER: return sl
    for f in ['model.stl', 'model.3mf'] + (['painted.3mf'] if F.get('paint') else []):
        code, log = prusa(['--info', os.path.join(d, f)])
        size = re.search(r'size_x = ([\d.]+)\s+size_y = ([\d.]+)\s+size_z = ([\d.]+)', log); parts = re.search(r'number_of_parts =\s+(\d+)', log)
        sl[f] = {'manifold': 'manifold = yes' in log, 'size': [float(v) for v in size.groups()] if size else None, 'parts': int(parts.group(1)) if parts else None}
    # supports: PrusaSlicer's own automatic decision (it knows bridges), which decides what a printer really gets;
    # the strict 45° count is reported next to it as information (it also flags bridges and tiny round undersides)
    g = os.path.join(d, 'model-supports.gcode')
    code, log = prusa(['--load', os.path.join(T, 'prusa-supports-auto.ini'), '--export-gcode', '--output', g, os.path.join(d, 'model.stl')])
    txt = open(g).read() if os.path.exists(g) else ''
    sup = len(re.findall(r';TYPE:Support material', txt)) + len(re.findall(r';TYPE:Support material interface', txt))
    g45 = os.path.join(d, 'model-supports-strict45.gcode')
    prusa(['--load', os.path.join(T, 'prusa-supports.ini'), '--export-gcode', '--output', g45, os.path.join(d, 'model.stl')])
    strict = len(re.findall(r';TYPE:Support material', open(g45).read())) if os.path.exists(g45) else None
    fil = re.search(r'; filament used \[g\] = ([\d.]+)', txt); tm = re.search(r'; estimated printing time \(normal mode\) = (.+)', txt)
    sl['slice'] = {'ok': code == 0 and len(txt) > 1000, 'warnings': [l for l in log.splitlines() if re.search(r'warning|error', l, re.I)][:5], 'supportLayers': sup, 'strict45Supports': strict,
                   'grams': float(fil.group(1)) if fil else None, 'time': tm.group(1).strip() if tm else None}
    if F.get('paint') and len(F['colours']) > 1:
        g2 = os.path.join(d, 'painted.gcode')
        code, log = prusa(['--load', os.path.join(T, 'prusa-multicolour.ini'), '--export-gcode', '--output', g2, os.path.join(d, 'painted.3mf')])
        tools = sorted(set(re.findall(r'^T\d+', open(g2).read(), re.M))) if os.path.exists(g2) else []
        sl['multicolour'] = {'ok': code == 0 and bool(tools), 'tools': tools, 'note': 'wipe tower off'}
    return sl

def score(s, r, sl, mech):
    crit = []; pts = {}
    e = s['expect']; ck = r.get('check', {})
    # dimensions (10)
    dims = []; ok_d = True
    for i, ax in enumerate('xyz'):
        t = s['target'].get(ax)
        if t is None: continue
        got = r['size'][i]; good = abs(got - t) <= tol(t); ok_d &= good; dims.append(f'{ax} {got:.2f} (target {t} ±{tol(t):.2f}) {"ok" if good else "OUT"}')
    pts['dimensions'] = 10 if ok_d else 0; crit.append(('Dimensions in tolerance', ok_d, '; '.join(dims)))
    # geometry (15)
    clean = ck.get('ok') and ck.get('degenerate', 1) == 0 and ck.get('nonFinite', 1) == 0
    pieces_ok = e.get('pieces') is None or len(r.get('pieces', [])) == e['pieces']
    gaps = r.get('gaps', []); th = s['common']['thresholds']['clearance']
    gaps_ok = ('jointGaps' not in e) or (len(gaps) == e['jointGaps'] and all(th[0] <= g <= th[1] for g in gaps))
    pts['geometry'] = (8 if clean else 0) + (4 if pieces_ok else 0) + (3 if gaps_ok else 0)
    crit.append(('Clean closed mesh (no open, flipped, flat, duplicate or broken triangles)', bool(clean), json.dumps({k: ck.get(k) for k in ('openEdges', 'nonManifoldEdges', 'flipped', 'degenerate', 'duplicateFaces', 'nonFinite')})))
    crit.append(('Expected pieces (no fused joints, no floating shells)', pieces_ok, f"{len(r.get('pieces', []))} piece(s), expected {e.get('pieces')}"))
    if 'jointGaps' in e: crit.append(('Joint clearances 0.4 to 0.6 mm', gaps_ok, f'gaps {gaps}'))
    # printable detail (8 of the 20 detail marks)
    w12, w08 = r.get('wall12') or {}, r.get('wall08') or {}
    det = w12.get('thin', 1) == 0 and w08.get('thin', 1) == 0 and w12.get('thinFloors', 1) == 0
    pts['detailPrintable'] = 8 if det else (4 if w08.get('thin', 1) == 0 else 0)
    crit.append(('Walls at least 1.2 mm, details at least 0.8 mm (layer-by-layer check)', det, f"1.2 mm: {w12.get('thin')} thin layer(s), {w12.get('thinFloors')} thin floor(s); 0.8 mm: {w08.get('thin')} thin layer(s)"))
    # colours (10)
    nc = len(r.get('colours', [])); pc = r.get('painted') or {}
    col_ok = (e.get('colours') is None or nc == e['colours']) and all(c['check'].get('ok') for c in r.get('colours', []))
    paint_ok = nc <= 1 or (pc.get('check', {}).get('ok') and pc.get('used') == nc)
    mc = sl.get('multicolour'); mc_ok = nc <= 1 or (mc and len(mc['tools']) == nc)
    pts['colours'] = (4 if col_ok else 0) + (3 if paint_ok else 0) + (3 if mc_ok else 0)
    crit.append(('Colour parts clean and as expected', col_ok, f'{nc} colour part(s), expected {e.get("colours")}'))
    if nc > 1: crit.append(('Painted 3MF uses every colour and slices with every filament', bool(paint_ok and mc_ok), f"painted colours used {pc.get('used')}, slicer filaments {mc and mc['tools']}"))
    # exports (10)
    ex = sl.get('model.stl', {}), sl.get('model.3mf', {})
    ex_ok = all(x.get('manifold') and x.get('size') and all(abs(a - b) <= 0.05 for a, b in zip(x['size'], r['size'])) for x in ex)
    pts['exports'] = 10 if ex_ok else 0; crit.append(('STL and 3MF read back by PrusaSlicer: manifold, same size', ex_ok, f"STL {ex[0].get('size')} manifold={ex[0].get('manifold')}; 3MF {ex[1].get('size')} manifold={ex[1].get('manifold')}"))
    # slicer (5)
    sc = sl.get('slice', {}); sup_ok = e.get('supportsAllowed') or sc.get('supportLayers', 1) == 0
    pts['slicer'] = (3 if sc.get('ok') and not sc.get('warnings') else 0) + (2 if sup_ok else 0)
    crit.append(('Slices in PrusaSlicer without warnings', bool(sc.get('ok') and not sc.get('warnings')), f"{sc.get('time')}, {sc.get('grams')} g PLA, warnings {sc.get('warnings')}"))
    crit.append(('Supports ' + ('allowed (figure)' if e.get('supportsAllowed') else 'not needed') + ' (PrusaSlicer automatic supports)', bool(sup_ok), f"{sc.get('supportLayers')} support block(s) in automatic mode; strict 45° mode (information only): {sc.get('strict45Supports')}"))
    if mech is not None: crit.append(('Mechanical check: ' + mech.get('detail', 'joints captured, bend ±10° freely, gaps 0.4 to 0.6 mm'), bool(mech.get('pass')), json.dumps(mech.get('joints', ''))[:300] if 'joints' in mech else mech.get('detail', '')))
    critical_ok = all(c[1] for c in crit)
    return pts, crit, critical_ok

def main():
    os.makedirs(OUT, exist_ok=True)
    made = asyncio.run(make_all())
    mech = json.loads(subprocess.run(['node', os.path.join(T, 'product-mech.mjs')], capture_output=True, text=True, cwd=ROOT).stdout)
    mech_of = {'ladybug': mech.get('ladybug'), 'moon-lantern': mech.get('moonLantern'), 'flexi-axolotl': mech.get('flexiAxolotl')}
    review_f = os.path.join(T, 'product-visual-review.json'); review = json.load(open(review_f)) if os.path.exists(review_f) else {}
    rows = []
    for s in SPECS:
        r = made.get(s['id'], {})
        if not r.get('objects'):
            rows.append({'id': s['id'], 'name': s['name'], 'prompt': s['prompt'], 'made': False, 'message': r.get('message'), 'automated': 0, 'verdict': 'FAIL (nothing was made)'}); continue
        sl = files_and_slicer(s, r)
        d = os.path.join(OUT, s['id'])
        subprocess.run([sys.executable, os.path.join(T, 'render_review.py'), d], capture_output=True, text=True, timeout=1200)
        pts, crit, critical_ok = score(s, r, sl, mech_of.get(s['id']))
        auto = sum(pts.values())
        hv = review.get(s['id'], {})
        human = {k: hv.get(k) for k in ('shape', 'detailVisual', 'appearance')}
        have_h = all(isinstance(v, (int, float)) for v in human.values())
        total = auto + sum(human.values()) if have_h else None
        verdict = ('PASS' if total >= 85 and critical_ok else 'NEEDS WORK' if total >= 70 else 'FAIL') if have_h else ('Automated checks pass; human review pending' if critical_ok else 'FAIL (automated critical check)')
        rows.append({'id': s['id'], 'name': s['name'], 'prompt': s['prompt'], 'made': True, 'route': r['method'], 'message': r['message'], 'seconds': r['seconds'], 'size': [round(v, 2) for v in r['size']],
                     'pieces': len(r['pieces']), 'colours': [c['color'] for c in r['colours']], 'points': pts, 'automated': auto, 'automatedMax': 58, 'human': human, 'humanMax': 42, 'total': total,
                     'critical': [{'check': c[0], 'pass': c[1], 'detail': c[2]} for c in crit], 'criticalPass': critical_ok, 'verdict': verdict, 'slicer': sl,
                     'physicalPrint': 'unverified (no printer in this test)', 'deviations': s.get('deviations', []), 'images': [f'product-benchmark-out/{s["id"]}/view-{i}.png' for i in (1, 2, 3)]})
    rep = {'app': 'NEXORA 3D STUDIO', 'version': 'v17k.1', 'when': time.strftime('%Y-%m-%d %H:%M'), 'slicer': subprocess.run([SLICER, '--help'], capture_output=True, text=True).stdout.splitlines()[0] if SLICER else None,
           'pageErrors': made.get('_pageErrors', []), 'products': rows,
           'legend': {'automated': 'scored by this script (58 marks: dimensions 10, geometry 15, printable detail 8, colours 10, exports 10, slicer 5)', 'human': 'shape 25, visual detail 12, appearance 5: from tests/product-visual-review.json, filled in by a person', 'physical': 'never assumed'}}
    json.dump(rep, open(os.path.join(T, 'product-benchmark-report.json'), 'w'), indent=2)
    e = html.escape
    h = [f'<!DOCTYPE html><meta charset="utf-8"><title>NEXORA product benchmark</title><style>body{{font:14px system-ui;margin:24px;max-width:1200px}}td,th{{border-bottom:1px solid #ddd;padding:5px 8px;text-align:left;vertical-align:top}}table{{border-collapse:collapse;width:100%}}.p{{color:#0a7a3d;font-weight:600}}.f{{color:#c0262d;font-weight:600}}img{{width:250px;border:1px solid #ddd;margin:2px}}small{{color:#666}}</style><h1>NEXORA {rep["version"]}: 5-product benchmark</h1><p>{e(rep["when"])} · {e(str(rep["slicer"]))} · physical prints: not done</p>']
    for r in rows:
        h.append(f'<h2>{e(r["name"])} <small>prompt “{e(r["prompt"])}”</small></h2><p><b>{e(r["verdict"])}</b> · automated {r["automated"]}/58')
        if r.get('made'):
            h.append(f' · human {e(json.dumps(r["human"]))} · size {r["size"]} mm · {r["pieces"]} piece(s) · colours {", ".join(r["colours"])} · made in {r["seconds"]} s</p><p><small>{e(r["message"])}</small></p>')
            h.append(''.join(f'<img src="{e(i)}">' for i in r['images']))
            h.append('<table><tr><th>Critical check</th><th>Result</th><th>Detail</th></tr>' + ''.join(f'<tr><td>{e(c["check"])}</td><td class="{"p" if c["pass"] else "f"}">{"PASS" if c["pass"] else "FAIL"}</td><td><small>{e(c["detail"])}</small></td></tr>' for c in r['critical']) + '</table>')
            if r['deviations']: h.append('<p><small>Spec notes: ' + e(' '.join(r['deviations'])) + '</small></p>')
        else: h.append(f'</p><p class="f">{e(str(r.get("message")))}</p>')
    open(os.path.join(T, 'product-benchmark-report.html'), 'w').write('\n'.join(h))
    for r in rows: print(f"{r['id']:15s} {r['verdict']:50s} automated {r['automated']}/58")
main()
