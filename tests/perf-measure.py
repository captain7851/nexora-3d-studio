# NEXORA performance measurement (headless Chromium, phone-like conditions).  python tests/perf-measure.py [url] [--label name]
# Slow 4G (1.6 Mbit/s down, 150 ms latency) and a CPU slowed 4x, like a mid-range phone. Measures, for a first visit
# and a repeat visit: first contentful paint, home screen usable, 3D engine ready, bytes and requests; then the time
# to make a template product and to export it.
import asyncio, os, shutil, sys, json, time
from playwright.async_api import async_playwright
URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8765/index.html')
LABEL = sys.argv[sys.argv.index('--label') + 1] if '--label' in sys.argv else 'run'
CHROME = shutil.which('google-chrome') or shutil.which('chromium'); HERE = os.path.dirname(os.path.abspath(__file__))
NETS = {'slow4g': {'offline': False, 'latency': 150, 'downloadThroughput': 1.6e6 / 8, 'uploadThroughput': 750e3 / 8},
        '4g': {'offline': False, 'latency': 60, 'downloadThroughput': 9e6 / 8, 'uploadThroughput': 3e6 / 8}}

async def visit(ctx, first, NET):
    pg = await ctx.new_page(); cdp = await ctx.new_cdp_session(pg)
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', NET)
    await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    got = {'bytes': 0, 'req': 0}
    def on_fin(e): got['bytes'] += e.get('encodedDataLength', 0); got['req'] += 1
    cdp.on('Network.loadingFinished', on_fin)
    await pg.add_init_script('window.__nxLong = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__nxLong.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true }); } catch {}')
    t0 = time.time()
    await pg.goto(URL, wait_until='commit')
    await pg.wait_for_function('() => performance.getEntriesByName("first-contentful-paint").length > 0', timeout=300000)
    fcp = await pg.evaluate('() => performance.getEntriesByName("first-contentful-paint")[0].startTime')
    await pg.wait_for_function('() => { const b = [...document.querySelectorAll("button")].find(x => x.textContent.trim() === "Create"); return b && b.offsetParent && window.NEXORA; }', timeout=300000)
    usable = (time.time() - t0) * 1000
    await pg.wait_for_function('() => window.NEXORA && window.NEXORA.wasm', timeout=300000)
    ready = (time.time() - t0) * 1000
    await pg.wait_for_timeout(300)
    mk = await pg.evaluate('() => Object.fromEntries(performance.getEntriesByType("mark").filter(m => m.name.startsWith("nx:")).map(m => [m.name.slice(3), Math.round(m.startTime)]))')
    longs = await pg.evaluate('() => window.__nxLong')
    after = [d for st, d in longs if st >= mk.get('home', 0)]
    res = {'fcp_ms': round(fcp), 'home_ms': mk.get('home'), 'engine_ms': mk.get('engine'), 'longest_task_after_home_ms': max(after) if after else 0, 'kb': round(got['bytes'] / 1024), 'requests': got['req']}
    if not first:
        t1 = time.time(); await pg.evaluate('t => NEXORA.bench.generate(t)', 'ladybug glass marker')
        await pg.wait_for_function('() => NEXORA.project.objects.length > 0', timeout=300000)
        res['generate_ms'] = round((time.time() - t1) * 1000)
        t2 = time.time(); r = await pg.evaluate('() => NEXORA.g1.exportFiles().then(r => r.tris)'); res['export_ms'] = round((time.time() - t2) * 1000); res['tris'] = r
        res['heap_mb'] = round(await pg.evaluate('() => performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0'))
    await pg.close(); return res

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        out = {'label': LABEL, 'conditions': 'CPU x4, 412x915 phone; slow4g 1.6 Mbit/s 150 ms; 4g 9 Mbit/s 60 ms'}
        for name, NET in NETS.items():
            c = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
            await c.route('https://fonts.**', lambda r: r.abort())
            out['first_' + name] = await visit(c, True, NET); await asyncio.sleep(2)
            out['repeat_' + name] = await visit(c, name == '4g', NET); await c.close()
        await b.close()
    print(json.dumps(out, indent=1))
    path = os.path.join(HERE, 'perf-report.json'); data = json.load(open(path)) if os.path.exists(path) else {}
    data[LABEL] = out; json.dump(data, open(path, 'w'), indent=1)
asyncio.run(main())
