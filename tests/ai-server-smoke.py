# NEXORA 3D STUDIO v17k.4 — quick smoke test of the local AI service: start, serve the app, list providers, run one
# test job to the hand-off, cancel one, stop cleanly.  python tests/ai-server-smoke.py   (full checks: ai-security-test.py)
import http.client, json, os, signal, socket, subprocess, sys, time
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ai', 'server', 'app.py')
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
p = subprocess.Popen([sys.executable, '-I', APP, '--port', str(PORT), '--test-provider'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); p.stdout.readline()
def req(m, path, body=None, h=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=10); c.request(m, path, body=body, headers={'Host': f'127.0.0.1:{PORT}', **(h or {})}); r = c.getresponse(); d = r.read(); c.close()
    try: return r.status, json.loads(d)
    except Exception: return r.status, d
ok = []
try:
    st, page = req('GET', '/'); ok.append(st == 200 and b'NEXORA' in page)
    st, h = req('GET', '/api/health'); ok.append(st == 200 and len(h['providers']) >= 2)
    T = {'X-Nexora-Token': req('GET', '/api/session')[1]['token'], 'Content-Type': 'application/json'}
    st, j = req('POST', '/api/jobs?provider=test-shape', json.dumps({'text': 'pyramid'}), T)
    for _ in range(100):
        st, j = req('GET', f"/api/jobs/{j['id']}")
        if j['state'] in ('validating', 'failed'): break
        time.sleep(0.05)
    ok.append(j['state'] == 'validating')
    st, j = req('POST', '/api/jobs?provider=test-shape&options=%7B%22steps%22%3A100%7D', json.dumps({'text': 'slow'}), T); time.sleep(0.2)
    req('DELETE', f"/api/jobs/{j['id']}", h=T); time.sleep(0.3); ok.append(req('GET', f"/api/jobs/{j['id']}")[1]['state'] == 'cancelled')
finally:
    p.send_signal(signal.SIGINT); out = p.communicate(timeout=15)[0]; ok.append('stopped' in out)
names = ['serves the app', 'lists providers', 'test job reaches the hand-off', 'cancel works', 'clean stop']
for n, o in zip(names, ok): print(('PASS ' if o else 'FAIL ') + n)
print(f'{sum(ok)}/{len(names)} passed'); sys.exit(0 if all(ok) and len(ok) == len(names) else 1)
