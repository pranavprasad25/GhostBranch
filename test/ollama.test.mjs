import test from 'node:test'
import assert from 'node:assert/strict'
import { explain } from '../dist/ollama.js'

test('only a verified local investigation can supply evidence to an installed model', async () => {
  const finding = { culprit: 'abc', patch: 'example', timeline: [], title: 'Example', step: 2 }
  const signal = new AbortController().signal
  const calls = []
  const request = async (url, options) => {
    calls.push([url, options])
    return Response.json(url.endsWith('/show') ? { details: {} } : { response: 'Possible cause' })
  }
  await assert.rejects(explain({ ...finding, redacted: true }, 'local', signal, request))
  await assert.rejects(explain(finding, 'any:cloud', signal, request))
  assert.equal(calls.length, 0)
  assert.equal(await explain(finding, 'local', signal, request), 'Possible cause')
  assert.equal(calls[1][0], 'http://127.0.0.1:11434/api/generate')
  assert.equal(calls[1][1].redirect, 'error')
  assert.match(calls[1][1].body, /example/)
})
