# NEXORA 3D STUDIO v17k.4 — TripoSR provider for the local AI service (picture -> 3D). STATUS: written, NOT yet run on
# a real GPU. It stays "not available" until TripoSR, PyTorch with CUDA and an NVIDIA card with about 6 GB VRAM are
# present. Nothing is installed or downloaded automatically: the person installs TripoSR themselves (see
# docs/LOCAL-AI.md); its weights (stabilityai/TripoSR, MIT) download on the first real run only.
import io, os
from .base import Provider, ProviderUnavailable

def _free_ram_gb():
    try:
        import psutil; return psutil.virtual_memory().available / 1024 ** 3
    except Exception:
        try:
            for l in open('/proc/meminfo'):
                if l.startswith('MemAvailable'): return int(l.split()[1]) / 1024 ** 2
        except Exception: return None
    return None

class TripoSR(Provider):
    id = 'triposr-local'; name = 'TripoSR on this computer'; kind = 'ai'; model_id = 'stabilityai/TripoSR'; model_version = None
    licence = {'code': 'MIT', 'weights': 'MIT', 'sell': 'Selling the models and prints is allowed (MIT).'}
    MIN_VRAM_GB = 6

    def __init__(self): self._model = None; self._why = None

    def _check(self):
        try:
            import torch
        except Exception:
            return 'PyTorch is not installed'
        if not torch.cuda.is_available(): return 'no NVIDIA GPU with CUDA is available to PyTorch'
        vram = torch.cuda.get_device_properties(0).total_memory / 1024 ** 3
        if vram < self.MIN_VRAM_GB: return f'the GPU has {vram:.1f} GB; TripoSR needs about {self.MIN_VRAM_GB} GB'
        free = _free_ram_gb()
        if free is not None and free < 4: return f'only {free:.1f} GB of system memory is free; close other programs first (TripoSR needs about 4 GB free to load)'
        try:
            import tsr  # noqa: F401  (TripoSR's own package, from its GitHub repository)
        except Exception:
            return 'TripoSR is not installed (see docs/LOCAL-AI.md)'
        return None

    def health(self):
        why = self._check()
        return {'ok': why is None, 'detail': 'ready' if why is None else why}

    def capabilities(self): return {'image': True, 'text': False, 'formats': ['glb'], 'maxImageMB': 20}

    def _load(self):
        if self._model is None:
            from tsr.system import TSR
            m = TSR.from_pretrained('stabilityai/TripoSR', config_name='config.yaml', weight_name='model.ckpt')
            m.renderer.set_chunk_size(8192); m.to('cuda:0'); self._model = m
        return self._model

    def generate_from_image(self, data, mime, options, progress, cancelled):
        why = self._check()
        if why: raise ProviderUnavailable(why)
        import torch
        from PIL import Image
        from tsr.utils import remove_background, resize_foreground
        import rembg
        progress({'step': 'preprocessing', 'fraction': 0.05})
        img = Image.open(io.BytesIO(data)).convert('RGBA')
        img = resize_foreground(remove_background(img, rembg.new_session()), 0.85)
        arr = img.convert('RGB')
        if cancelled(): return None
        progress({'step': 'loading model', 'fraction': 0.2}); model = self._load()
        if cancelled(): return None
        progress({'step': 'generating', 'fraction': 0.4})
        with torch.no_grad(): codes = model([arr], device='cuda:0')
        if cancelled(): return None
        progress({'step': 'extracting mesh', 'fraction': 0.8})
        res = int(options.get('resolution', 256))
        mesh = model.extract_mesh(codes, True, resolution=max(128, min(res, 320)))[0]
        glb = mesh.export(file_type='glb')  # keeps TripoSR's vertex colours; NEXORA's GLB reader turns them into print colours
        torch.cuda.empty_cache()
        return {'bytes': glb, 'format': 'glb', 'name': 'triposr.glb', 'modelId': self.model_id}
