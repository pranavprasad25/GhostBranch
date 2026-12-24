// Only navigations inside /fullstack/ need the headers for SharedArrayBuffer.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.mode !== 'navigate' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith((async () => {
    const res = await fetch(request)
    if (!res.ok || res.redirected || res.type !== 'basic') return res
    const headers = new Headers(res.headers)
    headers.set('Cross-Origin-Opener-Policy', 'same-origin')
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })())
})
