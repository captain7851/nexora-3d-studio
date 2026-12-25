// NEXORA 3D STUDIO v17k.4 — rules for talking to the optional local AI service from the browser.
// The service and the page share one address (http://127.0.0.1:<port>/), so the page reaches it with relative
// paths. A page served from anywhere else (GitHub Pages, claude.ai, a file) does not try: browsers block such
// requests to a local address more and more, and the service refuses other origins anyway.
export function sameOriginService(loc = globalThis.location) {
  try {
    if (!loc || loc.protocol !== 'http:') return null;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(loc.hostname)) return null;
    return loc.origin;
  } catch { return null; }
}
// a URL is only ever built from the page's own origin and a fixed /api/ path, so the session token can never be
// sent to another address
export function apiURL(origin, path) {
  if (!origin || !/^\/api\/[A-Za-z0-9/_.?=&%-]*$/.test(path)) throw new Error('bad local API path');
  return origin + path;
}
