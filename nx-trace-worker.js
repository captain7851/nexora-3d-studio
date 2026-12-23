// NEXORA 3D STUDIO version 8: a helper that ray traces strips of the picture away from the page, so the page stays responsive.
// It only reads the scene it is sent and sends pixels back. No network, no storage.
import * as TR from './nx-trace.js';
let S = null, env = null, job = null;
self.onmessage = e => {
  const d = e.data || {};
  try {
    if (d.type === 'ping') { self.postMessage({ type: 'pong' }); return; }
    if (d.type === 'scene') { S = d.scene; env = TR.makeEnv(d.env); job = d.job; self.postMessage({ type: 'ready' }); return; }
    if (d.type === 'band') {
      if (!S) throw new Error('No scene yet.');
      const b = TR.renderBand(S, env, job.cam, job.floor, job.W, job.H, d.y0, d.y1, job.spp, { ...job.opt, seed: job.opt.seed + d.y0 });
      self.postMessage({ type: 'band', y0: b.y0, y1: b.y1, rgba: b.rgba, cover: b.cover }, [b.rgba.buffer]);
    }
  } catch (err) { self.postMessage({ type: 'error', message: String(err?.message || err) }); }
};
