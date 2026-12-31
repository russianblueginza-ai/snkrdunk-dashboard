// The portfolio on the phone opens at once: the page saved last time is shown first, the newest one is fetched meanwhile
// and the page is told when it is really different (phone_bar.html then shows it). Published as docs/sw.js.
const STORE = 'portfolio-1', HOUR = 3600e3, BASE = new URL('./', self.location).pathname;
const OUTSIDE = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

function kind(url) {
  if (url.origin !== self.location.origin) return OUTSIDE.includes(url.hostname) ? 'file' : '';
  if (!url.pathname.startsWith(BASE)) return '';
  const p = url.pathname.slice(BASE.length);
  if (p === '' || /^[\w-]+\.html$/.test(p)) return 'page';
  if (/^data\/images\/|^logo\.png$|^app_icon/.test(p)) return 'file';
  return /^data\/[\w-]+\.js$|^custom\.css$/.test(p) ? 'news' : '';
}
const key = url => url.origin + url.pathname + (url.origin === self.location.origin ? '' : url.search);
const age = r => Date.now() - (Date.parse(r.headers.get('date')) || 0);
const mark = r => r.headers.get('etag') || r.headers.get('last-modified');

async function load(url) {      // asks the site whether there is a newer one, and saves it
  const own = url.origin === self.location.origin;
  const r = await fetch(key(url), own ? { cache: 'no-cache' } : { mode: 'cors', credentials: 'omit' });
  if (r.ok && !r.redirected) await (await caches.open(STORE)).put(key(url), r.clone()).catch(() => {});   // phone full: goes on without saving
  return r;
}
const orSaved = (work, saved) => saved ? work.catch(() => saved) : work;
const soon = (work, saved, ms) => saved ? Promise.race([orSaved(work, saved), new Promise(ok => setTimeout(() => ok(saved), ms))]) : work;

async function answer(e, url, what) {
  const saved = await caches.match(key(url), { cacheName: STORE });
  if (what === 'file') {
    if (!saved) return load(url).catch(() => fetch(e.request));
    if (age(saved) > 24 * HOUR) e.waitUntil(load(url).catch(() => {}));
    return saved;
  }
  const work = load(url);
  e.waitUntil(work.catch(() => {}));
  if (what === 'news') return soon(work, saved, 1500);
  // a reload (pull down) or a page from yesterday waits for the new one
  if (!saved || e.request.cache === 'no-cache' || e.request.cache === 'reload' || age(saved) > 24 * HOUR) return orSaved(work, saved);
  const old = mark(saved);
  e.waitUntil(work.then(async r => {
    if (r.ok && mark(r) !== old) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ fresh: url.pathname });
  }).catch(() => {}));
  return saved;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('portfolio-') && n !== STORE).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), what = e.request.method === 'GET' && !e.request.headers.has('range') ? kind(url) : '';
  if (what) e.respondWith(answer(e, url, what));
});
self.addEventListener('message', e => {      // the first visit was loaded without this file: save what it used
  if (e.data && e.data.save) e.waitUntil(Promise.all(e.data.save.map(u => new URL(u)).filter(kind).map(u => load(u).catch(() => {}))));
});
