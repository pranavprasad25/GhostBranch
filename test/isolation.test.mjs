import { createServer } from 'node:http'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { temporary } from '../dist/git.js'
import { replay } from '../dist/runner.js'
import { serve } from '../dist/server.js'
import { parseFlow } from '../dist/flow.js'

test('outside requests and cross-origin redirects are blocked before reaching a second server', () =>
  temporary(async dir => {
    let hits = 0
    const other = createServer((_req, res) => { hits++; res.end('outside') })
    await new Promise(ok => other.listen(0, '127.0.0.1', ok))
    const outside = 'http://127.0.0.1:' + other.address().port
    const local = createServer((req, res) => {
      if (req.url === '/redirect') return res.writeHead(302, { location: outside }).end()
      res.writeHead(200, { 'content-type': 'text/html' }).end(`<body>
        <script>
        Promise.allSettled([fetch('${outside}'), fetch('/redirect')]).then(() => {
          document.body.textContent = localStorage.getItem('visited') || 'first visit'
          localStorage.setItem('visited', 'true')
        })
        </script></body>`)
    })
    await new Promise(ok => local.listen(0, '127.0.0.1', ok))
    try {
      const url = 'http://127.0.0.1:' + local.address().port
      const flow = parseFlow({ name: 'Origins', steps: [
        { action: 'goto', path: '/' },
        { action: 'expectText', target: 'body', value: 'first visit' }
      ] })
      const result = await replay({ source: { urls: [url, url] }, flow, dir,
        signal: new AbortController().signal, tolerance: 0 })
      assert.equal(hits, 0)
      assert.equal(result.summary.failed, 0)
      const errors = result.frames.flatMap(f => f.sides[0].errors)
      assert.ok(errors.includes('Outside redirect blocked'))
      assert.ok(errors.includes('Outside request blocked'))
    } finally {
      local.close()
      other.close()
    }
  }))

test('a missing control blocks only the affected side', () => temporary(async dir => {
  await writeFile(join(dir, 'index.html'), '<button>Save</button><h1>Draft</h1>')
  await temporary(async second => {
    await writeFile(join(second, 'index.html'), '<h1>Draft</h1>')
    const a = await serve(dir)
    const b = await serve(second)
    try {
      const flow = parseFlow({ name: 'Asymmetry', timeoutMs: 1500, steps: [
        { action: 'goto', path: '/' },
        { action: 'click', target: 'button' },
        { action: 'visible', target: 'h1' }
      ] })
      const result = await replay({ source: { urls: [a.origin, b.origin] }, flow, dir,
        signal: new AbortController().signal, tolerance: 0 })
      assert.equal(result.summary.firstRegression, 2)
      assert.deepEqual(result.frames[2].sides.map(s => s.status), ['passed', 'blocked'])
      assert.equal(result.frames[2].diff, undefined)
    } finally {
      await Promise.all([a.close(), b.close()])
    }
  })
}))
