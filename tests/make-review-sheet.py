# NEXORA 3D STUDIO v17k.2 — Gate 1 human review sheet.
# python tests/make-review-sheet.py  -> tests/product-review-sheet.html
# Shows the six straight views (front, back, left, right, top, bottom) of each benchmark product, made by
# tests/render_review.py --six, with boxes for a person to score. Nothing is scored by the computer here.
# Marks per product: shape 25, visual detail 12, appearance 5 = 42. Pass: at least 36 per product and 190 of 210 overall.
import base64, json, os, html, io
from PIL import Image
def small(f):  # 480 px JPEG keeps the sheet a few MB
    b = io.BytesIO(); Image.open(f).convert('RGB').resize((480, 480)).save(b, 'JPEG', quality=84); return base64.b64encode(b.getvalue()).decode()
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'product-benchmark-out')
NAMES = {'ladybug': 'Ladybug glass marker', 'moon-lantern': 'Moon lantern', 'flexi-axolotl': 'Flexi axolotl', 'plant-label': 'Plant label (BASIL)', 'lucky-pig': 'Lucky pig with clover'}
VIEWS = ['front', 'back', 'left', 'right', 'top', 'bottom']
QUESTIONS = [('shape', 25, 'Shape: is it clearly the thing asked for, right proportions, nothing missing or extra?'),
             ('detail', 12, 'Visual detail: are the small features (spots, eyes, phases, joints, letters) crisp and readable?'),
             ('look', 5, 'Appearance: colours and overall look good enough to sell?')]
cards = []
for key, title in NAMES.items():
    d = os.path.join(OUT, key); imgs = []
    for v in VIEWS:
        f = os.path.join(d, f'six-{v}.png')
        if os.path.exists(f):
            imgs.append(f'<figure><img alt="{v} view" src="data:image/jpeg;base64,{small(f)}"><figcaption>{v}</figcaption></figure>')
        else:
            imgs.append(f'<figure class="missing"><div>not rendered</div><figcaption>{v}</figcaption></figure>')
    qs = ''.join(f'<label>{html.escape(q)}<span><input type="number" min="0" max="{m}" step="1" data-p="{key}" data-q="{k}"> / {m}</span></label>' for k, m, q in QUESTIONS)
    cards.append(f'<section data-key="{key}"><h2>{html.escape(title)}</h2><div class="grid">{"".join(imgs)}</div>{qs}'
                 f'<label class="crit"><span>Critical visual defect (broken, missing or wrong part that makes it unsellable)</span><input type="checkbox" data-p="{key}" data-q="critical"></label>'
                 f'<label>Notes<textarea data-p="{key}" data-q="notes" rows="2"></textarea></label><p class="tot" id="t-{key}">0 / 42</p></section>')
page = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NEXORA product review sheet (Gate 1)</title><style>
body{{font:15px/1.45 system-ui,sans-serif;margin:0;background:#f4f4f6;color:#1b1b22}} main{{max-width:1100px;margin:auto;padding:20px}}
h1{{font-size:22px;margin:0 0 4px}} .lead{{color:#555;margin:0 0 18px}} section{{background:#fff;border-radius:12px;padding:16px;margin:0 0 18px;box-shadow:0 1px 3px #0001}}
h2{{margin:0 0 10px;font-size:18px}} .grid{{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:12px}}
figure{{margin:0;text-align:center}} img{{width:100%;border-radius:8px;background:#ddd}} figcaption{{font-size:12px;color:#666}}
.missing div{{aspect-ratio:1;display:grid;place-items:center;background:#eee;border-radius:8px;color:#999}}
label{{display:flex;justify-content:space-between;gap:12px;align-items:center;margin:6px 0}} label span{{white-space:nowrap}}
input{{width:64px;font:inherit;padding:4px}} textarea{{flex:1;font:inherit;padding:6px}} .crit input{{width:22px;height:22px}} .tot{{font-weight:600;text-align:right;margin:6px 0 0}}
.pass{{color:#0a7a36}} .fail{{color:#b3261e}} #sum{{position:sticky;bottom:0;background:#1b1b22;color:#fff;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}}
button{{font:inherit;padding:6px 12px;border-radius:8px;border:0;background:#fff;cursor:pointer}} pre{{white-space:pre-wrap;background:#fff;color:#111;padding:8px;border-radius:8px;max-height:200px;overflow:auto;width:100%}}
@media (max-width:700px){{.grid{{grid-template-columns:repeat(3,1fr)}}}}</style></head><body><main>
<h1>NEXORA product review sheet (Gate 1)</h1>
<p class="lead">How to use: look at all six views of each product, type your scores, tick a critical defect if there is one, then press <b>Copy scores as JSON</b> and send the text to Claude (it goes into tests/product-visual-review.json with tests/apply-visual-review.py).</p><p class="lead">Straight views of each product as NEXORA made it from the prompt, in its print colours. Score each product yourself; the computer does not score these. Pass: at least 36 of 42 per product, and at least 190 of 210 overall.</p>
{"".join(cards)}</main>
<div id="sum"><label style="margin:0;color:#fff">Your name <input id="who" type="text" style="width:140px" value="Shahid"></label><span id="all">Overall: 0 / 210</span><button id="copy">Copy scores as JSON</button><pre id="json" hidden></pre></div>
<script>
const keys = {json.dumps(list(NAMES))};
function read() {{ const r = {{}}; for (const k of keys) {{ r[k] = {{}}; for (const el of document.querySelectorAll('[data-p="' + k + '"]')) r[k][el.dataset.q] = el.dataset.q === 'notes' ? el.value : el.dataset.q === 'critical' ? el.checked : (el.value === '' ? null : Math.max(0, Math.min(+el.max, +el.value))); }} return r; }}
function sum() {{ const r = read(); let all = 0, every = true;
  for (const k of keys) {{ const t = (r[k].shape || 0) + (r[k].detail || 0) + (r[k].look || 0); all += t; const done = r[k].shape != null && r[k].detail != null && r[k].look != null; const ok = t >= 36 && !r[k].critical;
    const el = document.getElementById('t-' + k); el.textContent = t + ' / 42' + (done ? (ok ? ' — pass' : r[k].critical ? ' — critical defect' : ' — below 36') : ''); el.className = 'tot ' + (done ? (ok ? 'pass' : 'fail') : ''); if (!done || !ok) every = false; }}
  document.getElementById('all').textContent = 'Overall: ' + all + ' / 210' + (every ? (all >= 190 ? ' — Gate 1 passed' : ' — below 190') : ''); return r; }}
document.addEventListener('input', sum);
document.getElementById('copy').onclick = async () => {{ const t = JSON.stringify({{ reviewer: document.getElementById('who').value.trim() || 'unknown', date: new Date().toISOString().slice(0, 10), scores: sum() }}, null, 1); const p = document.getElementById('json'); p.hidden = false; p.textContent = t; try {{ await navigator.clipboard.writeText(t); document.getElementById('copy').textContent = 'Copied'; }} catch (e) {{ document.getElementById('copy').textContent = 'Select the text below and copy it'; }} }};
sum();
</script></body></html>'''
open(os.path.join(HERE, 'product-review-sheet.html'), 'w').write(page)
print('wrote tests/product-review-sheet.html')
