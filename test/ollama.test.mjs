import test from 'node:test'
import assert from 'node:assert/strict'
import { explain } from '../dist/ollama.js'

test('only a verified local investigation can supply evidence to an installed model', async () => {
  const finding = { status: 'verified', culprit: 'private-commit', parent: 'private-parent',
    patch: '-total = data.percent\n+total = data.discount', title: 'private-title', expected: 'private-value', step: 2,
    timeline: [{ commit: 'private-commit', verdict: 'fail', attempts: 2, actual: 'private-observation' }] }
  const signal = new AbortController().signal
  const calls = []
  const request = async (url, options) => {
    calls.push([url, options])
    return Response.json(url.endsWith('/show') ? { details: {} } : { response: 'Possible cause' })
  }
  await assert.rejects(explain({ ...finding, redacted: true }, 'local', signal, request))
  await assert.rejects(explain({ ...finding, status: 'inconclusive' }, 'local', signal, request))
  await assert.rejects(explain(finding, 'any:cloud', signal, request))
  assert.equal(calls.length, 0)
  assert.equal(await explain(finding, 'local', signal, request), 'Possible cause')
  assert.equal(calls[1][0], 'http://127.0.0.1:11434/api/generate')
  assert.equal(calls[1][1].redirect, 'error')
  assert.doesNotMatch(calls[1][1].body, /private-|percent|discount|total/)
  const prompt = JSON.parse(JSON.parse(calls[1][1].body).prompt)
  assert.deepEqual(prompt.edits.map(e => e.propertyIds), [[1], [2]])
  assert.deepEqual(prompt.checks, [{ verdict: 'fail', attempts: 2 }])
})

test('remote weights and invalid model output never enter reports', async () => {
  const finding = { status: 'verified', culprit: 'abc', patch: 'example', timeline: [], step: 2 }
  const signal = new AbortController().signal
  await assert.rejects(explain(finding, 'local', signal,
    async () => Response.json({ details: {}, remote_host: 'remote' })), /local weights/)
  for (const response of ['<b>markup</b>', 'a\u0000b', 'x'.repeat(4001), 'x'.repeat(524288)]) {
    await assert.rejects(explain(finding, 'local', signal,
      async url => Response.json(url.endsWith('/show') ? { details: {} } : { response })), /plain text|512 KiB/)
  }
})
