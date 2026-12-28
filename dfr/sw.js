// F9: every file of the page is kept on the device and served from there, with or without internet.
// A new version is fetched as a whole, checked, and used once every window of the old one has been closed.
// FILES is written by `node tests/offline.js --write`: never by hand.
'use strict';
const FILES = {
  'css/app.css': 'xuK03/nIg+GmaKoTZh6mIY13D3TuTC9cYMZ8Kjramy4=',
  'icons/icon-180.png': 'NL0XhjqPCI01Sp3p5xcUqtEdTW2A6P2sVDKBmflhmDw=',
  'index.html': 'ZsYZ4DiUPfxnQHZCX4UpbwAKF4LFkieICARRyAR3D9c=',
  'js/calc.js': 'TYHrxO/C0GwycINVYdCG6i3OW8ujqLXqhEPTHgdGRO4=',
  'js/layout.js': 'gIrm4UYWwK60aS5Xr+bhLLp80lJJxca5rPktDWWrQ5E=',
  'js/pdf.js': 'EqGGID6aVdW2AnvUxFktHZio5n4zGrBdU7Xwd9W6M8Q=',
  'js/share.js': 'O3nrPe44IY8YR2sCN++8ZKjZ/CYuyCnb1mOvuRzc9Co=',
  'js/state.js': 'f4sfZ5ttJGHmXcdO8wCSmBnec60tNOy6g0GdomokLao=',
  'js/store.js': 'z1DD2pfy3/CnIXetRKM+e/soyD/ahfjXb40owmt79S0=',
  'js/ui.js': 'oLpUQalUH5WAXgWxDsDqgSDmLbNwBSJGYLoFoaba3qc=',
  'manifest.webmanifest': 'ZH+rkiRoySh5eVU9Da5XXXH7E7R+YcR5CNMaX+ANVvY=',
  'vendor/pdf-lib.min.js': 'IpSgu4dC2JSK4tSaYMtqNgDAtd6ubeGY5X+zaNG3m6k=',
};
const CACHE = 'dfr-' + Object.values(FILES).join('').replace(/[^a-z0-9]/gi, '').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
const address = file => new URL(file, self.registration.scope).href;
const sha = async bytes => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))));

// every file or none counts: the install fails if one does not fit
async function fill() {
  const cache = await caches.open(CACHE);
  await Promise.all(Object.entries(FILES).map(async ([file, hash]) => {
    const r = await fetch(address(file), { cache: 'no-store' });
    const bytes = await r.arrayBuffer();
    // a half-updated web server must not give a mix of old and new: then the old copy stays
    if (!r.ok || await sha(bytes) !== hash) throw new Error(file + ' does not fit');
    // "no-cache": Safari would otherwise reuse an old script beside a new page
    await cache.put(address(file), new Response(bytes, { headers: { 'content-type': r.headers.get('content-type'), 'cache-control': 'no-cache' } }));
  }));
}
let filling = null; // one repair at a time

// no skipWaiting and no claim: an open page never gets files from two versions
self.addEventListener('install', e => e.waitUntil(fill()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  // only this page's copies: other apps live at the same web address
  const old = (await caches.keys()).filter(k => k.startsWith('dfr-') && k !== CACHE);
  await Promise.all(old.map(k => caches.delete(k)));
})()));

// the answer is built here from the checked bytes: headers in the saved copy are never passed on
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json' };

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0], scope = self.registration.scope;
  if (e.request.method !== 'GET' || !url.startsWith(scope)) return;
  const file = url.slice(scope.length) || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FILES, file)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(address(file))).then(async hit => {
    // other apps share this web address and could change the copy: run only the listed file
    const bytes = hit && await hit.arrayBuffer();
    if (bytes && await sha(bytes) === FILES[file]) return new Response(bytes, { headers: { 'content-type': TYPES[file.split('.').pop()], 'cache-control': 'no-cache' } });
    // the copy was cleared or changed by the device or another program: save it again
    e.waitUntil(filling = filling || fill().catch(() => {}).then(() => { filling = null; }));
    return fetch(e.request);
  }));
});
