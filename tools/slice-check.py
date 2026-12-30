#!/usr/bin/env python3
# NEXORA slicer check: slices every STL and 3MF inside an Etsy package ZIP with the free PrusaSlicer command line and
# writes SLICER-REPORT.json next to the ZIP. Load that report in NEXORA (Print tab > Production check > Load slicer report)
# and the "Slices in a real slicer" check becomes PASS with this evidence, for that exact package only.
#   python tools/slice-check.py Heart_tag_v1.zip [--nozzle 0.4] [--layer 0.2] [--bed 256,256,256] [--slicer path]
# Windows: --slicer "C:\Program Files\Prusa3D\PrusaSlicer\prusa-slicer-console.exe". Nothing is uploaded anywhere.
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile, datetime

def run(cmd, timeout=600):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, (p.stdout or '') + (p.stderr or '')

def main():
    a = argparse.ArgumentParser(); a.add_argument('zip'); a.add_argument('--nozzle', type=float, default=0.4); a.add_argument('--layer', type=float, default=None)
    a.add_argument('--bed', default='256,256,256'); a.add_argument('--material', default='PLA'); a.add_argument('--slicer', default=None); a.add_argument('--out', default=None)
    o = a.parse_args()
    slicer = o.slicer or shutil.which('prusa-slicer') or shutil.which('prusa-slicer-console') or shutil.which('PrusaSlicer')
    if not slicer: sys.exit('PrusaSlicer was not found. Install it free from prusa3d.com, or pass --slicer with its path.')
    layer = o.layer or round(o.nozzle / 2, 2); bw, bd, bh = [float(v) for v in o.bed.split(',')]
    raw = open(o.zip, 'rb').read(); zsha = hashlib.sha256(raw).hexdigest()
    code, ver = run([slicer, '--help'], 60); version = (ver.strip().splitlines() or ['?'])[0]
    tmp = tempfile.mkdtemp(prefix='nx-slice-'); results = []
    try:
        with zipfile.ZipFile(o.zip) as z:
            bad = z.testzip()
            if bad: sys.exit('The ZIP is damaged at ' + bad)
            names = [n for n in z.namelist() if re.search(r'\.(stl|3mf)$', n, re.I) and not n.startswith('/') and '..' not in n]
            for n in names: z.extract(n, tmp)
        for n in names:
            f = os.path.join(tmp, n); r = {'file': n, 'ok': False, 'problems': []}
            c, info = run([slicer, '--info', f], 300)
            num = lambda k: (lambda m: float(m.group(1)) if m else None)(re.search(r'^' + k + r' = ([-\d.e]+)', info, re.M))
            r['size_mm'] = [num('size_x'), num('size_y'), num('size_z')]; r['facets'] = num('number_of_facets')
            r['manifold'] = bool(re.search(r'^manifold = yes', info, re.M)); r['parts'] = num('number_of_parts')
            if not r['manifold']: r['problems'].append('not manifold (open or broken surface)')
            if None in r['size_mm']: r['problems'].append('the slicer could not read the model')
            else:
                fits = all(x <= y + 1e-6 for x, y in zip(sorted(r['size_mm'][:2]), sorted([bw, bd]))) and r['size_mm'][2] <= bh + 1e-6
                r['fits_bed'] = bool(fits); r['fit_note'] = 'checked as placed and turned 90 degrees on the bed'
                if not fits: r['problems'].append(f'does not fit a {o.bed} mm printer')
            g = os.path.join(tmp, re.sub(r'\W+', '_', n) + '.gcode')
            c, log = run([slicer, '--export-gcode', '--nozzle-diameter', str(o.nozzle), '--layer-height', str(layer), '--first-layer-height', str(layer),
                          '--filament-type', o.material, '--bed-shape', f'0x0,{bw:g}x0,{bw:g}x{bd:g},0x{bd:g}', '--max-print-height', f'{bh:g}',
                          '--center', f'{bw / 2:g},{bd / 2:g}', '--output', g, f], 900)
            if c != 0 or not os.path.exists(g):
                r['problems'].append('slicing failed: ' + log.strip().splitlines()[-1][:200] if log.strip() else 'slicing failed')
            else:
                gc = open(g, errors='replace').read(); layers = gc.count(';LAYER_CHANGE')
                fil = re.search(r'^; filament used \[mm\] = ([\d.]+)', gc, re.M); tm = re.search(r'^; estimated printing time \(normal mode\) = (.+)$', gc, re.M)
                r.update({'layers': layers, 'filament_mm': float(fil.group(1)) if fil else None, 'time': tm.group(1).strip() if tm else None, 'gcode_bytes': len(gc), 'estimates': 'filament and time are slicer estimates, not measured'})
                moves = [ln for ln in gc.split(';LAYER_CHANGE')[1:]]; empty = sum(1 for ln in moves if not re.search(r'^G1 [^\n]*E[\d.]', ln, re.M))
                r['empty_layers'] = empty
                if empty: r['problems'].append(f'{empty} layer(s) print nothing (floating or missing parts)')
                if not re.search(r';TYPE:(Perimeter|External perimeter)', gc): r['problems'].append('no perimeters (walls) in the G-code')
                if r['size_mm'][2]:
                    want = r['size_mm'][2] / layer; r['layers_expected'] = round(want)
                    if abs(layers - want) > max(2, 0.05 * want): r['problems'].append(f'{layers} layers but about {round(want)} expected: parts may be missing')
                if layers == 0: r['problems'].append('no layers were made')
                warn = []; m = re.search(r'Detected print stability issues:(.*?)(Consider enabling supports\.|Slicing result|$)', log, re.S)
                if m:
                    stem = os.path.splitext(os.path.basename(n))[0]; kinds = [ln.strip() for ln in m.group(1).splitlines() if ln.strip() and ln.strip() != stem and not re.search(r'\.(stl|3mf|obj)$', ln.strip(), re.I)]
                    warn.append('print stability: ' + ', '.join(kinds) + ('. Supports needed.' if m.group(2).startswith('Consider') else ''))
                r['warnings'] = warn; r['supports_needed'] = any('Supports needed' in w for w in warn)
                for w in re.findall(r'(?im)^.*(empty layer|object.+outside).*$', log): r['problems'].append(w.strip()[:200])
            r['ok'] = not r['problems']; results.append(r)
    finally: shutil.rmtree(tmp, ignore_errors=True)
    rep = {'tool': 'NEXORA slice-check 1', 'slicer': version, 'zip': os.path.basename(o.zip), 'zip_sha256': zsha, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
           'profile': {'nozzle': o.nozzle, 'layer': layer, 'material': o.material, 'bed': o.bed}, 'files': results, 'ok': bool(results) and all(r['ok'] for r in results), 'supports_needed': any(r.get('supports_needed') for r in results)}
    out = o.out or os.path.splitext(o.zip)[0] + '-SLICER-REPORT.json'; json.dump(rep, open(out, 'w'), indent=1)
    for r in results: print(('OK   ' if r['ok'] else 'FAIL ') + r['file'] + f": {r.get('layers')} layers, {r.get('filament_mm')} mm filament, {r.get('time')}" + ('' if r['ok'] else ' - ' + '; '.join(r['problems'])) + (' WARNING ' + '; '.join(r['warnings']) if r.get('warnings') else ''))
    print(('ALL SLICED OK' if rep['ok'] else 'PROBLEMS FOUND') + ' -> ' + out); sys.exit(0 if rep['ok'] else 1)

if __name__ == '__main__': main()
