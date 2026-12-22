import assert from 'node:assert/strict'
import test from 'node:test'
import { classify, summarize, exitCode } from '../dist/results.js'

const pass = { status: 'passed', requests: ['a', 'b'], errors: [] }
const fail = { ...pass, status: 'failed' }

test('a visual edit can precede an actual break', () => {
  const edit = classify({ sides: [pass, { ...pass, requests: ['b', 'a'] }], index: 1, visual: { changed: true } })
  const bug = classify({ sides: [pass, fail], index: 2 })
  assert.deepEqual(edit.differences, ['visual'])
  assert.equal(exitCode(summarize([edit]), 'any'), 1)
  assert.equal(exitCode(summarize([edit]), 'checks'), 0)
  assert.deepEqual(summarize([edit, bug]), {
    changed: 2, failed: 1, firstDifference: 1, firstFailure: 2, firstRegression: 2
  })
})

test('the same failure on both sides fails checks without blaming a revision', () => {
  const summary = summarize([classify({ index: 1, sides: [fail, fail] })])
  assert.equal(summary.firstDifference, null)
  assert.equal(summary.firstRegression, null)
  assert.equal(exitCode(summary, 'checks'), 1)
  assert.equal(exitCode(summary, 'none'), 0)
})
