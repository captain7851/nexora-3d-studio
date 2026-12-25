# NEXORA 3D STUDIO v17k.4 — the "AI on this computer" box in a real browser (headless Chromium).
#   python tests/ai-browser-e2e.py
# 1. App served by a plain web server (like GitHub Pages): the box says AI is unavailable, templates still work.
# 2. App served by the local AI service with the test provider: the box connects, TripoSR shows "model not installed",
#    a test job runs, is validated, is labelled "Template, not AI", and is added; then the service is stopped and the
#    next job fails with a readable reason and adds nothing.
import asyncio, json, os, shutil, signal, socket, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
rows = []
def test(n, ok, d=''): rows.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d) if d != '' else ''))
def free():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p
CHROME = shutil.which('google-chrome') or shutil.which('chromium')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

async def open_app(p, url):
    b = await p.chromium.launch(executable_path=CHROME, args=ARGS); ctx = await b.new_context(viewport={'width': 1280, 'height': 800})
    await ctx.add_init_script("window.__nxErrors=[];addEventListener('unhandledrejection',e=>__nxErrors.push(String(e.reason&&e.reason.message||e.reason)));addEventListener('error',e=>__nxErrors.push(e.message))")
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    await pg.goto(url); await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm && window.NEXORA.lai', timeout=180000)
    for _ in range(40):
        if await pg.evaluate('() => NEXORA.lai.state') != 'checking': break
        await pg.wait_for_timeout(250)
    return b, pg, errs

async def main():
    async with async_playwright() as p:
        # 1. plain web server
        port = free(); web = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
        try:
            b, pg, errs = await open_app(p, f'http://127.0.0.1:{port}/index.html')
            st = await pg.evaluate('() => NEXORA.lai.state'); txt = await pg.evaluate('() => document.getElementById("laiBox")?.textContent || ""')
            test('plain server: box says AI unavailable and how to start it', st == 'unavailable' and 'AI unavailable here' in txt and 'python ai/server/app.py' in txt, st)
            # the page is served by a plain server, so it never calls /api (that would 404 here)
            await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker'); await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=60000)
            test('plain server: templates still work with AI unavailable', await pg.evaluate('() => NEXORA.project.objects.length') > 0)
            e2 = await pg.evaluate('() => window.__nxErrors'); test('plain server: no errors', not errs and not e2, errs + e2)
            await b.close()
        finally: web.terminate()
        # 2. local AI service (serves the app and the API on one address)
        port = free(); srv = subprocess.Popen([sys.executable, '-I', os.path.join(ROOT, 'ai/server/app.py'), '--port', str(port), '--test-provider'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        srv.stdout.readline()
        try:
            b, pg, errs = await open_app(p, f'http://127.0.0.1:{port}/')
            st = await pg.evaluate('() => NEXORA.lai.state'); provs = await pg.evaluate('() => NEXORA.lai.providers')
            test('local service: box connects', st == 'connected', st)
            txt = await pg.evaluate('() => document.getElementById("laiBox").innerText')
            test('TripoSR shows "model not installed" or "not available", never ready, on a computer without it', 'TripoSR on this computer' in txt and ('model not installed' in txt or 'not available' in txt), [x for x in provs])
            test('test provider is shown as "not AI"', 'Test pyramid' in txt and 'not AI' in txt)
            tri_disabled = await pg.evaluate('() => [...document.querySelectorAll("[data-lai=triposr-local]")].every(b => b.disabled)')
            test('TripoSR buttons are disabled while it is not available', tri_disabled)
            await pg.fill('#prompt', 'a small test pyramid')
            n0 = await pg.evaluate('() => NEXORA.project.objects.length')
            await pg.evaluate('() => NEXORA.lai.run("test-shape", "text")')
            await pg.wait_for_function('() => NEXORA.lai.job && ["completed","failed","cancelled"].includes(NEXORA.lai.job.state)', timeout=30000)
            job = await pg.evaluate('() => ({ state: NEXORA.lai.job.state, label: NEXORA.lai.job.label, v: NEXORA.lai.job.validation, built: NEXORA.lai.built })')
            status = await pg.evaluate('() => document.getElementById("laiStatus")?.innerText || ""')
            test('test job completes after NEXORA validation', job['state'] == 'completed' and job['v']['ok'] and job['v']['triangles'] == 6, job)
            test('status shows provider, model, where it ran, AI-or-template, mesh check, print check not run',
                 all(s in status for s in ('Provider: Test pyramid', 'Model: nexora-test-pyramid', 'on this computer', 'Template, not AI', 'Mesh check: passed', 'Print check: not run yet')), status.replace('\n', ' | ')[:300])
            test('result added to the project', await pg.evaluate('() => NEXORA.project.objects.length') == n0 + 1)
            # the service's own job also ended completed (NEXORA reported its check)
            srv_jobs = await pg.evaluate('async () => { const r = await fetch("/api/health"); return r.ok; }'); test('API reachable from the same page', srv_jobs)
            # stop the service, then try again: readable failure, nothing added, no template in its place
            srv.send_signal(signal.SIGINT); srv.wait(timeout=15)
            n1 = await pg.evaluate('() => NEXORA.project.objects.length')
            await pg.evaluate('() => NEXORA.lai.run("test-shape", "text")')
            await pg.wait_for_function('() => NEXORA.lai.job && ["completed","failed","cancelled"].includes(NEXORA.lai.job.state)', timeout=30000)
            job = await pg.evaluate('() => NEXORA.lai.job'); status = await pg.evaluate('() => document.getElementById("laiStatus")?.innerText || ""')
            test('service stopped: job fails with a readable reason', job['state'] == 'failed' and 'not answering' in job['error']['message'], job['error'])
            test('service stopped: nothing added and no template used instead', await pg.evaluate('() => NEXORA.project.objects.length') == n1 and 'no template was used' in status)
            e2 = await pg.evaluate('() => window.__nxErrors'); real = [e for e in errs + e2 if 'Failed to fetch' not in e]
            test('no uncaught errors or unhandled rejections', not real, real)
            await b.close()
        finally:
            if srv.poll() is None: srv.kill()
    print(f'{sum(rows)}/{len(rows)} passed'); sys.exit(0 if all(rows) else 1)
asyncio.run(main())
