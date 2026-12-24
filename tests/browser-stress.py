# NEXORA 3D STUDIO browser memory stress test (v17k). Needs Python 3, Playwright (pip install playwright) and Chrome.
# Serve the project first:  python -m http.server 8765   then run:  python tests/browser-stress.py
# It adds and removes all 14 library animals 3 times, then runs print check + remesh + undo 12 times on a panda,
# and prints memory after each round. Memory should level off, not keep climbing. Exit code 1 if it keeps climbing.
import asyncio, json, sys, shutil
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/index.html'
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or None
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL)
        await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=180000); await pg.wait_for_timeout(2000)
        mem = lambda: pg.evaluate('async () => { window.gc && window.gc(); await new Promise(r => setTimeout(r, 300)); return NEXORA.mem(); }')
        animals = await pg.evaluate('() => [...document.querySelectorAll("[data-char]")].map(b => b.dataset.char)')
        rounds = []
        for r in range(3):
            for s in animals:
                await pg.evaluate(f'() => document.querySelector("[data-char={s}]").click()'); await pg.wait_for_timeout(1200)
                await pg.evaluate('() => document.getElementById("undoBtn").click()'); await pg.wait_for_timeout(700)
            m = await mem(); rounds.append(m); print(f'animals round {r + 1}: {json.dumps(m)}')
        await pg.evaluate('() => document.querySelector("[data-char=panda]").click()'); await pg.wait_for_timeout(2000)
        heavy = []
        for i in range(12):
            await pg.evaluate('() => document.getElementById("checkBtn").click()'); await pg.wait_for_timeout(7000)
            await pg.evaluate('() => { const g = NEXORA.project.objects.find(o => !o.parent); NEXORA.select(g.id); document.getElementById("remeshBtn").click(); }'); await pg.wait_for_timeout(9000)
            await pg.evaluate('() => document.getElementById("undoBtn").click()'); await pg.wait_for_timeout(1500)
            m = await mem(); heavy.append(m); print(f'check+remesh+undo {i + 1}: {json.dumps(m)}')
        await b.close()
        flat_animals = rounds[-1]['heapMB'] <= rounds[0]['heapMB'] * 1.15 + 5
        last4 = [m['heapMB'] for m in heavy[-4:]]; flat_heavy = max(last4) - min(last4) <= 12
        print(json.dumps({'pageErrors': len(errs), 'errors': errs[:3], 'animalsFlat': flat_animals, 'heavyLevelsOff': flat_heavy}))
        sys.exit(0 if (not errs and flat_animals and flat_heavy) else 1)
asyncio.run(main())
