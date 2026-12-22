const CACHE = 'renewly-v4';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'renewly-data').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first for the app so updates arrive; cache as fallback so it opens offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(m => m || caches.match('index.html'))));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});

// Push from the Apps Script helper arrives empty: work out what to say from the copy of the data the app keeps here.
const DAY = 86400000;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const days = s => { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((parse(s) - t) / DAY); };
const when = n => n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : `due in ${n} days`;
async function message() {
  try {
    const r = await (await caches.open('renewly-data')).match('data.json');
    const data = await r.json();
    const max = Math.max(0, ...(data.lead || [30]));
    const items = data.dates.filter(d => d.remind !== false && days(d.due) <= max).sort((a, b) => a.due.localeCompare(b.due));
    if (!items.length) return {title: 'Renewly', body: 'Nothing due right now'};
    const name = id => (data.things.find(t => t.id === id) || {}).name || '';
    const first = items[0], n = days(first.due);
    if (items.length === 1) return {title: `${first.kind}, ${name(first.thingId)}`, body: when(n)[0].toUpperCase() + when(n).slice(1) + (first.provider ? `. With ${first.provider}` : '')};
    return {title: `${items.length} renewals coming up`, body: items.slice(0, 4).map(d => `${d.kind}, ${name(d.thingId)}: ${when(days(d.due))}`).join('\n')};
  } catch (err) { return {title: 'Renewly', body: 'You have a renewal coming up'}; }
}
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let m = null;
    try { m = e.data ? e.data.json() : null; } catch (_) {}
    if (!m) m = await message();
    const count = (m.body.match(/\n/g) || []).length + 1;
    if (self.navigator.setAppBadge) self.navigator.setAppBadge(count).catch(() => {});
    return self.registration.showNotification(m.title, {body: m.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'renewly'});
  })());
});
