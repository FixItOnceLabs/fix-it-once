// Keeps a copy of the app, so it opens without a connection. vite.config.ts fills in the two values below.
// A new version is fetched in the background and used once every window of the old one is closed.
const CACHE = 'fix-it-once-VERSION'
const FILES = []

addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))))
})
addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('fix-it-once-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => clients.claim()))
})
addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  // The address may have something after it, such as ?from=home.
  const home = request.mode === 'navigate' && url.pathname === new URL(registration.scope).pathname
  e.respondWith(caches.open(CACHE).then((cache) => cache.match(home ? './' : request)).then((copy) => copy ?? fetch(request)))
})
