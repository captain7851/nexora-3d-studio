# AI 3D models: compatibility and licences (checked 25 Dec 2026, from each project's own pages)

Nothing here has been downloaded or run by NEXORA. "Our time" is empty until a real run. Code, weights and training data
are listed separately: a repository's licence does not decide what the weights allow.

| | TripoSR | TripoSG | SF3D (Stable Fast 3D) | TRELLIS (image / text) | TRELLIS.2-4B | Hunyuan3D-2.1 | Step1X-3D | Shap-E |
|---|---|---|---|---|---|---|---|---|
| Input | image | image (scribble+text variant) | image | image **and native text** | image | image | image | **native text**, image |
| Output | mesh + vertex colours (OBJ/GLB) | mesh, no texture (GLB) | UV-textured mesh with material values (GLB) | GLB, Gaussians, radiance field | GLB | mesh + PBR textures | mesh + texture | implicit → mesh |
| Code licence | MIT | MIT | Stability AI Community | MIT (some submodules differ) | MIT (nvdiffrast own licence) | Tencent Hunyuan Community | Apache-2.0 | MIT |
| Weights licence | MIT | MIT | Stability AI Community, gated | MIT per README; project page says research use | MIT; needs Meta DINOv3 (separate licence) | Tencent Hunyuan Community, gated | Apache-2.0 | MIT |
| Training data | Objaverse subset (CC-BY) | Objaverse/ShapeNet curated | Objaverse subset | TRELLIS-500K | not checked | Objaverse-XL subset | Objaverse, Objaverse-XL, proprietary | not checked |
| Commercial use | yes | yes (MIT) | free under US$1M yearly revenue, registration needed | **unclear** | yes per model card (+ DINOv3 terms) | not in EU, UK, South Korea | yes (Apache-2.0) | yes (MIT) |
| GPU memory | ~6 GB | >8 GB | ~7 GB | ≥16 GB | ≥24 GB | 10 GB shape / 29 GB with texture | ~27 GB with texture | runs on consumer GPU (slow, minutes) |
| OS | Win/Linux/macOS | Linux (pip) | Win/Linux, macOS (MPS, experimental) | Linux; Windows not fully tested | Linux | Win/Linux/macOS (low-VRAM mode) | Linux | Linux best |
| Weights size | ~1.7 GB | ~1.5B params | ~1B params (~2 GB fp16) | 342M–1.2B params | 4B params | 3.3B + 2B | 19.6 GB repo | small |
| Quality note | fast, rough | sharp geometry, no colour | clean UV textures | high quality; text models weaker by its own README | state of the art, heavy | strong, textured | strong, heavy | low quality |
| Fits Kaggle P100 16 GB? | yes | yes | yes | tight (16 GB minimum) | no | shape only | no | yes |
| NEXORA status | provider written, never run | candidate | candidate | candidate (already reachable through free HF Spaces, untested) | candidate (HF Space, untested) | candidate (HF Space, off by default) | candidate | candidate |

## Recommendations

- **First image-to-3D model: TripoSG**, run first on a free Kaggle GPU. Reasons: MIT code and weights, fits 16 GB
  (local cards over 8 GB too), and its sharp, detailed geometry suits NEXORA's printing strength. Colour then comes from
  NEXORA's own painting or a texture step. **TripoSR** stays as the smallest local option (6 GB). **SF3D** is the best small
  model for textures, but its licence needs registration for commercial use.
- **First native text-to-3D model: TRELLIS-text-large** on Kaggle (MIT per its repository and NVIDIA's model card).
  Caveats written into the UI: its own README says text models are less creative and recommends text → image → 3D;
  its project page says research use. **Shap-E** (MIT) is the small fallback, clearly labelled "low detail".
- **Text → image → 3D** stays a separate, labelled route (two steps, two models, both named).

## Sources
- TripoSR: https://github.com/VAST-AI-Research/TripoSR · https://huggingface.co/stabilityai/TripoSR
- TripoSG: https://github.com/VAST-AI-Research/TripoSG · https://huggingface.co/VAST-AI/TripoSG
- SF3D: https://huggingface.co/stabilityai/stable-fast-3d · https://stability.ai/news/introducing-stable-fast-3d
- TRELLIS: https://github.com/microsoft/TRELLIS · https://build.nvidia.com/microsoft/trellis/modelcard
- TRELLIS.2: https://huggingface.co/microsoft/trellis.2-4b · https://build.nvidia.com/microsoft/trellis.2/modelcard
- Hunyuan3D-2.1: https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 · https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE
- Step1X-3D: https://huggingface.co/stepfun-ai/Step1X-3D
- Shap-E: https://github.com/openai/shap-e · https://huggingface.co/openai/shap-e
- Kaggle GPU quota: https://www.kaggle.com/docs/efficient-gpu-usage · ZeroGPU quotas: https://huggingface.co/docs/hub/spaces-zerogpu
