# NEXORA 3D STUDIO v17k.4 — base class for providers that run inside the local AI service.
# A provider turns a picture or words into a 3D file (GLB/OBJ/STL bytes). It must:
#   - say honestly what it can do (capabilities) and whether it is installed (health);
#   - check `cancelled()` often and stop when it is true;
#   - never return a placeholder shape as if a model made it.
class ProviderUnavailable(Exception): pass
class Unsupported(Exception): pass

class Provider:
    id = 'base'; name = 'Base provider'; kind = 'ai'; model_id = None; model_version = None
    licence = {'code': 'unknown', 'weights': 'unknown', 'sell': 'unknown'}
    def health(self): return {'ok': False, 'detail': 'not implemented'}
    def capabilities(self): return {'image': False, 'text': False, 'formats': []}
    def generate_from_image(self, data, mime, options, progress, cancelled): raise Unsupported(f'{self.name} cannot make a model from a picture')
    def generate_from_text(self, text, options, progress, cancelled): raise Unsupported(f'{self.name} cannot make a model from words')
    def dispose(self): pass
    def describe(self):
        return {'id': self.id, 'name': self.name, 'kind': self.kind, 'modelId': self.model_id, 'modelVersion': self.model_version,
                'licence': self.licence, 'capabilities': self.capabilities(), 'health': self.health()}
