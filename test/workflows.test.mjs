import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { temporary } from '../dist/git.js'
import { serve } from '../dist/server.js'

const exec = promisify(execFile)
const cli = (...args) => exec(process.execPath, [resolve('dist/cli.js'), ...args], { timeout: 85000 })

test('a redacted CLI hunt retains the boundary but no test source, observed text, hash signatures or patch', () =>
  temporary(async dir => {
    const out = join(dir, 'case')
    await cli('demo', '--step', '5', '--redact', '--out', out)
    assert.deepEqual((await readdir(out)).sort(), ['hunt.json', 'report.html'])
    const result = JSON.parse(await readFile(join(out, 'hunt.json'), 'utf8'))
    assert.equal(result.status, 'verified')
    assert.equal(result.timeline[1].commit, result.parent)
    assert.equal(result.timeline[2].commit, result.culprit)
    for (const name of ['hunt.json', 'report.html']) {
      const text = await readFile(join(out, name), 'utf8')
      assert.doesNotMatch(text, /₹|SAVE20|signature|data\.discount|Verify total|regression\.mjs/)
    }
  }))

test('session import fails closed without authorization and creates an editable replay with it', () =>
  temporary(async dir => {
    const input = join(dir, 'events.json')
    const samples = join(dir, 'samples.json')
    const flow = join(dir, 'flow.json')
    await writeFile(input, JSON.stringify({ consent: true, sanitized: true, version: 1, events: [
      { action: 'goto', route: 'store' }, { action: 'click', testId: 'buy' }
    ] }))
    await writeFile(samples, JSON.stringify({ routes: { store: '/shop' }, samples: {} }))
    const args = ['import', 'session', input, samples, '--flow', flow]
    await assert.rejects(cli(...args), e => e.code === 2 && e.stderr.includes('--consent'))
    await cli(...args, '--consent')
    const data = JSON.parse(await readFile(flow, 'utf8'))
    assert.deepEqual(data.steps, [{ action: 'goto', path: '/shop' }, { action: 'click', target: { testId: 'buy' } }])
    await assert.rejects(cli(...args, '--consent'), e => e.code === 2 && e.stderr.includes('EEXIST'))
  }))

test('benchmark CLI excludes warm-ups and emits only aggregate fields and samples', () =>
  temporary(async dir => {
    await writeFile(join(dir, 'index.html'), '<h1>Local checkout</h1>')
    const flow = join(dir, 'flow.json')
    await writeFile(flow, JSON.stringify({ name: 'Sample', settleMs: 0, steps: [{ action: 'goto', path: '/' }] }))
    const site = await serve(dir)
    const out = join(dir, 'run')
    try {
      await cli('compare', site.origin, site.origin, '--flow', flow, '--out', out, '--bench', '2')
      const data = JSON.parse(await readFile(join(out, 'benchmark.json'), 'utf8'))
      assert.equal(data.warmups, 1)
      assert.equal(data.samples.length, 2)
      for (const sample of data.samples) {
        assert.equal(sample.latencyMs.samples.length, 2)
        assert.equal(sample.jsHeapBytes.samples.length, 2)
        assert.ok(sample.jsHeapBytes.median > 0 && sample.latencyMs.median > 0)
      }
      assert.deepEqual(await readdir(out), ['benchmark.json'])
    } finally { await site.close() }
  }))
