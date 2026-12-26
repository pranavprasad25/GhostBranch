import assert from 'node:assert/strict'
import test from 'node:test'
import { journey } from '../web/studio/sources.js'

const steps = [{ action: 'goto', path: '/' }]
const fixture = { path: '/api/cart?sku=1', json: null }
test('browser fixtures have unique serialized method and path pairs', () => {
  const fixtures = [fixture, { ...fixture, method: 'POST', status: 201 }]
  assert.deepEqual(journey({ steps, fixtures }).fixtures, fixtures)
  for (const bad of [{ method: 'GET' }, { method: 'get' }, { status: 600 }, { status: null },
    { path: '//outside' }, { path: '/api#name' }, { path: '/a/../b' }, { path: '/ab cd' }]) {
    assert.throws(() => journey({ steps, fixtures: [fixture, { ...fixture, ...bad }] }), /unique JSON fixtures/)
  }
  assert.throws(() => journey({ steps, fixtures: [null] }), /unique JSON fixtures/)
  assert.throws(() => journey({ steps, mask: ['  '] }), /CSS masks/)
  assert.throws(() => journey(null), /journey JSON object/)
})
