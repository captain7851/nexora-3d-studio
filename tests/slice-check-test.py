# tools/slice-check.py must catch bad files, not only pass good ones. python tests/slice-check-test.py
import os, struct, subprocess, sys, tempfile, zipfile, json
HERE = os.path.dirname(os.path.abspath(__file__)); TOOL = os.path.join(HERE, '..', 'tools', 'slice-check.py'); rows = []
def test(n, ok, d=''): rows.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (': ' + str(d)[:160] if d != '' else ''))
def stl(tris):
    b = bytearray(80) + struct.pack('<I', len(tris))
    for t in tris: b += struct.pack('<3f', 0, 0, 0) + b''.join(struct.pack('<3f', *v) for v in t) + b'\0\0'
    return bytes(b)
def box(w, d, h):
    v = [(0,0,0),(w,0,0),(w,d,0),(0,d,0),(0,0,h),(w,0,h),(w,d,h),(0,d,h)]
    f = [(0,2,1),(0,3,2),(4,5,6),(4,6,7),(0,1,5),(0,5,4),(1,2,6),(1,6,5),(2,3,7),(2,7,6),(3,0,4),(3,4,7)]
    return [tuple(v[i] for i in t) for t in f]
def run(name, files):
    d = tempfile.mkdtemp(); z = os.path.join(d, name + '.zip')
    with zipfile.ZipFile(z, 'w') as zf:
        for n, data in files.items(): zf.writestr(n, data)
    p = subprocess.run([sys.executable, TOOL, z], capture_output=True, text=True, timeout=900)
    return p.returncode, p.stdout, json.load(open(os.path.splitext(z)[0] + '-SLICER-REPORT.json'))
c, out, r = run('good', {'STL/box.stl': stl(box(20, 20, 10)), 'README.txt': 'x'})
test('a closed 20 x 20 x 10 mm box slices OK, about 50 layers', c == 0 and abs(r['files'][0]['layers'] - 50) <= 2, out.strip()[-120:])
c, out, r = run('open', {'STL/open.stl': stl(box(20, 20, 10)[:-2]), 'README.txt': 'x'})
test('a box with a missing side (open surface) is caught', c != 0 and not r['ok'], out.strip()[-160:])
c, out, r = run('huge', {'STL/huge.stl': stl(box(400, 50, 10)), 'README.txt': 'x'})
test('a 400 mm part on a 256 mm printer is caught', c != 0 and any('does not fit' in p for p in r['files'][0]['problems']), r['files'][0]['problems'])
print(f'\n{sum(rows)} passed, {len(rows) - sum(rows)} failed'); sys.exit(0 if all(rows) else 1)
