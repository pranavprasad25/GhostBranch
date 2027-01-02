import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { observe } from '../dist/evidence.js'
import { withBrowser } from '../dist/playback.js'

test('JSON inspection skips bodyless responses but reports malformed JSON', async t => {
  const app = createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<p>Ready</p>')
    const status = Number(req.url.slice(1))
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
    res.end(status === 200 ? '{' : '')
  })
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve))
  t.after(() => app.close())
  const origin = 'http://127.0.0.1:' + app.address().port
  await withBrowser(new AbortController().signal, false, async browser => {
    const page = await browser.newPage()
    const drain = await observe(page, origin, [{ path: '/mock', method: 'GET', status: 204, json: null }], ['price'])
    await page.goto(origin)
    drain()
    const request = (path, method = 'GET') => page.evaluate(async ([path, method]) =>
      (await fetch(path, { method })).status, [path, method])
    for (const [path, method, status] of [
      ['/200', 'HEAD', 200], ['/204', 'GET', 204], ['/205', 'GET', 205], ['/304', 'GET', 304], ['/mock', 'GET', 204]
    ]) {
      assert.equal(await request(path, method), status)
      const { batch, body } = drain()
      assert.ok(batch.requests.includes(method + ' ' + path + ' → ' + status))
      assert.deepEqual(batch.errors, [], method + ' ' + path)
      assert.equal(body, '')
    }
    assert.equal(await request('/200'), 200)
    assert.deepEqual(drain().batch.errors, ['JSON response unavailable'])
  })
})
