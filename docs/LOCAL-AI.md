# Free AI on your own computer (optional)

NEXORA works fully without this. It adds one thing: making 3D models with a free AI model that runs on your own
graphics card, with no account, no key and no cost per model.

## 1. Check the computer first

Double-click `scripts\hardware-probe.bat` (Windows), or run `python scripts/hardware-probe.py`.
If it says **NO** for every AI model, stop here: that computer has no suitable NVIDIA graphics card. Use NEXORA's
templates there, and run the AI part on a stronger PC instead.

## 2. Start NEXORA's local AI service

You need Python 3.8 or newer (free from python.org). In the NEXORA folder:

    python ai/server/app.py

Then open **http://127.0.0.1:8777/** in your browser. The page and the AI service share that one address.
The "AI on this computer" box in the Create panel shows what is installed and what is not.

The service:
- listens on this computer only, never on the network or the internet (it refuses to start any other way);
- refuses other websites, even NEXORA's own hosted copy, so no web page can use your graphics card;
- needs a session code for every job; the code is made fresh each time it starts and is never saved in the files;
- never installs or downloads anything by itself, and never runs commands sent from a page.

Stop it with Ctrl+C.

## 3. Install TripoSR (only if the probe said LIKELY or TIGHT for it)

TripoSR is MIT licensed and needs an NVIDIA card with about 6 GB of its own memory. Install it yourself, once:

1. Install PyTorch with CUDA for your card from pytorch.org (pick your CUDA version there).
2. Download TripoSR from https://github.com/VAST-AI-Research/TripoSR and install its requirements:
   `pip install -r requirements.txt` inside its folder, then make its `tsr` folder importable
   (for example, start the service from inside the TripoSR folder, or add that folder to `PYTHONPATH`).
3. Start `python ai/server/app.py` again. The box should now say TripoSR is **ready**.
4. The first real run downloads TripoSR's weights (about 1.7 GB) from Hugging Face. Later runs use the saved copy.

Until a real run has made a model on your computer and NEXORA's checks passed it, treat TripoSR as **untested**.

## What NEXORA tells you about every result

- which provider and which model made it, and that it ran on this computer;
- whether it is **AI-generated** or a **template** (a template is never shown as AI);
- the mesh check result (readable, closed, how many pieces);
- that the **print check has not run yet** until you press Check print;
- that it has **not been physically printed**.

If an AI job fails, NEXORA says why, adds nothing, and does not put a template in its place.

## Using the office PC's graphics card from the laptop

Not set up yet, on purpose. It must never be an open port on the office network. When the office PC's probe report is
in, the safe way (a private, password-protected tunnel) will be added and tested first.
