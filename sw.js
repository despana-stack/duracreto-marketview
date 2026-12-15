// Duracreto MarketView — service worker. Permite instalar la app y abrirla rápido. Nunca guarda datos del servidor
// (los datos guardados en el dispositivo los maneja core.js en IndexedDB, por usuario, y se borran al cerrar sesión).
// Al publicar cambios en archivos de la app, sube VERSION en core.js y aquí (deben coincidir).
const VERSION = '2.1.19';
const CACHE = 'marketview-' + VERSION;
const APP = ['./', 'index.html', 'core.css', 'core.js', 'config.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/logo-claro.png', 'icons/logo-oscuro.png',
  // Secciones: se guardan al instalar esta versión; se piden con ?v=VERSION y salen de aquí sin esperar a la red.
  'mapa/mapa.js', 'mapa/mapa.css', 'proyectos/proyectos.js', 'proyectos/proyectos.css',
  'precios/precios.js', 'precios/precios.css', 'inventario/inventario.js', 'inventario/inventario.css', 'dashboard/dashboard.js', 'dashboard/dashboard.css',
  'ranking/ranking.js', 'ranking/ranking.css',
  'ranking/v/1f3c2.svg', 'ranking/v/1f3c3-200d-2640-fe0f.svg', 'ranking/v/1f3c3-200d-2642-fe0f.svg', 'ranking/v/1f3c4-200d-2640-fe0f.svg', 'ranking/v/1f3c4-200d-2642-fe0f.svg', 'ranking/v/1f3ca-200d-2640-fe0f.svg', 'ranking/v/1f3ca-200d-2642-fe0f.svg', 'ranking/v/1f405.svg', 'ranking/v/1f407.svg', 'ranking/v/1f408-200d-2b1b.svg', 'ranking/v/1f408.svg', 'ranking/v/1f409.svg', 'ranking/v/1f40a.svg', 'ranking/v/1f40b.svg', 'ranking/v/1f415.svg', 'ranking/v/1f418.svg', 'ranking/v/1f420.svg', 'ranking/v/1f422.svg', 'ranking/v/1f426-200d-1f525.svg', 'ranking/v/1f43f.svg', 'ranking/v/1f54a.svg', 'ranking/v/1f681.svg', 'ranking/v/1f682.svg', 'ranking/v/1f684.svg', 'ranking/v/1f68c.svg', 'ranking/v/1f691.svg', 'ranking/v/1f692.svg', 'ranking/v/1f693.svg', 'ranking/v/1f695.svg', 'ranking/v/1f69b.svg', 'ranking/v/1f69c.svg', 'ranking/v/1f6a3-200d-2640-fe0f.svg', 'ranking/v/1f6a3-200d-2642-fe0f.svg', 'ranking/v/1f6b2.svg', 'ranking/v/1f6b4-200d-2640-fe0f.svg', 'ranking/v/1f6b4-200d-2642-fe0f.svg', 'ranking/v/1f6b5-200d-2640-fe0f.svg', 'ranking/v/1f6b5-200d-2642-fe0f.svg', 'ranking/v/1f6e5.svg', 'ranking/v/1f6e9.svg', 'ranking/v/1f6f4.svg', 'ranking/v/1f6f6.svg', 'ranking/v/1f6f8.svg', 'ranking/v/1f6f9.svg', 'ranking/v/1f6fa.svg', 'ranking/v/1f6fc.svg', 'ranking/v/1f98e.svg', 'ranking/v/1f98f.svg', 'ranking/v/1f996.svg', 'ranking/v/1f998.svg', 'ranking/v/1f9ac.svg', 'ranking/v/1f9ad.svg', 'ranking/v/1f9dc-200d-2640-fe0f.svg', 'ranking/v/1f9dc-200d-2642-fe0f.svg', 'ranking/v/26f7.svg', 'ranking/v/2708.svg', 'ranking/v/aguila.svg', 'ranking/v/mustang.svg', 'ranking/v/tiburon.svg', 'ranking/v/1f30a.svg', 'ranking/v/1f3c1.svg', 'ranking/v/1f3c7.svg', 'ranking/v/1f3cd.svg', 'ranking/v/1f3ce.svg', 'ranking/v/1f406.svg', 'ranking/v/1f42c.svg', 'ranking/v/1f451.svg', 'ranking/v/1f496.svg', 'ranking/v/1f4a8.svg', 'ranking/v/1f525.svg', 'ranking/v/1f680.svg', 'ranking/v/1f697.svg', 'ranking/v/1f699.svg', 'ranking/v/1f69a.svg', 'ranking/v/1f6a4.svg', 'ranking/v/1f6f5.svg', 'ranking/v/1f6fb.svg', 'ranking/v/1f947.svg', 'ranking/v/1f948.svg', 'ranking/v/1f949.svg', 'ranking/v/1f984.svg', 'ranking/v/1f985.svg', 'ranking/v/1f988.svg', 'ranking/v/26f5.svg', 'ranking/v/2728.svg', 'ranking/v/pegaso.svg', 'ranking/v/jaguar.svg', 'ranking/v/f1.svg'];
// Librerías y tipografías externas: se guardan la primera vez (no cambian). Los mapas base y la API nunca se guardan.
const LIBRERIAS = /(^|\.)(cdnjs\.cloudflare\.com|unpkg\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('marketview-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin && u.searchParams.get('v') === VERSION) {
    // Archivo de una sección de ESTA versión: no cambia, sale de la copia guardada al instante.
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(res => {
      if (res.ok) { const cp = res.clone(); c.put(e.request, cp); }
      return res;
    }))));
  } else if (u.origin === location.origin) {
    // Archivos de la app y de los módulos: primero la red (para recibir cambios); sin internet, la copia guardada.
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined))));
  } else if (LIBRERIAS.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return res;
    })));
  }
  // Todo lo demás (Apps Script, mapas base, Drive): directo a internet, sin guardar.
});
