import type { Page } from 'playwright'
import type { Flow } from './flow.js'

export type Evidence = {
  requests: string[]
  errors: string[]
}

export function emptyEvidence(): Evidence {
  return { requests: [], errors: [] }
}

// Only record routes and outcomes. Never serialize cookies, payloads or headers.
export async function observe(page: Page, origin: string, fixtures: Flow['fixtures'] = []) {
  const context = page.context()
  let pending = emptyEvidence()
  const label = (url: URL) => url.origin === origin ? url.pathname : '[external]'
  const push = (list: string[], value: string) => {
    if (list.length < 200) list.push(value.slice(0, 400))
    else if (list.length === 200) list.push('Additional events omitted')
  }
  function problem(text: string) {
    push(pending.errors, text.replaceAll(origin, '').replace(/\?[^\s]+/g, '?…'))
  }

  page.on('pageerror', error => problem('Exception · ' + error.message))
  page.on('console', message => {
    if (message.type() === 'error') problem('Console · ' + message.text())
  })
  context.on('response', res => {
    push(pending.requests, res.request().method() + ' ' + label(new URL(res.url())) + ' → ' + res.status())
  })
  context.on('requestfailed', req => {
    push(pending.requests, req.method() + ' ' + label(new URL(req.url())) + ' → failed')
  })
  await context.routeWebSocket('**/*', ws => {
    problem('WebSocket blocked')
    void ws.close()
  })
  await context.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) {
      problem('Outside request blocked')
      return route.abort('blockedbyclient')
    }
    const mock = fixtures.find(f => f.method === req.method() && f.path === url.pathname + url.search)
    if (mock) {
      return route.fulfill({ status: mock.status, contentType: 'application/json', body: JSON.stringify(mock.json) })
    }
    try {
      // Inspect the redirect target before the browser follows it.
      const res = await route.fetch({ maxRedirects: 0, timeout: 15000 })
      try {
        const location = res.headers().location
        if (res.status() >= 300 && res.status() < 400 && location && new URL(location, url).origin !== origin) {
          problem('Outside redirect blocked')
          return await route.abort('blockedbyclient')
        }
        await route.fulfill({ response: res })
      } finally {
        await res.dispose()
      }
    } catch {
      if (!page.isClosed()) await route.abort().catch(() => {})
    }
  })
  return function drain() {
    const batch = pending
    pending = emptyEvidence()
    return batch
  }
}
