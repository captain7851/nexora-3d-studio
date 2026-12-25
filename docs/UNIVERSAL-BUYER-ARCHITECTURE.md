# NEXORA — Universal buyer access: architecture audit and staged plan

Requirement (Shahid): a buyer with an ordinary laptop and a modern browser must be able to use NEXORA's AI features.
Heavy AI runs on remote GPUs. NEXORA must never depend on Shahid's office PC or laptop.

Status of this document: **audit and plan**. The live Hugging Face API test (G2-A) is **not done yet**. Prices were
checked on the providers' pages and recent reviews in December 2026; they change, so recheck before paying anything.

## 1. Audit: what NEXORA has today

| Part | Where | Runs on | Fits the requirement? |
|---|---|---|---|
| App (modelling, printing tools, viewer, exports) | static files (index.html, app.js, …) | buyer's browser | **Yes.** No install, works offline after the first visit. Tested on Intel HD 4600 (office PC) and SwiftShader (no GPU). |
| Mesh check, safe repair, intersections, STL/3MF export with read-back | core.js, nx-repair.js, nx-intersect.js, Manifold WASM | buyer's browser (CPU) | **Yes.** Light; no GPU needed. |
| Original AI file kept + printable copy (G1) | ai/assets/ | buyer's browser (project file / IndexedDB) | **Yes.** |
| AI Studio: photo/words → 3D through Hugging Face Spaces (TRELLIS, TRELLIS.2, Hunyuan3D-2) and fal.ai | nx-gen.js `makeGradio`, app.js `aisMake` | **remote GPU**; the browser only sends the picture and downloads the GLB | **Partly.** Remote already. But it calls public Spaces directly with the buyer's own optional token; quota is the buyer's (2 min/day anonymous, 5 min/day free account), Spaces can be busy or change. Fine as a demo, not a product. |
| Provider contract + job manager (8 states, cancel, timeouts, no silent fallback) | ai/contracts/provider.js, ai/jobs/job-manager.js | browser | **Yes**, and provider-independent. A cloud provider can plug in here. |
| "AI on this computer" local service (TripoSR) | ai/server/ (Python, 127.0.0.1 only) | the user's own PC | **Development tool only.** Not for buyers. Keep it labelled that way. |
| In-browser small AI (depth, cut-out, pose via ONNX/TF.js) | models/, vendor/ort, vendor/tfjs | buyer's browser | Light enough (tens of MB, CPU). Keep as an offline extra. |
| Accounts, server-side secrets, per-buyer job storage, quotas, abuse limits | — | — | **Missing.** Needed before NEXORA sells AI generation. |
| Adaptive viewer quality for weak graphics | partly (Performance mode menu exists) | browser | Needs a check that weak devices get reduced preview automatically. |

**Conclusion:** the buyer side is already light. What is missing is a **NEXORA-owned cloud backend** between the
browser and the GPU, so buyers do not need their own Hugging Face account, NEXORA's keys never reach the browser,
and jobs from different buyers stay separate.

## 2. Target architecture

```
Buyer's browser (any laptop)                NEXORA backend (small, cheap, always on)          GPU provider (replaceable)
 UI · 3D preview · upload/download  ──HTTPS──► auth · per-buyer quota · job queue      ──►  TripoSG / SF3D / later text-to-3D
 G1 original + printable copy        ◄─────── job status · signed download links       ◄──  GLB result
 mesh check · repair · STL/3MF                 secrets live only here                        (HF ZeroGPU → Modal/RunPod → own GPU)
```

* The browser talks only to NEXORA's backend through one provider (`cloud`) that follows the existing provider contract.
* The backend holds provider keys, checks each buyer's quota, queues jobs, stores results under the buyer's id with short-lived download links, and deletes them after a set time.
* The GPU side is an adapter: Hugging Face Space today, a paid serverless GPU later. Changing it does not change the app.

## 3. Options compared

| Question | A. Today: browser → public HF Spaces | B. Prototype: tiny backend → HF Spaces (NEXORA's PRO account) | C. Production: backend → serverless GPU (Modal / RunPod) running our own copy of the model |
|---|---|---|---|
| Ordinary laptop? | yes | yes | yes |
| Local GPU / model download? | no | no | no |
| What runs in the cloud | the whole model, on someone else's Space | model on HF; queue and keys on our backend | model on rented GPUs we control; queue and keys on our backend |
| Cost | $0 | HF PRO $9/month gives 40 GPU-min/day; over that $1 per 10 GPU-min | pay per second: L4 about $0.80/h, A10G about $1.10/h, L40S about $1.95/h on Modal (Modal Starter includes $30/month credit); RunPod similar or lower |
| Rough cost per model | $0 | about $0.10–0.20 per minute of GPU beyond quota | SF3D needs seconds of GPU, TripoSG tens of seconds: roughly $0.005–0.03 of GPU per model plus cold starts — **to be measured in G2-A/Kaggle, not promised** |
| Free-tier limits | 2 min/day anonymous, 5 min/day free account (plus a reported 3 runs/day); queues | daily quota shared by **all** buyers; quota is per account | none besides money; concurrency limits per plan |
| Many buyers at once? | each buyer on their own quota; Space may queue | badly: one shared quota | yes (autoscaling) |
| Provider down? | AI fails; app still works; clear message | same, plus we can switch Space | switch provider; we own the container |
| Keys in the browser? | only the buyer's own optional token | no | no |
| Licences | Space terms + model licence | HF terms + model licence | model licence only |
| Verdict | **demo / proof of concept only** | **prototype for a few testers** | **real product** |

Model licences for selling: **TripoSG — MIT** (commercial use allowed). **Stable Fast 3D — Stability AI Community
Licence**: free for commercial use while annual revenue is under US $1M (registration with Stability required for
commercial use); above that an Enterprise licence is needed. NEXORA must show these in the app next to each model.

## 4. Staged plan (each stage needs its own approval)

| Stage | What | Buyer needs | Money |
|---|---|---|---|
| **G2-A** | Live test of the official TripoSG and SF3D Spaces from a real browser with our own synthetic test picture: record the real endpoint names, inputs, output format, GLB download, time, quota and error messages. No integration, no secrets. | — | $0 |
| G2-B | Add `TripoSG` and `SF3D` to AI Studio through the existing Gradio client and provider contract, labelled "Remote AI · Hugging Face · free quota · licence", with honest queue / quota / Space-down messages. Original kept (G1), printable copy separate. | browser (+ optional own free HF account) | $0 |
| G2-K | Kaggle benchmark (private): TripoSG vs SF3D vs TripoSR on the same 16 approved pictures; measure GPU seconds per model → real cost per model. | — | $0 |
| G3 | NEXORA backend prototype (one small server function): auth, per-buyer quota, job queue, keys server-side, signed downloads, deletion after N days. Provider adapter: HF Space. | browser + NEXORA login | free tiers; HF PRO $9/month only if Shahid approves |
| G4 | Production GPU adapter (Modal or RunPod container with TripoSG/SF3D), autoscaling, cost limits, monitoring. Charging buyers only after Shahid authorises it. | browser + NEXORA login | per use (from G2-K numbers) |
| G5 | Native text-to-3D, and texture-aware printable conversion. | browser | per use |

## 5. What will not be claimed

* Free Hugging Face Spaces are **not** a production backend: shared quota, queues, Spaces can change or stop.
* "Unlimited" will never be shown. Quota left and queue state will be shown when the provider reports them.
* A model is never called printable without validation, and never "physically printed" without a real print.
* Shahid's PCs are development machines; nothing in the buyer path depends on them.

## 6. Zero-budget path (Shahid, 25 Dec 2026: "outstanding, but zero budget")

No HF PRO, no paid GPU, no paid hosting. The way to serve many buyers for $0:

* **Each buyer uses their own free Hugging Face quota**, through a "Sign in with Hugging Face" button (OAuth with
  PKCE, works from a plain static website, needs only a public client id — no secret in the page). The buyer's token
  stays in the buyer's browser; NEXORA has no key to leak and pays nothing. Quota is per buyer, so 100 buyers do not
  share one small daily allowance. Registering the free OAuth app needs Shahid's own HF account (his decision).
* Without signing in, Spaces still work at the anonymous level (2 GPU-min/day per visitor).
* App hosting: GitHub Pages (free) — only after Shahid says yes.
* Kaggle (free, about 30 GPU-h/week): Shahid's private benchmark and cost measurements only, never the buyer path.

What a free account really gets (from the Spaces' own code, before the live test):

| Model | Space | Steps | GPU time reserved per call | Rough models/day on a free 5-min account |
|---|---|---|---|---|
| TripoSG (MIT) | VAST-AI/TripoSG | `run_segmentation` (background removal) → `image_to_3d` (steps 8–50, CFG, simplify, target faces 10k–1M) → optional `run_texture` | segmentation default, shape 90 s, texture 120 s | not measured |
| SF3D (Stability Community) | stabilityai/stable-fast-3d | `requires_bg_remove` / `run_button` (label "Remove Background" then "Run"); foreground ratio 0.5–1.0, remesh none/triangle/quad, vertex count, texture 512–2048 | to be measured | to be measured (model itself is fast) |

These numbers are from reading the code, **not yet measured**. G2-A must confirm endpoint names, inputs, outputs,
time and quota messages on the live Spaces before anything is built on them.

Honest label for buyers: "Free, experimental: your picture is sent to a public Hugging Face Space run by a third party.
Daily limits apply and are not guaranteed; busy queues and Space changes can stop it. NEXORA's own tools keep working
without it."
