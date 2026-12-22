import test from 'node:test'
import assert from 'node:assert/strict'
import { importSession, reviewedHar } from '../dist/imports.js'

test('session import requires explicit consent, synthetic values and closed event fields', () => {
  const raw = { consent: true, sanitized: true, version: 1, events: [
    { action: 'goto', route: 'home' }, { action: 'fill', testId: 'item', sample: 'test' }
  ] }
  const mapping = { routes: { home: '/' }, samples: { test: 'demo' } }
  assert.equal(importSession(raw, mapping).steps[1].value, 'demo')
  assert.throws(() => importSession({ ...raw, consent: false }, mapping))
  assert.throws(() => importSession(raw, { ...mapping, samples: {} }))
  raw.events[1].value = 'raw input'
  assert.throws(() => importSession(raw, mapping))
})
test('reviewed HARs retain only GET JSON fixtures from the approved origin', () => {
  const har = { log: { entries: [{ request: { method: 'GET', url: 'https://example.test/api', cookies: ['private'] },
    response: { status: 200, content: { mimeType: 'application/json', text: '{"limit":1}' } } }] } }
  assert.deepEqual(reviewedHar(har, 'https://example.test'), [{ method: 'GET', path: '/api', status: 200, json: { limit: 1 } }])
  assert.throws(() => reviewedHar(har, 'http://localhost'))
})
