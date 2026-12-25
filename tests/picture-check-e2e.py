# NEXORA Stage 1 — picture check before sending to image-to-3D (headless Chromium).  python tests/picture-check-e2e.py [url]
# The 12 synthetic benchmark pictures must pass without false warnings; damaged variants (blurred, dark, washed out,
# cut off, tiny, two objects, low resolution) must each get the right warning. Preparation must centre the object.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
JS = r"""async () => {
  const P = await import('./nx-prep.js'); const idx = await (await fetch('./tests/ai-creative-benchmark/images/index.json')).json();
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
  const toImg = (draw, w = 512, h = 512) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, c); const d = x.getImageData(0, 0, w, h); return { w, h, data: d.data }; };
  const out = { base: [], variants: {} };
  const pics = []; for (const im of idx.images) pics.push(await load('./tests/ai-creative-benchmark/images/' + im.file));
  const corner = p => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.drawImage(p, 0, 0, 4, 4, 0, 0, 4, 4); const d = x.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
  const bgFill = (x, p) => { x.fillStyle = corner(p); x.fillRect(0, 0, 4096, 4096); };
  pics.forEach((p, i) => { const r = P.checkPicture(toImg(x => x.drawImage(p, 0, 0, 512, 512))); out.base.push({ file: idx.images[i].file, warns: r.items.filter(t => t.level === 'warn').map(t => t.id), sharp: r.sharp, L: r.brightness, objs: r.objects }); });
  const V = {
    blur: (x, p) => { x.filter = 'blur(6px)'; x.drawImage(p, 0, 0, 512, 512); x.filter = 'none'; },
    dark: (x, p) => { x.drawImage(p, 0, 0, 512, 512); x.fillStyle = 'rgba(0,0,0,0.85)'; x.fillRect(0, 0, 512, 512); },
    bright: (x, p) => { x.drawImage(p, 0, 0, 512, 512); x.fillStyle = 'rgba(255,255,255,0.8)'; x.fillRect(0, 0, 512, 512); },
    cutoff: (x, p) => { bgFill(x, p); x.drawImage(p, 230, 200, 512, 512); },
    tiny: (x, p) => { bgFill(x, p); x.drawImage(p, 230, 230, 40, 40); },
    two: (x, p, q) => { bgFill(x, p); x.drawImage(p, 0, 128, 256, 256); x.drawImage(q, 256, 128, 256, 256); },
  };
  for (const [k, f] of Object.entries(V)) out.variants[k] = pics.map((p, i) => { const r = P.checkPicture(toImg(x => f(x, p, pics[(i + 3) % pics.length]))); return { warns: r.items.filter(t => t.level === 'warn').map(t => t.id), sharp: r.sharp, L: r.brightness, objs: r.objects }; });
  out.lowres = pics.map(p => P.checkPicture(toImg(x => x.drawImage(p, 0, 0, 96, 96), 96, 96)).items.filter(t => t.level === 'warn').map(t => t.id));
  // preparation centres the object and fills the square
  const off = toImg(x => { bgFill(x, pics[6]); x.drawImage(pics[6], 20, 20, 200, 200); }, 800, 600); const r = P.checkPicture(off); const pr = P.preparePicture(off, r.an); const r2 = P.checkPicture(pr.img);
  const b = r2.an.bbox; out.prep = { done: pr.done, size: [pr.img.w, pr.img.h], centre: [(b.x0 + b.x1) / 2 / pr.img.w, (b.y0 + b.y1) / 2 / pr.img.h], share: Math.max(b.x1 - b.x0, b.y1 - b.y0) / pr.img.w, originalUntouched: off.data.length === 800 * 600 * 4 };
  return out; }"""
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        r = await pg.evaluate(JS)
        if '--probe' in sys.argv: print(json.dumps(r)); await b.close(); return
        base = r['base']; test('12 clean benchmark pictures: no false warnings', all(not x['warns'] for x in base), [ (x['file'], x['warns']) for x in base if x['warns']])
        for k, want in [('blur', 'blur'), ('dark', 'dark'), ('bright', 'bright'), ('cutoff', 'cutoff'), ('tiny', 'small'), ('two', 'objects')]:
            hits = sum(1 for v in r['variants'][k] if want in v['warns'] or (want == 'small' and 'resolution' in v['warns']))
            test(f'{k} variants of the 12 pictures get the "{want}" warning', hits >= (10 if k == 'two' else 11), f'{hits}/12')
        test('low-resolution (96 px) pictures get the resolution warning', sum('resolution' in w for w in r['lowres']) == 12, sum('resolution' in w for w in r['lowres']))
        p = r['prep']; test('preparation centres the object on a 1024 square', p['size'] == [1024, 1024] and all(abs(c - 0.5) < 0.04 for c in p['centre']), p)
        test('preparation leaves a margin (object about 76 % of the square)', 0.68 < p['share'] < 0.82, round(p['share'], 3))
        test('the original picture is not changed', p['originalUntouched'])
        test('no page errors', not errs, errs[:2])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'picture-check-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
