import { writeFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { temporary } from '../dist/git.js'
import { serve } from '../dist/server.js'
import { parseFlow } from '../dist/flow.js'
import { replay } from '../dist/runner.js'
import { writeReport } from '../dist/report.js'
import { project } from '../dist/privacy.js'
import { stats } from '../dist/bench.js'

const engines = process.env.GHOSTBRANCH_TEST_ENGINES?.split(',') ?? ['chromium']

test('the JSON comparison ignores everything outside the allowlist', () => {
  const value = secret => project({ secret, item: { n: 1 } }, ['item.n'])
  assert.equal(value(1), value(2))
  assert.notEqual(value(1), project({ item: { n: 2 } }, ['item.n']))
  assert.notEqual(project({}, ['item.n']), project({ item: { n: null } }, ['item.n']))
})
test('benchmark median and nearest-rank p95 use measured samples', () => {
  assert.equal(stats([3, 1, 9, 2]).median, 2.5)
  assert.equal(stats([2, 10, 3]).p95, 10)
})

for (const engine of engines) {
  test(engine + ' detects hidden structural and response differences without leaking user text', () =>
    temporary(async dir => temporary(async other => {
      for (const [i, root] of [dir, other].entries()) {
        await writeFile(join(root, 'index.html'), `<button aria-label="Buy-${i}">Order</button>
          ${i ? '<span hidden></span>' : ''}
          <p>private-marker</p><div id="time"></div>
          <script>
          document.querySelector('#time').textContent =
            Date.now() + '/' + Math.floor(Math.random() * 100) + '/' + localStorage.getItem('test')
          fetch('/api.json')
          </script>`)
        await writeFile(join(root, 'api.json'), JSON.stringify({ price: i + 3, token: 'secret-marker' }))
      }
      const a = await serve(dir)
      const b = await serve(other)
      const out = join(dir, 'report')
      try {
        const flow = parseFlow({
          name: 'private-marker', settleMs: 350,
          controls: { time: '2024-01-01T00:00:00Z', seed: 1, storage: { test: 'private-marker' } },
          inspect: { dom: true, accessibility: true, jsonFields: ['price'] },
          steps: [{ action: 'goto', path: '/' }, {
            action: 'expectText', target: '#time', value: '1704067200000/23/private-marker'
          }]
        })
        const progress = []
        const report = await replay({ source: { urls: [a.origin, b.origin] }, flow, dir: out, progress: f => progress.push(f),
          signal: new AbortController().signal, tolerance: 0, engine, redacted: true })
        assert.deepEqual(progress, report.frames)
        assert.doesNotMatch(JSON.stringify(progress), /private-marker|secret-marker|127\.0\.0\.1/)
        assert.equal(report.summary.failed, 0)
        assert.equal(report.engine, engine)
        assert.ok(report.frames[0].differences.includes('dom'))
        assert.ok(report.frames[0].differences.includes('accessibility'))
        assert.ok(report.frames.some(f => f.differences.includes('response')))
        await writeReport(out, report)
        for (const file of ['report.html', 'result.json']) {
          const text = await readFile(join(out, file), 'utf8')
          assert.doesNotMatch(text, /private-marker|secret-marker|127\.0\.0\.1/)
        }
        assert.deepEqual(await readdir(join(out, 'frames')), [])
      } finally { await Promise.all([a.close(), b.close()]) }
    })))
}
