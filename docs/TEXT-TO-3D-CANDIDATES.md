# Native text-to-3D at $0 — candidates (Stage 1d, 25 Dec 2026)

NEXORA's current "make from words" path is **text → picture (FLUX) → 3D**. It is labelled that way in the app
("drawing a picture of it with FLUX…") and must never be called native text-to-3D.

| Candidate | Native text-to-3D? | Image-to-3D? | Free hosted endpoint found | Commercial use | Hardware to self-host | Textured mesh / GLB | Printable via NEXORA |
|---|---|---|---|---|---|---|---|
| TRELLIS-text-xlarge (Microsoft) | **Yes**, text-conditioned version of TRELLIS (model card) | Separate image model | Community Spaces only: `PUM4CH3N/TRELLIS_TextTo3D` — runtime error (no GPU); `dkatz2391/TRELLIS_TextTo3D_Try2` — configuration error (Hugging Face API, stored copies; to recheck live) | Model card says MIT; the TRELLIS project page has said research use — **unclear, check before selling** | ~16 GB GPU class | Yes (GLB extraction in the Spaces' code) | Yes, same G1 + printable path |
| Shap-E (OpenAI) | **Yes** | Yes | Several small community Spaces; not checked live yet | MIT | Small GPU (runs on a free Kaggle T4) | Mesh with vertex colours, low detail | Yes, but low quality |
| Hunyuan3D-1 (Tencent) | No — text goes through Hunyuan-DiT text-to-image first | Yes | Official Space exists (not checked live) | Tencent licence; not licensed in the EU, UK and South Korea | Large GPU | Yes | Yes |
| EmbodiedGen Text-to-3D | No — text → image (SD 3.5) → 3D | — | Space running on ZeroGPU (not checked live) | Check per component | Large GPU | Yes | Yes |
| TRELLIS.2 "text-to-3D" Spaces | No — TRELLIS.2 is image-to-3D; these add a text-to-image step | Yes | Community Spaces (not checked live) | TRELLIS.2 MIT + Meta DINOv3 licence | 24 GB GPU | Yes | Yes |
| LGM text | Not directly — text → multi-view images (MVDream) → 3D Gaussians | Yes | Community Space (not checked) | Check | Large GPU | Gaussians, mesh conversion needed | Weak |

## Decision for now

* **No native text-to-3D is integrated**: the only genuinely native strong candidate (TRELLIS-text) has no working free
  hosted endpoint found, and its commercial status is unclear. Shap-E is native and free but low quality.
* Next checks (free): live check of the TRELLIS-text and Shap-E Spaces from the browser when the office PC is on; Shap-E
  can also be benchmarked in the prepared Kaggle notebook. Integrate only after a real generated GLB, and label it.
