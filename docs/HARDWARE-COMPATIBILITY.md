# NEXORA 3D Studio: which computer can run which free AI 3D model

NEXORA works on any computer without AI: the templates, modelling, print checks and exports run in the browser. Free
AI 3D models are different. They run on the computer's **graphics card (GPU)**, and what decides whether one fits is the
card's own memory (**dedicated VRAM**), not the computer's RAM.

## Check a computer (takes a few seconds, changes nothing)

- **Windows, easiest:** double-click `scripts\hardware-probe.bat`. It shows a short report and saves
  `scripts\hardware-report.json`. Send that file to Claude.
- **Any system with Python:** `python scripts/hardware-probe.py` (add `--json` for the full report).

Nothing is downloaded or installed. Anything the probe cannot measure is shown as unknown, never guessed.

## What the free models need (from each project's own published requirements)

| Model | What it does | GPU memory needed | Licence | Notes |
|---|---|---|---|---|
| NEXORA templates | the 5 validated products and the template library | none | NEXORA | always available, every computer |
| TripoSR | one picture to a rough 3D shape | about 6 GB | MIT | smallest; first one to try |
| Hunyuan3D-2.1 (shape) | picture to a detailed shape | about 10 GB | Tencent Hunyuan community licence | read the territory and use terms before selling |
| Microsoft TRELLIS | text or picture to 3D | at least 16 GB | MIT (code); check the weights | tested on Linux |
| Hunyuan3D-2.1 (shape + texture) | shape plus PBR textures | about 29 GB | Tencent Hunyuan community licence | workstation cards only |

All of these need an **NVIDIA** card with CUDA. AMD and Intel graphics and Apple computers are not supported by these
projects' official code.

## Three things people often mix up

1. **System RAM is not VRAM.** An "8 GB laptop" usually means 8 GB of system RAM. A model that needs 6 GB of VRAM needs
   6 GB on the graphics card itself.
2. **Shared GPU memory is not VRAM.** Windows Task Manager shows "Shared GPU memory" (about half of the system RAM).
   AI 3D models cannot use it in place of dedicated VRAM.
3. **"Fits on paper" is not "works".** The probe's LIKELY means the numbers fit. A model counts as working on a
   computer only after a real test run has made a model and that model has passed NEXORA's print checks.

## What the probe's answers mean

- **YES**: no GPU needed.
- **LIKELY**: the card has more memory than the model needs. Still needs a real test run.
- **TIGHT**: the card has just enough. It may run out of memory, especially with other programs open.
- **NO**: not enough GPU memory, or no NVIDIA card with CUDA.

## The plan for Shahid's two computers

- **Laptop (8 GB system RAM, graphics card not checked yet):** run the probe. If it has no NVIDIA card with at least
  6 GB of VRAM, it uses NEXORA templates locally, and AI comes from a stronger PC.
- **Office PC (not checked yet):** run the probe there. If it has an NVIDIA card with 8 GB or more, TripoSR is the first
  test. With 16 GB or more, TRELLIS becomes possible.
- **Laptop using the office PC's GPU:** only over a private, password-protected connection. Never an open server on the
  office network or the internet.
