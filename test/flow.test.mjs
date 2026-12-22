import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFlow } from '../dist/flow.js'

const minimal = { name: 'Shop', steps: [{ action: 'goto', path: '/' }] }

test('flow defaults are deterministic', () => {
  const flow = parseFlow(minimal)
  assert.equal(flow.viewport.width, 1200)
  assert.deepEqual(flow.fixtures, [])
})

test('bad steps, external navigations and ambiguous fixtures fail early', () => {
  for (const path of ['//other.test', 'https://other.test', '/\\evil', '/ /']) {
    assert.throws(() => parseFlow({ ...minimal, steps: [{ action: 'goto', path }] }), /Invalid flow/)
  }
  const mock = { path: '/api', json: { ok: true } }
  for (const patch of [{ steps: [] }, { steps: [{ action: 'wait', ms: 1 }] },
    { timeoutMs: 1 }, { fixtures: [mock, mock] }, { typo: true }]) {
    assert.throws(() => parseFlow({ ...minimal, ...patch }), /Invalid flow/)
  }
})
