// NEXORA 3D STUDIO version 11: the side rail and the hub pages (Home, Creative Lab, Gallery, Plans, Help).
// Pure page building: it only calls the app through the small api passed to initHub. No network, no storage of its own
// except remembering the plans toggle and the last hub page.

const I = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  studio: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  text: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/><path d="M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
  texture: '<circle cx="12" cy="12" r="9"/><path d="M3.5 9c4 2 13 2 17 0M3.5 15c4-2 13-2 17 0M12 3c-3 4-3 14 0 18"/>',
  animate: '<circle cx="12" cy="5" r="2"/><path d="M12 7v6l-4 7M12 13l4 7M7 10l5-2 5 2"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 17h10v4H7z"/>',
  lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3"/><path d="M7.5 15h9"/>',
  gallery: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  plans: '<path d="M12 2l3 6.5 7 .9-5.2 4.8 1.4 7L12 17.8 5.8 21.2l1.4-7L2 9.4l7-.9z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 4"/><circle cx="12" cy="17" r=".6"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k] || ''}</svg>`;

export const RAIL = [
  { id: 'home', label: 'Home', hub: 'home' },
  { id: 'studio', label: 'Studio', tab: '' },
  { id: 'text', label: 'Text to 3D', tab: 'create', act: 'text' },
  { id: 'image', label: 'Image to 3D', tab: 'create', act: 'image' },
  { id: 'texture', label: 'AI Texture', tab: 'texture' },
  { id: 'animate', label: 'Animate', tab: 'animate' },
  { id: 'print', label: '3D Print', tab: 'print' },
  { id: 'lab', label: 'Creative Lab', hub: 'lab' },
  { id: 'gallery', label: 'Gallery', hub: 'gallery' },
  { id: 'plans', label: 'Plans', hub: 'plans' },
  { id: 'help', label: 'Help', hub: 'help' },
];

// Every gallery item is made by NEXORA's own templates; its picture was rendered by NEXORA's own ray tracer from that model.
export const GALLERY = [
  { id: 'teddy', title: 'Teddy bear with heart', kind: 'char', ref: 'bear', tags: ['Characters', 'Valentine'], about: 'Sitting bear holding a heart, with a ribbon and bow. Every part stays editable.' },
  { id: 'bunny', title: 'Bunny', kind: 'char', ref: 'bunny', tags: ['Characters'], about: 'Long ears and pink accents. Change colours or sizes part by part.' },
  { id: 'cat', title: 'Cat', kind: 'char', ref: 'cat', tags: ['Characters'], about: 'Pointy ears and a long tail.' },
  { id: 'panda', title: 'Panda with heart', kind: 'char', ref: 'panda', tags: ['Characters'], about: 'Black and white panda holding a red heart.' },
  { id: 'puppy', title: 'Puppy with heart', kind: 'char', ref: 'dog', heart: true, tags: ['Characters', 'Valentine'], about: 'Floppy ears, a long nose and a heart to hold.' },
  { id: 'fox', title: 'Fox', kind: 'char', ref: 'fox', heart: false, tags: ['Characters'], about: 'Pointed ears and a bushy tail with a white tip.' },
  { id: 'piglet', title: 'Piglet with heart', kind: 'char', ref: 'pig', heart: true, tags: ['Characters', 'Valentine'], about: 'Round snout and a curly tail.' },
  { id: 'lion', title: 'Lion cub', kind: 'char', ref: 'lion', heart: false, tags: ['Characters'], about: 'A round mane and a tufted tail.' },
  { id: 'elephant', title: 'Baby elephant with heart', kind: 'char', ref: 'elephant', heart: true, tags: ['Characters', 'Valentine'], about: 'Big ears and a curled trunk.' },
  { id: 'unicorn', title: 'Unicorn', kind: 'char', ref: 'unicorn', heart: false, tags: ['Characters'], about: 'Golden horn with a pastel mane and tail.' },
  { id: 'vase-marble', title: 'Twisted heart vase, pink marble', kind: 'preset', ref: 'twisted-heart-vase', tags: ['Valentine', 'Textured'], surf: 'glossy pink marble with gold veins', about: 'A twisting heart vase with an AI texture of pink marble and gold veins.' },
  { id: 'phone-stand', title: 'Heart phone stand', kind: 'preset', ref: 'heart-phone-stand', tags: ['Valentine'], finish: 'silk', color: '#ff5fa2', about: 'Phone stand with an open heart brace, in silk pink.' },
  { id: 'tealight', title: 'Heart tealight holder', kind: 'preset', ref: 'heart-tealight', tags: ['Valentine'], finish: 'candy', color: '#ff7a59', about: 'Tealight holder with heart windows, glossy coral.' },
  { id: 'ring-dish', title: 'Heart ring dish', kind: 'preset', ref: 'heart-dish', tags: ['Valentine'], finish: 'pearl', color: '#f7c6dc', about: 'Small heart dish for rings, pearl pink.' },
  { id: 'cookie', title: 'Heart cookie cutter', kind: 'preset', ref: 'heart-cookie-cutter', tags: ['Valentine', 'Home'], finish: 'pastel', color: '#ffd166', about: 'Cookie cutter with a sharp edge and a comfy grip.' },
  { id: 'planter', title: 'Ribbed planter, terrazzo', kind: 'preset', ref: 'ribbed-planter', tags: ['Home', 'Textured'], surf: 'white terrazzo with pink and teal chips', about: 'Ribbed planter with a terrazzo AI texture.' },
  { id: 'pen-cup', title: 'Bear pen cup', kind: 'preset', ref: 'bear-pen-cup', tags: ['Home'], finish: 'silk', color: '#e8b04a', about: 'Bear-faced pen cup in silk gold.' },
  { id: 'coaster', title: 'LOVE heart coaster', kind: 'preset', ref: 'love-coaster', tags: ['Valentine'], finish: 'candy', color: '#ff4d6d', about: 'Heart coaster with raised letters. Type any short word.' },
  { id: 'bow', title: 'Coquette bow ornament', kind: 'preset', ref: 'bow-ornament', tags: ['Valentine'], finish: 'pearl', color: '#ff9cc2', about: 'Bow ornament in pearl pink.' },
  { id: 'keychain', title: 'Name keychain', kind: 'preset', ref: 'name-keychain', tags: ['Creative Lab'], finish: 'candy', color: '#7c5cff', lab: 'Keychain', about: 'Name tag with a strong ring hole. Type any name.' },
  { id: 'magnet', title: 'Star fridge magnet', kind: 'preset', ref: 'star-fridge-magnet', tags: ['Creative Lab'], finish: 'candy', color: '#ffcf3f', lab: 'Magnet', about: 'Puffy star with a heart and a pocket for a disc magnet.' },
  { id: 'lantern', title: 'Diamond lantern, galaxy', kind: 'preset', ref: 'diamond-lantern', tags: ['Creative Lab', 'Textured'], surf: 'galaxy purple and blue', lab: 'Lamp', about: 'Lantern with support-free diamond windows, for an LED tealight.' },
  { id: 'keycap', title: 'Heart keycap', kind: 'preset', ref: 'mx-keycap', tags: ['Creative Lab'], finish: 'candy', color: '#ff7eb6', lab: 'Keycap', about: 'Cherry MX style keycap with a heart on top.' },
  { id: 'spinner', title: 'Flower fidget spinner, holo', kind: 'preset', ref: 'fidget-spinner', tags: ['Creative Lab', 'Textured'], surf: 'holographic rainbow', lab: 'Fidget', about: 'Three-petal spinner for a 608 bearing.' },
  { id: 'figure-base', title: 'Figure display base, marble', kind: 'preset', ref: 'figure-stand', tags: ['Creative Lab', 'Textured'], surf: 'white marble with grey veins', lab: 'Figure', about: 'Stepped display base with a name on the front.' },
];
export const GALLERY_TAGS = ['All', 'Characters', 'Valentine', 'Home', 'Creative Lab', 'Textured'];

// Plans: page layout only. Nothing here charges money or limits anything. Prices are examples to change before any launch.
export const PLANS = {
  note: 'NEXORA is free today: every tool on this site works without an account. Paid plans need sign-in, a payment service and a server, which this site does not have yet, so these cards show the plan layout only. The prices are examples.',
  cards: [
    { id: 'free', name: 'Free', month: 0, year: 0, tag: 'Your plan now', hi: false, cta: 'Open the studio', live: true,
      feats: ['Text to 3D with free templates', 'Image to 3D in your browser (photo stays on your computer)', 'AI Texture: 38 looks, 4 options each', 'Mesh editing, sculpt, rig and animate', 'Print check, repair, split to fit the bed', 'GLB, OBJ, STL, 3MF and colour 3MF', 'Etsy-size studio renders'] },
    { id: 'creator', name: 'Creator', month: 9, year: 7, tag: 'Example price', hi: false, cta: 'Coming soon',
      feats: ['Everything in Free', 'Cloud saves across devices', 'Server AI for text and image to 3D', 'Batch photos and textures', 'Priority render queue'] },
    { id: 'pro', name: 'Pro Studio', month: 19, year: 15, tag: 'Example price', hi: true, cta: 'Coming soon',
      feats: ['Everything in Creator', 'Higher-detail server models', '4K texture maps', 'Commercial licence wording for your shop', 'Team folders'] },
    { id: 'business', name: 'Business', month: 0, year: 0, custom: true, tag: 'Contact', hi: false, cta: 'Coming soon',
      feats: ['Everything in Pro Studio', 'Seats for a team', 'Your own API key and limits', 'Invoices'] },
  ],
  faq: [
    ['Is NEXORA really free?', 'Yes. Everything on this site runs in your browser at no cost. The paid cards are a preview of how plans could look later.'],
    ['Do my photos leave my computer?', 'Not for Image to 3D in the browser: the AI models download once and run on your computer. Only the Claude methods send a photo, and only when you pick them.'],
    ['Can I sell what I make?', 'Your own designs, yes. If you import someone else\u2019s model, its licence decides. Check marketplace rules too, for example Etsy\u2019s rules on AI-made items.'],
    ['Why would I pay later?', 'Server AI can make detailed characters and objects that a browser cannot. That needs a GPU server, and a server costs money to run.'],
  ],
};

export const HELP = [
  { id: 'text', title: 'Text to 3D', icon: 'text', go: 'text', steps: ['Open Text to 3D and type what you want, for example a teddy bear holding a heart.', 'Press Generate. NEXORA says which method it used every time.', 'Click any part to change its size, colour or finish. Nothing is baked; every part stays editable.'] },
  { id: 'image', title: 'Image to 3D', icon: 'image', go: 'image', steps: ['Drop, paste or pick a photo with one clear object.', 'Pick Photo to 3D. The AI runs in your browser; the first time it downloads about 31 MB.', 'Add side photos for a fuller back. From one photo the hidden sides are guessed.'] },
  { id: 'texture', title: 'AI Texture', icon: 'texture', go: 'texture', steps: ['Select a part and open AI Texture.', 'Describe the surface, for example glossy pink marble with gold veins, in English or Roman Urdu.', 'Press Make texture, pick one of the 4 options, and download the maps if you need them.'] },
  { id: 'print', title: 'Get it ready to print', icon: 'print', go: 'print', steps: ['Open 3D Print and press Check. Red areas hang over steeper than 45°.', 'Use Best orientation, Split to fit the bed or Repair when the check asks for it.', 'Download STL or 3MF and open it in Bambu Studio, Orca or Cura.'] },
  { id: 'animate', title: 'Rig and animate', icon: 'animate', go: 'animate', steps: ['Select a character and add the character rig.', 'Pose it with the sliders or drag a hand with IK.', 'Set keys on the timeline and export GLB with the animation.'] },
  { id: 'lab', title: 'Creative Lab products', icon: 'lab', go: 'lab', steps: ['Open Creative Lab and pick a keychain, magnet, lamp, keycap, spinner or figure base.', 'Change the name, size and fit in the Model tab.', 'Check it in 3D Print, then download.'] },
];
export const KEYS = [['W / E / R', 'Move, rotate, scale'], ['F', 'Frame the selection'], ['T', 'Turn the view slowly around the model'], ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['Ctrl+S', 'Save in this browser'], ['Ctrl+K', 'Command bar'], ['Ctrl+Enter', 'Generate from the prompt']];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const thumbOf = it => 'gallery/' + it.id + '.jpg';

export function initHub(api) {
  const doc = api.document || document;
  const $ = id => doc.getElementById(id);
  const rail = $('rail'), hub = $('hub');
  if (!rail || !hub) return null;
  const st = { page: null, filter: 'All', q: '', yearly: false };
  try { st.yearly = localStorage.getItem('nexora-plans-yearly') === '1'; } catch { }

  rail.innerHTML = `<div class="railLogo" title="NEXORA 3D STUDIO"><i></i></div>` + RAIL.map(r => `<button class="railBtn" data-rail="${r.id}" title="${esc(r.label)}" aria-label="${esc(r.label)}">${icon(r.id)}<span>${esc(r.label)}</span></button>`).join('') + `<div class="railSp"></div><small class="railVer">v11</small>`;
  rail.onclick = e => { const b = e.target.closest('[data-rail]'); if (!b) return; go(b.dataset.rail); };

  function mark(id) { rail.querySelectorAll('[data-rail]').forEach(b => b.classList.toggle('on', b.dataset.rail === id)); }
  function go(id) {
    const r = RAIL.find(x => x.id === id); if (!r) return;
    if (r.hub) { open(r.hub); return; }
    close(); mark(id);
    if (r.tab) api.showTab(r.tab);
    if (r.act === 'text') api.focusPrompt?.();
    if (r.act === 'image') api.pickImage?.();
  }
  function open(page) {
    st.page = page; hub.hidden = false; doc.body.classList.add('hubOn'); mark(page);
    hub.innerHTML = `<div class="hubIn hub-${page}">${(PAGES[page] || PAGES.home)()}</div>`; hub.scrollTop = 0; bind(page);
    try { localStorage.setItem('nexora-hub-page', page); } catch { }
  }
  function close() { st.page = null; hub.hidden = true; doc.body.classList.remove('hubOn'); hub.innerHTML = ''; mark('studio'); }

  const card = (it, big) => `<article class="gCard${big ? ' big' : ''}" data-item="${esc(it.id)}" tabindex="0" role="button" aria-label="Open ${esc(it.title)} in the studio">
    <div class="gImg"><img src="${esc(thumbOf(it))}" alt="${esc(it.title)}" loading="lazy" data-hide-broken><span class="gGo">Open in studio</span></div>
    <div class="gTxt"><b>${esc(it.title)}</b><small>${esc(it.tags.join(' · '))}</small></div></article>`;

  const PAGES = {
    home() {
      const c = api.counts?.() || {};
      const feats = [
        ['text', 'Text to 3D', 'Type an idea and get real, editable 3D parts.', 'text'],
        ['image', 'Image to 3D', 'A photo becomes 3D in your browser. It never leaves your computer.', 'image'],
        ['texture', 'AI Texture', `Words become colour, roughness and bump maps. ${c.looks || 38} looks.`, 'texture'],
        ['studio', 'Edit and sculpt', 'Extrude, bevel, boolean, sculpt with brushes, UV and paint.', 'studio'],
        ['animate', 'Rig and animate', 'One-click character rig, IK, keys and GLB export.', 'animate'],
        ['print', '3D print ready', 'Check, repair, orient and split to fit your bed. STL and colour 3MF.', 'print'],
        ['plans', 'Listing photos', 'Etsy-size studio renders with soft shadows and ray tracing.', 'studio'],
        ['lab', 'Creative Lab', 'Keychains, magnets, lamps, keycaps, spinners, figure bases.', 'lab'],
      ];
      return `<section class="hero"><div class="aur a1"></div><div class="aur a2"></div><div class="aur a3"></div>
        <div class="heroTxt"><span class="pill">NEXORA 3D STUDIO · free in your browser</span>
        <h1>Make anything in <em>3D</em>.<br>Print it, texture it, sell it.</h1>
        <p>Words, a photo or a 3D file become editable models with bright, real materials. Ready designs, characters and every tool work with no install and no account; AI models use free online services with their own limits.</p>
        <form class="heroAsk" id="hubAsk"><input id="hubPrompt" placeholder="A cute teddy bear holding a red heart" aria-label="Describe what to make"><button class="hubBtn hot" type="submit">Create</button></form>
        <div class="heroChips styleChips" role="group" aria-label="Style for the AI model">${[['toy', 'Cute'], ['real', 'Realistic'], ['product', 'Product']].map(([k, l]) => `<button class="hchip${(api.getStyle?.() || 'toy') === k ? ' on' : ''}" data-style="${k}">${l}</button>`).join('')}<span class="hchip ghost">Printable · Multicolour</span></div>
        <div class="heroChips">${['Bunny holding a pink heart', 'Twisted heart vase', 'Name keychain', 'Panda holding a red heart'].map(t => `<button class="hchip" data-ask="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <div class="heroRow"><button class="hubBtn" data-go="image">${icon('image')} Image to 3D</button><button class="hubBtn ghost" data-go="studio">${icon('studio')} Open the studio</button></div></div>
        <div class="heroArt">${GALLERY.slice(4, 10).map((it, i) => `<img class="float f${i}" src="${esc(thumbOf(it))}" alt="" data-hide-broken>`).join('')}</div></section>
        <section class="paths"><button class="pathCard pc2" data-path="studio"><b>AI 3D model (test stage)</b><span>Type it or drop a photo. Free online AI models (TRELLIS, Hunyuan3D on Hugging Face) try to make a coloured 3D model. They need the service to be up and your free daily quota, and they cannot be reached inside the Claude preview. NEXORA then checks the result for printing.</span><em>Make it with AI →</em></button><button class="pathCard pc1" data-path="agent"><b>Precise product</b><span>Your words go to an expert brain that asks first, writes a brief with real sizes, then builds it with exact holes, slots and seats and checks it for printing. Best for things people use: holders, hooks, lamps, organisers.</span><em>Start with NEXORA Agent →</em></button></section>
        <section class="facts">${[[c.templates || 19, 'ready designs'], [c.looks || 38, 'AI texture looks'], [c.finishes || 18, 'finishes'], ['5', 'export formats'], ['0', 'uploads needed']].map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join('')}</section>
        <h2 class="hubH">Everything in one studio</h2>
        <section class="feats">${feats.map(([ic, t, d, g]) => `<button class="feat" data-go="${g}">${icon(ic)}<b>${esc(t)}</b><span>${esc(d)}</span></button>`).join('')}</section>
        <h2 class="hubH">Made with NEXORA <button class="lnk" data-go="gallery">See the gallery →</button></h2>
        <div class="marq"><div class="marqIn">${[...GALLERY, ...GALLERY].map(it => `<button class="mq" data-item="${esc(it.id)}" title="${esc(it.title)}"><img src="${esc(thumbOf(it))}" alt="${esc(it.title)}" loading="lazy" data-hide-broken></button>`).join('')}</div></div>
        <p class="hubNote">Pictures on this page are NEXORA's own models, rendered by NEXORA's ray tracer. Characters from one photo are an approximation; hidden sides are guessed and labelled.</p>`;
    },
    lab() {
      const items = GALLERY.filter(g => g.lab);
      return `<header class="hubHead"><h1>${icon('lab')} Creative Lab</h1><p>Ready products you can personalise and print today. Pick one, change the name, size and fit, then check and download.</p></header>
        <section class="labGrid">${items.map(it => `<article class="labCard" data-item="${esc(it.id)}"><div class="gImg"><img src="${esc(thumbOf(it))}" alt="${esc(it.title)}" loading="lazy" data-hide-broken></div>
          <div class="labTxt"><span class="pill sm">${esc(it.lab)}</span><b>${esc(it.title)}</b><p>${esc(it.about)}</p><button class="hubBtn hot sm" data-item="${esc(it.id)}">Make it</button></div></article>`).join('')}
          <article class="labCard"><div class="gImg"><img src="${esc(thumbOf(GALLERY[0]))}" alt="Teddy bear figure" loading="lazy" data-hide-broken></div>
          <div class="labTxt"><span class="pill sm">Figure</span><b>Character figures</b><p>14 animals, from teddy and bunny to fox, lion, elephant and unicorn, with editable parts. Put one on the figure base.</p><button class="hubBtn hot sm" data-go="gallery" data-filter="Characters">Pick a character</button></div></article></section>`;
    },
    gallery() {
      const q = st.q.toLowerCase();
      const list = GALLERY.filter(g => (st.filter === 'All' || g.tags.includes(st.filter)) && (!q || (g.title + ' ' + g.about + ' ' + g.tags.join(' ')).toLowerCase().includes(q)));
      return `<header class="hubHead"><h1>${icon('gallery')} Gallery</h1><p>Every model here opens in the studio as editable parts. Change anything, then print or export.</p>
        <div class="gBar"><input id="hubSearch" type="search" placeholder="Search the gallery" value="${esc(st.q)}" aria-label="Search the gallery"><div class="gTags">${GALLERY_TAGS.map(t => `<button class="hchip${t === st.filter ? ' on' : ''}" data-filter="${esc(t)}">${esc(t)}</button>`).join('')}</div></div></header>
        <section class="gGrid" id="hubGrid">${list.length ? list.map(it => card(it)).join('') : '<p class="hubNote">Nothing matches. Try another word.</p>'}</section>`;
    },
    plans() {
      const y = st.yearly;
      return `<header class="hubHead center"><h1>${icon('plans')} Plans</h1><p>Start free. Everything you see in the studio works today.</p>
        <div class="toggle" role="group" aria-label="Billing period"><button data-period="m" class="${y ? '' : 'on'}">Monthly</button><button data-period="y" class="${y ? 'on' : ''}">Yearly <small>example saving</small></button></div></header>
        <div class="honest">${esc(PLANS.note)}</div>
        <section class="plans">${PLANS.cards.map(p => `<article class="plan${p.hi ? ' hi' : ''}${p.live ? ' live' : ''}" data-plan="${p.id}"><span class="pill sm">${esc(p.tag)}</span><h3>${esc(p.name)}</h3>
          <div class="price">${p.custom ? '<b>Custom</b>' : `<b>$${y ? p.year : p.month}</b><span>/ month${y && p.year ? ', billed yearly' : ''}</span>`}</div>
          <ul>${p.feats.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
          <button class="hubBtn${p.hi ? ' hot' : ''}${p.live ? '' : ' ghost'}" ${p.live ? 'data-go="studio"' : 'disabled aria-disabled="true" title="Not available yet: paid plans need accounts and a payment service"'}>${esc(p.cta)}</button></article>`).join('')}</section>
        <h2 class="hubH">Questions</h2><section class="faq">${PLANS.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
    },
    help() {
      return `<header class="hubHead"><h1>${icon('help')} Help and tutorials</h1><p>Short steps for each tool. Press Try it to open the tool.</p></header>
        <section class="helpGrid">${HELP.map(h => `<article class="helpCard">${icon(h.icon)}<b>${esc(h.title)}</b><ol>${h.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol><button class="hubBtn sm" data-go="${h.go}">Try it</button></article>`).join('')}</section>
        <h2 class="hubH">Keyboard</h2><section class="keys">${KEYS.map(([k, d]) => `<div><kbd>${esc(k)}</kbd><span>${esc(d)}</span></div>`).join('')}</section>
        <h2 class="hubH">Good to know</h2><section class="faq">${PLANS.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
        <details><summary>Which printers does it work with?</summary><p>Any FDM printer whose slicer opens STL or 3MF, for example Bambu Lab, Prusa, Creality and Anycubic. Set your bed size in 3D Print.</p></details></section>`;
    },
  };

  function bind(page) {
    hub.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); if (b.dataset.filter) { st.filter = b.dataset.filter; st.q = ''; } go(b.dataset.go); }));
    hub.querySelectorAll('[data-item]').forEach(b => {
      const fire = e => { e.stopPropagation(); const it = GALLERY.find(g => g.id === b.dataset.item); if (it) { close(); api.openItem(it); } };
      b.addEventListener('click', fire); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(e); } });
    });
    if (page === 'home') {
      $('hubAsk').addEventListener('submit', e => { e.preventDefault(); const t = $('hubPrompt').value.trim(); close(); api.create(t); });
      hub.querySelectorAll('[data-ask]').forEach(b => b.addEventListener('click', () => { $('hubPrompt').value = b.dataset.ask; $('hubPrompt').focus(); }));
      hub.querySelectorAll('[data-style]').forEach(b => b.addEventListener('click', () => { api.setStyle?.(b.dataset.style); hub.querySelectorAll('[data-style]').forEach(x => x.classList.toggle('on', x === b)); }));
      hub.querySelectorAll('[data-path]').forEach(b => b.addEventListener('click', () => { const t = $('hubPrompt').value.trim(); close(); (b.dataset.path === 'agent' ? api.agent : api.aiStudio)?.(t); }));
    }
    if (page === 'gallery') {
      hub.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { st.filter = b.dataset.filter; open('gallery'); }));
      const s = $('hubSearch'); s.addEventListener('input', () => { st.q = s.value; const pos = s.selectionStart; open('gallery'); const s2 = $('hubSearch'); s2.focus(); try { s2.setSelectionRange(pos, pos); } catch { } });
    }
    if (page === 'plans') hub.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { st.yearly = b.dataset.period === 'y'; try { localStorage.setItem('nexora-plans-yearly', st.yearly ? '1' : '0'); } catch { } open('plans'); }));
  }
  doc.addEventListener('keydown', e => { if (e.key === 'Escape' && st.page) close(); });
  mark('studio');
  return { open, close, go, st, get page() { return st.page; } };
}
