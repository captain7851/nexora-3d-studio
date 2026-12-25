# AI creative benchmark (empty on purpose)

This folder will hold **real** AI generation results only. It is empty because no AI model has been run yet.

- `inputs.json` — the 16 prompts and reference-image slots from `docs/AI-CREATIVE-BENCHMARK-PLAN.md`.
- `inputs/` — reference images (Shahid's own or CC0, with their source written next to them).
- `outputs/<route>/` — the files exactly as the model returned them (never edited, never replaced).
- `results/<route>/<nn>.json` — one record per job (fields listed in the plan), including failures.
- `scores/visual-<route>.json` — human scores (Shahid), kept apart from `scores/printability-<route>.json` (computed).

Rules: no template output, no test-provider output, no hand-edited model in this folder. A missing result is recorded
as failed or NOT_RUN, never filled in.
