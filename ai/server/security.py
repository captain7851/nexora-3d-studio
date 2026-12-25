# NEXORA 3D STUDIO v17k.4 — security checks for the optional local AI companion service.
# The service binds to 127.0.0.1 only. Every API request must:
#   - name this service in its Host header (stops DNS-rebinding pages from reaching it under another name);
#   - come from this service's own origin when it carries an Origin header (stops other websites, including a
#     GitHub Pages copy, from driving it from the person's browser);
#   - carry the session token for anything that changes state (POST/DELETE). The token is made fresh at each start,
#     kept only in memory and handed to the page this service serves, never written to the repository.
import hmac, os, re, secrets

MAX_UPLOAD = 20 * 1024 * 1024            # 20 MB per picture
MAX_TEXT = 2000                          # characters in a text prompt
IMAGE_MAGIC = {b'\x89PNG\r\n\x1a\n': 'image/png', b'\xff\xd8\xff': 'image/jpeg', b'RIFF': 'image/webp'}

def new_token(): return secrets.token_urlsafe(32)

def loopback_only(host):
    if host not in ('127.0.0.1', 'localhost', '::1'):
        raise SystemExit(f'Refusing to listen on {host}: the NEXORA AI service only listens on this computer (127.0.0.1). '
                         'To use it from another computer, use a private tunnel you control, never an open port.')

def allowed_hosts(port): return {f'127.0.0.1:{port}', f'localhost:{port}', f'[::1]:{port}'}

def check_request(headers, method, port, token):
    """Returns None if the request may proceed, or (status, message)."""
    host = (headers.get('Host') or '').lower()
    if host not in allowed_hosts(port): return (421, 'wrong host')
    origin = headers.get('Origin')
    if origin is not None and origin.lower() not in {f'http://{h}' for h in allowed_hosts(port)}: return (403, 'other websites may not use this service')
    if method in ('POST', 'PUT', 'DELETE'):
        got = headers.get('X-Nexora-Token') or ''
        if not got or not hmac.compare_digest(got, token): return (401, 'missing or wrong session token')
        if origin is None and (headers.get('Sec-Fetch-Site') or 'same-origin') not in ('same-origin', 'none'): return (403, 'cross-site request refused')
    return None

def sniff_image(data):
    for magic, mime in IMAGE_MAGIC.items():
        if data.startswith(magic) and (mime != 'image/webp' or data[8:12] == b'WEBP'): return mime
    return None

SAFE = re.compile(r'[^A-Za-z0-9._-]+')
def safe_name(name, default='file'):
    base = os.path.basename(str(name or '')).strip().replace('..', '')
    base = SAFE.sub('_', base)[:80].strip('._')
    return base or default

def inside(root, path):
    root = os.path.realpath(root); p = os.path.realpath(path)
    return p == root or p.startswith(root + os.sep)
