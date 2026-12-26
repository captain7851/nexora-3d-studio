# Genuinely free AI 3D options, checked 26 December 2026

"Free" here means NEXORA's buyers can use it for $0 from their own browser, without Shahid paying and without Shahid's PC. Public source code alone does not make something free to *use*: a 24 GB GPU is not free.

## The limit that decides everything: Hugging Face ZeroGPU quota
- **Daily GPU quota:** Hugging Face's docs list 2 minutes per day without an account, 5 minutes with a free account, and 40 minutes with PRO ($9 a month, so not $0).
- **Reset:** the quota resets 24 hours after first use. It does not reset at midnight.
- **Run cap:** an HF staff member said in April 2026 that free accounts were also limited to 3 runs a day. Treat this number as unconfirmed for today.
- **How a Space charges time:** a Space reserves its declared duration (often 60 s or more), not only the time it really uses.
- **What we saw today:** SF3D gave about 19–30 runs on one IP before "Try again in ~24 h".
- **Consequence:** at $0, every buyer gets a small number of AI runs a day. No software change can lift this.

## Ranked options for NEXORA at $0
| Rank | Option | Licence for selling | Free access today | Fit for NEXORA |
|---|---|---|---|---|
| 1 | **Stable Fast 3D** (`stabilityai/stable-fast-3d`) | Stability Community Licence: free registration needed to sell, even under $1M revenue | Works. 24/24 runs on 26 Dec, about 6–8 s each | Current default. Clean meshes and UV texture with a normal map, but weak depth. **Next free win:** ask for a 2048 texture instead of 1024 (an inference setting; A/B test planned for the next quota window) |
| 2 | **TRELLIS (v1)**, community Space | MIT repository, but the project page says research use only: unclear | Unknown today (not run) | Already wired as the fallback. Needs a live test |
| 3 | **Hunyuan3D-2 / 2.1** (Tencent) | Tencent community licence: **not licensed in the EU, UK or South Korea**; above 1M monthly users needs a separate licence | 2.1 needs about 29 GB of VRAM for shape + texture; its Spaces are on ZeroGPU | Best open PBR textures. Already wired but **opt-in only** because of the territory limit |
| 4 | **TripoSG** (VAST) | MIT | **Broken today:** 14/14 runs failed with RuntimeError inside the Space | Detailed shape, no colour. Keep it in the chain; it is skipped automatically when its health check fails |
| 5 | **TRELLIS.2-4B** (Microsoft) | MIT on its model card; it uses Meta's DINOv3, whose custom licence allows commercial use | The official Space asks for about 6 minutes of GPU per model, more than a free account's whole day | Best open quality, but **not reachable at $0**. NEXORA already explains this and offers it only through PRO or paid fal.ai |
| 6 | Pixal3D (TencentARC, 2026, built on TRELLIS.2) | Reported MIT, still to verify | Has a demo Space, with the same TRELLIS.2-class GPU needs | Watch list |
| — | Kaggle free notebook GPU (T4/P100, 16 GB) | — | Needs a Kaggle account and phone verification, which needs Shahid's approval. Runs on Shahid's session, not the buyer's | Fits TripoSG or Hunyuan shape-only (about 10 GB). Not a buyer product. At most a way for Shahid to make benchmark or reference models |

## The strongest realistic $0 combination
1. **Shape from a picture:** SF3D first, then TRELLIS v1 and TripoSG as fallbacks (health-checked). Hunyuan only when the buyer turns it on and is outside the EU, UK or South Korea.
2. **Picture first for words:** FLUX.1 schnell (Apache 2.0) makes the picture, then image-to-3D runs. This is **not native text-to-3D**, and NEXORA must keep saying so (it already does).
3. **Dimension-critical and flat products:** NEXORA's own precision makers (exact sizes, holes, text). No AI.
4. **After the AI step, NEXORA's own fixes:** Stand upright, Fit all sides, outline check, shape-change report, keep the original GLB.
5. **What $0 cannot buy:** a stronger single-image model for every buyer (TRELLIS.2 or Hunyuan 2.1 with textures at full quality). That gap is why AI visual and geometry cannot honestly reach 8.5 at $0.
