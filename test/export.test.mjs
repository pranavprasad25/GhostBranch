import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { exportTest } from '../dist/export.js'
import { parseFlow } from '../dist/flow.js'
import { temporary } from '../dist/git.js'

test('portable replay accepts a 201 Location and blocks an external redirect', async t => {
  let hits = 0
  const outside = createServer((_req, res) => { hits++; res.end('outside') })
  await new Promise(resolve => outside.listen(0, '127.0.0.1', resolve))
  t.after(() => outside.close())
  const location = 'http://127.0.0.1:' + outside.address().port + '/items/7'
  const app = createServer((req, res) => {
    if (req.url === '/create') return res.writeHead(201, { location }).end('created')
    if (req.url === '/redirect') return res.writeHead(302, { location }).end()
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<body>Waiting<script>
      Promise.all([fetch('/create', {method:'POST'}).then(r => r.text()).catch(() => 'failed'),
        fetch('/redirect').then(() => 'followed', () => 'blocked')])
        .then(values => { document.body.textContent = values.join(' ') })
    </script></body>`)
  })
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve))
  t.after(() => app.close())
  await temporary(async dir => {
    const file = join(dir, 'regression.mjs')
    const flow = parseFlow({ name: 'Create item', timeoutMs: 2000, steps: [
      { action: 'goto', path: '/' },
      { action: 'expectText', target: 'body', value: 'created blocked' }
    ] })
    await exportTest(file, flow, 'chromium')
    const { stdout } = await promisify(execFile)(process.execPath,
      [file, 'http://127.0.0.1:' + app.address().port], { timeout: 30000 })
    assert.match(stdout, /PASS Create item/)
    assert.equal(hits, 0)
  })
})
