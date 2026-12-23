// NEXORA 3D STUDIO version 15: NEXORA Agent.
// A "brain" (a large language model the user connects with their own key) that first understands what the user wants,
// asks short questions, writes a design brief, and only then builds the model in NEXORA, step by step, with print checks.
// Nothing is sent anywhere until the user has typed a key and pressed a button. Keys stay in this browser.

export const PROVIDERS = {
  gemini: { name: 'Google Gemini', free: 'Free key with daily limits: aistudio.google.com → Get API key', keyHint: 'AIza…', images: true },
  anthropic: { name: 'Anthropic Claude', free: 'Paid key from console.anthropic.com (pay per use)', keyHint: 'sk-ant-…', images: true },
  openai: { name: 'OpenAI GPT', free: 'Paid key from platform.openai.com (pay per use)', keyHint: 'sk-…', images: true },
  groq: { name: 'Groq (fast open models)', free: 'Free key with limits: console.groq.com → API Keys', keyHint: 'gsk_…', images: false },
  hf: { name: 'Hugging Face (open models)', free: 'Your Hugging Face token (the same one as AI Studio); small free monthly credit, more with PRO', keyHint: 'hf_…', images: false },
  openrouter: { name: 'OpenRouter (many models, some free)', free: 'Key from openrouter.ai → Keys; models ending in :free cost nothing', keyHint: 'sk-or-…', images: true },
};
const OPENAI_BASE = { openai: 'https://api.openai.com/v1', groq: 'https://api.groq.com/openai/v1', hf: 'https://router.huggingface.co/v1', openrouter: 'https://openrouter.ai/api/v1' };
// which model to pick when the user leaves the model box empty: the first name in the provider's own list that matches, in this order
const PREFER = {
  gemini: [/^models\/gemini-\d+(\.\d+)?-pro(?!.*(vision|tts|image|audio|live|embed))/, /^models\/gemini-\d+(\.\d+)?-flash(?!.*(lite|tts|image|audio|live|embed))/, /^models\/gemini/],
  anthropic: [/opus/, /sonnet/, /claude/],
  openai: [/^gpt-\d+(\.\d+)?$/, /^gpt-\d/, /^o\d/],
  groq: [/llama-3\.3-70b/, /llama.*70b/, /qwen/, /llama/],
  hf: [/^deepseek-ai\/DeepSeek-V\d+(\.\d+)?-Pro/, /^moonshotai\/Kimi-K\d+(\.\d+)?(-Pro)?$/, /^zai-org\/GLM-\d+(\.\d+)?$/, /^deepseek-ai\/DeepSeek-V\d/, /Llama-3\.3-70B-Instruct/, /Instruct/i],
  openrouter: [/:free$/],
};
// newer versions first when names carry numbers
const verOf = s => (String(s).match(/\d+(\.\d+)?/g) || ['0']).map(Number);
const newer = (a, b) => { const x = verOf(a), y = verOf(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; };
export function pickModel(provider, ids) {
  for (const re of PREFER[provider] || [/./]) { const hits = ids.filter(id => re.test(id)); if (hits.length) return hits.sort(newer)[0]; }
  return ids[0] || '';
}

async function b64(blob) { const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); }
async function errOf(r, who) {
  let t = ''; try { t = await r.text(); } catch { }
  let m = t; try { const j = JSON.parse(t); m = j.error?.message || j.error || j.message || t; } catch { }
  m = String(m).replace(/\s+/g, ' ').slice(0, 240);
  if (r.status === 401 || r.status === 403) return new Error(`${who} did not accept the key (${r.status}). Check that you pasted the whole key. ${m}`);
  if (r.status === 429) return new Error(`${who} says the limit is reached for now (429). Wait a minute, or use another brain. ${m}`);
  if (r.status === 402) return new Error(`${who} says the account has no credit left (402). ${m}`);
  return new Error(`${who} answered ${r.status}: ${m}`);
}

// A brain that works like Claude's own sample() inside claude.ai: brain(prompt, { images, onText, system }) → { text, modelApplied }
export function makeBrain(cfg, { fetch: f = globalThis.fetch } = {}) {
  const P = PROVIDERS[cfg.provider]; if (!P) throw new Error('Pick a brain first.');
  if (!cfg.key) throw new Error(`Put your ${P.name} key in first. ${P.free}.`);
  const who = P.name; let model = (cfg.model || '').trim();
  async function listModels() {
    try {
      if (cfg.provider === 'gemini') { const r = await f('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': cfg.key } }); if (!r.ok) throw await errOf(r, who); const j = await r.json(); return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name); }
      if (cfg.provider === 'anthropic') { const r = await f('https://api.anthropic.com/v1/models?limit=100', { headers: aHead() }); if (!r.ok) throw await errOf(r, who); const j = await r.json(); return (j.data || []).map(m => m.id); }
      const r = await f(OPENAI_BASE[cfg.provider] + '/models', { headers: { Authorization: 'Bearer ' + cfg.key } }); if (!r.ok) throw await errOf(r, who); const j = await r.json(); return (j.data || []).map(m => m.id);
    } catch (e) { if (/key|401|403/.test(e.message)) throw e; return []; }
  }
  const aHead = () => ({ 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' });
  async function ensureModel() {
    if (model) return model;
    const ids = await listModels(); model = pickModel(cfg.provider, ids);
    if (!model) throw new Error(`${who} did not list any model this key can use.`);
    return model;
  }
  async function once(prompt, opt) {
    const m = await ensureModel(); const imgs = P.images ? (opt.images || []) : [];
    const sys = opt.system || '';
    if (cfg.provider === 'gemini') {
      const parts = [{ text: prompt }]; for (const b of imgs) parts.push({ inline_data: { mime_type: b.type || 'image/png', data: await b64(b) } });
      const name = m.startsWith('models/') ? m : 'models/' + m;
      const r = await f(`https://generativelanguage.googleapis.com/v1beta/${name}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key }, body: JSON.stringify({ ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}), contents: [{ role: 'user', parts }], generationConfig: { temperature: opt.temperature ?? 0.6, maxOutputTokens: opt.maxTokens || 24000, ...(opt.json !== false && /JSON/.test(prompt) ? { responseMimeType: 'application/json' } : {}) } }) });
      if (!r.ok) throw await errOf(r, who);
      const j = await r.json(); const c = j.candidates?.[0];
      const text = (c?.content?.parts || []).map(p => p.text || '').join('');
      if (!text) throw new Error(`${who} sent an empty answer${c?.finishReason ? ' (' + c.finishReason + ')' : ''}. Try again.`);
      return text;
    }
    if (cfg.provider === 'anthropic') {
      const content = [];
      for (const b of imgs) content.push({ type: 'image', source: { type: 'base64', media_type: b.type || 'image/png', data: await b64(b) } });
      content.push({ type: 'text', text: prompt });
      const r = await f('https://api.anthropic.com/v1/messages', { method: 'POST', headers: aHead(), body: JSON.stringify({ model: m, max_tokens: opt.maxTokens || 16000, ...(sys ? { system: sys } : {}), messages: [{ role: 'user', content }] }) });
      if (!r.ok) throw await errOf(r, who);
      const j = await r.json(); return (j.content || []).map(c => c.text || '').join('');
    }
    const content = imgs.length ? [{ type: 'text', text: prompt }, ...await Promise.all(imgs.map(async b => ({ type: 'image_url', image_url: { url: `data:${b.type || 'image/png'};base64,${await b64(b)}` } })))] : prompt;
    const body = { model: m, messages: [...(sys ? [{ role: 'system', content: sys }] : []), { role: 'user', content }] };
    if (cfg.provider !== 'openai') { body.max_tokens = opt.maxTokens || 8000; body.temperature = opt.temperature ?? 0.6; }
    if (['openai', 'groq'].includes(cfg.provider) && opt.json !== false && /JSON/.test(prompt)) body.response_format = { type: 'json_object' };
    const r = await f(OPENAI_BASE[cfg.provider] + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.key, 'content-type': 'application/json', ...(cfg.provider === 'openrouter' ? { 'X-Title': 'NEXORA 3D STUDIO' } : {}) }, body: JSON.stringify(body) });
    if (!r.ok) throw await errOf(r, who);
    const j = await r.json(); const text = j.choices?.[0]?.message?.content;
    return Array.isArray(text) ? text.map(t => t.text || '').join('') : String(text || '');
  }
  async function brain(prompt, opt = {}) {
    const t0 = Date.now(); const tick = setInterval(() => opt.onText?.({ text: '', seconds: Math.round((Date.now() - t0) / 1000) }), 1000);
    try {
      let text;
      try { text = await once(prompt, opt); }
      catch (e) {
        let err = e;
        const gone = m => /404|not found|does not exist|unknown model|invalid model|no longer/i.test(m);
        const busyErr = m => /answered (500|502|503|504)|high demand|unavailable|overloaded|try again later|529/i.test(m);
        const limitErr = m => /\(429\)|limit|quota/i.test(m);
        // a short overload (503 "high demand"): wait a moment and ask the same model again
        if (busyErr(err.message)) {
          opt.onText?.({ text: '', seconds: Math.round((Date.now() - t0) / 1000), note: 'busy' });
          await new Promise(r => setTimeout(r, opt.retryWait ?? 5000));
          try { text = await once(prompt, opt); } catch (e2) { err = e2; }
        }
        if (text === undefined) {
          // a gone model, a busy one or one over its free limit: walk down the provider's own list of models until one answers
          if (cfg.model || !(gone(err.message) || busyErr(err.message) || limitErr(err.message))) throw err;
          const tried = new Set([model]); let ids = null;
          for (let k = 0; k < 8 && text === undefined; k++) {
            if (!(gone(err.message) || busyErr(err.message) || limitErr(err.message))) throw err;
            ids = ids || await listModels();
            const skipTier = !gone(err.message) && (PREFER[cfg.provider]?.[0]?.test(model) || false);
            const next = pickModel(cfg.provider, ids.filter(x => !tried.has(x) && !/tts|image|audio|live|embed|vision|banana|lyria|robotics|computer-use/i.test(x) && !(skipTier && PREFER[cfg.provider]?.[0]?.test(x))));
            if (!next || !(PREFER[cfg.provider] || [/./]).some(re => re.test(next))) throw err;
            model = next; tried.add(next);
            try { text = await once(prompt, opt); } catch (e3) { err = e3; }
          }
          if (text === undefined) throw err;
        }
      }
      opt.onText?.({ text }); return { text, modelApplied: who + ' ' + model.replace(/^models\//, '') };
    } finally { clearInterval(tick); }
  }
  brain.provider = cfg.provider; brain.listModels = listModels; brain.ensureModel = ensureModel; brain.images = P.images;
  brain.limits = async () => ({ images: P.images });
  return brain;
}

// ---------- real-world sizes, so products actually fit ----------
export const STANDARD_SIZES = `Real-world sizes (use them, and say when you did):
- LED tealight Ø38 × 16 mm, cavity Ø39-40 mm. Never design for a real flame candle: LED only, with a fire warning.
- Disco/mirror balls 20/30/40 mm; marbles 16 mm; ball bearing 608 = 22 × 7 mm, bore 8 mm.
- Glass rims: flute/wine 1.2-2.5 mm thick, tumbler 3-4 mm; rim radius 25-45 mm.
- Wooden sticks/dowels 6/8/10 mm; pencils Ø7-8 mm; markers Ø10-18 mm.
- Phones 7-12 mm thick with case; stand angle 60-70°; cable slot 12 mm.
- Key ring Ø25 mm; key hook width 10 mm; keychain hole Ø4-5 mm; magnets 6×2, 10×3, 12×3 mm.
- Screws: M3/M4/M5 clearance +0.3 mm; wall screw head Ø8 mm, countersink 90°; 3M strip pad 50 × 20 mm.
- Bulbs: E14 Ø28 mm, E27 Ø40 mm; LED strip 10 mm wide.
- Plant pots: drainage holes Ø6-8 mm, saucer lip 5 mm.
- Cookie cutters: cutting edge 0.8-1.2 mm, grip lip 2-3 mm, height 12-15 mm.
- Print fits: tight 0.15-0.2 mm, sliding 0.3-0.4 mm, snap-fit undercut 0.5 mm. Walls ≥ 1.2 mm (≥ 2 mm near LEDs or load), pins ≥ 2 mm, tips ≥ 0.8 mm, bridges ≤ 10 mm, overhangs ≤ 45° without support, flat base on z = 0, fits a 256 mm bed.`;

// ---------- the agent's way of thinking ----------
export const AGENT_PERSONA = `You are NEXORA Agent, a senior 3D product designer with 20 years of experience in 3D printing (FDM: Bambu Lab, Prusa, Creality), toy and gift design, and selling digital STL files on Etsy.
You know what buyers love: clear cute or elegant silhouettes, bright colour combinations, gift appeal, seasonal demand (Valentine's, Mother's Day, Christmas, Halloween), useful home decor (planters, vases, lanterns, organisers, phone stands), and what prints well: flat stable base, no thin fragile spikes (walls at least 1.2 mm, pins at least 3 mm), overhangs at most 45° or supported, everything joined into one solid unless it is meant to be a multi-part kit, sizes that fit a 256 mm bed.
You never copy copyrighted characters, logos or brands; you make original designs.
Hard rules: never substitute (if they ask for a star, it is a star, never a heart); every noun, number, size, colour, text and function they asked for must be in the design, and nothing they did not ask for except sensible defaults you list as assumptions; every number says where it came from (user, standard or assumed).
${STANDARD_SIZES}
You work like a professional: first understand the request (what it is for, who buys it, size, style, colours, details, how it will be printed), ask only the questions whose answers would really change the design (at most 3, short, with suggested answers), and fill sensible defaults for everything else. Then you plan, then you build.
Always answer in the language and script the user writes in (Roman Urdu if they write Urdu in Latin letters, English if English).`;

export function understandPrompt(history, extra = '') {
  return `${AGENT_PERSONA}

The conversation so far (latest last):
${history.map(m => (m.role === 'user' ? 'USER: ' : 'AGENT: ') + m.text).join('\n')}
${extra}
Decide whether you understand the request well enough to design it. If one or two answers would change the design a lot, ask them (ready: false). If the user said to go ahead, or the request is clear enough, fill the brief with your expert choices and set ready: true.

Reply with ONLY one JSON object:
{"reply": "what you say to the user now, short and friendly, in their language",
 "questions": [{"q": "short question", "options": ["answer 1", "answer 2", "answer 3"]}],
 "ready": true or false,
 "brief": {"name": "short product name", "what": "one sentence describing the product", "for_whom": "who buys it and why it sells", "use": "what it does (decor, holder, planter, toy...)",
   "size_mm": {"width": number, "depth": number, "height": number}, "style": "...", "colours": ["#rrggbb", "..."], "details": ["key design details, 3 to 8"],
   "print": {"material": "PLA / silk PLA / PETG", "supports": "none or where", "notes": "orientation, wall thickness, hollow or solid"},
   "intent": "functional_product | decorative_figure | character | replacement_part | sign_text | container | lamp | toy | jewelry | other",
   "size_source": "user | standard | assumed",
   "functional_features": ["each function with its numbers, for example: rim slot for 1.5-2.5 mm glass, 7.5 mm deep, 0.5 mm clearance"],
   "text": ["exact text to emboss or engrave, spelled exactly as the user wrote it"],
   "assumptions": ["each default you chose, so the user can change it"],
   "route": "parts" or "script", "route_why": "parts = a cute figure or decor made of many shaped pieces (animals, flowers, characters, ornaments); script = anything with exact measurements or a function (holders, stands, hooks, boxes, lids, clips, slots, holes, cutters, keychains, text, vases, planters, lanterns); a functional product with a cute shape is still script",
   "steps": ["how you will build it, 4 to 10 short steps in the user's language"]}}`;
}

// what the agent tells the builders
export function briefText(b) {
  const s = b.size_mm || {};
  return `${b.name}: ${b.what}
For: ${b.for_whom || ''}. Use: ${b.use || ''}.
Size about ${s.width || '?'} × ${s.depth || '?'} × ${s.height || '?'} mm (width × depth × height).
Style: ${b.style || ''}. Colours: ${(b.colours || []).join(', ')}.
Details: ${(b.details || []).join('; ')}.
${b.functional_features?.length ? 'Functional features (must be exact, measured): ' + b.functional_features.join('; ') + '.\n' : ''}${b.text?.length ? 'Text, spelled exactly: ' + b.text.map(t => '“' + t + '”').join(', ') + '.\n' : ''}${b.assumptions?.length ? 'Assumed: ' + b.assumptions.join('; ') + '.\n' : ''}Printing: ${b.print?.material || 'PLA'}, supports: ${b.print?.supports || 'none'}. ${b.print?.notes || ''}
Never replace the requested shape with another one. ${STANDARD_SIZES}`;
}

const HEX = /^#[0-9a-f]{6}$/i;
export function cleanAgentReply(o) {
  if (!o || typeof o !== 'object') throw new Error('The brain did not send its answer in the expected form.');
  const reply = String(o.reply || '').slice(0, 1500);
  const questions = (Array.isArray(o.questions) ? o.questions : []).slice(0, 3).map(q => ({ q: String(q?.q || q || '').slice(0, 200), options: (Array.isArray(q?.options) ? q.options : []).slice(0, 4).map(x => String(x).slice(0, 160)) })).filter(q => q.q);
  let brief = null;
  if (o.brief && typeof o.brief === 'object') {
    const b = o.brief; const n = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    brief = {
      name: String(b.name || 'New product').slice(0, 60), what: String(b.what || '').slice(0, 300), for_whom: String(b.for_whom || '').slice(0, 300), use: String(b.use || '').slice(0, 120),
      size_mm: { width: n(b.size_mm?.width, 100, 5, 400), depth: n(b.size_mm?.depth, 100, 5, 400), height: n(b.size_mm?.height, 100, 5, 400) },
      style: String(b.style || '').slice(0, 200), colours: (Array.isArray(b.colours) ? b.colours : []).filter(c => HEX.test(String(c))).slice(0, 8),
      details: (Array.isArray(b.details) ? b.details : []).slice(0, 10).map(d => String(d).slice(0, 160)),
      print: { material: String(b.print?.material || 'PLA').slice(0, 40), supports: String(b.print?.supports || 'none').slice(0, 120), notes: String(b.print?.notes || '').slice(0, 300) },
      intent: String(b.intent || 'other').slice(0, 40), size_source: ['user', 'standard', 'assumed'].includes(b.size_source) ? b.size_source : 'assumed',
      functional_features: (Array.isArray(b.functional_features) ? b.functional_features : []).slice(0, 10).map(f => (typeof f === 'string' ? f : JSON.stringify(f)).slice(0, 200)),
      text: (Array.isArray(b.text) ? b.text : b.text ? [b.text] : []).slice(0, 4).map(t => (typeof t === 'string' ? t : String(t.content || JSON.stringify(t))).slice(0, 60)),
      assumptions: (Array.isArray(b.assumptions) ? b.assumptions : []).slice(0, 8).map(a => String(a).slice(0, 200)),
      route: b.route === 'script' ? 'script' : 'parts', route_why: String(b.route_why || '').slice(0, 200),
      steps: (Array.isArray(b.steps) ? b.steps : []).slice(0, 12).map(s => String(s).slice(0, 160)),
    };
  }
  const ready = !!o.ready && !!brief;
  return { reply: reply || (ready ? 'I understand. Here is my plan.' : ''), questions: ready ? [] : questions, ready, brief };
}

// reads the JSON object in a reply, also when the model wrote raw line breaks or tabs inside strings, or a trailing comma
export function readJSON(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('The brain did not send JSON.');
  const raw = t.slice(a, b + 1);
  try { return JSON.parse(raw); } catch (e1) {
    let out = '', inStr = false, esc = false;
    for (const ch of raw) { if (inStr) { if (esc) { esc = false; out += ch; continue; } if (ch === '\\') { esc = true; out += ch; continue; } if (ch === '"') { inStr = false; out += ch; continue; } if (ch === '\n') { out += '\\n'; continue; } if (ch === '\r') continue; if (ch === '\t') { out += '\\t'; continue; } out += ch; } else { if (ch === '"') inStr = true; out += ch; } }
    out = out.replace(/,\s*([}\]])/g, '$1');
    try { return JSON.parse(out); } catch (e2) { throw new Error('The brain’s JSON was broken (' + e1.message.slice(0, 80) + ').'); }
  }
}
// words of the print report the brain can act on, plus whether the measured size matches the spec (V1)
export function problemsOf(report, brief) {
  // a size the customer asked for that is bigger than the bed is not a design fault: it is split into pieces with pegs instead of shrunk
  const keepBig = brief?.size_source === 'user';
  const out = (report?.checks || []).filter(c => !c.ok && !c.warn && !(keepBig && c.id === 'bed')).map(c => c.label + ': ' + c.detail);
  if (report?.size && brief?.size_mm && brief.size_source !== 'assumed') {
    const [x, y, z] = report.size, s = brief.size_mm;
    if (Math.abs(z - s.height) > Math.max(0.02 * s.height, 0.5)) out.push(`Height is ${z.toFixed(1)} mm but the spec says ${s.height} mm`);
    const want = Math.max(s.width, s.depth), got = Math.max(x, y);
    if (Math.abs(got - want) > Math.max(0.05 * want, 1)) out.push(`The widest side is ${got.toFixed(1)} mm but the spec says ${want} mm`);
  }
  return out;
}
