# NEXORA P1 production readiness in a real browser (headless Chromium).  python tests/production-e2e.py [url]
# An unexpected error must autosave the work and show a short note with "Download project file"; storage protection
# is reported honestly; the model download and the offline case end with clear messages; the app opens offline.
import asyncio, os, shutil, sys, json
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
rows = []
def test(n, ok, d=''): rows.append({'name': n, 'ok': bool(ok), 'detail': str(d)}); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
READY = '() => window.NEXORA && window.NEXORA.wasm'
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900})
        await ctx.route('**/*.hf.space/**', lambda r: r.fulfill(status=503, body='blocked in test'))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_function(READY, timeout=180000); await pg.wait_for_timeout(1500)
        await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
        try: await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
        except Exception: pass
        n_obj = await pg.evaluate('() => NEXORA.project.objects.length')
        test('a model is made before the crash test', n_obj > 0, n_obj)
        # 1. an uncaught error
        await pg.evaluate('() => { setTimeout(() => { throw new Error("test crash one") }, 0); }'); await pg.wait_for_timeout(1200)
        t = await pg.evaluate('() => NEXORA.p1.crashText()')
        test('uncaught error: note shown', 'Something went wrong inside NEXORA' in t and 'test crash one' in t, t[:160])
        test('uncaught error: note says work was autosaved and nothing was sent', 'autosaved' in t and 'Nothing was sent anywhere' in t)
        auto = await pg.evaluate('async () => { const a = await NEXORA.PS.getAuto(); return a?.data ? JSON.parse(a.data).objects.length : -1 }')
        test('uncaught error: project really autosaved at once', auto == n_obj, f'autosave has {auto} objects, project {n_obj}')
        test('uncaught error: "Download project file" button present', await pg.evaluate('() => !!document.getElementById("crashDl")'))
        async with pg.expect_download(timeout=15000) as dl: await pg.evaluate('() => document.getElementById("crashDl").click()')
        d = await dl.value; p = await d.path(); size = os.path.getsize(p) if p else 0
        test('the button really downloads the project file', d.suggested_filename.endswith('.nexora.json') and size > 200, f'{d.suggested_filename}, {size} bytes')
        # 2. an unhandled promise rejection soon after: logged, but no second note on top
        await pg.evaluate('() => { Promise.reject(new Error("test rejection two with token hf_abcdefghijklmnop and Bearer sk-1234567890abcdef")); }'); await pg.wait_for_timeout(800)
        log = await pg.evaluate('() => NEXORA.p1.crashLog()'); nb = await pg.evaluate('() => document.querySelectorAll("#crashBanner").length')
        test('unhandled rejection is logged locally', len(log) == 2 and log[1]['kind'] == 'promise', [x['msg'] for x in log])
        test('no pile of notes (one note at most)', nb == 1, nb)
        test('keys and tokens are hidden in the error log', 'hf_abcdefghijklmnop' not in log[1]['msg'] and 'sk-1234567890abcdef' not in log[1]['msg'] and 'hf_•••' in log[1]['msg'], log[1]['msg'])
        stored = await pg.evaluate('() => JSON.parse(localStorage.getItem("nexora.errors.v1") || "[]").length')
        test('error log kept in this browser only (last 20)', stored == 2, stored)
        # 3. the app still works after the error
        await pg.evaluate('() => document.getElementById("crashClose").click()')
        sig0 = await pg.evaluate('() => JSON.stringify(NEXORA.project.objects.map(o => o.id))')
        await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
        try: await pg.wait_for_function('s => JSON.stringify(NEXORA.project.objects.map(o => o.id)) !== s && NEXORA.project.objects.length > 0', arg=sig0, timeout=60000)
        except Exception: pass
        n2 = await pg.evaluate('() => NEXORA.project.objects.length')
        test('app keeps working after the error (a new model is made)', n2 > 0 and await pg.evaluate('s => JSON.stringify(NEXORA.project.objects.map(o => o.id)) !== s', sig0) and not await pg.evaluate('() => !!document.getElementById("crashBanner")'), f'{n_obj} -> {n2} objects')
        # 4. storage protection is reported honestly after a save
        await pg.evaluate('() => NEXORA.saveLocal(false)'); await pg.wait_for_timeout(1500)
        st = await pg.evaluate('() => NEXORA.p1.storeText()')
        test('storage protection status is stated after a save', ('Protected:' in st) or ('Not protected yet' in st), st[-140:])
        # 5. model download that never finishes
        await pg.evaluate('() => NEXORA.p1.setFetch((u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))))')
        r = await pg.evaluate('() => NEXORA.p1.fetchBytes("https://a-b.hf.space/file=x.glb", 700)')
        test('stuck model download ends with a clear message', not r['ok'] and 'did not finish downloading' in r['error'], r)
        test('a download time-out is not shown as a crash', len(await pg.evaluate('() => NEXORA.p1.crashLog()')) == 2)
        await pg.evaluate('() => NEXORA.p1.setFetch(null)')
        # 6. offline
        await ctx.set_offline(True)
        r = await pg.evaluate('() => NEXORA.p1.fetchBytes("https://a-b.hf.space/file=x.glb")')
        test('offline: clear message for the AI download', not r['ok'] and 'offline' in r['error'], r)
        await pg.reload(); ok = True
        try: await pg.wait_for_function(READY, timeout=120000)
        except Exception as e: ok = False
        test('the app opens again with no internet (kept copy)', ok)
        if ok:
            await pg.wait_for_timeout(1500)
            await pg.evaluate('() => document.getElementById("restoreYes")?.click()'); await pg.wait_for_timeout(1500)
            sig1 = await pg.evaluate('() => JSON.stringify(NEXORA.project.objects.map(o => o.id))')
            await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
            try: await pg.wait_for_function('s => JSON.stringify(NEXORA.project.objects.map(o => o.id)) !== s && NEXORA.project.objects.length > 0', arg=sig1, timeout=60000)
            except Exception: pass
            n3 = await pg.evaluate('() => NEXORA.project.objects.length')
            test('offline: modelling still works', n3 > 0, n3)
        await ctx.set_offline(False)
        expected = {'test crash one', 'test rejection two'}
        other = [e for e in errs if not any(x in e for x in expected)]
        test('no other page errors', not other, other[:3])
        await b.close()
    p = sum(x['ok'] for x in rows); json.dump({'pass': p, 'fail': len(rows) - p, 'rows': rows}, open(os.path.join(HERE, 'production-e2e-report.json'), 'w'), indent=1)
    print(f'\n{p} passed, {len(rows) - p} failed'); sys.exit(0 if p == len(rows) else 1)
asyncio.run(main())
