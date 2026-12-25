// NEXORA 3D STUDIO version 16 (v17h): offline helper (service worker).
// The app's own files are kept in this browser the first time they load, so NEXORA opens and works
// without internet afterwards. Big optional files (AI models, the CAD reader) are kept the first time
// they are used. It never sends anything anywhere and never touches other sites' data.
const CACHE = 'nexora-v17sec';
const CORE = ['./', './index.html', './app.js', './core.js', './nx-scene.js', './nx-geom.js', './nx-geom-worker.js', './nx-design-worker.js', './nx-sandbox.js', './nx-mesh.js', './nx-fast.js', './nx-store.js',
  './nx-rig.js', './nx-mat.js', './nx-particles.js', './nx-physics.js', './nx-print.js', './nx-trace.js', './nx-trace-worker.js', './nx-cloth.js', './nx-image.js', './nx-ai.js', './nx-hub.js', './nx-motion.js', './nx-tex.js', './nx-mocap.js', './nx-gen.js', './nx-agent.js', './nx-accept.js',
  './presets.js', './presets-v17k.js', './presets-flat.js', './nx-repair.js', './nx-intersect.js', './nx-quality.js', './nx-prep.js', './ai/contracts/provider.js', './ai/jobs/job-manager.js', './ai/providers/local-server.js', './ai/providers/template.js', './ai/security/local-link.js', './ai/validate-output.js', './ai/assets/asset-store.js', './ai/assets/glb-inspect.js', './manifold.js', './manifold-wasm.js', './manifest.webmanifest', './icon.svg',
  './vendor/three.min.js', './vendor/OrbitControls.js', './vendor/TransformControls.js', './vendor/BufferGeometryUtils.js', './vendor/GLTFExporter.js', './vendor/RoomEnvironment.js',
  './vendor/GLTFLoader.js', './vendor/PLYLoader.js', './vendor/RGBELoader.js', './vendor/cannon-es.js', './vendor/acorn/acorn.js'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  // one missing file must not stop the rest from being kept
  // v17h: fetched fresh (not from the browser's short-term copy), so an update never mixes old and new files
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // v17h: only old copies of the app are removed; downloaded AI models (nexora-models-…) and other kept files stay
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => isOldApp(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
function isOldApp(k) { return /^nexora-v\d/.test(k) && k !== CACHE; }
self.__nxIsOldApp = isOldApp; // for tests
function decide(url, method, scopeOrigin) {
  if (method !== 'GET') return 'network';
  const u = new URL(url);
  // v17k.4: the local AI service's answers (job status, results, the session token) are live and never kept
  if (u.origin === scopeOrigin && /\/api\//.test(u.pathname)) return 'network';
  if (u.origin === scopeOrigin) return 'app';
  if (FONT_HOSTS.includes(u.hostname)) return 'font';
  return 'network'; // anything else (for example Claude itself) is never kept
}
self.__nxDecide = decide; // for tests
self.addEventListener('fetch', e => {
  const kind = decide(e.request.url, e.request.method, self.location.origin);
  if (kind === 'network') return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request, { ignoreSearch: kind === 'app' });
    // app files: try the network first so updates arrive, fall back to the kept copy when offline
    if (kind === 'app') {
      try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()).catch(() => null); return r; }
      catch (err) { if (hit) return hit; throw err; }
    }
    // fonts: kept copy first, refreshed in the background
    const fresh = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()).catch(() => null); return r; }).catch(() => null);
    return hit || (await fresh) || Response.error();
  })());
});
