// Guarda o app no navegador para abrir sem internet. Com internet, sempre usa a versão mais nova.
// Só guarda os arquivos do próprio app: gastos e login nunca passam por aqui.
const CACHE = 'meus-gastos-2';
const ARQUIVOS = ['./', 'app.js', 'senha.js', 'firebase.js', 'xlsx.js', 'fonte.woff2', 'manifest.webmanifest', 'icone.svg', 'icone-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('meus-gastos') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia))); }
    return r;
  }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || Response.error())));
});
