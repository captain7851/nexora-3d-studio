// NEXORA 3D STUDIO version 14: AI Studio. Big AI models, run on Hugging Face or fal.ai with the user's own free token or
// paid key, turn words or a photo into a textured 3D model, and paint an existing model from words.
// This file holds the services, the steps between them and the colour tools; app.js draws the panel.
// Nothing here sends anything by itself: every call starts from a button the user presses, and every request goes
// straight from the user's browser to the service they picked.

// ---------- the models NEXORA can use, with what their licence says about selling what they make ----------
export const LICENCES = {
  trellis: { name: 'TRELLIS / TRELLIS.2 (Microsoft)', licence: 'MIT (per its repository)', sell: 'TRELLIS.2-4B: MIT on its model card (checked 26 Dec 2026); it runs Meta\'s DINOv3, whose own licence allows commercial use but is not a standard open licence. Older TRELLIS: the repository says MIT but its project page said research use only, so check before selling.' }, // v17k.5: corrected (was "selling allowed")
  hunyuan: { name: 'Hunyuan3D-2 (Tencent)', licence: 'Tencent Hunyuan 3D Community Licence', sell: 'Allowed outside the EU, the UK and South Korea; it is not licensed in those places. Products with over 1 million monthly users need Tencent’s permission.' },
  triposr: { name: 'TripoSR (Stability AI and Tripo)', licence: 'MIT', sell: 'Selling the models and prints is allowed.' },
  sf3d: { name: 'Stable Fast 3D (Stability AI)', licence: 'Stability AI Community Licence', sell: 'Selling needs a free registration with Stability AI (Community Licence), even when your yearly revenue is under US $1 million; above US $1 million you need their Enterprise licence.' },
  triposg: { name: 'TripoSG (VAST)', licence: 'MIT', sell: 'Selling the models and prints is allowed.' },
  flux: { name: 'FLUX.1 schnell (Black Forest Labs)', licence: 'Apache 2.0', sell: 'The pictures may be used and sold.' },
  meshy: { name: 'Meshy retexture (through fal.ai)', licence: 'fal.ai and Meshy terms', sell: 'fal.ai lists it for commercial use; read fal.ai’s terms before selling.' },
};

// Hugging Face Spaces: free. Without an account about 2 GPU minutes a day, with a free account about 5 (Hugging Face's figures, Dec 2026).
// The Space names can be changed to the user's own copies ("Duplicate this Space"), so the service keeps working for them.
export const HF_DEFAULTS = {
  image: 'black-forest-labs/FLUX.1-schnell',
  sf3d: 'stabilityai/stable-fast-3d',
  triposg: 'VAST-AI/TripoSG',
  trellis2: 'microsoft/TRELLIS.2',
  trellis: 'trellis-community/TRELLIS',
  hunyuan: 'tencent/Hunyuan3D-2',
};
// fal.ai endpoints (pay per model with the user's own key) and their price per run in US dollars, as fal.ai listed them
export const FAL = {
  image: { id: 'fal-ai/flux/schnell', price: 0.003 },
  trellis: { id: 'fal-ai/trellis', price: 0.02 },
  trellis2: { id: 'fal-ai/trellis-2', price: 0.25 },
  hunyuan: { id: 'fal-ai/hunyuan3d/v2', price: 0.48 },
  triposr: { id: 'fal-ai/triposr', price: 0.07 },
  retexture: { id: 'meshy/v6/retexture', price: 0.30 },
  retextureImage: { id: 'fal-ai/trellis-2/retexture', price: 0.20 },
};

// a Space name → its web address (owner/Name.v2 → https://owner-name-v2.hf.space)
export function spaceURL(id) {
  const s = String(id || '').trim();
  if (/^https:\/\/[a-z0-9-]+\.hf\.space\/?$/i.test(s)) return s.replace(/\/$/, '');
  const m = /^([A-Za-z0-9][A-Za-z0-9_.-]*)\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/.exec(s); if (!m) throw new Error('A Space name looks like owner/name, for example microsoft/TRELLIS.2.');
  return 'https://' + (m[1] + '-' + m[2]).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.hf.space';
}

// the words NEXORA adds so the picture model draws one clean object that the 3D model can read well
export function imagePrompt(words, style = 'toy') {
  const w = String(words || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const look = { toy: 'cute stylised 3D toy figure, smooth rounded shapes, bright clean colours', real: 'realistic detailed 3D object', product: 'clean product design, simple solid shapes' }[style] || '';
  return `${w}. ${look}, a single whole object, centred, full view from the front three-quarter angle, plain white background, soft even studio light, no text, no shadow on the background`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const errFrom = async (r, who) => { let t = ''; try { t = (await r.text()).slice(0, 300); } catch { } const e = new Error(`${who} answered ${r.status}${r.status === 401 || r.status === 403 ? ' (check the token or key)' : r.status === 429 ? ' (too many requests or the free GPU time for today is used up)' : ''}${t ? ': ' + t.replace(/\s+/g, ' ') : ''}`); e.status = r.status; return e; };

// ---------- Gradio (Hugging Face Spaces) over plain HTTP ----------
// G2-K P4: honest quota messages. A retry time is shown only when the provider itself gave one ("Try again in 0:09:12");
// NEXORA never guesses remaining quota or a daily number of models.
export function quotaText(why) {
  const m = /try again in\s*(\d+:\d{2}:\d{2}|\d+:\d{2})/i.exec(String(why || ''));
  return m ? `Provider quota exhausted (this is the AI service's limit, not a NEXORA error). The provider says: try again in ${m[1]}.` : 'Provider quota exhausted (this is the AI service\'s limit, not a NEXORA error); try again later.';
}
// POST {space}/gradio_api/call/{name} {data} → {event_id}; GET …/{event_id} streams "event: complete" + "data: [...]".
// Older Spaces (Gradio 4) use the same paths without /gradio_api.
// P1 (production): a network that goes silent must never leave the app waiting for ever.
// Every request must answer (headers) within connectMs; a result stream that sends nothing for stallMs is stopped.
// Gradio sends a heartbeat about every 15 s, so 120 s of silence means the connection is lost.
export const NET = { connectMs: 60000, uploadMs: 180000, stallMs: 120000 };
const OFFLINE = 'This device is offline. The free AI needs internet; everything else in NEXORA (modelling, repair, printing files) works offline.';
function nxTimeout(msg) { const e = new Error(msg); e.nxTimeout = true; return e; }
export function timedFetch(f, ms, what = 'The AI service') {
  return async (url, init = {}) => {
    if (globalThis.navigator && globalThis.navigator.onLine === false) throw nxTimeout(OFFLINE);
    if (!ms || typeof AbortController === 'undefined') return f(url, init);
    const ac = new AbortController(); let fired = false;
    const t = setTimeout(() => { fired = true; ac.abort(); }, ms);
    try { return await f(url, { ...init, signal: ac.signal }); }
    catch (e) { if (fired) throw nxTimeout(`${what} did not answer within ${Math.max(1, Math.round(ms / 1000))} seconds. The internet connection may be slow or lost; try again.`); throw e; }
    finally { clearTimeout(t); }
  };
}
// one read from a result stream, stopped by silence (stallMs) or by the overall time limit
export async function readSoon(rd, { t0, timeout, stallMs = NET.stallMs, what = 'The AI service' }) {
  const left = timeout - (Date.now() - t0); const ms = Math.max(1, Math.min(stallMs, left)); let t;
  const stop = new Promise((_, rej) => { t = setTimeout(() => rej(ms < stallMs ? nxTimeout('The AI took longer than ' + Math.round(timeout / 60000) + ' minutes. Try again or pick another service.') : nxTimeout(`${what} stopped sending anything for ${Math.max(1, Math.round(stallMs / 1000))} seconds. The connection was probably lost; try again.`)), ms); });
  try { return await Promise.race([rd.read(), stop]); }
  catch (e) { try { rd.cancel(); } catch { } throw e; }
  finally { clearTimeout(t); }
}
export function makeGradio(space, { token = '', fetch: rawFetch = globalThis.fetch, session = null, net = NET } = {}) {
  const base = spaceURL(space); const sid = session || Math.random().toString(36).slice(2, 13);
  const f = timedFetch(rawFetch, net.connectMs, space), fUp = timedFetch(rawFetch, net.uploadMs, space);
  const rdOpt = { stallMs: net.stallMs, what: space };
  let prefix = null;
  const H = (json) => ({ ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) });
  async function post(path, body) {
    const tries = prefix != null ? [prefix] : ['/gradio_api', ''];
    let last;
    for (const p of tries) {
      let r; try { r = await f(base + p + path, { method: 'POST', headers: H(true), body: JSON.stringify(body) }); } catch (e) { if (e.nxTimeout) throw e; throw new Error(`Could not reach ${base.replace('https://', '')}. If NEXORA is open on claude.ai, that page cannot reach other websites; open NEXORA from your own website.`); }
      if (r.status === 404 && tries.length > 1) { last = r; continue; }
      if (!r.ok) throw await errFrom(r, space);
      prefix = p; return r.json();
    }
    throw await errFrom(last, space);
  }
  // The browser way, as Gradio's own page does it: join the queue, then read this session's results.
  // (Hugging Face GPU Spaces answer the shorter /call/ route with "404" for callers outside their own page.)
  let cfg;
  async function config() {
    if (cfg !== undefined) return cfg;
    try { const r = await f(base + '/config', { headers: H(false) }); const c = r.ok ? await r.json() : null; cfg = c && Array.isArray(c.dependencies) ? c : null; } catch { cfg = null; }
    if (cfg && prefix == null) prefix = cfg.api_prefix || '';
    return cfg;
  }
  async function queueCall(c, name, data, timeout, onStatus) {
    const i = c.dependencies.findIndex(d => d.api_name === name); if (i < 0) throw new Error(`${space}: no step called “${name}” (not found). The Space may have changed.`);
    const d = c.dependencies[i]; const fn = d.id ?? i; const trig = d.targets?.[0]?.[0] ?? null;
    let r; try { r = await f(base + prefix + '/queue/join?', { method: 'POST', headers: H(true), body: JSON.stringify({ data, event_data: null, fn_index: fn, trigger_id: trig, session_hash: sid }) }); } catch (e) { if (e.nxTimeout) throw e; throw new Error(`Could not reach ${base.replace('https://', '')}. If NEXORA is open on claude.ai, that page cannot reach other websites; open NEXORA from your own website.`); }
    if (!r.ok) throw await errFrom(r, space);
    const { event_id: ev } = await r.json();
    const s = await f(base + prefix + '/queue/data?session_hash=' + sid, { headers: H(false) }); if (!s.ok) throw await errFrom(s, space);
    const rd = s.body?.getReader?.(); const dec = new TextDecoder(); let buf = ''; const t0 = Date.now();
    const handle = line => {
      let m; try { m = JSON.parse(line); } catch { return null; }
      if (m.event_id && ev && m.event_id !== ev) return null;
      if (m.msg === 'estimation' && m.rank > 0) onStatus?.(Math.round((Date.now() - t0) / 1000) + ' (number ' + m.rank + ' in the queue)');
      if (m.msg === 'process_completed') {
        if (m.success === false || !m.output?.data) { const why = String(m.output?.error || m.output?.title || 'no result'); throw new Error(`${space} stopped: ${why.slice(0, 300)}. ${/quota|GPU/i.test(why) ? quotaText(why) : ''}`.trim()); }
        return { data: m.output.data };
      }
      return null;
    };
    const lines = text => { buf += text; const parts = buf.split('\n'); buf = parts.pop(); for (const p of parts) { if (!p.startsWith('data:')) continue; const res = handle(p.slice(5).trim()); if (res) return res; } return null; };
    if (!rd) { const res = lines(await s.text() + '\n'); if (res) return res.data; throw new Error(space + ' sent no result.'); }
    for (;;) {
      const { done, value } = await readSoon(rd, { t0, timeout, ...rdOpt }); if (done) break;
      const res = lines(dec.decode(value, { stream: true })); if (res) { try { rd.cancel(); } catch { } return res.data; }
      onStatus?.(Math.round((Date.now() - t0) / 1000));
      if (Date.now() - t0 > timeout) { try { rd.cancel(); } catch { } throw new Error('The AI took longer than ' + Math.round(timeout / 60000) + ' minutes. Try again or pick another service.'); }
    }
    const res = lines('\n'); if (res) return res.data;
    throw new Error(space + ' closed the connection before the result came.');
  }
  async function call(name, data, { timeout = 600000, onStatus } = {}) {
    const c = await config(); if (c) return queueCall(c, name, data, timeout, onStatus);
    const { event_id: ev } = await post('/call/' + name, { data, session_hash: sid });
    if (!ev) throw new Error(space + ' did not start the job.');
    const r = await f(base + prefix + '/call/' + name + '/' + ev, { headers: H(false) }); if (!r.ok) throw await errFrom(r, space);
    const text = await readStream(r, timeout, onStatus, rdOpt);
    // the last "complete" or "error" event wins
    const events = [...text.matchAll(/event:\s*(\w+)\s*\ndata:\s*(.*)/g)];
    const done = events.filter(e => e[1] === 'complete').at(-1); const bad = events.filter(e => e[1] === 'error').at(-1);
    if (done) return JSON.parse(done[2]);
    let why = ''; try { why = bad ? JSON.parse(bad[2]) : ''; } catch { why = bad?.[2] || ''; }
    throw new Error(`${space} stopped: ${why ? String(why?.message || why).slice(0, 300) : 'no result'}. ${/quota|GPU/i.test(String(why?.message || why)) ? quotaText(String(why?.message || why)) : ''}`.trim());
  }
  async function upload(blob, name = 'image.png') {
    const fd = new FormData(); fd.append('files', blob, name);
    const tries = prefix != null ? [prefix] : ['/gradio_api', ''];
    for (const p of tries) {
      let r; try { r = await fUp(base + p + '/upload', { method: 'POST', headers: H(false), body: fd }); } catch (e) { if (e.nxTimeout) throw e; throw new Error('Could not send the picture to ' + space + '.'); }
      if (r.status === 404 && tries.length > 1) continue;
      if (!r.ok) throw await errFrom(r, space);
      prefix = p; const paths = await r.json(); return { path: paths[0], meta: { _type: 'gradio.FileData' }, orig_name: name };
    }
    throw new Error(space + ' does not take uploads.');
  }
  const fileURL = fd => !fd ? null : typeof fd === 'string' ? (/^https?:/.test(fd) ? fd : base + (prefix ?? '/gradio_api') + '/file=' + fd) : fd.url || (fd.path ? base + (prefix ?? '/gradio_api') + '/file=' + fd.path : null);
  return { base, call, upload, fileURL, session: sid, get prefix() { return prefix; } };
}
async function readStream(r, timeout, onStatus, rdOpt = {}) {
  if (!r.body?.getReader) return r.text();
  const rd = r.body.getReader(); const dec = new TextDecoder(); let text = ''; const t0 = Date.now();
  for (;;) {
    const { done, value } = await readSoon(rd, { t0, timeout, ...rdOpt }); if (done) break; text += dec.decode(value, { stream: true });
    if (/event:\s*(complete|error)/.test(text)) { try { rd.cancel(); } catch { } break; }
    onStatus?.(Math.round((Date.now() - t0) / 1000));
    if (Date.now() - t0 > timeout) { try { rd.cancel(); } catch { } throw new Error('The AI took longer than ' + Math.round(timeout / 60000) + ' minutes. Try again or pick another service.'); }
  }
  return text;
}

// ---------- fal.ai queue ----------
export function makeFal(key, { fetch: rawFetch = globalThis.fetch, poll = 1500, net = NET } = {}) {
  const f = timedFetch(rawFetch, net.connectMs, 'fal.ai');
  const H = { Authorization: 'Key ' + key, 'Content-Type': 'application/json' };
  async function run(id, input, { timeout = 600000, onStatus } = {}) {
    let r; try { r = await f('https://queue.fal.run/' + id, { method: 'POST', headers: H, body: JSON.stringify(input) }); } catch (e) { if (e.nxTimeout) throw e; throw new Error('Could not reach fal.ai. If NEXORA is open on claude.ai, that page cannot reach other websites; open NEXORA from your own website.'); }
    if (!r.ok) throw await errFrom(r, 'fal.ai');
    const q = await r.json(); const t0 = Date.now();
    for (;;) {
      await sleep(poll);
      const s = await f(q.status_url, { headers: H }); if (!s.ok) throw await errFrom(s, 'fal.ai');
      const st = await s.json(); onStatus?.(Math.round((Date.now() - t0) / 1000), st.status);
      if (st.status === 'COMPLETED') { if (st.error) throw new Error('fal.ai: ' + String(st.error).slice(0, 300)); break; }
      if (st.status === 'FAILED' || st.error) throw new Error('fal.ai: ' + String(st.error || 'the job failed').slice(0, 300));
      if (Date.now() - t0 > timeout) throw new Error('fal.ai took longer than ' + Math.round(timeout / 60000) + ' minutes.');
    }
    const res = await f(q.response_url, { headers: H }); if (!res.ok) throw await errFrom(res, 'fal.ai');
    return res.json();
  }
  return { run };
}
const firstURL = (...xs) => { for (const x of xs) { const u = typeof x === 'string' ? x : x?.url; if (u) return u; } return null; };

// ---------- the steps ----------
// Each step returns { url (of the result), via (who made it), model (a LICENCES key) }.
export async function wordsToImage(words, svc, opt = {}) {
  const prompt = imagePrompt(words, opt.style); const seed = opt.seed ?? Math.floor(Math.random() * 1e6);
  if (svc.kind === 'hf') {
    const g = makeGradio(svc.spaces?.image || HF_DEFAULTS.image, { token: svc.token, fetch: svc.fetch });
    let out;
    // a busy or waking Space gets one more try after a short wait; a used-up quota is reported at once
    for (let a = 0; ; a++) {
      try { out = await g.call('infer', [prompt, seed, false, 1024, 1024, 4], opt); break; }
      catch (e) { if (a >= 1 || e.nxTimeout && /offline/i.test(e.message) || /quota|limit|token|key|401|403/i.test(e.message)) throw new Error(e.message + (a ? ' (tried twice)' : '')); opt.onStatus?.('busy, trying again'); await new Promise(r => setTimeout(r, opt.retryMs ?? 8000)); }
    }
    return { url: g.fileURL(out[0]), via: 'Hugging Face ' + (svc.spaces?.image || HF_DEFAULTS.image), model: 'flux', prompt };
  }
  if (svc.kind === 'fal') {
    const o = await makeFal(svc.key, { fetch: svc.fetch, poll: svc.poll }).run(FAL.image.id, { prompt, image_size: 'square_hd', num_inference_steps: 4, seed, num_images: 1, enable_safety_checker: true }, opt);
    return { url: firstURL(o.images?.[0]), via: 'fal.ai ' + FAL.image.id, model: 'flux', prompt, cost: FAL.image.price };
  }
  throw new Error('Pick a service first.');
}

// image → textured GLB. `image` is { blob, url } (a URL the service can read, or a picture to upload).
export async function imageTo3D(image, svc, opt = {}) {
  const engine = opt.engine || 'trellis2';
  if (svc.kind === 'hf') {
    const space = svc.spaces?.[engine] || HF_DEFAULTS[engine];
    const g = makeGradio(space, { token: svc.token, fetch: svc.fetch });
    const file = image.blob ? await g.upload(image.blob, 'photo.png') : { path: image.url, url: image.url, meta: { _type: 'gradio.FileData' } };
    const seed = opt.seed ?? 0;
    // G2 (checked live 25 Dec 2026): Stable Fast 3D — textured UV model with a normal map, about 5 s of GPU.
    // requires_bg_remove(image, foreground) sets the button: "Run" if the picture is already cut out, else
    // "Remove Background"; run_button(label, …) then cuts it out (label becomes "Run") or makes the GLB (output 4).
    if (engine === 'sf3d') {
      const tex = opt.quality === 'best' ? 2048 : opt.quality === 'fast' ? 512 : 1024; const fr = 0.85;
      const a = await g.call('requires_bg_remove', [file, fr], opt); let label = a?.[0]?.value ?? a?.[0]; if (typeof label !== 'string') label = 'Remove Background';
      for (let k = 0; k < 2; k++) {
        const r = await g.call('run_button', [label, file, null, fr, 'None', -1, tex], opt);
        const glb = r?.[4]?.value ?? r?.[4]; if (glb && /\.glb$/i.test(String(glb.path || glb.url || ''))) return { url: g.fileURL(glb), via: 'Hugging Face ' + space, model: 'sf3d' };
        label = 'Run';
      }
      throw new Error(space + ' cut out the picture but sent no 3D model.');
    }
    // G2 (checked live 25 Dec 2026): TripoSG — detailed shape (no colour unless the texture step runs; it is skipped
    // to save free GPU time: shape 90 s of quota, texture 120 s more).
    if (engine === 'triposg') {
      await g.call('start_session', [], opt).catch(() => null);
      const seg = await g.call('run_segmentation', [file], opt);
      const steps = opt.quality === 'fast' ? 25 : 50; const faces = opt.quality === 'best' ? 300000 : 100000;
      const out = await g.call('image_to_3d', [seg?.[0], seed, steps, 7.0, true, faces], opt);
      return { url: g.fileURL(out?.[0]?.value ?? out?.[0]), via: 'Hugging Face ' + space + ' (shape only)', model: 'triposg', noColour: true };
    }
    if (engine === 'trellis2') {
      await g.call('start_session', [], opt).catch(() => null);
      let img = file; try { const p = await g.call('preprocess_image', [file], opt); if (p?.[0]) img = p[0]; } catch { }
      const s = await g.call('start_generation', [opt.seed == null, seed], opt).catch(() => [seed]);
      const res = opt.quality === 'best' ? '1536' : opt.quality === 'fast' ? '512' : '1024';
      let out; try { out = await g.call('generate_glb', [img, s?.[0] ?? seed, res, 7.5, 0.7, 12, 5.0, 7.5, 0.5, 12, 3.0, 1.0, 0.0, 12, 3.0, opt.faces || 300000, opt.quality === 'fast' ? 1024 : 2048], opt); }
      catch (e) { if (/duration.*larger than the maximum/i.test(e.message || '')) throw new Error('TRELLIS.2 needs 6 minutes of GPU for each model, more than a free Hugging Face account may use at once (it works with Hugging Face PRO or fal.ai)'); throw e; }
      return { url: g.fileURL(out[0]), via: 'Hugging Face ' + space, model: 'trellis' };
    }
    if (engine === 'trellis') {
      await g.call('start_session', [], opt).catch(() => null);
      let img = file; try { const p = await g.call('preprocess_image', [file], opt); if (p?.[0]) img = p[0]; } catch { }
      let out;
      // the Space (checked 20 Dec 2026) takes: image, gallery, a hidden state, seed, 2 × (guidance, steps), algorithm, simplify, texture size
      const pickGLB = o => (o || []).find(x => x && /\.glb$/i.test(String(x.path || x.url || x))) || o?.[2] || o?.[1];
      try { out = [pickGLB(await g.call('generate_and_extract_glb', [img, [], null, seed, 7.5, 12, 3.0, 12, 'stochastic', 0.95, 1024], opt))]; }
      catch (e) {
        if (!/not found|no such|404|unknown/i.test(e.message || '')) throw e;
        // older copies of the TRELLIS Space split the work into two steps
        await g.call('image_to_3d', [img, [], seed, 7.5, 12, 3.0, 12, 'stochastic'], opt);
        out = await g.call('extract_glb', [0.95, 1024], opt);
      }
      return { url: g.fileURL(out[0]), via: 'Hugging Face ' + space, model: 'trellis' };
    }
    if (engine === 'hunyuan') {
      const args = [null, file, null, null, null, null, 30, 5.0, 1234, 256, true, 8000, true];
      try { const out = await g.call('generation_all', args, opt); return { url: g.fileURL(out[1] || out[0]), via: 'Hugging Face ' + space, model: 'hunyuan' }; }
      catch (e) {
        // the Space's colour step can break on its side; the shape step still works (no colours then)
        if (!/texgen|not defined|texture/i.test(e.message || '')) throw e;
        const out = await g.call('shape_generation', args, opt);
        return { url: g.fileURL(out[0]), via: 'Hugging Face ' + space + ' (shape only: its colour step is broken today)', model: 'hunyuan', noColour: true };
      }
    }
  }
  if (svc.kind === 'fal') {
    const fal = makeFal(svc.key, { fetch: svc.fetch, poll: svc.poll }); const url = image.url || image.dataURL;
    if (engine === 'trellis2') { const o = await fal.run(FAL.trellis2.id, { image_url: url, resolution: opt.quality === 'best' ? 1536 : 1024, texture_size: 2048 }, opt); return { url: firstURL(o.model_glb, o.model_mesh), via: 'fal.ai ' + FAL.trellis2.id, model: 'trellis', cost: FAL.trellis2.price }; }
    if (engine === 'trellis') { const o = await fal.run(FAL.trellis.id, { image_url: url, texture_size: 1024 }, opt); return { url: firstURL(o.model_mesh, o.model_glb), via: 'fal.ai ' + FAL.trellis.id, model: 'trellis', cost: FAL.trellis.price }; }
    if (engine === 'hunyuan') { const o = await fal.run(FAL.hunyuan.id, { input_image_url: url, textured_mesh: true }, opt); return { url: firstURL(o.model_mesh, o.model_glb), via: 'fal.ai ' + FAL.hunyuan.id, model: 'hunyuan', cost: FAL.hunyuan.price }; }
    if (engine === 'triposr') { const o = await fal.run(FAL.triposr.id, { image_url: url, output_format: 'glb', do_remove_background: true }, opt); return { url: firstURL(o.model_mesh, o.model_glb), via: 'fal.ai ' + FAL.triposr.id, model: 'triposr', cost: FAL.triposr.price }; }
  }
  throw new Error('That service cannot make 3D models.');
}

// try each engine in turn until one works; reports every failure
export async function imageTo3DAny(image, svc, engines, opt = {}) {
  const fails = [];
  for (const e of engines) {
    try { opt.onStep?.(e); const r = await imageTo3D(image, svc, { ...opt, engine: e }); if (!r.url) throw new Error('no model came back'); return { ...r, engine: e, fails }; }
    catch (err) { fails.push(`${e}: ${err.message}`); if (err.status === 401 || err.status === 403) break; if (/quota/i.test(err.message || '')) { fails.push('Stopped: the free GPU quota is shared by these services, so trying the next one would only use more of it.'); break; } }
  }
  const e = new Error('No AI 3D model worked. ' + fails.join(' | ')); e.fails = fails; throw e;
}

// paint an existing model (its GLB as a data: or https: address) from words or a style picture
export async function retexture(modelURL, words, svc, opt = {}) {
  if (svc.kind === 'fal') {
    const fal = makeFal(svc.key, { fetch: svc.fetch, poll: svc.poll });
    if (opt.styleImage) { const o = await fal.run(FAL.retextureImage.id, { mesh_url: modelURL, image_url: opt.styleImage }, opt); return { url: firstURL(o.model_glb, o.model_mesh), via: 'fal.ai ' + FAL.retextureImage.id, model: 'trellis', cost: FAL.retextureImage.price }; }
    const o = await fal.run(FAL.retexture.id, { model_url: modelURL, text_style_prompt: String(words).slice(0, 600), enable_pbr: false, enable_original_uv: false }, opt);
    return { url: firstURL(o.model_glb, o.model_urls?.glb, o.model_mesh), via: 'fal.ai ' + FAL.retexture.id, model: 'meshy', cost: FAL.retexture.price };
  }
  throw new Error('Painting an existing model from words needs fal.ai for now. With Hugging Face, NEXORA makes a new model from your words instead.');
}

// ---------- colours for printing ----------
// k-means on the triangles' colours (weighted by area) → a few print colours and a colour number for every triangle
export function paletteOf(colors, areas, k = 6, iters = 12, opt = {}) {
  const n = colors.length / 3; k = Math.max(1, Math.min(k, n));
  const lin = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) lin[i] = colors[i];
  // start: the most common colour, then the colours farthest from the chosen ones
  const C = []; let best = 0; for (let i = 0; i < n; i++) if (areas[i] > areas[best]) best = i; C.push([lin[best * 3], lin[best * 3 + 1], lin[best * 3 + 2]]);
  const d2 = new Float32Array(n).fill(Infinity);
  while (C.length < k) {
    const c = C.at(-1); let far = -1, fv = -1;
    for (let i = 0; i < n; i++) { const dx = lin[i * 3] - c[0], dy = lin[i * 3 + 1] - c[1], dz = lin[i * 3 + 2] - c[2]; d2[i] = Math.min(d2[i], dx * dx + dy * dy + dz * dz); const v = d2[i] * Math.sqrt(areas[i] + 1e-9); if (v > fv) { fv = v; far = i; } }
    if (fv <= 1e-6) break; C.push([lin[far * 3], lin[far * 3 + 1], lin[far * 3 + 2]]);
  }
  const lab = new Uint8Array(n);
  for (let it = 0; it < iters; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { let bj = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const dx = lin[i * 3] - C[j][0], dy = lin[i * 3 + 1] - C[j][1], dz = lin[i * 3 + 2] - C[j][2]; const d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bj = j; } } lab[i] = bj; const a = areas[i]; S[bj][0] += lin[i * 3] * a; S[bj][1] += lin[i * 3 + 1] * a; S[bj][2] += lin[i * 3 + 2] * a; S[bj][3] += a; }
    for (let j = 0; j < C.length; j++) if (S[j][3] > 0) C[j] = [S[j][0] / S[j][3], S[j][1] / S[j][3], S[j][2] / S[j][3]];
  }
  let share = C.map(() => 0); let tot = 0; for (let i = 0; i < n; i++) { share[lab[i]] += areas[i]; tot += areas[i]; }
  // colours that cover almost nothing (the blend along a border between two colours) join the nearest real colour
  const keep = C.map((c, j) => share[j] / (tot || 1) >= (opt.minShare ?? 0.03));
  if (keep.some(k => !k) && keep.some(k => k)) {
    const map = C.map((c, j) => { if (keep[j]) return j; let bj = -1, bd = Infinity; C.forEach((d, q) => { if (!keep[q]) return; const e = (c[0] - d[0]) ** 2 + (c[1] - d[1]) ** 2 + (c[2] - d[2]) ** 2; if (e < bd) { bd = e; bj = q; } }); return bj; });
    const order = [...new Set(map)]; const re = map.map(j => order.indexOf(j));
    for (let i = 0; i < n; i++) lab[i] = re[lab[i]];
    const C2 = order.map(j => C[j]); C.length = 0; C.push(...C2);
    share = C.map(() => 0); for (let i = 0; i < n; i++) share[lab[i]] += areas[i];
  }
  return { palette: C.map(c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')), labels: lab, share: share.map(s => s / (tot || 1)) };
}
export function triAreas(pos, idx) {
  const n = idx.length / 3, out = new Float32Array(n);
  for (let t = 0; t < n; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3; const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; out[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
  return out;
}
// AI models often come with loose crumbs: specks on the floor around the model or tiny bits floating beside it.
// Triangle soup in (3 corners per triangle, one colour per triangle); crumbs out. Pieces inside the model (eyes) stay.
export function dropFloaters(pos, colors, opt = {}) {
  const nt = pos.length / 9; if (nt < 2) return { pos, colors, dropped: 0, pieces: 1 };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  const span = Math.max(...hi.map((v, k) => v - lo[k])) || 1; const q = span * 1e-5;
  const par = new Int32Array(nt); for (let i = 0; i < nt; i++) par[i] = i;
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const owner = new Map();
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) {
    const o = t * 9 + c * 3; const key = Math.round(pos[o] / q) + ',' + Math.round(pos[o + 1] / q) + ',' + Math.round(pos[o + 2] / q);
    const u = owner.get(key); if (u === undefined) owner.set(key, t); else { const a = find(u), b = find(t); if (a !== b) par[a] = b; }
  }
  const comp = new Map(); const area = (o) => { const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2], vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2]; return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); };
  const root = new Int32Array(nt);
  for (let t = 0; t < nt; t++) {
    const r = find(t); root[t] = r; let C = comp.get(r); if (!C) comp.set(r, C = { area: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
    C.area += area(t * 9); for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const v = pos[t * 9 + c * 3 + k]; if (v < C.lo[k]) C.lo[k] = v; if (v > C.hi[k]) C.hi[k] = v; }
  }
  if (comp.size < 2) return { pos, colors, dropped: 0, pieces: 1 };
  let main = null, total = 0; for (const C of comp.values()) { total += C.area; if (!main || C.area > main.area) main = C; }
  const up = opt.up ?? 1; const H = (main.hi[up] - main.lo[up]) || span; const minShare = opt.minShare ?? 0.02;
  const drop = new Set(); let dropArea = 0;
  for (const [r, C] of comp) {
    if (C === main || C.area >= main.area * minShare) continue;
    const outside = C.lo.some((v, k) => v > main.hi[k] + 1e-9) || C.hi.some((v, k) => v < main.lo[k] - 1e-9); // fully apart from the model
    const floorSpeck = C.hi[up] < main.lo[up] + H * 0.04 && (C.hi[up] - C.lo[up]) < H * 0.015;
    if (outside || floorSpeck) { drop.add(r); dropArea += C.area; }
  }
  if (!drop.size || dropArea > total * (opt.maxDrop ?? 0.25)) return { pos, colors, dropped: 0, pieces: comp.size };
  let keep = 0; for (let t = 0; t < nt; t++) if (!drop.has(root[t])) keep++;
  const P = new Float32Array(keep * 9), Cl = new Float32Array(keep * 3); let w = 0;
  for (let t = 0; t < nt; t++) { if (drop.has(root[t])) continue; P.set(pos.subarray(t * 9, t * 9 + 9), w * 9); Cl.set(colors.subarray(t * 3, t * 3 + 3), w * 3); w++; }
  return { pos: P, colors: Cl, dropped: drop.size, pieces: comp.size, droppedShare: dropArea / total };
}
// a model sized for printing: centred, resting on the floor (y = 0), `height` mm tall
export function fitToHeight(pos, height) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  const s = height / Math.max(1e-9, hi[1] - lo[1]); const c = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { out[i] = (pos[i] - c[0]) * s; out[i + 1] = (pos[i + 1] - c[1]) * s; out[i + 2] = (pos[i + 2] - c[2]) * s; }
  return { pos: out, scale: s, size: hi.map((v, k) => (v - lo[k]) * s) };
}
