# NEXORA: baked ambient occlusion (nx-ao.js) is physically sensible and costs no frame rate.
# A cup: the inside floor must be darker (less open) than the outside wall; a lone sphere stays almost fully open.
# Only indirect light is reduced: a model lit only by the key light looks the same with AO on and off.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
JS = r'''async () => {
  const T = THREE; const AO = await import('./nx-ao.js'); const r = new T.WebGLRenderer({ antialias: true }); r.setSize(256, 256); r.outputEncoding = T.sRGBEncoding;
  // cup: lathe profile (outer wall up, rim, inner wall down, inner floor)
  const pts = [[0, 0], [30, 0], [30, 20], [30, 30], [30, 40], [30, 60], [27, 60], [27, 30], [27, 4], [0, 4]].map(([x, y]) => new T.Vector2(x, y));
  const cup = new T.Mesh(new T.LatheGeometry(pts, 48), new T.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.5 }));
  const g = new T.Group(); g.add(cup); const t0 = performance.now(); const b = AO.bakeVertexAO(r, g, { dirs: 48, size: 256 }); const ms = performance.now() - t0;
  const P = cup.geometry.attributes.position, A = cup.geometry.attributes.nxAO.array; let fin = [], wallOut = [];
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), rr = Math.hypot(x, z); if (Math.abs(y - 4) < 0.01 && rr < 20) fin.push(A[i]); if (Math.abs(rr - 30) < 0.01 && y > 20 && y < 50) wallOut.push(A[i]); }
  const mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const sph = new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshStandardMaterial()); const g2 = new T.Group(); g2.add(sph); AO.bakeVertexAO(r, g2, { dirs: 48, size: 256 }); const sA = mean(Array.from(sph.geometry.attributes.nxAO.array));
  // key light only (no environment): AO must not change the picture
  const sc = new T.Scene(); const key = new T.DirectionalLight(0xffffff, 1); key.position.set(1, 2, 3); sc.add(key); sc.add(g); const cam = new T.PerspectiveCamera(35, 1, 1, 1000); cam.position.set(90, 110, 120); cam.lookAt(0, 25, 0);
  const grab = () => { r.render(sc, cam); const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.drawImage(r.domElement, 0, 0); return x.getImageData(0, 0, 256, 256).data; };
  AO.applyVertexAO(g, 0); const off = grab(); AO.applyVertexAO(g, 0.9); const on = grab(); let d = 0; for (let i = 0; i < off.length; i += 4) d += Math.abs(off[i] - on[i]); const keyOnlyDiff = d / (off.length / 4);
  // with ambient light: AO darkens the inside more than the outside
  sc.add(new T.HemisphereLight(0xffffff, 0x444444, 1.2)); AO.applyVertexAO(g, 0); const off2 = grab(); AO.applyVertexAO(g, 0.9); const on2 = grab(); let d2 = 0; for (let i = 0; i < off2.length; i += 4) d2 += Math.abs(off2[i] - on2[i]); const ambDiff = d2 / (off2.length / 4);
  // frame time, AO off vs on (draw 120 frames each, read one pixel to wait for the GPU)
  const gl = r.getContext(); const time = s => { AO.applyVertexAO(g, s); grab(); const t = performance.now(); for (let k = 0; k < 120; k++) { cam.position.set(120 * Math.sin(k / 20), 110, 120 * Math.cos(k / 20)); cam.lookAt(0, 25, 0); r.render(sc, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } return (performance.now() - t) / 120; };
  const fOff = time(0), fOn = time(0.9);
  return { bake: b, ms: Math.round(ms), floor: +mean(fin).toFixed(3), wallOut: +mean(wallOut).toFixed(3), nFloor: fin.length, nWall: wallOut.length, sphere: +sA.toFixed(3), keyOnlyDiff: +keyOnlyDiff.toFixed(2), ambDiff: +ambDiff.toFixed(2), msOff: +fOff.toFixed(2), msOn: +fOn.toFixed(2) };
}'''
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await (await b.new_context(viewport={'width': 800, 'height': 600})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.THREE && THREE.LatheGeometry', timeout=120000)
        r = await pg.evaluate(JS); print(json.dumps(r))
        test('inside floor of a cup is darker than its outside wall', r['floor'] < r['wallOut'] - 0.25, f"floor {r['floor']} vs outside wall {r['wallOut']}")
        test('a lone sphere stays almost fully open (no dirty look)', r['sphere'] > 0.95, r['sphere'])
        test('with only the key light, AO changes nothing (it touches indirect light only)', r['keyOnlyDiff'] < 0.5, r['keyOnlyDiff'])
        test('with ambient light, AO makes a visible difference', r['ambDiff'] > 1.0, r['ambDiff'])
        test('no frame-rate cost: AO frame time within 15 % (or 0.3 ms) of off', r['msOn'] <= max(r['msOff'] * 1.15, r['msOff'] + 0.3), f"{r['msOff']} ms off, {r['msOn']} ms on")
        test('bake is quick on a small model', r['ms'] < 3000, f"{r['ms']} ms")
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'ao-bake-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
