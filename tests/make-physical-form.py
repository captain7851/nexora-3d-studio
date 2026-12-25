# NEXORA 3D STUDIO v17k.3 — Gate 2 physical print form.
# python tests/make-physical-form.py -> tests/product-physical-validation.html
# A plain form to fill in next to the printer. It works out whether each measured size is within tolerance and whether
# every check passed, then gives JSON to paste back into tests/product-physical-validation.json
# (python tests/apply-physical-validation.py result.json). A product with nothing filled in stays NOT_TESTED.
import json, os, html
HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, 'product-physical-validation.json')))
cards = []
for k, p in data['products'].items():
    e = p['expectedSizeMM']
    dims = ''.join(f'<label>{ax} (expected {v} mm)<span><input type="number" step="0.01" data-p="{k}" data-dim="{i}" data-exp="{v}"> mm <b class="dm" id="d-{k}-{i}"></b></span></label>' for i, (ax, v) in enumerate(zip('XYZ', e)))
    chk = ''.join(f'<label>{html.escape(c["what"])}<select data-p="{k}" data-chk="{cid}"><option value="">not checked</option><option value="pass">pass</option><option value="fail">fail</option></select></label>' for cid, c in p['checks'].items())
    geo = ''.join(f'<label>{t}<select data-p="{k}" data-geo="{g}"><option value="">not checked</option><option value="no">no</option><option value="yes">yes</option></select></label>' for g, t in [('missingWalls', 'Missing walls?'), ('unintendedHoles', 'Unintended holes?'), ('layerSeparation', 'Layers splitting?'), ('detachedParts', 'Parts broken off?')])
    setup = ''.join(f'<label>{t}<input type="text" data-p="{k}" data-set="{f}" value="{v}"></label>' for f, t, v in [('printer', 'Printer model', ''), ('nozzle', 'Nozzle', '0.4 mm'), ('filament', 'Filament', 'PLA'), ('layerHeight', 'Layer height', '0.20 mm'), ('slicer', 'Slicer and version', ''), ('supports', 'Supports', '')])
    cards.append(f'<section><h2>{html.escape(p["name"])}</h2><label class="did"><span>I printed this one</span><input type="checkbox" data-p="{k}" data-did="1"></label>'
                 f'<h3>Print settings</h3>{setup}<h3>Measured size (calipers)</h3>{dims}<h3>Checks</h3>{chk}<h3>Defects</h3>{geo}'
                 f'<label>Photo file names<input type="text" data-p="{k}" data-set="photos" placeholder="ladybug-1.jpg, ladybug-2.jpg"></label>'
                 f'<label>What went wrong (if anything)<textarea data-p="{k}" data-set="failureNotes" rows="2"></textarea></label><p class="tot" id="s-{k}">NOT_TESTED</p></section>')
page = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NEXORA physical print check (Gate 2)</title><style>
body{{font:15px/1.45 system-ui,sans-serif;margin:0;background:#f4f4f6;color:#1b1b22}} main{{max-width:820px;margin:auto;padding:20px}}
h1{{font-size:22px;margin:0 0 6px}} h2{{margin:0 0 8px;font-size:18px}} h3{{font-size:14px;margin:12px 0 4px;color:#555}} .lead{{color:#555}}
section{{background:#fff;border-radius:12px;padding:16px;margin:0 0 18px;box-shadow:0 1px 3px #0001}}
label{{display:flex;justify-content:space-between;gap:12px;align-items:center;margin:5px 0}} input[type=text],textarea{{flex:1;max-width:60%;font:inherit;padding:4px}}
input[type=number]{{width:90px;font:inherit;padding:4px}} select{{font:inherit;padding:3px}} .did input{{width:22px;height:22px}}
.tot{{font-weight:600;text-align:right}} .pass{{color:#0a7a36}} .fail{{color:#b3261e}} .dm{{font-weight:500;min-width:60px;display:inline-block}}
#bar{{position:sticky;bottom:0;background:#1b1b22;color:#fff;padding:12px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}}
button{{font:inherit;padding:6px 12px;border-radius:8px;border:0;cursor:pointer}} pre{{white-space:pre-wrap;background:#fff;color:#111;padding:8px;border-radius:8px;max-height:200px;overflow:auto;width:100%}}</style></head><body><main>
<h1>NEXORA physical print check (Gate 2)</h1>
<p class="lead">Fill in only for products you really printed. Measure with calipers and write the real numbers. A size passes if it is within ±0.3 mm or ±1% (whichever is bigger). A product passes only if every size is in tolerance, every check passes and there are no defects. When done, press <b>Copy results as JSON</b> and send the text to Claude.</p>
{"".join(cards)}</main><div id="bar"><label style="margin:0">Tester <input id="who" type="text" value="Shahid" style="max-width:none;width:140px"></label><button id="copy">Copy results as JSON</button><pre id="json" hidden></pre></div>
<script>
const keys = {json.dumps(list(data['products']))};
const q = (k, a) => [...document.querySelectorAll('[data-p="' + k + '"][' + a + ']')];
function read() {{
  const r = {{}};
  for (const k of keys) {{
    const did = q(k, 'data-did')[0].checked; const o = {{ printed: did, measuredSizeMM: [], checks: {{}}, geometry: {{}} }};
    let ok = true, any = false;
    for (const el of q(k, 'data-dim')) {{ const v = el.value === '' ? null : +el.value, e = +el.dataset.exp, tol = Math.max(0.3, e * 0.01); o.measuredSizeMM.push(v);
      const b = document.getElementById('d-' + k + '-' + el.dataset.dim); if (v == null) {{ b.textContent = ''; ok = false; continue; }} any = true; const inTol = Math.abs(v - e) <= tol; b.textContent = inTol ? 'in tolerance' : 'OUT by ' + (v - e).toFixed(2); b.className = 'dm ' + (inTol ? 'pass' : 'fail'); if (!inTol) ok = false; }}
    for (const el of q(k, 'data-chk')) {{ o.checks[el.dataset.chk] = el.value || null; if (el.value !== 'pass') ok = false; if (el.value) any = true; }}
    for (const el of q(k, 'data-geo')) {{ o.geometry[el.dataset.geo] = el.value === '' ? null : el.value === 'yes'; if (el.value !== 'no') ok = false; }}
    for (const el of q(k, 'data-set')) o[el.dataset.set] = el.dataset.set === 'photos' ? el.value.split(',').map(s => s.trim()).filter(Boolean) : (el.value.trim() || null);
    o.status = !did ? 'NOT_TESTED' : ok ? 'PASS' : (any ? 'FAIL' : 'NOT_TESTED');
    const s = document.getElementById('s-' + k); s.textContent = o.status; s.className = 'tot ' + (o.status === 'PASS' ? 'pass' : o.status === 'FAIL' ? 'fail' : '');
    r[k] = o;
  }}
  return r;
}}
document.addEventListener('input', read); document.addEventListener('change', read);
document.getElementById('copy').onclick = async () => {{ const t = JSON.stringify({{ tester: document.getElementById('who').value.trim() || 'unknown', date: new Date().toISOString().slice(0, 10), products: read() }}, null, 1); const p = document.getElementById('json'); p.hidden = false; p.textContent = t; try {{ await navigator.clipboard.writeText(t); document.getElementById('copy').textContent = 'Copied'; }} catch (e) {{ document.getElementById('copy').textContent = 'Select the text below and copy it'; }} }};
read();
</script></body></html>'''
open(os.path.join(HERE, 'product-physical-validation.html'), 'w').write(page)
print('wrote tests/product-physical-validation.html')
