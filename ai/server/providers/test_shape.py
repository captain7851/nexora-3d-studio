# NEXORA 3D STUDIO v17k.4 — a TEST provider for the local AI service's own tests. It is NOT AI: it returns a small
# closed pyramid as an STL so the service, job states, cancellation and the browser's validation can be tested
# without a GPU. It is registered only with `--test-provider`, its kind is 'template', and its name says "not AI".
import struct, time
from .base import Provider

def pyramid_stl(size=20.0):
    s, h = size / 2, size
    v = [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0), (0, 0, h)]
    tris = [(0, 2, 1), (0, 3, 2), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]
    out = bytearray(b'NEXORA test pyramid (not AI)'.ljust(80, b' ')) + struct.pack('<I', len(tris))
    for a, b, c in tris:
        out += struct.pack('<3f', 0, 0, 0)
        for i in (a, b, c): out += struct.pack('<3f', *v[i])
        out += b'\0\0'
    return bytes(out)

class TestShape(Provider):
    id = 'test-shape'; name = 'Test pyramid (not AI, for tests only)'; kind = 'template'; model_id = 'nexora-test-pyramid'; model_version = '1'
    licence = {'code': 'NEXORA', 'weights': 'none', 'sell': 'test output only'}
    def health(self): return {'ok': True, 'detail': 'test provider: returns a fixed pyramid, not an AI model'}
    def capabilities(self): return {'image': True, 'text': True, 'formats': ['stl'], 'maxImageMB': 20}
    def _make(self, options, progress, cancelled):
        steps = int(options.get('steps', 5)); delay = float(options.get('delay', 0.05))
        for i in range(steps):
            if cancelled(): return None
            progress({'step': 'test', 'fraction': (i + 1) / steps}); time.sleep(delay)
        if options.get('fail'): raise RuntimeError('test failure requested')
        if options.get('empty'): return {'bytes': b'', 'format': 'stl'}
        return {'bytes': pyramid_stl(), 'format': 'stl', 'name': 'test-pyramid.stl', 'modelId': self.model_id}
    def generate_from_image(self, data, mime, options, progress, cancelled): return self._make(options, progress, cancelled)
    def generate_from_text(self, text, options, progress, cancelled): return self._make(options, progress, cancelled)
