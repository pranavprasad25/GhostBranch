import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFlow } from '../dist/flow.js'

const minimal = { name: 'Shop', steps: [{ action: 'goto', path: '/' }] }

test('flow defaults are deterministic', () => {
  const flow = parseFlow(minimal)
  assert.equal(flow.viewport.width, 1200)
  assert.deepEqual(flow.fixtures, [])
})

test('fixtures must match an actual browser request, while navigation may use fragments', () => {
  const flow = { ...minimal, steps: [{ action: 'goto', path: '/#cart' }] }
  for (const path of ['/api#secret', '/api?', '/v1/../api', '/café']) {
    assert.throws(() => parseFlow({ ...flow, fixtures: [{ path, json: {} }] }),
      error => /fixtures\[0\].*serialized fixture/.test(error.message) && !error.message.includes(path))
  }
  const path = '/caf%C3%A9?next=%23summary&x=1&x=2'
  assert.equal(parseFlow({ ...flow, fixtures: [{ path, json: {} }] }).fixtures[0].path, path)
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
