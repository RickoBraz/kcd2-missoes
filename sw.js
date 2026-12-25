// Rede primeiro, para o guia estar sempre atualizado; cache quando não há conexão ou o servidor falha.
const PREFIXO = 'kcd2-missoes-';
const CACHE = `${PREFIXO}v1`;
const ARQUIVOS = [
  './', 'index.html', 'estilo.css', 'manifest.webmanifest',
  'js/app.js', 'js/logica.js', 'dados/missoes.json', 'dados/trofeus.json', 'dados/habilidades.json',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png',
];
const ESPERA_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // O endereço github.io é compartilhado com outros projetos: só apaga caches deste app.
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIXO) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  const chave = request.url.split('?')[0];
  const rede = fetch(request.url, { cache: 'no-cache' }).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(chave, r.clone());
    return r;
  });
  e.waitUntil(rede.catch(() => {}));

  e.respondWith((async () => {
    const limite = new Promise((_, falha) => { setTimeout(falha, ESPERA_MS); });
    try {
      const r = await Promise.race([rede, limite]);
      if (r.ok) return r;
    } catch { /* sem conexão, ou lenta demais */ }
    const c = await caches.open(CACHE);
    return (await c.match(chave)) ?? rede;
  })());
});