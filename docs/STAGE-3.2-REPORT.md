# v17k.4 Stage 3.2 report (Claude, for Shahid and ChatGPT)

Commit **f0882b4** on main (github.com/captain7851/nexora-3d-studio). No AI model has been installed or run. This step
builds and tests the path a free local model will use.

## VERIFIED PASS (tests actually run, 25 Dec 2026, this workspace: 2-core Xeon, 7.8 GB RAM, no GPU)
- run-tests.mjs **81/81** (unchanged baseline); product-benchmark.py: all 5 products **58/58**; product-mech.mjs all pass.
- browser-stress-v2.py 50 cycles × 5 products: all pass, 0 page errors. browser-compatibility.py (Chromium): PASS.
- deployment-smoke.mjs: ready for GitHub Pages (53 referenced files incl. the new ai/ modules), nothing published.
- hardware-probe-test.py **14/14** (verdicts for no GPU, 4/6/8/12/24/32 GB NVIDIA, AMD only, low RAM).
- ai-provider-contract.mjs **34/34** (contract, job states, no silent template, explicit labelled fallback only, paid
  provider blocked unless chosen, timeout, cancel, empty/malformed/NaN output, real local service incl. disconnect).
- ai-output-validation.mjs **23/23** (watertight, non-manifold, shells, degenerate, NaN/Inf, bad indices, empty, 10 000 mm
  scale, unknown units, STL/OBJ readers, corrupted files, export + read-back).
- ai-security-test.py **42/42** (127.0.0.1 only, refuses 0.0.0.0, Host check, other origins refused incl. our own GitHub
  Pages, token required, fake pictures/other types/oversize refused, path traversal and source files blocked, no CORS,
  job lifecycle, cancel, validation hand-off, clean shutdown). ai-server-smoke.py **5/5**.
- ai-browser-e2e.py **14/14** (plain server: "AI unavailable", templates still work; local service: connects, TripoSR
  "not installed", test job validated and labelled "Template, not AI"; service stopped: readable failure, nothing added).

## Hardware probe output
- This workspace: 2 cores, 7.8 GB RAM, no GPU, no CUDA → templates YES, every AI model NO.
- Shahid's laptop: NOT RUN YET (needs scripts\hardware-probe.bat on that laptop).
- Office PC: NOT RUN YET.

## Bugs found and fixed
- sw.js (offline helper) cached every same-site GET, so live AI job polling would have read stale answers: /api/ is
  now never cached.
- A page on a plain local web server was shown as "service disconnected"; now "AI unavailable" (no service there).

## NOT TESTED
- TripoSR provider (ai/server/providers/triposr.py): written, never run on a GPU.
- hardware-probe.ps1 / .bat: written, not run on Windows (no Windows here). The Python probe is tested.
- Firefox / WebKit.

## Licence findings (docs/AI-MODEL-MATRIX.md, with sources)
- TripoSR: MIT code and weights, ~6 GB VRAM; trained on CC-BY Objaverse subset.
- TRELLIS: repo says MIT, project page says research use only → unclear for selling; ≥16 GB VRAM, Linux tested.
- TRELLIS.2-4B: MIT per model card, ≥24 GB VRAM.
- Hunyuan3D-2.1: Tencent community licence, not licensed in EU/UK/South Korea, gated; 10/21/29 GB VRAM.

## Model installation decision
Install nothing until the laptop and office PC probe reports exist. First model: TripoSR on a machine the probe marks
LIKELY. Office-PC-to-laptop link only through a private, password-protected tunnel, added and tested later.

## Known limitations
- The existing AI Studio still offers fal.ai (paid per run, only with the user's own key, price shown). Kept, not deleted.
- The "AI on this computer" box adds STL/OBJ results as one mesh; GLB results go through the existing printable-solid
  builder. The print check is not run automatically; the box says so.

## Next recommended task
Run scripts\hardware-probe.bat on the laptop and the office PC and send the two hardware-report.json files. Then, on a
machine marked LIKELY for TripoSR: install it by docs/LOCAL-AI.md, make 5 models from real photos, and record time,
peak VRAM/RAM and NEXORA's check results for each.
