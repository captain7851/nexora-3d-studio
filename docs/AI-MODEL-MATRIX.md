# Free AI 3D models: compatibility and licence matrix (v17k.4, checked 25 Dec 2026)

Status words: **candidate** = researched only. **provider written** = NEXORA code exists but has never run on a real GPU.
**tested** = ran on a real machine and its output passed NEXORA's checks. Nothing on this page is "tested" yet.

| | TripoSR | Microsoft TRELLIS | Microsoft TRELLIS.2-4B | Tencent Hunyuan3D-2.1 |
|---|---|---|---|---|
| Official repository | github.com/VAST-AI-Research/TripoSR | github.com/microsoft/TRELLIS | github.com/microsoft/TRELLIS.2 | github.com/Tencent-Hunyuan/Hunyuan3D-2.1 |
| Code licence | MIT | MIT (most code; some submodules differ) | MIT (nvdiffrast has its own licence) | Tencent Hunyuan community licence |
| Weights licence | MIT (stabilityai/TripoSR) | MIT per the README, but see the warning below | MIT per the model card | Tencent Hunyuan community licence; the download is gated and blocked in the EU |
| Training data | curated Objaverse subset, CC-BY models | TRELLIS-500K | not checked | Objaverse-XL subset |
| Commercial use | allowed (MIT); Stability AI's release names commercial use | **unclear**: repo says MIT, project page says research only | MIT per model card; not checked further | not licensed in the EU, the UK or South Korea; other terms apply elsewhere |
| Picture to 3D | yes | yes | yes | yes |
| Words to 3D | no | yes (text models are weaker, by its own README) | no (image model) | not in the released pipeline |
| GPU memory (its own figure) | about 6 GB | at least 16 GB | at least 24 GB | 10 GB shape, 21 GB texture, 29 GB both |
| Operating system | Windows, Linux, macOS (CPU possible, slow) | tested on Linux only; Windows "not fully tested" | tested on Linux only | Linux, Windows, macOS (has a low-VRAM mode) |
| Needs CUDA | for useful speed | yes | yes | yes |
| Our measured time | not measured (no GPU here) | not measured | not measured | not measured |
| Output | mesh with vertex colours (OBJ/GLB) | GLB, Gaussians, radiance field | GLB | mesh + PBR textures |
| NEXORA status | **provider written** (`ai/server/providers/triposr.py`) | candidate | candidate | candidate |

## Warnings found while checking

- **TRELLIS licence conflict.** Its GitHub repository says the models and most code are MIT, but its project page says the
  materials are for academic and research use and not for commercial use. Until Microsoft's own statement is clear,
  NEXORA does not offer TRELLIS output for sale.
- **Hunyuan3D territory.** Tencent's community licence states that it does not apply in the European Union, the United
  Kingdom or South Korea. Its Hugging Face page is gated and marks EU access as disallowed. Anyone selling Hunyuan3D
  output must read the full licence for where they and their buyers are.
- **Training data.** "Open-source code" does not mean the data is free of conditions. TripoSR was trained on CC-BY
  models from Objaverse; check whether attribution duties apply to outputs before large-scale sale.
- **System RAM vs VRAM.** Every figure above is graphics-card memory. An 8 GB laptop meets none of them unless it also
  has an NVIDIA card with that much of its own memory.

## Decision for v17k.4

- **Install nothing yet.** This workspace has no GPU, and the laptop and office PC have not been probed.
- **First model to try: TripoSR** on any machine whose probe says LIKELY: it is the smallest, MIT throughout, and its
  provider is already written behind NEXORA's checks.
- **TRELLIS / TRELLIS.2 / Hunyuan3D** only on a machine with 16–29 GB of VRAM, after their licence questions are settled.
- No model counts as working until it has made a model on a real machine and that model passed NEXORA's checks.

## Sources

- TripoSR README, licence and VRAM: https://github.com/VAST-AI-Research/TripoSR and https://huggingface.co/stabilityai/TripoSR
- Stability AI release (commercial use): https://stability.ai/news/triposr-3d-generation
- TRELLIS README (16 GB, Linux, MIT): https://github.com/microsoft/TRELLIS
- TRELLIS.2-4B model card (24 GB, MIT): https://huggingface.co/microsoft/trellis.2-4b
- Hunyuan3D-2.1 README (10/21/29 GB): https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1
- Hunyuan3D licence territory text: https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE
- Hunyuan3D-2.1 model card (gated, EU disallowed): https://huggingface.co/tencent/Hunyuan3D-2.1
