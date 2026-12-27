// F9: every file of the page is kept on the device and served from there, with or without internet.
// A new version is fetched as a whole, checked, and used once every window of the old one has been closed.
// FILES is written by `node tests/offline.js --write`: never by hand.
'use strict';
const FILES = {
  'css/app.css': 'arxtNRRUWNWeIT5mawB38RaCA+hDVCKNX9BMxxZXIIo=',
  'icons/icon-180.png': 'NL0XhjqPCI01Sp3p5xcUqtEdTW2A6P2sVDKBmflhmDw=',
  'index.html': 'NXIwX9mBRX2nhH7dIrko2/aTB6p4nJEKQsduI4zpWr8=',
  'js/calc.js': 'TYHrxO/C0GwycINVYdCG6i3OW8ujqLXqhEPTHgdGRO4=',
  'js/layout.js': 'gIrm4UYWwK60aS5Xr+bhLLp80lJJxca5rPktDWWrQ5E=',
  'js/pdf.js': 'nOlhc8TV3Nx+09ifSa+uI2sR+2DdrLbBOv9Uijc8RJU=',
  'js/share.js': 'O3nrPe44IY8YR2sCN++8ZKjZ/CYuyCnb1mOvuRzc9Co=',
  'js/state.js': 'ISerpAe6zUU1/OUU8907TTMw5esgNvwDKFBZdhapgkQ=',
  'js/store.js': '29j4movUhuP7QkOIrEZuihOUNIhHS9n2x8f+510vuJ4=',
  'js/ui.js': 'PO6962fctWdrZGw02YbpsxCBf6g5eeEh4fqExXvBcX0=',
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

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0], scope = self.registration.scope;
  if (e.request.method !== 'GET' || !url.startsWith(scope)) return;
  const file = url.slice(scope.length) || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FILES, file)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(address(file))).then(hit => {
    if (hit) return hit;
    // the copy was cleared by the device or another program: save it again
    e.waitUntil(filling = filling || fill().catch(() => {}).then(() => { filling = null; }));
    return fetch(e.request);
  }));
});
