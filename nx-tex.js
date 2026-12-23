// NEXORA 3D STUDIO version 11: word to texture ("AI Texturing" in NEXORA's own way).
// You describe a surface in plain words ("glossy pink marble with gold veins", "lal lakri", "galaxy with stars")
// and this module turns the words into a recipe, then paints seamless surface pictures from the recipe:
// a colour picture, a roughness + metal picture and a normal (relief) picture, ready for PBR viewers and GLB export.
// It runs fully in the browser with maths, not with a neural network, so it is fast and free, and the same
// recipe always gives the same pictures (only the small recipe is saved in the project).
// Pure module: no browser APIs, so it can be tested on its own.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const HEX = /^#[0-9a-f]{6}$/i;
const fract = x => x - Math.floor(x);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };
export const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const rgbHex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function rgbHsl([r, g, b]) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hslRgb([h, s, l]) { if (!s) return [l, l, l]; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = t => { t = fract(t); return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
export function adjustHex(hex, { sat = 1, light = 0, hue = 0 } = {}) { const [h, s, l] = rgbHsl(hexRGB(hex)); return rgbHex(hslRgb([fract(h + hue), clamp(s * sat, 0, 1), clamp(l + light, 0, 1)])); }

// ---------- colour words (English and Roman Urdu) ----------
export const TEX_COLORS = {
  red: '#e0262f', lal: '#e0262f', crimson: '#b8102c', ruby: '#c3123d', cherry: '#d2042d', scarlet: '#ff2d2d', wine: '#7b1630', maroon: '#7a1c2c', burgundy: '#6d1a2a',
  pink: '#ff7eb6', gulabi: '#ff7eb6', 'hot pink': '#ff3d9a', 'baby pink': '#ffc4dc', blush: '#f7b8c8', rose: '#f0628c', magenta: '#ff2fb9', fuchsia: '#f72fd0', 'neon pink': '#ff1fa8',
  orange: '#ff8a1f', narangi: '#ff8a1f', coral: '#ff6f61', peach: '#ffb48a', salmon: '#fa8f7a', amber: '#ffb000', tangerine: '#ff9408',
  yellow: '#ffd21f', peela: '#ffd21f', peeli: '#ffd21f', lemon: '#fff04a', mustard: '#e0ac10', honey: '#e8a33a', golden: '#f2b632', sunehra: '#f2b632', sunehri: '#f2b632',
  green: '#2fbf5a', hara: '#2fbf5a', hari: '#2fbf5a', lime: '#9ee82a', mint: '#8ff0c8', emerald: '#0fa968', olive: '#7d8c2a', sage: '#9ebf98', forest: '#1f6b3a', 'neon green': '#39ff5a', jade: '#00a86b',
  blue: '#2f7bff', neela: '#2f7bff', neeli: '#2f7bff', 'sky blue': '#6ec8ff', aasmani: '#6ec8ff', 'baby blue': '#a9d8ff', navy: '#1b2a6b', 'royal blue': '#2242d8', cobalt: '#0047ab', sapphire: '#1846c9', turquoise: '#1ed6c8', cyan: '#21e0ff', teal: '#109a93', aqua: '#39e6e0',
  purple: '#8e44f0', jamni: '#8e44f0', violet: '#7a3cff', lilac: '#c49cff', lavender: '#c9b3ff', plum: '#7d2a6e', grape: '#6a2ca0', indigo: '#4b2bd6',
  brown: '#8b5a3c', bhoora: '#8b5a3c', chocolate: '#4e2c1d', caramel: '#c27a3a', coffee: '#6f4a33', tan: '#d2a679', beige: '#e3cfaa', cream: '#f6ead2', ivory: '#fbf4e2',
  white: '#f7f6f2', safed: '#f7f6f2', pearl: '#f2ede6', snow: '#fbfdff', black: '#1d1d22', kala: '#1d1d22', kaala: '#1d1d22', kaali: '#1d1d22', charcoal: '#36373d', grey: '#9a9ca3', gray: '#9a9ca3', silver: '#c9ccd2', chandi: '#c9ccd2',
  gold: '#e3b23c', sona: '#e3b23c', 'rose gold': '#e8a898', copper: '#c8743a', bronze: '#a8692b', brass: '#c9a43c',
};
const COLOR_KEYS = Object.keys(TEX_COLORS).sort((a, b) => b.length - a.length);

// ---------- surface looks ----------
// each look: label, words that pick it, default colours, tile size in mm, finish (rough 0-1, metal 0-1, clear 0-1, sheen 0-1)
export const LOOKS = {
  painted: { label: 'Smooth painted', words: [], colors: ['#ff7eb6', '#ff3d9a'], tile: 60, finish: { rough: 0.45 } },
  marble: { label: 'Marble', words: ['marble', 'marmar', 'sang-e-marmar'], colors: ['#f7f3ee', '#9a8f86', '#d9cfc5'], tile: 90, finish: { rough: 0.18, clear: 0.6 } },
  granite: { label: 'Granite / stone', words: ['granite', 'stone', 'patthar', 'pathar', 'rock', 'pebble'], colors: ['#8d8a86', '#3c3a39', '#d6d0c8'], tile: 50, finish: { rough: 0.75 } },
  terrazzo: { label: 'Terrazzo', words: ['terrazzo', 'confetti', 'speckle', 'sprinkles'], colors: ['#f4efe7', '#ff6f61', '#2f7bff', '#ffd21f', '#2fbf5a'], tile: 60, finish: { rough: 0.35 } },
  concrete: { label: 'Concrete', words: ['concrete', 'cement', 'plaster'], colors: ['#b9b6b0', '#8e8b86'], tile: 70, finish: { rough: 0.9 } },
  wood: { label: 'Wood', words: ['wood', 'wooden', 'lakri', 'lakdi', 'oak', 'walnut', 'pine', 'timber', 'plank'], colors: ['#c58a52', '#7a4a26'], tile: 80, finish: { rough: 0.6 } },
  cork: { label: 'Cork', words: ['cork'], colors: ['#c9925c', '#8a5a30'], tile: 40, finish: { rough: 0.9 } },
  brick: { label: 'Brick wall', words: ['brick', 'eent', 'int'], colors: ['#b5482f', '#d9d2c6'], tile: 80, finish: { rough: 0.85 } },
  tiles: { label: 'Tiles', words: ['tile', 'tiles', 'mosaic'], colors: ['#ffffff', '#2f7bff', '#b8c0cc'], tile: 60, finish: { rough: 0.2, clear: 0.5 } },
  honeycomb: { label: 'Honeycomb', words: ['honeycomb', 'hexagon', 'hex', 'shehad'], colors: ['#f2b632', '#9c5f10'], tile: 40, finish: { rough: 0.35 } },
  fabric: { label: 'Woven fabric', words: ['fabric', 'cloth', 'kapra', 'kapda', 'linen', 'canvas', 'cotton', 'woven'], colors: ['#e3cfaa', '#b8a07a'], tile: 20, finish: { rough: 0.95, sheen: 0.4 } },
  knit: { label: 'Knitted wool', words: ['knit', 'knitted', 'wool', 'sweater', 'crochet', 'yarn', 'oon'], colors: ['#f0628c', '#b83a62'], tile: 30, finish: { rough: 0.95, sheen: 0.6 } },
  denim: { label: 'Denim', words: ['denim', 'jeans', 'jean'], colors: ['#2a4f8f', '#a9c1e6'], tile: 25, finish: { rough: 0.95 } },
  velvet: { label: 'Velvet / plush', words: ['velvet', 'plush', 'fur', 'fuzzy', 'soft'], colors: ['#8e44f0', '#5a1fb0'], tile: 40, finish: { rough: 0.9, sheen: 1 } },
  leather: { label: 'Leather', words: ['leather', 'chamra', 'chamda', 'suede'], colors: ['#7a3f1d', '#4a2410'], tile: 30, finish: { rough: 0.55 } },
  plaid: { label: 'Plaid / tartan', words: ['plaid', 'tartan', 'flannel', 'check', 'checked'], colors: ['#c3123d', '#1b2a6b', '#1d1d22'], tile: 50, finish: { rough: 0.9, sheen: 0.3 } },
  brushed: { label: 'Brushed metal', words: ['brushed', 'steel', 'aluminium', 'aluminum', 'metal', 'loha', 'iron'], colors: ['#c9ccd2', '#8e9299'], tile: 40, finish: { rough: 0.35, metal: 1 } },
  hammered: { label: 'Hammered metal', words: ['hammered', 'beaten'], colors: ['#c8743a', '#7a3f1d'], tile: 40, finish: { rough: 0.25, metal: 1 } },
  chrome: { label: 'Mirror chrome / gold', words: ['chrome', 'mirror', 'polished', 'gold', 'sona', 'golden', 'silver', 'chandi', 'rose gold', 'copper', 'bronze', 'brass'], colors: ['#e3b23c', '#b78a20'], tile: 60, finish: { rough: 0.12, metal: 1 } },
  rust: { label: 'Rust / old metal', words: ['rust', 'rusty', 'zang', 'patina', 'corroded', 'weathered'], colors: ['#8e9299', '#a5461a', '#5c2a10'], tile: 60, finish: { rough: 0.7, metal: 0.6 } },
  carbon: { label: 'Carbon fibre', words: ['carbon', 'fibre', 'fiber'], colors: ['#1d1d22', '#4a4c55'], tile: 12, finish: { rough: 0.25, clear: 1 } },
  camo: { label: 'Camouflage', words: ['camo', 'camouflage', 'army', 'military'], colors: ['#4d5a2b', '#7d8c4a', '#3a2e1f', '#b8a77a'], tile: 90, finish: { rough: 0.85 } },
  leopard: { label: 'Leopard print', words: ['leopard', 'cheetah', 'cheeta', 'jaguar', 'animal print'], colors: ['#e3b06a', '#1d1d22', '#8b5a2b'], tile: 50, finish: { rough: 0.8, sheen: 0.4 } },
  zebra: { label: 'Zebra / tiger stripes', words: ['zebra', 'tiger', 'sher', 'cheetah stripes'], colors: ['#f7f6f2', '#1d1d22'], tile: 70, finish: { rough: 0.7 } },
  giraffe: { label: 'Giraffe patches', words: ['giraffe', 'cow', 'patches', 'spots'], colors: ['#f6ead2', '#b5651d'], tile: 70, finish: { rough: 0.7 } },
  scales: { label: 'Dragon / fish scales', words: ['scale', 'scales', 'dragon', 'mermaid', 'fish', 'machli', 'reptile'], colors: ['#21e0ff', '#7a3cff', '#0fa968'], tile: 30, finish: { rough: 0.25, clear: 0.6 } },
  snake: { label: 'Snake skin', words: ['snake', 'saanp', 'python', 'serpent', 'crocodile', 'croc'], colors: ['#7d8c2a', '#2c3312', '#d9cf8f'], tile: 30, finish: { rough: 0.35 } },
  galaxy: { label: 'Galaxy / space', words: ['galaxy', 'space', 'nebula', 'cosmic', 'universe', 'stars', 'sitare', 'sitaray', 'starry', 'night sky'], colors: ['#0b0820', '#7a3cff', '#ff3d9a', '#21e0ff'], tile: 120, finish: { rough: 0.2, clear: 0.7 } },
  lava: { label: 'Lava / fire', words: ['lava', 'magma', 'fire', 'aag', 'volcano', 'flame'], colors: ['#1d1412', '#ff4500', '#ffcf3f'], tile: 70, finish: { rough: 0.7 } },
  ice: { label: 'Ice / crystal', words: ['ice', 'barf', 'frozen', 'crystal', 'frost', 'glacier'], colors: ['#d9f4ff', '#6ec8ff', '#ffffff'], tile: 60, finish: { rough: 0.1, clear: 1 } },
  holo: { label: 'Holographic / opal', words: ['holographic', 'holo', 'iridescent', 'opal', 'pearlescent', 'unicorn', 'chameleon'], colors: ['#ff7eb6', '#6ec8ff', '#c49cff', '#8ff0c8'], tile: 90, finish: { rough: 0.15, metal: 0.4, clear: 1 } },
  rainbow: { label: 'Rainbow / gradient', words: ['rainbow', 'gradient', 'ombre', 'sunset', 'pride', 'dhanak', 'qaus'], colors: ['#ff2d2d', '#ff8a1f', '#ffd21f', '#2fbf5a', '#2f7bff', '#8e44f0'], tile: 120, finish: { rough: 0.3, clear: 0.5 } },
  clouds: { label: 'Clouds / sky', words: ['cloud', 'clouds', 'sky', 'badal', 'aasmaan', 'dreamy'], colors: ['#6ec8ff', '#ffffff'], tile: 120, finish: { rough: 0.5 } },
  stripes: { label: 'Stripes', words: ['stripe', 'stripes', 'striped', 'lines', 'dhaari'], colors: ['#ffffff', '#ff3d9a'], tile: 40, finish: { rough: 0.4 } },
  candy: { label: 'Candy cane swirl', words: ['candy', 'candy cane', 'peppermint', 'lollipop', 'swirl', 'christmas'], colors: ['#ffffff', '#e0262f'], tile: 40, finish: { rough: 0.15, clear: 1 } },
  dots: { label: 'Polka dots', words: ['polka', 'dot', 'dots', 'dotted', 'nuqte', 'bindi'], colors: ['#ff7eb6', '#ffffff'], tile: 40, finish: { rough: 0.4 } },
  checker: { label: 'Checkerboard', words: ['checker', 'checkerboard', 'chess', 'checkered'], colors: ['#1d1d22', '#f7f6f2'], tile: 40, finish: { rough: 0.3 } },
  hearts: { label: 'Little hearts', words: ['heart', 'hearts', 'dil', 'love', 'valentine', 'valentines'], colors: ['#ffc4dc', '#ff3d9a'], tile: 40, finish: { rough: 0.35 } },
  starsPattern: { label: 'Little stars', words: ['star pattern', 'tara', 'taray', 'twinkle'], colors: ['#1b2a6b', '#ffd21f'], tile: 40, finish: { rough: 0.35 } },
  floral: { label: 'Flowers (ditsy floral)', words: ['flower', 'flowers', 'floral', 'phool', 'blossom', 'daisy', 'sakura', 'cherry blossom'], colors: ['#fff4f8', '#ff7eb6', '#ffd21f', '#2fbf5a'], tile: 50, finish: { rough: 0.45 } },
};
export const LOOK_KEYS = Object.keys(LOOKS);
const LOOK_WORDS = []; for (const [k, L] of Object.entries(LOOKS)) for (const w of L.words) LOOK_WORDS.push([w, k]); LOOK_WORDS.sort((a, b) => b[0].length - a[0].length);

const FINISH_WORDS = [
  [['glossy', 'gloss', 'shiny', 'chamakdar', 'chamakdaar', 'wet', 'lacquer', 'glazed', 'polished'], { rough: 0.12, clear: 0.8 }],
  [['matte', 'matt', 'flat', 'dull', 'chalky'], { rough: 0.85, clear: 0 }],
  [['silk', 'silky', 'satin', 'resham'], { rough: 0.3, clear: 0.4, sheen: 0.3 }],
  [['metallic', 'metal flake', 'sparkle', 'glitter', 'shimmer'], { metal: 0.7, rough: 0.3 }],
];
const MOOD_WORDS = { pastel: { sat: 0.55, light: 0.18 }, neon: { sat: 1.5, light: 0.05 }, vivid: { sat: 1.35 }, bright: { sat: 1.2, light: 0.06 }, bold: { sat: 1.25 }, dark: { light: -0.18 }, deep: { light: -0.12, sat: 1.1 }, light: { light: 0.15 }, muted: { sat: 0.6 }, faded: { sat: 0.5, light: 0.1 }, warm: { hue: -0.02 }, cool: { hue: 0.03 } };
const AGE_WORDS = ['old', 'worn', 'aged', 'vintage', 'rustic', 'distressed', 'purana', 'purani', 'antique', 'grunge', 'scratched'];
const SIZE_WORDS = { big: 0.55, large: 0.55, bold: 0.8, huge: 0.4, bada: 0.55, bari: 0.55, small: 1.8, tiny: 2.6, fine: 2, mini: 2.2, chota: 1.8, chhota: 1.8, choti: 1.8 };

// ---------- prompt to recipe ----------
const words = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9#\- ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const has = (t, w) => t.includes(' ' + w + ' ');
export function parseTexturePrompt(text, opt = {}) {
  const t = words(text); const notes = []; const matched = [];
  // look
  let look = opt.look && LOOKS[opt.look] ? opt.look : null;
  if (!look) for (const [w, k] of LOOK_WORDS) if (has(t, w)) { look = k; matched.push(w); break; }
  const metalWord = ['gold', 'sona', 'golden', 'silver', 'chandi', 'rose gold', 'copper', 'bronze', 'brass'].find(w => has(t, w));
  if (!look) { look = 'painted'; notes.push('No pattern word was found, so a smooth painted look is used. Try words like marble, wood, galaxy, leopard or hearts.'); }
  const L = LOOKS[look];
  // colours in the order they appear
  const found = []; let rest = t;
  for (const w of COLOR_KEYS) { let i = rest.indexOf(' ' + w + ' '); while (i >= 0) { found.push([i, TEX_COLORS[w], w]); rest = rest.slice(0, i + 1) + '_'.repeat(w.length) + rest.slice(i + 1 + w.length); i = rest.indexOf(' ' + w + ' '); } }
  for (const h of String(text || '').match(/#[0-9a-f]{6}\b/gi) || []) found.push([t.indexOf(h.toLowerCase()), h.toLowerCase(), h]);
  found.sort((a, b) => a[0] - b[0]);
  let colors = [...new Set(found.map(f => f[1]))];
  for (const f of found) matched.push(f[2]);
  // a metal word on a metal look sets the metal's colour only
  if (look === 'chrome' && metalWord) colors = colors.length ? colors : [TEX_COLORS[metalWord], adjustHex(TEX_COLORS[metalWord], { light: -0.2 })];
  if (!colors.length) colors = L.colors.slice();
  else if (colors.length === 1) {
    // one colour: build the rest of the palette around it so the look keeps its shading
    const c = colors[0]; const def = L.colors;
    if (['zebra', 'checker', 'stripes', 'candy', 'dots', 'hearts', 'starsPattern'].includes(look)) colors = [c, def[0] === c ? def[1] : (lum(hexRGB(c)) > 0.6 ? '#1d1d22' : '#ffffff')];
    else if (look === 'galaxy') colors = ['#0b0820', c, adjustHex(c, { hue: 0.12 }), '#ffffff'];
    else colors = [c, adjustHex(c, { light: -0.22, sat: 1.05 }), adjustHex(c, { light: 0.15 })].slice(0, Math.max(2, def.length));
  } else if (colors.length < L.colors.length && !['painted'].includes(look)) {
    // fill with tints of the user's colours, never with unrelated default colours
    while (colors.length < Math.min(L.colors.length, 3)) colors.push(adjustHex(colors[colors.length % 2], { light: colors.length % 2 ? -0.2 : 0.2 }));
  }
  // mood
  const mood = { sat: 1, light: 0, hue: 0 };
  for (const [w, m] of Object.entries(MOOD_WORDS)) if (has(t, w)) { matched.push(w); mood.sat *= m.sat ?? 1; mood.light += m.light ?? 0; mood.hue += m.hue ?? 0; }
  if (mood.sat !== 1 || mood.light || mood.hue) colors = colors.map(c => adjustHex(c, mood));
  // finish
  const finish = { rough: 0.5, metal: 0, clear: 0, sheen: 0, ...L.finish };
  for (const [ws, f] of FINISH_WORDS) for (const w of ws) if (has(t, w)) { Object.assign(finish, f); matched.push(w); break; }
  if (metalWord && look !== 'chrome' && look !== 'brushed' && look !== 'hammered' && look !== 'rust') { /* gold veins etc. stay colour */ }
  const age = AGE_WORDS.some(w => has(t, w)); if (age) { finish.rough = clamp(finish.rough + 0.2, 0, 1); finish.clear = 0; matched.push('worn'); }
  let scale = 1; for (const [w, k] of Object.entries(SIZE_WORDS)) if (has(t, w)) { scale *= k; matched.push(w); }
  const seed = opt.seed != null ? Math.round(clamp(num(opt.seed, 1), 0, 99999)) : hashStr(t) % 1000;
  return cleanRecipe({ prompt: String(text || '').slice(0, 300), look, colors, finish, age, scale, seed, tile: L.tile, notes, matched: [...new Set(matched)] });
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// recipe from a project file: known look, valid colours, numbers in range
export function cleanRecipe(r) {
  if (!r || typeof r !== 'object' || !LOOKS[r.look]) return null;
  const colors = (Array.isArray(r.colors) ? r.colors : []).filter(c => typeof c === 'string' && HEX.test(c)).slice(0, 8).map(c => c.toLowerCase());
  if (!colors.length) colors.push(...LOOKS[r.look].colors);
  const f = r.finish || {};
  const out = {
    prompt: String(r.prompt || '').slice(0, 300), look: r.look, colors,
    finish: { rough: clamp(num(f.rough, 0.5), 0, 1), metal: clamp(num(f.metal, 0), 0, 1), clear: clamp(num(f.clear, 0), 0, 1), sheen: clamp(num(f.sheen, 0), 0, 1) },
    age: !!r.age, scale: clamp(num(r.scale, 1), 0.2, 4), seed: Math.round(clamp(num(r.seed, 1), 0, 99999)), tile: clamp(num(r.tile, LOOKS[r.look].tile), 5, 500),
    size: [256, 512, 1024].includes(r.size) ? r.size : 512, bump: clamp(num(r.bump, 1), 0, 3),
  };
  if (Array.isArray(r.notes)) out.notes = r.notes.slice(0, 4).map(s => String(s).slice(0, 200));
  if (Array.isArray(r.matched)) out.matched = r.matched.slice(0, 20).map(s => String(s).slice(0, 30));
  if (r.baked === true) out.baked = true;
  return out;
}
export const recipeKey = r => JSON.stringify([r.look, r.colors, r.finish, r.age, r.scale, r.seed, r.size, r.bump]);

// variations: same words, other seeds and palette orders (like several takes to choose from)
export function variations(r, n = 4) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = r.colors.slice(); if (i % 2 === 1 && c.length > 2) { const a = c[1]; c[1] = c[2]; c[2] = a; }
    if (i === 3 && c.length >= 2 && !['galaxy', 'lava'].includes(r.look)) c.reverse();
    out.push(cleanRecipe({ ...r, seed: (r.seed + i * 7919) % 100000, colors: c }));
  }
  return out;
}

// ---------- seamless noise ----------
function rng(seed) { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function makeNoise(seed) {
  const R = rng(seed + 11); const perm = new Uint16Array(512); const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const val = new Float32Array(256); for (let i = 0; i < 256; i++) val[i] = R();
  const h = (x, y) => val[perm[(perm[x & 255] + y) & 511] & 255];
  // value noise that repeats every per cells (per is a whole number)
  const vnoise = (x, y, per) => {
    const xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi;
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return mix(mix(h(x0, y0), h(x1, y0), u), mix(h(x0, y1), h(x1, y1), u), v);
  };
  // fractal noise on the unit square, seamless: base = cells across at the first octave
  const fbm = (u, v, base = 4, oct = 5, gain = 0.5) => { let a = 1, s = 0, n = 0, f = base; for (let o = 0; o < oct; o++) { s += a * vnoise(u * f, v * f, f); n += a; a *= gain; f *= 2; } return s / n; };
  // cellular noise on the unit square, seamless: returns nearest distance, second distance and cell id
  const pts = new Map();
  const cellPt = (cx, cy, per) => { const k = cx * 4096 + cy + per * 9e6; let q = pts.get(k); if (!q) { const a = h(cx * 7 + 3, cy * 13 + per), b = h(cx * 11 + per, cy * 5 + 1), c = h(cx + 17, cy + 29); q = [a, b, c]; pts.set(k, q); } return q; };
  const cells = (u, v, per, jit = 1) => {
    const x = u * per, y = v * per; const xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9, id = 0, ox = 0, oy = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j; const wx = ((cx % per) + per) % per, wy = ((cy % per) + per) % per; const q = cellPt(wx, wy, per);
      const px = cx + 0.5 + (q[0] - 0.5) * jit, py = cy + 0.5 + (q[1] - 0.5) * jit; const d = Math.hypot(px - x, py - y);
      if (d < d1) { d2 = d1; d1 = d; id = q[2]; ox = px - x; oy = py - y; } else if (d < d2) d2 = d;
    }
    return { d1, d2, id, ox, oy };
  };
  return { vnoise, fbm, cells, rand: R };
}

// ---------- painting the pictures ----------
// palette helper: pick colour i (wraps) as [r,g,b] 0-1 in sRGB
const P = (pal, i) => pal[((i % pal.length) + pal.length) % pal.length];
const ramp = (pal, t) => { t = clamp(t, 0, 1) * (pal.length - 1); const i = Math.floor(t); return mixC(P(pal, i), P(pal, Math.min(pal.length - 1, i + 1)), t - i); };
// every look returns [r,g,b] colour, height 0-1, roughness offset, metal 0-1 at (u,v) in the unit square
function lookFn(look, N, pal, sc, fin) {
  const rep = n => Math.max(1, Math.round(n * sc));
  switch (look) {
    case 'painted': return (u, v) => { const n = N.fbm(u, v, rep(2), 4); return [mixC(P(pal, 0), P(pal, 1), smooth(0.35, 0.75, n) * 0.35), 0.5 + (n - 0.5) * 0.1, 0, 0]; };
    case 'marble': { const k = rep(2); return (u, v) => { const w = N.fbm(u, v, rep(3), 6); const s = Math.abs(Math.sin((u + v * 0.6) * Math.PI * 2 * k + w * 9)); const vein = Math.pow(1 - s, 9); const fine = Math.pow(1 - Math.abs(Math.sin((u * 0.7 - v) * Math.PI * 2 * k * 2 + w * 14)), 20); let c = mixC(P(pal, 0), P(pal, 2 % pal.length), N.fbm(u, v, rep(2), 3) * 0.5); c = mixC(c, P(pal, 1), clamp(vein + fine * 0.5, 0, 1)); return [c, 0.5 - vein * 0.15, vein * 0.1, 0]; }; }
    case 'granite': return (u, v) => { const n = N.fbm(u, v, rep(16), 4); const sp = N.cells(u, v, rep(48), 1); const fleck = sp.d1 < 0.22 ? (sp.id > 0.5 ? 1 : 2) : 0; let c = mixC(P(pal, 0), P(pal, 1), smooth(0.4, 0.7, n) * 0.6); if (fleck) c = mixC(c, P(pal, fleck === 1 ? 1 : 2 % pal.length), 0.85); return [c, n * 0.8 + (fleck ? 0.1 : 0), (n - 0.5) * 0.2, 0]; };
    case 'terrazzo': return (u, v) => { const ch = N.cells(u, v, rep(10), 0.9); const n = N.fbm(u, v, rep(24), 3); let c = P(pal, 0); let hgt = 0.5; if (ch.d2 - ch.d1 > 0.12 && ch.d1 < 0.33) { const k = 1 + Math.floor(ch.id * (pal.length - 1)); c = P(pal, k); hgt = 0.55; } c = mixC(c, [0.5, 0.5, 0.5], (n - 0.5) * 0.08); return [c, hgt, 0, 0]; };
    case 'concrete': return (u, v) => { const n = N.fbm(u, v, rep(8), 6, 0.6); const pore = N.cells(u, v, rep(40), 1).d1 < 0.08 ? 1 : 0; const c = mixC(P(pal, 0), P(pal, 1), smooth(0.3, 0.75, n)); return [mixC(c, [0.25, 0.25, 0.25], pore * 0.5), n * 0.7 - pore * 0.3, (n - 0.5) * 0.15, 0]; };
    case 'wood': { const k = rep(1); return (u, v) => { const w = N.fbm(u, v, rep(2), 4); const ring = fract((v + w * 0.35) * 14 * k + N.fbm(u * 0.2, v, 2, 2) * 2); const r = smooth(0.0, 0.55, ring) * (1 - smooth(0.6, 1, ring)); const grain = N.fbm(u * 0.15, v * 3, rep(16), 3); const c = mixC(P(pal, 1), P(pal, 0), clamp(r * 0.75 + grain * 0.35, 0, 1)); return [c, 0.5 + r * 0.12 - grain * 0.08, (1 - r) * 0.1, 0]; }; }
    case 'cork': return (u, v) => { const ch = N.cells(u, v, rep(40), 1); const n = N.fbm(u, v, rep(20), 3); const c = mixC(P(pal, 0), P(pal, 1), clamp(ch.id * 0.6 + (ch.d1 < 0.1 ? 0.5 : 0), 0, 1)); return [mixC(c, [0.3, 0.2, 0.1], n * 0.2), 0.5 - (ch.d1 < 0.1 ? 0.3 : 0) + n * 0.2, 0.1, 0]; };
    case 'brick': { const rows = rep(8), cols = rep(4); return (u, v) => { const y = v * rows; const row = Math.floor(y); const x = u * cols + (row % 2) * 0.5; const fx = fract(x), fy = fract(y); const m = 0.06; const mortar = fx < m || fy < m * 2 ? 1 : 0; const bid = N.cells((Math.floor(x) % cols + 0.5) / cols, (row + 0.5) / rows, 64, 0).id; const n = N.fbm(u, v, rep(24), 4); let c = mortar ? P(pal, 1) : mixC(P(pal, 0), adjust(P(pal, 0), -0.25), bid * 0.6 + n * 0.3); return [c, mortar ? 0.2 : 0.6 + n * 0.2, mortar ? 0.1 : 0, 0]; }; }
    case 'tiles': { const n0 = rep(6); return (u, v) => { const x = u * n0, y = v * n0; const fx = fract(x), fy = fract(y); const g = 0.05; const grout = fx < g || fy < g ? 1 : 0; const id = N.cells((Math.floor(x) + 0.5) / n0, (Math.floor(y) + 0.5) / n0, 64, 0).id; const c = grout ? P(pal, 2 % pal.length) : P(pal, id > 0.66 && pal.length > 1 ? 1 : 0); const bevel = Math.min(fx - g, fy - g, 1 - fx, 1 - fy); return [c, grout ? 0.1 : 0.5 + smooth(0, 0.08, bevel) * 0.4, grout ? 0.4 : 0, 0]; }; }
    case 'honeycomb': { const k = rep(10); return (u, v) => { const ch = N.cells(u, v, k, 0); const e = ch.d2 - ch.d1; const wall = e < 0.08 ? 1 : 0; const c = wall ? P(pal, 1) : mixC(P(pal, 0), adjust(P(pal, 0), 0.15), 1 - ch.d1 * 1.5); return [c, wall ? 0.9 : 0.3 + ch.d1 * 0.3, wall ? 0 : -0.1, 0]; }; }
    case 'fabric': { const k = rep(48); return (u, v) => { const wx = 0.5 + 0.5 * Math.sin(u * k * Math.PI * 2), wy = 0.5 + 0.5 * Math.sin(v * k * Math.PI * 2); const over = (Math.floor(u * k * 2) + Math.floor(v * k * 2)) % 2; const t = over ? wx : wy; const n = N.fbm(u, v, rep(32), 3); const c = mixC(P(pal, 1), P(pal, 0), clamp(t * 0.7 + n * 0.3, 0, 1)); return [c, t * 0.8, 0.05, 0]; }; }
    case 'knit': { const kx = rep(18), ky = rep(26); return (u, v) => { const x = u * kx, y = v * ky; const fx = fract(x) - 0.5, fy = fract(y); const side = fx < 0 ? -1 : 1; const d = Math.abs(Math.abs(fx) * 2 - (fy * 0.8 + 0.1) * 0.9); const loop = 1 - smooth(0.05, 0.4, d); const n = N.fbm(u, v, rep(64), 2); const c = mixC(P(pal, 1), P(pal, 0), clamp(loop * 0.85 + n * 0.2 + (side > 0 ? 0.05 : 0), 0, 1)); return [c, loop * 0.9, 0.05, 0]; }; }
    case 'denim': { const k = rep(80); return (u, v) => { const tw = 0.5 + 0.5 * Math.sin((u + v) * k * Math.PI * 2); const n = N.fbm(u, v, rep(6), 5); const fade = N.fbm(u, v, rep(2), 3); const c = mixC(P(pal, 0), P(pal, 1), clamp(tw * 0.25 + (fade - 0.4) * 0.6 + n * 0.15, 0, 1)); return [c, tw * 0.6, 0, 0]; }; }
    case 'velvet': return (u, v) => { const n = N.fbm(u, v, rep(6), 5); const c = mixC(P(pal, 1), P(pal, 0), smooth(0.25, 0.75, n)); return [c, 0.5 + (n - 0.5) * 0.2, 0, 0]; };
    case 'leather': return (u, v) => { const ch = N.cells(u, v, rep(36), 1); const crease = smooth(0, 0.12, ch.d2 - ch.d1); const n = N.fbm(u, v, rep(4), 4); const c = mixC(P(pal, 1), P(pal, 0), clamp(n * 0.8 + crease * 0.3, 0, 1)); return [c, crease * 0.7 + n * 0.2, (1 - crease) * 0.2, 0]; };
    case 'plaid': { const k = rep(4); return (u, v) => { const band = x => { const f = fract(x * k); return f < 0.18 ? 1 : f < 0.24 ? 2 : f > 0.6 && f < 0.66 ? 2 : 0; }; const a = band(u), b = band(v); const ca = a === 1 ? P(pal, 1) : a === 2 ? P(pal, 2 % pal.length) : P(pal, 0); const cb = b === 1 ? P(pal, 1) : b === 2 ? P(pal, 2 % pal.length) : P(pal, 0); const tw = (Math.floor(u * 400) + Math.floor(v * 400)) % 2; const c = mixC(ca, cb, tw ? 0.65 : 0.35); return [c, tw ? 0.6 : 0.4, 0.05, 0]; }; }
    case 'brushed': return (u, v) => { const s = N.fbm(u * 0.02, v, rep(64), 4); const blot = N.fbm(u, v, rep(2), 3); const c = mixC(P(pal, 1), P(pal, 0), clamp(0.55 + (s - 0.5) * 0.9 + (blot - 0.5) * 0.3, 0, 1)); return [c, 0.5 + (s - 0.5) * 0.15, (s - 0.5) * 0.25, 1]; };
    case 'hammered': return (u, v) => { const ch = N.cells(u, v, rep(12), 1); const dent = ch.d1 * ch.d1; const c = mixC(P(pal, 0), P(pal, 1), clamp(dent * 1.2, 0, 1) * 0.5); return [c, 0.8 - dent * 1.4, dent * 0.3, 1]; };
    case 'chrome': return (u, v) => { const n = N.fbm(u, v, rep(3), 4); const c = mixC(P(pal, 0), P(pal, 1 % pal.length), smooth(0.45, 0.8, n) * 0.25); return [c, 0.5, (n - 0.5) * 0.08, 1]; };
    case 'rust': return (u, v) => { const n = N.fbm(u, v, rep(5), 6, 0.55); const r = smooth(0.45, 0.62, n + (fin.age ? 0.08 : 0)); const pit = N.fbm(u, v, rep(40), 3); const rc = mixC(P(pal, 1 % pal.length), P(pal, 2 % pal.length), pit); const c = mixC(P(pal, 0), rc, r); return [c, 0.5 + r * 0.25 + (pit - 0.5) * r * 0.4, r * 0.45, 1 - r]; };
    case 'carbon': { const k = rep(24); return (u, v) => { const cx = Math.floor(u * k), cy = Math.floor(v * k); const dir = (cx + cy) % 2; const f = dir ? fract(u * k) : fract(v * k); const sh = Math.sin(f * Math.PI); const c = mixC(P(pal, 0), P(pal, 1), sh * 0.75); return [c, 0.4 + sh * 0.2, -0.05, 0]; }; }
    case 'camo': return (u, v) => { const a = N.fbm(u, v, rep(3), 4), b = N.fbm(u + 0.37, v + 0.11, rep(3), 4), c2 = N.fbm(u + 0.71, v + 0.53, rep(4), 4); let c = P(pal, 0); if (a > 0.52) c = P(pal, 1); if (b > 0.58) c = P(pal, 2 % pal.length); if (c2 > 0.62 && pal.length > 3) c = P(pal, 3); return [c, 0.5, 0, 0]; };
    case 'leopard': return (u, v) => { const ch = N.cells(u, v, rep(9), 0.9); const w = N.fbm(u, v, rep(12), 3) * 0.12; const d = ch.d1 + w; const ring = d > 0.18 && d < 0.3 && ch.id > 0.15; const core = d <= 0.18 && ch.id > 0.15; const solid = d < 0.24 && ch.id <= 0.15; let c = P(pal, 0); if (core) c = P(pal, 2 % pal.length); if (ring || solid) c = P(pal, 1); const n = N.fbm(u, v, rep(48), 2); return [mixC(c, [0, 0, 0], n * 0.08), 0.5 + n * 0.1, 0, 0]; };
    case 'zebra': return (u, v) => { const w = N.fbm(u, v, rep(2), 5); const s = Math.sin((u * 1 + w * 1.6) * Math.PI * 2 * rep(7)); const c = s > 0.15 ? P(pal, 1) : P(pal, 0); return [c, 0.5, 0, 0]; };
    case 'giraffe': return (u, v) => { const ch = N.cells(u, v, rep(6), 0.85); const w = N.fbm(u, v, rep(10), 3) * 0.1; const gap = ch.d2 - ch.d1 + w < 0.14; const c = gap ? P(pal, 0) : mixC(P(pal, 1), adjust(P(pal, 1), -0.15), ch.id * 0.7); return [c, gap ? 0.4 : 0.55, 0, 0]; };
    case 'scales': { const k = rep(12); return (u, v) => { const y = v * k * 1.4; const row = Math.floor(y); const x = u * k + (row % 2) * 0.5; const fx = fract(x) - 0.5, fy = fract(y); const d = Math.hypot(fx, (fy - 1) * 1.1); const sc = d < 0.62 ? 1 - d / 0.62 : 0; const t = (v + N.fbm(u, v, 2, 3) * 0.3) % 1; const base = ramp(pal, fract(t + row / k * 0.4)); const c = mixC(adjust(base, -0.25), adjust(base, 0.12), sc); return [c, sc, -sc * 0.1, 0]; }; }
    case 'snake': return (u, v) => { const ch = N.cells(u, v, rep(18), 0.4); const e = smooth(0.02, 0.1, ch.d2 - ch.d1); const big = N.fbm(u, v, rep(3), 3); const band = smooth(0.48, 0.55, big) - smooth(0.62, 0.7, big); let c = mixC(P(pal, 1), P(pal, 0), e); c = mixC(c, P(pal, 2 % pal.length), band * e); return [c, e * 0.7, (1 - e) * 0.2, 0]; };
    case 'galaxy': return (u, v) => { const n1 = N.fbm(u, v, rep(2), 6, 0.55), n2 = N.fbm(u + 0.3, v + 0.7, rep(3), 6, 0.55); let c = P(pal, 0); c = mixC(c, P(pal, 1 % pal.length), smooth(0.45, 0.75, n1)); c = mixC(c, P(pal, 2 % pal.length), smooth(0.55, 0.8, n2) * 0.8); if (pal.length > 3) c = mixC(c, P(pal, 3), smooth(0.7, 0.85, n1 * n2 * 1.6) * 0.6); const st = N.cells(u, v, rep(70), 1); const star = st.id > 0.82 ? Math.max(0, 1 - st.d1 * (st.id > 0.97 ? 5 : 9)) : 0; c = mixC(c, [1, 1, 1], clamp(star * 1.4, 0, 1)); return [c, 0.5, -0.05, 0]; };
    case 'lava': return (u, v) => { const ch = N.cells(u, v, rep(7), 1); const w = N.fbm(u, v, rep(8), 4); const crack = 1 - smooth(0.0, 0.1 + w * 0.08, ch.d2 - ch.d1); const hot = smooth(0.55, 0.8, w) * 0.5; const glow = clamp(crack + hot, 0, 1); const c = mixC(adjust(P(pal, 0), w * 0.1), ramp(pal.slice(1), crack), glow); return [c, 1 - glow * 0.8, glow * 0.3, 0]; };
    case 'ice': return (u, v) => { const ch = N.cells(u, v, rep(6), 1); const crack = 1 - smooth(0, 0.04, ch.d2 - ch.d1); const n = N.fbm(u, v, rep(4), 5); let c = mixC(P(pal, 1 % pal.length), P(pal, 0), smooth(0.3, 0.8, n)); c = mixC(c, P(pal, 2 % pal.length), crack * 0.8); return [c, 0.6 - crack * 0.3 + n * 0.1, crack * 0.2, 0]; };
    case 'holo': return (u, v) => { const n = N.fbm(u, v, rep(2), 5); const t = fract(u * 0.6 + v * 0.8 + n * 1.3); const c = ramp([...pal, pal[0]], t); return [c, 0.5 + (n - 0.5) * 0.08, 0, 0.4]; };
    case 'rainbow': return (u, v) => { const n = N.fbm(u, v, rep(2), 3); const t = clamp(v + (n - 0.5) * 0.08, 0, 1); return [ramp(pal, t), 0.5, 0, 0]; };
    case 'clouds': return (u, v) => { const n = N.fbm(u, v, rep(3), 6, 0.55); const c = mixC(P(pal, 0), P(pal, 1), smooth(0.48, 0.72, n)); return [c, 0.4 + smooth(0.5, 0.7, n) * 0.3, 0, 0]; };
    case 'stripes': { const k = rep(6); return (u, v) => { const t = fract(v * k); const i = Math.floor(v * k) % pal.length; const c = P(pal, i); const edge = Math.min(t, 1 - t); return [c, 0.5 + smooth(0, 0.05, edge) * 0.05, 0, 0]; }; }
    case 'candy': { const k = rep(5); return (u, v) => { const t = fract((u + v) * k); const red = t > 0.5; const thin = Math.abs(t - 0.25) < 0.03; const c = red ? P(pal, 1) : thin && pal.length > 2 ? P(pal, 2) : P(pal, 0); return [c, 0.5, 0, 0]; }; }
    case 'dots': { const k = rep(8); return (u, v) => { const y = v * k, row = Math.floor(y); const x = u * k + (row % 2) * 0.5; const d = Math.hypot(fract(x) - 0.5, fract(y) - 0.5); const dot = 1 - smooth(0.25, 0.28, d); return [mixC(P(pal, 0), P(pal, 1), dot), 0.5 + dot * 0.1, 0, 0]; }; }
    case 'checker': { const k = rep(8); return (u, v) => { const c = (Math.floor(u * k) + Math.floor(v * k)) % 2 ? P(pal, 1) : P(pal, 0); return [c, 0.5, 0, 0]; }; }
    case 'hearts': { const k = rep(6); return (u, v) => { const y = v * k, row = Math.floor(y); const x = u * k + (row % 2) * 0.5; const px = (fract(x) - 0.5) * 2.6, py = (0.5 - fract(y)) * 2.6 + 0.25; const a = px * px + py * py - 1; const inH = a * a * a - px * px * py * py * py < 0; const c = inH ? P(pal, 1 + (row % Math.max(1, pal.length - 1))) : P(pal, 0); return [c, inH ? 0.62 : 0.5, 0, 0]; }; }
    case 'starsPattern': { const k = rep(6); return (u, v) => { const y = v * k, row = Math.floor(y); const x = u * k + (row % 2) * 0.5; const dx = fract(x) - 0.5, dy = fract(y) - 0.5; const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + Math.PI / 2; const star = r < 0.18 + 0.12 * Math.pow(Math.abs(Math.cos(a * 2.5)), 3); const c = star ? P(pal, 1) : P(pal, 0); return [c, star ? 0.62 : 0.5, 0, 0]; }; }
    case 'floral': { const k = rep(5); return (u, v) => { const ch = N.cells(u, v, k * 2, 0.8); const ang = Math.atan2(ch.oy, ch.ox); const r = ch.d1; const petal = r < 0.22 * (0.65 + 0.35 * Math.abs(Math.cos(ang * 2.5 + ch.id * 6))); const centre = r < 0.06; const leaf = !petal && ch.id > 0.6 && Math.abs(r - 0.3) < 0.05 && Math.cos(ang + ch.id * 9) > 0.8; let c = P(pal, 0); if (leaf && pal.length > 3) c = P(pal, 3); if (petal) c = P(pal, 1 + Math.floor(ch.id * 2) % Math.max(1, Math.min(2, pal.length - 1))); if (centre) c = P(pal, 2 % pal.length); return [c, petal ? 0.6 : 0.5, 0, 0]; }; }
  }
  return (u, v) => [P(pal, 0), 0.5, 0, 0];
}
function adjust(c, d) { return c.map(x => clamp(x + d, 0, 1)); }

// paints the three pictures for a recipe. size: 256, 512 or 1024 px. Returns RGBA byte arrays (top row first)
// color (sRGB), orm (G = roughness, B = metal, R = 1) and normal (tangent-space, OpenGL style), plus averages.
export function makeTexture(recipe, size) {
  const r = cleanRecipe(recipe); if (!r) throw new Error('That texture recipe is not valid.');
  const S = size || r.size; const N = makeNoise(r.seed); const pal = r.colors.map(hexRGB);
  const fn = lookFn(r.look, N, pal, r.scale, r);
  const color = new Uint8ClampedArray(S * S * 4), orm = new Uint8ClampedArray(S * S * 4), normal = new Uint8ClampedArray(S * S * 4); const H = new Float32Array(S * S);
  const wear = r.age ? makeNoise(r.seed + 99) : null; let sr = 0, sg = 0, sb = 0, sm = 0, srough = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S; let [c, h, dr, m] = fn(u, v);
    if (wear) { const w = wear.fbm(u, v, 6, 5); const sc = wear.fbm(u * 0.1, v, 48, 2); c = mixC(c, adjust(c, -0.12), smooth(0.55, 0.75, w) * 0.7); c = mixC(c, adjust(c, 0.15), smooth(0.8, 0.86, sc) * 0.5); dr += smooth(0.5, 0.75, w) * 0.2; }
    const i = (y * S + x) * 4; color[i] = c[0] * 255; color[i + 1] = c[1] * 255; color[i + 2] = c[2] * 255; color[i + 3] = 255;
    const rough = clamp(r.finish.rough + dr, 0.02, 1); const met = clamp(Math.max(m, 0) * (r.finish.metal > 0 || m > 0 ? Math.max(r.finish.metal, m > 0 ? 1 : 0) : 0), 0, 1);
    orm[i] = 255; orm[i + 1] = rough * 255; orm[i + 2] = met * 255; orm[i + 3] = 255; H[y * S + x] = h;
    sr += c[0]; sg += c[1]; sb += c[2]; sm += met; srough += rough;
  }
  // normal from the height, wrapping at the edges so it stays seamless
  const k = 6 * r.bump * (S / 512);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const hx = H[y * S + (x + 1) % S] - H[y * S + (x - 1 + S) % S], hy = H[((y + 1) % S) * S + x] - H[((y - 1 + S) % S) * S + x];
    let nx = -hx * k, ny = hy * k, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4; normal[i] = (nx * 0.5 + 0.5) * 255; normal[i + 1] = (ny * 0.5 + 0.5) * 255; normal[i + 2] = (nz * 0.5 + 0.5) * 255; normal[i + 3] = 255;
  }
  const n = S * S;
  return { size: S, color, orm, normal, avg: rgbHex([sr / n, sg / n, sb / n]), metal: sm / n, rough: srough / n, recipe: r };
}

// ---------- pictures the user brings ----------
// the main colours of a picture (k-means on a sample of pixels). px: { w, h, data RGBA }
export function paletteFromPixels(px, k = 5) {
  const data = px?.data; if (!data?.length) return [];
  const pts = []; const step = Math.max(1, Math.floor(data.length / 4 / 6000));
  for (let i = 0; i < data.length / 4; i += step) { const a = data[i * 4 + 3]; if (a < 128) continue; pts.push([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]); }
  if (!pts.length) return [];
  k = Math.min(k, pts.length); const R = rng(7);
  let cs = [pts[Math.floor(R() * pts.length)]];
  while (cs.length < k) { let best = null, bd = -1; for (let t = 0; t < 40; t++) { const p = pts[Math.floor(R() * pts.length)]; const d = Math.min(...cs.map(c => (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2)); if (d > bd) { bd = d; best = p; } } cs.push(best); }
  let counts = [];
  for (let it = 0; it < 12; it++) {
    const sum = cs.map(() => [0, 0, 0]); counts = cs.map(() => 0);
    for (const p of pts) { let bi = 0, bd = 9; for (let j = 0; j < cs.length; j++) { const c = cs[j]; const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (d < bd) { bd = d; bi = j; } } sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; counts[bi]++; }
    cs = cs.map((c, j) => counts[j] ? sum[j].map(v => v / counts[j]) : c);
  }
  return cs.map((c, j) => [c, counts[j]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => rgbHex(x[0]));
}
// evens out light and shadow baked into a photo texture (a simple "remove lighting"): divides each pixel's
// brightness by a heavily blurred brightness, so the surface colour stays and the big light/dark areas go.
export function evenLight(px, strength = 0.85) {
  const { w, h, data } = px; const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = Math.max(0.02, lum([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]));
  const rad = Math.max(2, Math.round(Math.max(w, h) / 16)); const B = boxBlur(boxBlur(L, w, h, rad), w, h, rad);
  let mean = 0; for (let i = 0; i < w * h; i++) mean += L[i]; mean /= w * h;
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < w * h; i++) { const f = mix(1, mean / Math.max(0.02, B[i]), strength); for (let c = 0; c < 3; c++) out[i * 4 + c] = clamp(data[i * 4 + c] * Math.min(4, f), 0, 255); out[i * 4 + 3] = data[i * 4 + 3]; }
  return { w, h, data: out };
}
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s / (2 * r + 1); s += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / (2 * r + 1); s += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]; } }
  return out;
}
// a soft blur on a square of an RGBA picture (the heal brush): x, y centre, r radius, all in pixels
export function healSpot(px, cx, cy, r, amount = 1) {
  const { w, h, data } = px; const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (bw < 2 || bh < 2) return 0; const rad = Math.max(1, Math.round(r / 3)); let n = 0;
  for (let c = 0; c < 3; c++) {
    const ch = new Float32Array(bw * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) ch[y * bw + x] = data[((y0 + y) * w + x0 + x) * 4 + c];
    const b = boxBlur(boxBlur(ch, bw, bh, rad), bw, bh, rad);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const d = Math.hypot(x0 + x - cx, y0 + y - cy) / r; if (d > 1) continue; const t = amount * (1 - d * d); const i = ((y0 + y) * w + x0 + x) * 4 + c; data[i] = mix(data[i], b[y * bw + x], t); if (c === 0) n++; }
  }
  return n;
}
// quick examples for the panel
export const TEX_EXAMPLES = ['glossy pink marble with gold veins', 'galaxy with stars', 'red and white candy cane', 'old rusty metal', 'pastel rainbow', 'leopard print', 'blue denim', 'gold hammered metal', 'mint knitted wool', 'pink hearts', 'dragon scales', 'lal lakri', 'white tiles', 'lava'];
// ---------- texture edit brushes (work on RGBA pixel arrays, so they run the same in any browser) ----------
// each one changes only the pixels inside a round brush of radius R around (cx, cy), with a soft edge
const discW = (d, R) => { const t = 1 - d / R; return t <= 0 ? 0 : Math.min(1, t * 2.2); };
// smooth: blur inside the brush, for seams, spots and harsh lines (a simple heal)
export function softenDisc(data, W, H, cx, cy, R, strength = 1) {
  R = Math.max(1, R); const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(W - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(H - 1, Math.ceil(cy + R));
  if (x1 < x0 || y1 < y0) return 0; const k = Math.max(1, Math.round(R / 4)); const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const src = new Float32Array(bw * bh * 4); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) for (let c = 0; c < 4; c++) src[(y * bw + x) * 4 + c] = data[((y + y0) * W + x + x0) * 4 + c];
  const pass = (a, horiz) => { const out = new Float32Array(a.length); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const s = [0, 0, 0, 0]; let n = 0; for (let i = -k; i <= k; i++) { const X = horiz ? x + i : x, Y = horiz ? y : y + i; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; for (let c = 0; c < 4; c++) s[c] += a[(Y * bw + X) * 4 + c]; n++; } for (let c = 0; c < 4; c++) out[(y * bw + x) * 4 + c] = s[c] / n; } return out; };
  let b = src; for (let i = 0; i < 2; i++) b = pass(pass(b, true), false);
  let changed = 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const w = discW(Math.hypot(x + x0 - cx, y + y0 - cy), R) * clamp(strength, 0, 1); if (!w) continue; const o = ((y + y0) * W + x + x0) * 4; for (let c = 0; c < 4; c++) data[o + c] = Math.round(data[o + c] + (b[(y * bw + x) * 4 + c] - data[o + c]) * w); changed++; }
  return changed;
}
// clone: copy from the same spot shifted by (dx, dy) in a snapshot taken when the stroke began
// data may be a piece of the picture W x H placed at (ox, oy) inside the whole snapshot SW x SH; (cx, cy) is in the piece
export function cloneDisc(data, snap, W, H, cx, cy, R, dx, dy, strength = 1, ox = 0, oy = 0, SW = W, SH = H) {
  R = Math.max(1, R); let changed = 0;
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
    const w = discW(Math.hypot(x - cx, y - cy), R) * clamp(strength, 0, 1); if (!w) continue;
    const sx = ((Math.round(x + ox + dx) % SW) + SW) % SW, sy = ((Math.round(y + oy + dy) % SH) + SH) % SH; const o = (y * W + x) * 4, s = (sy * SW + sx) * 4;
    for (let c = 0; c < 4; c++) data[o + c] = Math.round(data[o + c] + (snap[s + c] - data[o + c]) * w); changed++;
  }
  return changed;
}
// fill: paint one colour with a soft edge (used to erase back to the part's own colour)
export function fillDisc(data, W, H, cx, cy, R, rgb255, strength = 1) {
  R = Math.max(1, R); let changed = 0;
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
    const w = discW(Math.hypot(x - cx, y - cy), R) * clamp(strength, 0, 1); if (!w) continue; const o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(data[o + c] + (rgb255[c] - data[o + c]) * w); data[o + 3] = 255; changed++;
  }
  return changed;
}
export const TEX_TOOLS = { paint: 'Paint', smooth: 'Smooth (heal seams and spots)', clone: 'Clone (copy one spot onto another)', erase: 'Erase to the part colour', sticker: 'Sticker (words or your picture)' };

// ---------- version 13: restyle a whole many-part model from one theme ----------
// parts: [{ id, name, size (mm, largest side), vol (mm³ of its box), color }]
// Every part gets its own words: the big parts take the theme's main look and colour, the small parts take an accent,
// and dark small parts (eyes, nose, buttons) keep their colour when keepDetails is on.
export const THEME_EXAMPLES = ['christmas red and green with gold', 'pastel rainbow unicorn', 'galaxy with stars', 'pink and gold luxury', 'panda black and white', 'halloween orange and purple', 'blue denim with white', 'wooden toy'];
const lumHex = h => lum(hexRGB(h));
export function planTheme(theme, parts, opt = {}) {
  const keep = opt.keepDetails !== false; const base = parseTexturePrompt(theme, { seed: opt.seed });
  const sorted = parts.slice().sort((a, b) => b.vol - a.vol); const total = sorted.reduce((s, p) => s + p.vol, 0) || 1;
  const plan = []; let run = 0; const cols = base.colors;
  const accent = cols.length > 1 ? cols[1] : adjustHex(cols[0], { light: lumHex(cols[0]) > 0.5 ? -0.3 : 0.3 });
  const third = cols[2] || adjustHex(accent, { hue: 0.08 });
  for (const p of sorted) {
    const share = p.vol / total; run += share;
    const small = p.size < (sorted[0]?.size || 1) * 0.22 || share < 0.012;
    if (small && keep && p.color && lumHex(p.color) < 0.12) { plan.push({ id: p.id, keep: true, why: 'dark detail kept' }); continue; }
    let r;
    if (run <= 0.75 || !small && share > 0.08) r = base; // the main body of the model
    else if (!small) r = cleanRecipe({ ...base, colors: [accent, ...cols.filter(c => c !== accent)].slice(0, Math.max(2, cols.length)) });
    else r = cleanRecipe({ ...base, look: 'painted', colors: [third, adjustHex(third, { light: -0.2 })], tile: LOOKS.painted.tile });
    plan.push({ id: p.id, recipe: r, role: r === base ? 'main' : small ? 'detail' : 'accent' });
  }
  return { base, plan };
}
// what Claude sends back for a theme: { parts: [{ id, words }] } with known ids and short words only
export function cleanThemeReply(x, ids) {
  const ok = new Set(ids); const out = [];
  for (const p of Array.isArray(x?.parts) ? x.parts.slice(0, 400) : []) {
    if (!p || !ok.has(String(p.id))) continue;
    if (p.keep === true) { out.push({ id: String(p.id), keep: true }); continue; }
    const w = String(p.words || '').replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 120).trim(); if (!w) continue;
    out.push({ id: String(p.id), words: w });
  }
  return out;
}
export const THEME_WORDS_HELP = () => 'Looks NEXORA can paint: ' + Object.entries(LOOKS).map(([k, L]) => (L.words[0] || k)).join(', ') + '. Colours: any colour name or #rrggbb. Finishes: glossy, matte, metallic, silk, velvet, plush, glitter.';
