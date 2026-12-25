# NEXORA 3D STUDIO v17k.4 — security and job tests for the optional local AI service (ai/server/app.py).  python tests/ai-security-test.py
# Starts the service with the test provider (a fixed pyramid, clearly not AI) on a free port and checks security,
# job states, cancellation, validation hand-off, honest "not available" for TripoSR without a GPU, and clean shutdown.
import http.client, json, os, signal, socket, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.join(HERE, '..', 'ai', 'server', 'app.py')
rows = []
def test(name, ok, detail=''): rows.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name + (': ' + str(detail) if detail != '' else ''))
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
proc = subprocess.Popen([sys.executable, '-I', APP, '--port', str(PORT), '--test-provider'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
first = proc.stdout.readline()

def req(method, path, body=None, headers=None, host=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=20)
    h = {'Host': host or f'127.0.0.1:{PORT}', **(headers or {})}
    c.request(method, path, body=body, headers=h); r = c.getresponse(); data = r.read(); c.close()
    try: j = json.loads(data)
    except Exception: j = None
    return r.status, j, data, dict(r.getheaders())

try:
    test('starts on this computer only', 'http://127.0.0.1:' in first, first.strip())
    st, j, _, _ = req('GET', '/api/health'); test('health lists providers', st == 200 and {p['id'] for p in j['providers']} >= {'triposr-local', 'test-shape'})
    tri = next(p for p in j['providers'] if p['id'] == 'triposr-local')
    test('TripoSR honestly reports it is not available here', tri['health']['ok'] is False and tri['health']['detail'], tri['health']['detail'])
    test('test provider is labelled not AI', next(p for p in j['providers'] if p['id'] == 'test-shape')['kind'] == 'template')
    st, j, _, _ = req('GET', '/api/session'); TOKEN = (j or {}).get('token', ''); test('same-origin page gets a session token', st == 200 and len(TOKEN) > 30)
    T = {'X-Nexora-Token': TOKEN}
    st, _, data, hd = req('GET', '/'); test('serves the NEXORA page itself (same origin as the API)', st == 200 and b'<html' in data.lower() and 'html' in hd.get('Content-Type', ''))
    st, _, _, hd = req('GET', '/manifold-wasm.js'); test('serves app files with JavaScript type', st == 200 and 'javascript' in hd.get('Content-Type', ''))
    for path in ['/ai/server/app.py', '/ai/server/security.py', '/.git/config', '/tests/run-tests.mjs', '/scripts/hardware-probe.py', '/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/.gitignore']:
        st, _, _, _ = req('GET', path); test(f'blocks {path}', st == 404, st)
    st, _, _, _ = req('GET', '/api/health', host='evil.example:80'); test('refuses a foreign Host header (DNS rebinding)', st == 421, st)
    st, _, _, _ = req('GET', '/api/session', headers={'Origin': 'https://captain7851.github.io'}); test('refuses another website (even our own GitHub Pages)', st == 403, st)
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'cube'}), {'Content-Type': 'application/json'}); test('refuses a job without the token', st == 401, st)
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'cube'}), {'Content-Type': 'application/json', 'X-Nexora-Token': 'wrong'}); test('refuses a wrong token', st == 401, st)
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'cube'}), {'Content-Type': 'application/json', 'Origin': 'http://evil.example', **T}); test('refuses a foreign origin even with the token', st == 403, st)
    st, _, _, hd = req('OPTIONS', '/api/jobs'); test('no CORS for other websites', st == 405 and not any(k.lower().startswith('access-control') for k in hd), st)
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', b'#!/bin/sh\nrm -rf /', {'Content-Type': 'image/png', **T}); test('refuses a fake picture (checks the bytes, not the label)', st == 415, st)
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', b'x' * 100, {'Content-Type': 'application/x-sh', **T}); test('refuses other file types', st == 415, st)
    # announce a 21 MB picture: the service must answer 413 without reading it (raw socket, since it closes early)
    sk = socket.create_connection(('127.0.0.1', PORT), timeout=10)
    sk.sendall(f'POST /api/jobs?provider=test-shape HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nContent-Type: image/png\r\nX-Nexora-Token: {TOKEN}\r\nContent-Length: {21 * 1024 * 1024}\r\n\r\n'.encode() + b'\x89PNG\r\n\x1a\n')
    head = sk.recv(200).decode(errors='replace'); sk.close()
    test('refuses pictures over 20 MB without reading them', ' 413 ' in head.split('\r\n')[0], head.split('\r\n')[0])
    st, _, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'x' * 2500}), {'Content-Type': 'application/json', **T}); test('refuses text over 2000 characters', st == 413, st)
    st, _, _, _ = req('POST', '/api/jobs?provider=nope', json.dumps({'text': 'cube'}), {'Content-Type': 'application/json', **T}); test('unknown provider is a clear 404', st == 404, st)
    st, j, _, _ = req('POST', '/api/jobs?provider=triposr-local', json.dumps({'text': 'cube'}), {'Content-Type': 'application/json', **T}); test('TripoSR refuses words (it only takes pictures)', st == 400, (st, j))

    def wait(jid, states, limit=10):
        t0 = time.time()
        while time.time() - t0 < limit:
            st, j, _, _ = req('GET', f'/api/jobs/{jid}')
            if j and j['state'] in states: return j
            time.sleep(0.05)
        return j
    # full life of a job: generating -> validating (service done) -> NEXORA checks the mesh -> completed
    st, j, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'a pyramid'}), {'Content-Type': 'application/json', **T})
    test('job accepted', st == 202 and j['state'] in ('queued', 'generating'), (st, j and j['state']))
    j = wait(j['id'], {'validating', 'failed'}); test('service finishes into "validating", not "completed"', j['state'] == 'validating', j['state'])
    st, _, data, _ = req('GET', f"/api/jobs/{j['id']}/result"); test('result is the STL file', st == 200 and len(data) == 84 + 6 * 50, len(data))
    st, j2, _, _ = req('POST', f"/api/jobs/{j['id']}/validation", json.dumps({'ok': True, 'detail': 'closed, 6 triangles', 'triangles': 6}), {'Content-Type': 'application/json', **T})
    test('completes only after NEXORA passes the mesh', st == 200 and j2['state'] == 'completed' and j2['validation']['ok'] is True, j2 and j2['state'])
    states = [h['state'] for h in j2['history']]; test('job history in order', states == ['queued', 'generating', 'validating', 'completed'], states)
    test('job has every field', all(k in j2 for k in ('id', 'providerId', 'modelId', 'modelVersion', 'inputType', 'startedAt', 'finishedAt', 'progress', 'output', 'validation', 'error')))
    st, _, _, _ = req('POST', f"/api/jobs/{j['id']}/validation", json.dumps({'ok': False}), {'Content-Type': 'application/json', **T}); test('a finished job cannot change again', st == 409, st)
    # a mesh that fails NEXORA's check makes the job fail, with the reason
    st, j, _, _ = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'x'}), {'Content-Type': 'application/json', **T}); wait(j['id'], {'validating'})
    st, j2, _, _ = req('POST', f"/api/jobs/{j['id']}/validation", json.dumps({'ok': False, 'detail': '12 open edges'}), {'Content-Type': 'application/json', **T})
    test('failed validation fails the job with the reason', j2['state'] == 'failed' and j2['error']['code'] == 'VALIDATION_FAILED' and '12 open edges' in j2['error']['message'])
    # provider failure and empty output
    st, j, _, _ = req('POST', '/api/jobs?provider=test-shape&options=' + '%7B%22fail%22%3Atrue%7D', json.dumps({'text': 'x'}), {'Content-Type': 'application/json', **T})
    j = wait(j['id'], {'failed', 'validating'}); test('provider error becomes a failed job with a message', j['state'] == 'failed' and j['error']['code'] == 'PROVIDER_FAILED', j['error'])
    st, j, _, _ = req('POST', '/api/jobs?provider=test-shape&options=' + '%7B%22empty%22%3Atrue%7D', json.dumps({'text': 'x'}), {'Content-Type': 'application/json', **T})
    j = wait(j['id'], {'failed', 'validating'}); test('empty output is never passed on', j['state'] == 'failed' and j['error']['code'] == 'NO_OUTPUT', j['error'])
    # cancellation during generation
    st, j, _, _ = req('POST', '/api/jobs?provider=test-shape&options=' + '%7B%22steps%22%3A100%2C%22delay%22%3A0.05%7D', json.dumps({'text': 'slow'}), {'Content-Type': 'application/json', **T})
    time.sleep(0.3); st, c, _, _ = req('DELETE', f"/api/jobs/{j['id']}", headers=T)
    j = wait(j['id'], {'cancelled', 'failed', 'validating'}); test('cancel stops a running job', j['state'] == 'cancelled', j['state'])
    st, _, _, _ = req('DELETE', f"/api/jobs/{j['id']}"); test('cancel needs the token', st == 401, st)
    # TripoSR with a real picture: refuses honestly here (no GPU), never returns a stand-in shape
    png = b'\x89PNG\r\n\x1a\n' + b'\0' * 64
    st, j, _, _ = req('POST', '/api/jobs?provider=triposr-local', png, {'Content-Type': 'image/png', **T}); j = wait(j['id'], {'failed', 'validating'})
    test('TripoSR without a GPU fails as NOT_AVAILABLE, no stand-in model', j['state'] == 'failed' and j['error']['code'] == 'NOT_AVAILABLE' and j['output'] is None, j['error'])
    r = subprocess.run([sys.executable, '-I', APP, '--host', '0.0.0.0', '--port', '0'], capture_output=True, text=True, timeout=20)
    test('refuses to listen on the network (0.0.0.0)', r.returncode != 0 and 'only listens on this computer' in (r.stdout + r.stderr))
finally:
    proc.send_signal(signal.SIGINT)
    try: out, _ = proc.communicate(timeout=15)
    except subprocess.TimeoutExpired: proc.kill(); out = ''
    test('clean shutdown on Ctrl+C', 'stopped' in (out or ''), proc.returncode)
print(f'{sum(rows)}/{len(rows)} passed'); sys.exit(0 if all(rows) else 1)
