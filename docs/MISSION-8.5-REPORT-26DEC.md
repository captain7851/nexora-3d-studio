# NEXORA 8.5 mission: report, 26 December 2026

The recovery checkpoint is branch `checkpoint-before-8.5` at 0390627; the git tag push was refused. Extra money spent: **$0**.

## 1. What was improved (all tested, all pushed)
| Change | Why (evidence) | Tests | Commit |
|---|---|---|---|
| **Fit all sides:** the buyer types the real width, height and depth | Benchmark: flat things came out 4–5× too thick and depth was 35 % off at the median | `size-fit-e2e.py` 7/7 | 9b40847 |
| **Stand upright:** the model is stood on its flattest base, never turned more than 40° | Grid: models leaned 10–20° | `upright.mjs` 9/9, `upright-e2e.py` 9/9 | fa6fd68 |
| **Real size now measures turned parts truly** | A 15° turned mug read 20 % too big (bug) | Same tests | fa6fd68 |
| **Notes after every AI build:** lean warning with the Stand upright hint, flat products pointed to the precision maker, depth reminder, photo-angle advice | Root cause: pictures taken from above cause both the lean and the depth error | `upright-e2e.py` | 0390627, 22c0cc3 |
| **The buyer sees the printable copy's shape-change report** (size, volume, surface movement) | The report was computed but never shown | `ai-source-preservation-e2e.py` 36/36 | 22c0cc3 |
| Root-cause audit (A–H) and measurement of NEXORA's conversion step | Showed the conversion keeps size, holes and flat thickness | `tests/audit/remesh-detail-audit.mjs` | 22c0cc3 |
| Research of free options, ranked with licences; TRELLIS.2 licence note corrected | Phase 2 | `hf-provider.mjs` 18/18 | c502c58 |

Regression results: quick suite 19/19. These browser suites also passed: print-ready 17/17, precision 10/10, UI 15/15, AI browser 14/14, source preservation 36/36, outline 3/3.

## 2. What was not improved, and why
- **The AI's own depth guess and fine detail (cause A).** SF3D is the only reliable free model today. TRELLIS.2 needs about 6 minutes of GPU per model, more than a free account's whole day. TripoSG's Space is broken (0/14). Hunyuan 2.1 is not licensed in the EU, UK or South Korea and needs 29 GB of VRAM.
- **Texture quality.** A 2048 texture instead of 1024 is the one free setting left to try. It is **not switched on yet** because it has not been tested live. A live A/B run is scheduled for 27 Dec, 20:41 Pakistan time.
- **Stand upright on real SF3D models.** It is proven only on test shapes, including a bumpy one. SF3D bottoms are uneven, so it needs the live run.
- **Production readiness.** It needs a public deployment (Shahid's approval), real buyers and real prints. None of these can be proven from this workspace. The Gate 2 print form is still empty.

## 3. Honest scores (evidence only)
| Category | Before today | Now | Why not higher |
|---|---|---|---|
| AI geometry | 4.5 | **6.0** | The new fixes are not yet proven on real AI models, and the AI's own proportions are 35 % off at the median |
| AI visual | 4.0 | **4.5** | Single-view, soft SF3D texture; 2048 still untested; no free stronger model |
| Production readiness | 4.0 | **4.0** | No deployment, no real users, no physical prints |

**8.5 is not reached in any of the three categories, and saying so would be fake.**

## 4. Exact blockers to 8.5
1. **AI geometry and visual:** a stronger image-to-3D model than SF3D, free for every buyer. None exists today within free quotas. Options are a paid tier (not $0), or a future free model, which NEXORA's provider chain is ready to add.
2. **Live proof of today's fixes on the 12 real models.** Scheduled for 27 Dec, 20:41.
3. **Production readiness:**
   - public deployment (approval)
   - at least a few real buyers using it and reporting back
   - physical prints measured with the Gate 2 form
   - cross-device checks on real phones

## 5. What needs Shahid's approval
- Deploying NEXORA publicly on GitHub Pages.
- Whether buyers should be told to make a free Hugging Face account. Its quota is 5 minutes against 2 without an account, and Hugging Face accounts are the buyer's own.
- Registering for the Stability Community Licence before selling SF3D outputs. This is free, but it is Shahid's legal step.
- Printing the Gate 2 products and filling in the form.
- Any Kaggle account, if he wants to make reference models himself.
