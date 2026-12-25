# AI creative benchmark plan (v17k.5)

Purpose: measure what an AI route really produces, with real files and human scores, before any claim about quality.
No outputs exist yet. The benchmark must never contain a template result or a mock-provider result.

## The 16 inputs (prompts + reference images)

| # | Category | Prompt | Reference image (to be supplied by Shahid, own photo or CC0) |
|---|---|---|---|
| 1 | Animal | "a sitting red fox with a bushy tail, realistic fur colours" | fox photo |
| 2 | Human-like character | "a cheerful farmer with a straw hat and blue overalls, stylised" | character drawing |
| 3 | Collectible figurine | "a small dragon figurine curled around a crystal, collectible quality" | figurine photo |
| 4 | Toy | "a wooden-style toy train engine with round wheels" | toy photo |
| 5 | Fantasy creature | "a friendly forest spirit with leaf ears and big eyes" | concept sketch |
| 6 | Home decor | "a ribbed ceramic vase with a wavy rim" | vase photo |
| 7 | Jewellery | "a pendant shaped like a crescent moon with a star cut-out" | pendant photo |
| 8 | Desk accessory | "a phone stand shaped like a sleeping cat" | stand photo |
| 9 | Mechanical | "a gear-driven desk clock with visible cogs" | clock photo |
| 10 | Multi-part | "a teapot with a separate lid" | teapot photo |
| 11 | Multi-colour | "a ladybug with red shell, black spots and a black head" | ladybug photo |
| 12 | Organic | "a gnarled tree stump with roots and moss" | stump photo |
| 13 | Decorative detail | "an ornate picture-frame corner with acanthus leaves" | ornament photo |
| 14 | Miniature | "a 28 mm tabletop knight miniature with a shield" | miniature photo |
| 15 | Arbitrary design | "a lamp that looks like a jellyfish" | — (words only) |
| 16 | Product photo | Shahid's own product photo (e.g. an Etsy item) | his photo |

## What is recorded for every job (`tests/ai-creative-benchmark/results/<route>/<nn>.json`)

prompt or image file + sha256 · route (local GPU / remote-free Kaggle / local CPU) · provider id · model id + exact
version/commit · settings (seed, steps, resolution, guidance) · start/end time, seconds, peak VRAM/RAM where available ·
output file name + sha256 (kept unchanged in `outputs/`) · triangles, corners, has UVs, texture count and sizes,
material values · NEXORA mesh validation (`ai/validate-output.js`) · printability result (safe repair status, wall check,
PrusaSlicer slice yes/no) · human scores · notes. A failed job is kept with its error; nothing is replaced.

## Scorecards (kept apart)

**Visual (human, 0–5 each, total 35):** shape accuracy · detail · visual realism · colour quality · material quality ·
prompt adherence · completeness. Scored by Shahid from six-view renders plus the original GLB in a viewer.

**Printability (automatic + human):** mesh valid (yes/no) · repaired safely (status) · self-intersections · walls ≥ 0.8 mm ·
slicer accepted (yes/no) · supports needed · physical print (NOT_TESTED until printed).

## Pass levels (to be confirmed with ChatGPT and Shahid)

- A route is "usable" when ≥ 12 of 16 jobs produce a file that passes mesh validation and average visual score ≥ 21/35.
- "Competitive" needs the same 16 inputs run in Meshy and Tripo free tiers and scored on the same sheet, with NEXORA
  within 3 points on average. No public claim before that.
