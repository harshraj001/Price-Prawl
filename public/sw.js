/* Shows notifications, and opens the app when there's no internet. Prices are never served from here. */
// The build fills these in
const VERSION = 'dev',
  BUILT = [];
const SHELL = `prawl-${VERSION}`;
const FIRST = [
  '/',
  ...BUILT,
  '/fonts/anek-latin.woff2',
  '/fonts/anek-rupee.woff2',
  '/cats/calico-face.webp',
  '/cats/calico-idle.webp',
  '/cats/calico-puzzled.webp',
  '/icons/192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(FIRST.map((path) => new Request(path, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== SHELL).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event,
    url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // Always the newest page when online. The saved one is only for when there's no connection
    event.respondWith(
      fetch(request)
        .then((answer) => {
          if (answer.ok && url.pathname === '/') {
            const copy = answer.clone();
            event.waitUntil(caches.open(SHELL).then((cache) => cache.put('/', copy)));
          }
          return answer;
        })
        .catch(() => caches.match('/').then((page) => page || Response.error())),
    );
    return;
  }
  // Kept until the next version of the site clears everything out
  if (/^\/(assets|fonts|cats|art|logos)\//.test(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then(
        (saved) =>
          saved ||
          fetch(request).then((answer) => {
            if (answer.ok) {
              const copy = answer.clone();
              event.waitUntil(caches.open(SHELL).then((cache) => cache.put(request, copy)));
            }
            return answer;
          }),
      ),
    );
  }
});

self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data.json();
  } catch {
    /* shown with the words below */
  }
  event.waitUntil(
    self.registration.showNotification(note.title || 'A price dropped', {
      body: note.body || 'Open PricePrawl to see which one.',
      icon: '/icons/192.png',
      badge: '/icons/badge.png',
      tag: note.tag,
      data: { url: note.url || '/list' },
      ...(note.image && { image: note.image }),
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/list', location.origin);
  if (target.origin !== location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (open) => {
      const [first] = open;
      if (!first) return self.clients.openWindow(target.href);
      await first.focus();
      return first.navigate(target.href).catch(() => self.clients.openWindow(target.href));
    }),
  );
});
