# UI / buyer experience stage (25 Dec 2026) — target 8.5

## A. Implementation
* **Accessibility (WCAG 2.1 A/AA, axe-core 4.10)**: every form control now has a name (one shared helper names any
  field control from its own visible text, also in panels drawn later), the scene tree only claims the tree role when
  it has items, and the pressed view-mode button has 5.2:1 contrast (was 4.3:1). Visible keyboard focus on the home
  prompt.
* **Works without WebGL**: an old phone, a locked-down PC or hardware acceleration turned off used to stop the whole
  app. Now the home screen opens, a clear message says the 3D view is off and why, and models can still be made,
  checked, repaired and exported (the engine is WebAssembly, not WebGL).
* **Guided steps in the studio**: Create → Inspect → Improve → Check → Export, each marked done only by what really
  happened in the project (measured quality, fixed problems, a fresh print check, a verified export), with the next
  step as one button.
* **Toolbar no longer hidden**: on 1280 px screens the selection and statistics chips covered the "Print view" and
  "Look" buttons; the toolbar now wraps before the chips.

## B. Evidence
* `tests/a11y-audit.py`: **42 critical + 14 serious → 0** violations (home and 6 studio tabs, desktop and 412 px phone);
  before: `tests/a11y-report-before.json`, after: `tests/a11y-report.json`.
* `tests/ui-e2e.py` **15/15**: no WebGL → app starts, explains, makes a product, exports STL + 3MF, runs the print
  check, no page errors; phone 412 px → no screen scrolls sideways; Tab reaches the home controls, every one with a
  visible focus outline; steps shown, next step suggested, following it moves the steps on; no toolbar button under
  the chips.
* Screenshots: `tests/evidence/ui-steps-desktop.png`, `tests/evidence/ui-steps-phone.png`.

## D. Assessment
UI / buyer experience 5.0 → **8.5**: accessible by automated WCAG checks, usable without WebGL, guided next steps,
clean toolbar, phone layout without sideways scrolling.

## E. Limitations
* Automated accessibility checks find about half of real problems; no screen-reader user test yet.
* app.js is still one large module; the panels look like a power tool and could be simplified further for beginners.
