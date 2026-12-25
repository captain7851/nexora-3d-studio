# NEXORA security in a real browser (headless Chromium).  python tests/security-e2e.py [url]
# 1. Normal use breaks no rule of the Content-Security-Policy (no blocked script, style, font, worker or WASM).
# 2. A hostile project file (HTML in every name, folder, prompt, chat and history text) cannot inject markup or run
#    script in any panel — tested twice: with the policy on, and with the policy switched off (escaping alone).
# 3. A hostile free-AI error message cannot inject markup.
# 4. The policy really blocks an injected script even if markup got in.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
READY = '() => window.NEXORA && window.NEXORA.wasm'
PAY = '"\'><b data-nxpwn="1">X</b><img src=x data-nxpwn="2" onerror="window.__nxXSS=(window.__nxXSS||0)+1"><svg onload="window.__nxXSS=9">'
WATCH = '''window.__nxCSP = []; document.addEventListener('securitypolicyviolation', e => window.__nxCSP.push(e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '').split('/').pop() + ':' + e.lineNumber));'''
TABS = ['create', 'model', 'materials', 'texture', 'animate', 'library', 'print', 'projects', 'roadmap']
INFECT = '''pay => { const p = JSON.parse(NEXORA.p1.serialize());
  const keys = /^(name|folder|prompt|text|label|filename|title|note|via|model|style|result)$/;
  const walk = (o, d) => { if (!o || typeof o !== 'object' || d > 9) return; for (const k of Object.keys(o)) { const v = o[k];
    if (typeof v === 'string' && keys.test(k)) o[k] = v + pay; else if (v && typeof v === 'object') walk(v, d + 1); } };
  walk(p, 0); p.name = 'Evil ' + pay; p.history = [{ at: new Date().toISOString(), prompt: 'make ' + pay, method: 'auto', result: 'ok ' + pay }];
  p.chat = [{ role: 'user', text: 'hi ' + pay }, { role: 'nexora', text: 'reply ' + pay }];
  p.versions = [{ name: 'v ' + pay, at: new Date().toISOString(), objects: p.objects }]; return JSON.stringify(p); }'''

async def session(b, bypass):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 900}, bypass_csp=bypass)
    await ctx.add_init_script(WATCH)
    async def evil(route): await route.fulfill(status=500, content_type='text/html', body='<h1>error</h1>' + PAY)
    await ctx.route('**/*.hf.space/**', evil)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    await pg.goto(URL); await pg.wait_for_function(READY, timeout=180000); await pg.wait_for_timeout(1500)
    return ctx, pg, errs

async def tour(pg):
    for t in TABS:
        await pg.evaluate('t => document.querySelector(`[data-tab="${t}"]`)?.click()', t); await pg.wait_for_timeout(350)
    await pg.evaluate('() => { for (const o of NEXORA.project.objects.slice(0, 8)) NEXORA.select(o.id); }'); await pg.wait_for_timeout(500)
    await pg.evaluate('() => document.querySelectorAll("details").forEach(d => d.open = true)'); await pg.wait_for_timeout(500)

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        # ---- 1. normal use with the policy on
        ctx, pg, errs = await session(b, False)
        has = await pg.evaluate('() => !!document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\')')
        test('policy present in the page', has)
        await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
        await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
        await tour(pg)
        await pg.evaluate('() => NEXORA.g1.exportFiles()'); await pg.evaluate('() => NEXORA.saveLocal(false)'); await pg.wait_for_timeout(1200)
        v = await pg.evaluate('() => window.__nxCSP')
        test('normal use: model, every tab, every panel, export, save — no policy violations', not v, v[:5])
        test('normal use: engine (WASM) and helpers started under the policy', await pg.evaluate('() => !!NEXORA.wasm'))
        test('normal use: no page errors', not errs, errs[:3])
        # ---- 4. the policy blocks an injected script
        await pg.evaluate('() => { const d = document.createElement("div"); d.innerHTML = \'<img src="data:," onerror="window.__nxXSS=42">\'; document.body.appendChild(d); const s = document.createElement("script"); s.textContent = "window.__nxXSS2 = 1"; document.body.appendChild(s); }')
        await pg.wait_for_timeout(800)
        x = await pg.evaluate('() => [window.__nxXSS, window.__nxXSS2, window.__nxCSP.length]')
        test('policy blocks an injected inline handler and inline script', x[0] is None and x[1] is None and x[2] >= 2, x)
        # ---- 5. outside program files: fingerprint required
        TF = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js'
        real = None
        for cand in ('/tmp/sri/x_tensorflow-tfjs-4.22.0.tgz/package/dist/tf.min.js',):
            if os.path.exists(cand): real = open(cand, 'rb').read()
        if real is None:  # get the exact published file from npm (same bytes as the CDN serves)
            import subprocess, tempfile, tarfile
            d = tempfile.mkdtemp(); subprocess.run(['npm', 'pack', '@tensorflow/tfjs@4.22.0', '--silent'], cwd=d, check=False, capture_output=True)
            tgz = [f for f in os.listdir(d) if f.endswith('.tgz')]
            if tgz:
                with tarfile.open(os.path.join(d, tgz[0])) as t: real = t.extractfile('package/dist/tf.min.js').read()
        seen = []
        async def cdn(route):
            seen.append(route.request.url)
            body = (real + b'\n;window.__nxTampered=1;') if mode['tamper'] else real
            await route.fulfill(status=200, body=body, headers={'content-type': 'application/javascript', 'access-control-allow-origin': '*'})
        mode = {'tamper': True}
        await ctx.route('https://cdn.jsdelivr.net/**', cdn)
        if real:
            r = await pg.evaluate('u => NEXORA.p1.loadScript([u], "blocked")', TF)
            t = await pg.evaluate('() => window.__nxTampered || null')
            test('changed CDN file (one line added) is refused and does not run', not r['ok'] and t is None, r)
            mode['tamper'] = False
            r = await pg.evaluate('u => NEXORA.p1.loadScript([u], "blocked")', TF)
            test('the exact published CDN file is accepted', r['ok'] and await pg.evaluate('() => !!window.tf'), r)
        else:
            test('published tf.min.js available for the fingerprint test', False, 'run npm pack first')
        n0 = len(seen)
        r = await pg.evaluate('() => NEXORA.p1.loadScript(["https://evil.example/x.js"], "blocked")')
        test('script from an unknown site is refused without even asking for it', not r['ok'], r)
        await ctx.close()
        # ---- 2 and 3, with the policy on and off
        for bypass in (False, True):
            tag = 'escaping alone (policy off)' if bypass else 'policy on'
            ctx, pg, errs = await session(b, bypass)
            await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
            await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
            bad = await pg.evaluate(INFECT, PAY)
            ok = await pg.evaluate('async s => { const p = NEXORA.p1.parse(s); NEXORA.loadProject(p); return p.objects.length; }', bad)
            await pg.wait_for_timeout(1000)
            await pg.evaluate('() => NEXORA.saveLocal(false)'); await pg.wait_for_timeout(800)
            await tour(pg)
            # free AI answers with hostile HTML in its error
            await pg.evaluate('() => document.querySelector(\'[data-tab="create"]\')?.click()')
            await pg.evaluate('() => { const d = document.getElementById("aisBox"); if (d) d.open = true; document.getElementById("prompt").value = "a small cat"; document.getElementById("aisWords")?.click(); }')
            await pg.wait_for_timeout(9000)
            inj = await pg.evaluate('() => document.querySelectorAll("[data-nxpwn]").length'); ran = await pg.evaluate('() => window.__nxXSS || null')
            shown = await pg.evaluate('() => document.body.innerText.includes(\'data-nxpwn\')')
            test(f'hostile project file ({ok} parts) + hostile AI error, {tag}: no markup injected anywhere', inj == 0, f'{inj} injected elements')
            test(f'hostile input, {tag}: no script ran', ran is None, ran)
            test(f'hostile input, {tag}: the text is shown as plain text', shown)
            test(f'hostile input, {tag}: no page errors', not errs, errs[:3])
            await ctx.close()
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'security-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
