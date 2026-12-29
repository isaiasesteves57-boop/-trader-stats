// Busca primeiro na internet (para receber atualizações); sem conexão, usa a cópia salva.
// Ao mudar index.html, style.css ou script.js: aumentar o ?v= e o nome do CACHE.
const CACHE = 'sportfy-v17';
const ARQUIVOS = ['./', 'index.html', 'style.css?v=17', 'script.js?v=17', 'times.js?v=17', 'manifest.json',
  'icone-192.png', 'icone-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Apaga só as cópias antigas deste aplicativo.
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('sportfy-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request)
    .then((r) => r || caches.match(e.request, { ignoreSearch: true }))));
});
