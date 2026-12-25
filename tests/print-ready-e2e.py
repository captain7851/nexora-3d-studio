# NEXORA printing stage in a real browser.  python tests/print-ready-e2e.py [url]
# The print-readiness ladder claims only what is proven; the filament and time estimate is compared with PrusaSlicer on
# the very file NEXORA exports; an export marks the file verified, an edit makes that stale; a recorded print is kept.
import asyncio, os, shutil, sys, json, base64, subprocess, tempfile, re
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
LAD = '() => document.getElementById("readyLadder")?.innerText || ""'
def step(text, name):
    m = re.search(re.escape(name) + r'\s+(PASS|FAIL|WARNING|NOT CHECKED)', text); return m.group(1) if m else None
def slice_stl(b64):
    d = tempfile.mkdtemp(); stl = os.path.join(d, 'm.stl'); g = os.path.join(d, 'm.gcode'); open(stl, 'wb').write(base64.b64decode(b64))
    subprocess.run(['prusa-slicer', '--load', os.path.join(HERE, 'prusa-estimate.ini'), '--export-gcode', '--output', g, stl], check=True, capture_output=True, timeout=300)
    t = open(g).read(); grams = float(re.search(r'filament used \[g\] = ([\d.]+)', t).group(1)); tm = re.search(r'estimated printing time \(normal mode\) = ([^\n]+)', t).group(1)
    sec = sum(int(v) * {'d': 86400, 'h': 3600, 'm': 60, 's': 1}[u] for v, u in re.findall(r'(\d+)([dhms])', tm)); return grams, sec
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True); await ctx.route('https://fonts.**', lambda r: r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        await pg.goto(URL); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000)
        await pg.evaluate('() => document.querySelector("[data-go=studio]")?.click()')
        for prod in ['ladybug glass marker', 'moon lantern']:
            await pg.evaluate('() => NEXORA.bench.reset()'); await pg.evaluate('t => NEXORA.bench.generate(t)', prod)
            await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=90000); await pg.wait_for_timeout(1500)
            await pg.evaluate('() => document.querySelector(\'[data-tab="print"]\')?.click()')
            await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1500)
            L = await pg.evaluate(LAD)
            test(f'{prod}: ladder shown after the print check', 'Print readiness' in L, L[:80].replace('\n', ' | '))
            test(f'{prod}: closed solid and fits printer PASS, nothing else claimed', step(L, 'Closed solid') == 'PASS' and step(L, 'Fits your printer') == 'PASS' and step(L, 'Export file verified') == 'NOT CHECKED' and step(L, 'Sliced') == 'NOT CHECKED' and step(L, 'Printed') == 'NOT CHECKED', [step(L, n) for n in ('Closed solid', 'Fits your printer', 'Walls and details measured', 'Export file verified', 'Sliced', 'Printed')])
            est = await pg.evaluate('() => ({ g: NEXORA.printState.report.grams, s: NEXORA.printState.report.printSeconds, t: document.getElementById("pTime")?.textContent })')
            test(f'{prod}: grams and print time shown', est['s'] and est['t'] not in ('', '–'), est)
            f = await pg.evaluate('() => NEXORA.g1.exportFiles()')
            sg, ss = slice_stl(f['stl'])
            eg, et = abs(est['g'] - sg) / sg * 100, abs(est['s'] - ss) / ss * 100
            test(f'{prod}: grams within 15 % of PrusaSlicer on the exported file', eg <= 15, f"NEXORA {est['g']:.1f} g vs slicer {sg} g ({eg:.0f} %)")
            test(f'{prod}: time within 30 % of PrusaSlicer on the exported file', et <= 30, f"NEXORA {est['s']/60:.0f} min vs slicer {ss/60:.0f} min ({et:.0f} %)")
        # export verifies the file; an edit makes it stale
        async with pg.expect_download(timeout=30000) as dl: await pg.evaluate('() => document.getElementById("stlBtn").click()')
        await dl.value; await pg.wait_for_timeout(800); L = await pg.evaluate(LAD)
        test('after export: "Export file verified" PASS, says it was read back', step(L, 'Export file verified') == 'PASS' and 'read back' in L, L.split('Export file verified')[1][:90].replace('\n', ' ') if 'Export file verified' in L else L[:120])
        await pg.evaluate('() => { const o = NEXORA.project.objects.find(x => x.type !== "group"); NEXORA.runEdit ? NEXORA.runEdit("move", { id: o.id, by: [5, 0, 0] }) : null; }')
        await pg.evaluate('() => { NEXORA.hist.push && NEXORA.hist.push("test edit"); }'); await pg.evaluate('() => NEXORA.runPrintCheck()'); await pg.wait_for_timeout(1200)
        L = await pg.evaluate(LAD); test('after an edit: the old export no longer counts as verified', step(L, 'Export file verified') == 'NOT CHECKED', step(L, 'Export file verified'))
        # measured quality fills its step
        await pg.evaluate('() => { const g = NEXORA.project.objects.find(o => o.type === "group") || NEXORA.project.objects[0]; NEXORA.g1.quality(g.id); }'); await pg.wait_for_timeout(800)
        L = await pg.evaluate(LAD); test('after Check quality: walls step shows the measured result', step(L, 'Walls and details measured') in ('PASS', 'WARNING', 'FAIL'), step(L, 'Walls and details measured'))
        # a recorded print, with a note that contains HTML (shown as text), kept through save and reopen
        await pg.evaluate('() => { document.getElementById("logNote").value = "<b>Bambu A1</b>, PLA"; document.getElementById("logWorked").click(); }'); await pg.wait_for_timeout(500)
        L = await pg.evaluate(LAD)
        test('recorded print: Printed PASS with the note as plain text', step(L, 'Printed') == 'PASS' and '<b>Bambu A1</b>' in L, L.split('Printed')[-1][:110].replace('\n', ' '))
        test('no markup injected from the note', await pg.evaluate('() => !document.querySelector("#readyLadder b b, #readyLadder li b + b")'))
        await pg.evaluate('() => NEXORA.saveLocal(false)'); await pg.wait_for_timeout(800)
        kept = await pg.evaluate('() => { const p = NEXORA.p1.parse(NEXORA.p1.serialize()); return p.printLog; }')
        test('the print record is saved in the project', len(kept) == 1 and kept[0]['result'] == 'worked', kept)
        test('no page errors', not errs, errs[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'print-ready-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
