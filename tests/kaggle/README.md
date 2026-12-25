# Kaggle benchmark (free) — TripoSG vs Stable Fast 3D

**Prepared, not run.** Needs Shahid's own free Kaggle account; Claude does not create accounts or accept terms for him.

Steps (Shahid):
1. Make a free account at kaggle.com and verify the phone number (needed for GPU and internet in notebooks).
2. Kaggle → Create → New Notebook → File → Import Notebook → upload `nexora-g2k-benchmark.ipynb` from this folder.
3. Right side panel: Accelerator **GPU T4 x2** (or P100), Internet **On**. Keep the notebook **Private**.
4. For Stable Fast 3D only: on huggingface.co, sign in, open `stabilityai/stable-fast-3d`, accept its licence; make a
   *read* token; in Kaggle add-ons → Secrets add it as `HF_TOKEN`. Without it the notebook still runs TripoSG.
5. Run all (about 30–60 minutes the first time, mostly installing). Download `nexora-g2k-results.zip` from the Output
   panel before the session ends, and give it to Claude.

What it measures: success per picture, time per model (including model loading), GLB size and SHA-256. NEXORA's own
G1 + printable checks are then run on the downloaded GLBs, the same as the SF3D benchmark.

Limits: about 30 free GPU hours a week; sessions stop after a few hours; TripoSG needs ≥ 8 GB GPU memory (T4 has 16 GB).
TripoSG's background remover (BRIA RMBG-1.4) is non-commercial: fine for testing, not for selling.
