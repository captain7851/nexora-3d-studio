# Static file server that compresses like real hosting (GitHub Pages sends gzip). For performance tests only.
# python tests/gzip-server.py [port] [folder]
import gzip, http.server, io, os, sys
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
ROOT = sys.argv[2] if len(sys.argv) > 2 else os.getcwd()
ZIP = ('.js', '.mjs', '.html', '.css', '.json', '.svg', '.wasm', '.webmanifest', '.txt')
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def send_head(s):
        path = s.translate_path(s.path)
        if os.path.isfile(path) and path.endswith(ZIP) and 'gzip' in s.headers.get('Accept-Encoding', ''):
            data = gzip.compress(open(path, 'rb').read(), 6)
            s.send_response(200); s.send_header('Content-Type', s.guess_type(path)); s.send_header('Content-Encoding', 'gzip')
            s.send_header('Content-Length', str(len(data))); s.send_header('Cache-Control', 'max-age=600'); s.end_headers()
            return io.BytesIO(data)
        return super().send_head()
H.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'})
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
