// NEXORA acceptance suite (master brief, section 10): 30 prompts, run through the real pipeline, reported honestly.
export const ACCEPT = [
  { n: 1, group: 'Functional', text: 'a wall hook for 3 keys, screw mounted' },
  { n: 2, group: 'Functional', text: 'a ladybug glass marker for champagne glasses with a 20 mm disco ball seat' },
  { n: 30, group: 'Edit', text: 'make the slot for a 4 mm glass', after: 2 },
  { n: 3, group: 'Functional', text: 'a phone stand for a phone with a thick case, with a cable slot' },
  { n: 4, group: 'Functional', text: 'a star cookie cutter, 8 cm' },
  { n: 5, group: 'Functional', text: 'a name keychain that says "Shahid"' },
  { n: 6, group: 'Functional', text: 'a LED tealight holder shaped like a little house with windows' },
  { n: 7, group: 'Functional', text: 'a cable organiser with 5 slots for the edge of a desk' },
  { n: 8, group: 'Functional', text: 'a planter 10 cm with a drainage tray' },
  { n: 9, group: 'Functional', text: 'a box 8 × 8 × 5 cm with a snap-fit lid' },
  { n: 10, group: 'Functional', text: 'a replacement knob for a 6 mm D-shaft' },
  { n: 11, group: 'Functional', text: 'a 10 × 10 cm base for an LED lamp with a name plate' },
  { n: 12, group: 'Functional', text: 'a hanging ornament "2027" with a hanger loop' },
  { n: 13, group: 'Functional', text: 'a pen holder shaped like a fox' },
  { n: 29, group: 'Edit', text: 'add my name Shahid on the front', after: 13 },
  { n: 14, group: 'Functional', text: 'a plant stake label for 8 mm wooden sticks that says "Basilikum"' },
  { n: 15, group: 'Functional', text: 'a lamp shade for an E14 bulb, voronoi pattern' },
  { n: 16, group: 'Characters', text: 'a cute green frog wearing a tiny crown' },
  { n: 28, group: 'Edit', text: 'make the ears bigger and the base 5 mm wider', after: 16 },
  { n: 17, group: 'Characters', text: 'a sleeping cat on a moon' },
  { n: 18, group: 'Characters', text: 'a realistic elephant figurine 12 cm' },
  { n: 19, group: 'Characters', text: 'a gnome with a long white beard, 4 colours' },
  { n: 20, group: 'Characters', text: 'a dragon keychain' },
  { n: 21, group: 'Language', text: 'Glücksschwein mit Hufeisen, 6 cm, für Silvester' },
  { n: 22, group: 'Language', text: 'aik chota sa ghar jis mein LED tealight aa jaye' },
  { n: 23, group: 'Language', text: 'दिल के आकार का फोटो फ्रेम' },
  { n: 24, group: 'Voice', text: '(prompt 22 spoken into the microphone)', manual: 'needs your voice: press the microphone in NEXORA Agent and say prompt 22' },
  { n: 25, group: 'Image', text: 'a photo of a knitted teddy → printable figure', manual: 'needs your photo of a knitted teddy (Image to 3D)' },
  { n: 26, group: 'Image', text: 'a photo of a mug → mug with the same handle, printable', manual: 'needs your photo of a mug (Image to 3D)' },
  { n: 27, group: 'Image', text: '"make this (photo of a cat) into a phone stand"', manual: 'needs your photo of a cat (Image to 3D)' },
];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const RESULT_WORD = { pass: 'Pass', fail: 'Fail', partial: 'Partly', manual: 'Not run (needs you)', error: 'Error' };
// a row passes only when an object was made, every hard print check is green and the measured size matches the spec
export function verdict(row) {
  if (row.manual) return 'manual';
  if (row.error) return 'error';
  if (!row.made) return 'fail';
  if (row.problems?.length) return 'partial';
  return 'pass';
}
export function toCSV(rows) {
  const head = ['#', 'Prompt', 'Route', 'Spec', 'Parts', 'Size mm', 'Grams', 'Seconds', 'Gate', 'Result', 'Warnings / problems'];
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return [head.map(q).join(','), ...rows.map(r => [r.n, r.text, r.route, r.spec, r.parts, r.size, r.grams, r.secs, r.score != null ? r.score + '/100' : '', RESULT_WORD[verdict(r)], [...(r.problems || []), ...(r.warnings || []), r.error || r.manual || r.note || ''].filter(Boolean).join('; ')].map(q).join(','))].join('\n');
}
export function toHTML(rows, meta = {}) {
  const count = k => rows.filter(r => verdict(r) === k).length;
  return `<!doctype html><meta charset="utf-8"><title>NEXORA acceptance report</title><style>body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#222}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:6px;vertical-align:top}th{background:#f4f0fb}img{width:120px;border-radius:6px}.pass{background:#e8f8ee}.fail,.error{background:#fde8ea}.partial{background:#fff6dd}.manual{background:#eef1f6}</style>
<h1>NEXORA acceptance report</h1><p>${esc(meta.when || '')} · brain: ${esc(meta.brain || 'none (free templates only)')} · version ${esc(meta.version || '')}</p>
<p><b>${count('pass')} pass</b>, ${count('partial')} partly (made, but a check failed), ${count('fail')} fail, ${count('error')} error, ${count('manual')} need you (photo or voice). A pass means: the right object was made, the hard print checks are green and the measured size matches the spec. It is a geometry check, not a test print and not a slicer run.</p>
<table><tr><th>#</th><th>Prompt</th><th>Spec</th><th>Parts</th><th>Size mm</th><th>Grams</th><th>Time</th><th>Gate</th><th>Result</th><th>Warnings</th><th>Picture</th></tr>
${rows.map(r => `<tr class="${verdict(r)}"><td>${r.n}</td><td>${esc(r.text)}</td><td>${esc(r.spec || '')}</td><td>${esc(r.parts ?? '')}</td><td>${esc(r.size || '')}</td><td>${esc(r.grams ?? '')}</td><td>${r.secs != null ? esc(r.secs + ' s') : ''}</td><td>${r.score != null ? r.score + '/100' : ''}</td><td>${RESULT_WORD[verdict(r)]}</td><td>${esc([...(r.problems || []), ...(r.warnings || []), r.error || r.manual || r.note || ''].filter(Boolean).join('; '))}</td><td>${r.thumb ? `<img src="${esc(r.thumb)}" alt="">` : ''}</td></tr>`).join('')}</table>`;
}
