import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { temporary } from '../dist/git.js'
import { parseFlow } from '../dist/flow.js'
import { replay } from '../dist/runner.js'
import { serve } from '../dist/server.js'

test('real browser replay compares fixture-driven responses and continues past a failed check', () =>
  temporary(async dir => {
    await writeFile(join(dir, 'index.html'), `<button>Fetch</button><output></output>
      <script>
        document.querySelector('button').onclick = async () => {
          const data = await (await fetch('/api?q=hidden')).json()
          document.querySelector('output').textContent = data.message
          console.error('test event')
        }
      </script>`)
    const app = await serve(dir)
    try {
      const flow = parseFlow({
        name: 'Mock test', viewport: { width: 360, height: 280 }, timeoutMs: 1800,
        fixtures: [{ path: '/api?q=hidden', json: { message: 'Hello' } }],
        steps: [
          { action: 'goto', path: '/' },
          { action: 'click', target: { role: 'button', name: 'Fetch' } },
          { action: 'expectText', target: 'output', value: 'Oops' },
          { action: 'expectText', target: 'output', value: 'Hello' },
          { action: 'click', target: '#missing' },
          { action: 'visible', target: 'button' }
        ]
      })
      const result = await replay({ source: { urls: [app.origin, app.origin] }, flow, dir,
        signal: new AbortController().signal, tolerance: 0 })
      assert.equal(result.summary.firstDifference, null)
      assert.equal(result.summary.firstFailure, 3)
      assert.equal(result.summary.failed, 2)
      assert.equal(result.frames[3].sides[1].status, 'passed')
      assert.equal(result.frames[5].sides[1].status, 'blocked')
      assert.ok(result.frames[1].sides[0].requests.includes('GET /api → 200'))
      assert.ok(result.frames[1].sides[0].errors.includes('Console · test event'))
      assert.ok(!JSON.stringify(result).includes('hidden'))
    } finally {
      await app.close()
    }
  }))
