# G2-A — Live API test of the free Hugging Face Spaces (25 Dec 2026)

Where it ran: Shahid's office PC, Chrome (Windows), **not signed in to Hugging Face** (anonymous, the poorest case a
buyer can have). Calls were made from a plain page on another site (example.com), the same way the NEXORA app calls
them. No token, no payment, no customer pictures. Test pictures: the Spaces' own example pictures, and a toy picture
drawn in the page.

## Results

| Check | TripoSG (VAST-AI/TripoSG) | Stable Fast 3D (stabilityai/stable-fast-3d) |
|---|---|---|
| Space reachable, config read | yes — Gradio 5.23.1, protocol sse_v3, prefix `/gradio_api` | yes — Gradio 4.41.0, protocol sse_v3, no prefix |
| Endpoints (live) | `start_session` → `run_segmentation(image)` → `image_to_3d(seg, seed, steps, CFG, simplify, faces)` → optional `run_texture(image, glb, seed)` | `requires_bg_remove(image, foreground)` → `run_button(label, image, state, foreground, remesh, vertices, texture size)`; label "Remove Background" first, then "Run" |
| Calls from another website (CORS) | allowed (`access-control-allow-origin` echoes the site) | allowed |
| `/call/` route | fails for this session-based Space (error null) | — |
| Queue route (`/queue/join` + `/queue/data`, as Gradio's own page) | works | works |
| Generation, anonymous | **refused: "You have exceeded your ZeroGPU quota (60s requested vs. 0s left)"** — the office network's free anonymous allowance was already used | **worked**: example picture → GLB in **5.0 s**; NEXORA's own code (commit c2004fc) with a picture that needed background removal → GLB in **8.3 s** |
| Output | — | GLB 2.0 (trimesh). Example: 24,984 triangles, UVs, normals, colour texture + normal map (JPEG), roughness 0.35, metal ≈ 0. NEXORA run: 11,152 triangles, closed surface (0 open edges, 0 non-manifold edges after welding), 2 valid JPEG textures |
| Checksum | — | file SHA-256 matches the hash in Gradio's own file path; G1 asset store kept it byte-identical |

## What this means

* **Stable Fast 3D works today for $0, with no account**, in seconds (wall-clock time; the GPU quota it uses was not measured), and returns a textured model. It is the right
  first free engine for NEXORA's buyers.
* **TripoSG works the same way, but needs GPU quota**: about 90 s reserved per shape. Anonymous quota is per network
  and was already used up on the office network. How many shapes a free account allows has **not been measured** (quota
  use is not the same as the time a call takes). It stays the second, experimental engine.
* The drawn test picture was flat, so the SF3D model was a thin relief (0.97 × 0.38 × 0.07 units). Real product photos
  give depth. **This is not a quality benchmark** — that is G2-K (Kaggle, 16 approved pictures).

## What NEXORA now does (commit c2004fc)

* AI Studio's free Hugging Face service tries **Stable Fast 3D first, then TripoSG, then TRELLIS, then Hunyuan3D**
  (Hunyuan only if allowed). Each failure is reported; nothing is replaced silently. TRELLIS.2 was removed from the free
  list because it needs 6 GPU-minutes per model, more than any free account has.
* The quota message no longer tells people to pay: it says when the free time refills and that SF3D needs only seconds.
* The original GLB is kept unchanged (G1); the printable copy is made separately.

## Real SF3D output through G1 and the printable steps (office PC browser, Intel HD 4600, no GPU)

NEXORA's own modules (commit 5ffbd80, loaded from GitHub) ran in a plain page: SF3D generated a model from the Space's
own example picture (`animal_character.png`) in **4.8 s**, then everything below ran in the buyer's browser.

| Step | Result |
|---|---|
| Original GLB | 1,084,188 bytes, SHA-256 `0c7ca03f…2193`; 1 mesh, 24,984 triangles, colour + normal maps, 2 textures, UVs |
| G1 asset store | kept, `getSourceBytes` returns byte-identical file (checksum checked) |
| Printable copy | 24,984 triangles read with three.js, colours sampled from the 1024×1024 texture, 0 crumbs, resized to 73.1 × 100.0 × 58.5 mm, 6 colours |
| Solid rebuild (Manifold WASM) | 12.7 s, 6 colour parts |
| Mesh check, every part | 0 open edges, 0 non-manifold edges (closed solids) |
| STL / 3MF | all 6 parts exported; STL read back with the same triangle count; 3MF written |

Not done for this real output: PrusaSlicer (the file could not be moved off the office PC in this session) and a physical
print. Printability is therefore "closed solids, exports verified", not "printed".

## Cost estimate per month (SF3D ≈ 5 s of GPU, TripoSG ≈ 40–90 s; production numbers are estimates until G2-K)

| Generations / month | Free path (each buyer's own free quota) | Production on Modal L4 ($0.80/h), SF3D | Production on Modal L4, TripoSG |
|---|---|---|---|
| 100 | $0 | ≈ $0.10–1.50 (inside the $30/month Starter credit) | ≈ $1–2 |
| 1,000 | $0 | ≈ $1–15 (inside the credit) | ≈ $10–20 |
| 10,000 | $0 in money, but capacity is not known: anonymous limits may be shared by buyers on one network, and Spaces can queue or stop | ≈ $15–150 | ≈ $100–200 |

Ranges include container start-up time, which can cost more than the model itself at low volume.

## Not done yet

* TripoSG generation has not been seen to succeed yet (quota). Retry from a network with free quota or a free account.
* Full NEXORA app run on the live artifact with a real photo, and PrusaSlicer on that result.
* "Sign in with Hugging Face" button (needs a free OAuth app registered on Shahid's own HF account).

## Corrections after review (ChatGPT, 25 Dec 2026)

* No daily number of free generations is claimed. Wall-clock time (5 s) is not the same as quota used; quota use must be measured.
* Whether anonymous limits are counted per network, per browser or otherwise is **not verified**. Buyers on one network may share limits.
* SF3D commercial use needs registration with Stability AI under its Community Licence, **also below US $1M revenue**.
* Privacy: pictures are sent to third-party Hugging Face Spaces. NEXORA says so before sending; it is not private processing.
* The free Spaces route is experimental, not guaranteed production infrastructure.
