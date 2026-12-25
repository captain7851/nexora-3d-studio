#!/usr/bin/env python3
# NEXORA 3D STUDIO v17k.4 — optional local AI companion service. Python 3.8+ standard library only.
#   python ai/server/app.py                 serves NEXORA at http://127.0.0.1:8777/ plus the AI API at /api/...
#   python ai/server/app.py --port 8778     another port
#   python ai/server/app.py --test-provider adds the "Test pyramid (not AI)" provider, for tests only
# It listens on this computer only (127.0.0.1). The page and the API share one address, so the browser needs no
# cross-site access and other websites cannot use it. Nothing here runs shell commands from requests, installs
# anything or downloads anything; a provider downloads its own model weights only when the person runs it.
import argparse, json, mimetypes, os, signal, sys, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import security as S
from jobs import Jobs
from schemas import advance, public, BadTransition
from providers.triposr import TripoSR

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))  # the NEXORA folder
BLOCKED = ('.git', 'ai/server', 'tests', 'scripts', '__pycache__')
mimetypes.add_type('application/wasm', '.wasm'); mimetypes.add_type('text/javascript', '.js'); mimetypes.add_type('text/javascript', '.mjs')

def make_handler(cfg):
    class H(BaseHTTPRequestHandler):
        server_version = 'NEXORA-local'; sys_version = ''
        def log_message(self, fmt, *a):
            if cfg['verbose']: sys.stderr.write('  ' + (fmt % a) + '\n')
        def _send(self, code, body=b'', ctype='application/json', extra=None):
            if isinstance(body, (dict, list)): body = json.dumps(body).encode()
            elif isinstance(body, str): body = body.encode()
            self.send_response(code)
            self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
            self.send_header('X-Content-Type-Options', 'nosniff'); self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Cache-Control', 'no-store' if ctype == 'application/json' else 'no-cache')
            for k, v in (extra or {}).items(): self.send_header(k, v)
            self.end_headers()
            if self.command != 'HEAD': self.wfile.write(body)
        def _err(self, code, msg, err_code=None): self._send(code, {'error': {'code': err_code or 'BAD_INPUT', 'message': msg}})
        def _gate(self):
            bad = S.check_request(self.headers, self.command, cfg['port'], cfg['token'])
            if bad: self._err(bad[0], bad[1], 'FORBIDDEN'); return False
            return True
        def _body(self, limit):
            n = int(self.headers.get('Content-Length') or 0)
            if n > limit: self._err(413, f'too large (limit {limit // 1048576} MB)', 'TOO_LARGE'); return None
            return self.rfile.read(n) if n else b''

        def do_HEAD(self): self.do_GET()
        def do_GET(self):
            u = urlparse(self.path); p = u.path
            if p.startswith('/api/'):
                if not self._gate(): return
                if p == '/api/session':  # same-origin pages only (the gate refused other origins); other sites cannot read this
                    return self._send(200, {'token': cfg['token'], 'service': 'nexora-local-ai', 'version': 'v17k.4'})
                if p == '/api/health':
                    return self._send(200, {'ok': True, 'providers': [pr.describe() for pr in cfg['providers'].values()]})
                parts = p.strip('/').split('/')
                if len(parts) >= 3 and parts[1] == 'jobs':
                    j = cfg['jobs'].get(parts[2])
                    if not j: return self._err(404, 'no such job', 'NOT_FOUND')
                    if len(parts) == 4 and parts[3] == 'result':
                        r = cfg['jobs'].result(parts[2])
                        if not r: return self._err(409, 'no result yet', 'NO_OUTPUT')
                        return self._send(200, r['bytes'], 'application/octet-stream', {'Content-Disposition': f'attachment; filename="{S.safe_name(r.get("name"), "model." + (r.get("format") or "bin"))}"'})
                    return self._send(200, j)
                return self._err(404, 'unknown address', 'NOT_FOUND')
            # static NEXORA files (same origin as the API)
            if (self.headers.get('Host') or '').lower() not in S.allowed_hosts(cfg['port']): return self._err(421, 'wrong host', 'FORBIDDEN')
            rel = p.lstrip('/') or 'index.html'
            if rel.endswith('/'): rel += 'index.html'
            if any(rel == b or rel.startswith(b + '/') for b in BLOCKED) or '/.' in '/' + rel: return self._err(404, 'not found', 'NOT_FOUND')
            f = os.path.join(ROOT, rel)
            if not S.inside(ROOT, f) or not os.path.isfile(f): return self._err(404, 'not found', 'NOT_FOUND')
            with open(f, 'rb') as fh: data = fh.read()
            self._send(200, data, mimetypes.guess_type(f)[0] or 'application/octet-stream')

        def do_POST(self):
            if not self._gate(): return
            u = urlparse(self.path); p = u.path; q = parse_qs(u.query)
            if p == '/api/jobs':
                prov = (q.get('provider') or [''])[0]; ctype = (self.headers.get('Content-Type') or '').split(';')[0].strip().lower()
                opts = {}
                try: opts = json.loads((q.get('options') or ['{}'])[0])
                except Exception: return self._err(400, 'options must be JSON')
                if ctype.startswith('image/'):
                    data = self._body(S.MAX_UPLOAD)
                    if data is None: return
                    mime = S.sniff_image(data)
                    if not mime: return self._err(415, 'only PNG, JPEG or WebP pictures are accepted')
                    job, err = cfg['jobs'].submit(prov, 'image', {'bytes': data, 'mime': mime}, opts)
                elif ctype == 'application/json':
                    raw = self._body(64 * 1024)
                    if raw is None: return
                    try: body = json.loads(raw or b'{}')
                    except Exception: return self._err(400, 'body must be JSON')
                    text = str(body.get('text') or '').strip()
                    if not text: return self._err(400, 'write what to make')
                    if len(text) > S.MAX_TEXT: return self._err(413, f'text over {S.MAX_TEXT} characters', 'TOO_LARGE')
                    job, err = cfg['jobs'].submit(prov, 'text', {'text': text}, {**opts, **(body.get('options') or {})})
                else:
                    return self._err(415, 'send a picture (image/png, image/jpeg, image/webp) or JSON {"text": ...}')
                if err: return self._err(err[0], err[1], 'UNSUPPORTED' if err[0] == 400 else 'NOT_FOUND')
                return self._send(202, job)
            parts = p.strip('/').split('/')
            if len(parts) == 4 and parts[1] == 'jobs' and parts[3] == 'validation':
                # NEXORA in the browser reports its own mesh check; only then is a job completed
                raw = self._body(64 * 1024)
                if raw is None: return
                try: v = json.loads(raw or b'{}')
                except Exception: return self._err(400, 'body must be JSON')
                j = cfg['jobs'].jobs.get(parts[2])
                if not j: return self._err(404, 'no such job', 'NOT_FOUND')
                try:
                    if v.get('ok') is True: advance(j, 'completed', validation={'ok': True, 'detail': str(v.get('detail', ''))[:500], 'triangles': v.get('triangles'), 'sizeMM': v.get('sizeMM')})
                    else: advance(j, 'failed', validation={'ok': False, 'detail': str(v.get('detail', ''))[:500]}, error={'code': 'VALIDATION_FAILED', 'message': 'the model did not pass NEXORA\'s checks: ' + str(v.get('detail', ''))[:300]})
                except BadTransition as e: return self._err(409, f'job cannot change now ({e})', 'CONFLICT')
                return self._send(200, public(j))
            return self._err(404, 'unknown address', 'NOT_FOUND')

        def do_DELETE(self):
            if not self._gate(): return
            parts = urlparse(self.path).path.strip('/').split('/')
            if len(parts) == 3 and parts[1] == 'jobs':
                j = cfg['jobs'].cancel(parts[2])
                return self._send(200, j) if j else self._err(404, 'no such job', 'NOT_FOUND')
            return self._err(404, 'unknown address', 'NOT_FOUND')

        def do_PUT(self): self._err(405, 'not allowed', 'FORBIDDEN')
        def do_OPTIONS(self): self._err(405, 'not allowed', 'FORBIDDEN')  # no CORS: other websites get nothing
    return H

def main(argv=None):
    a = argparse.ArgumentParser(description='NEXORA local AI service (this computer only)')
    a.add_argument('--host', default='127.0.0.1'); a.add_argument('--port', type=int, default=8777)
    a.add_argument('--test-provider', action='store_true'); a.add_argument('--verbose', action='store_true')
    args = a.parse_args(argv)
    S.loopback_only(args.host)
    providers = {p.id: p for p in [TripoSR()]}
    if args.test_provider:
        from providers.test_shape import TestShape; t = TestShape(); providers[t.id] = t
    cfg = {'port': args.port, 'token': S.new_token(), 'providers': providers, 'verbose': args.verbose}
    cfg['jobs'] = Jobs(providers)
    srv = ThreadingHTTPServer((args.host, args.port), make_handler(cfg)); srv.daemon_threads = True
    def stop(*_):
        threading.Thread(target=srv.shutdown, daemon=True).start()
    signal.signal(signal.SIGINT, stop)
    try: signal.signal(signal.SIGTERM, stop)
    except Exception: pass
    print(f'NEXORA is running at http://127.0.0.1:{args.port}/  (this computer only; Ctrl+C to stop)', flush=True)
    for p in providers.values(): print(f'  {p.name}: {p.health()["detail"]}', flush=True)
    try: srv.serve_forever()
    finally:
        cfg['jobs'].shutdown(); srv.server_close(); print('NEXORA local AI service stopped.', flush=True)

if __name__ == '__main__': main()
