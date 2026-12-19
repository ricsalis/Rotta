// Rotta service worker: app offline + promemoria in background (Periodic Background Sync, Chrome Android)
const V = 'rotta-v3';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V && k !== 'rotta-data').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache-first con aggiornamento in background
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Pagina: prima la rete (così gli aggiornamenti arrivano subito), poi la copia offline
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put('index.html', c)); return r; })
      .catch(() => caches.match('index.html').then(r => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => {
      if (r && (r.ok || r.type === 'opaque')) c.put(e.request, r.clone());
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});

const pad = n => String(n).padStart(2, '0');
const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

async function check() {
  const c = await caches.open('rotta-data');
  const u = n => new URL(n, self.registration.scope).href;
  const r = await c.match(u('due.json'));
  if (!r) return;
  const d = await r.json();
  if (!d.on) return;
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < d.hm) return; // non prima dell'ora scelta (06:00)
  const sr = await c.match(u('sent.json'));
  const sent = sr ? await sr.json() : {};
  const t = ds(now), lo = ds(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2));
  let ch = false;
  for (const it of d.items) {
    if (it.d <= t && it.d >= lo && !sent[it.k]) {
      sent[it.k] = Date.now(); ch = true;
      await self.registration.showNotification(it.t, { body: it.b, tag: it.tag, icon: 'icon-192.png' });
    }
  }
  if (ch) await c.put(u('sent.json'), new Response(JSON.stringify(sent)));
}

self.addEventListener('periodicsync', e => { if (e.tag === 'rotta-check') e.waitUntil(check()); });

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : self.clients.openWindow('./#oggi')));
});
