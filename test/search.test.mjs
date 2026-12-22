import test from 'node:test'
import assert from 'node:assert/strict'
import { search } from '../dist/search.js'

function run(verdicts, drift) {
  const chain = Array.from(verdicts, (_, i) => String(i))
  return search(chain, async (id, fresh) => ({
    attempts: 2, detail: 'example', signature: fresh && drift ? 'drift' : 'same',
    verdict: ({ p: 'pass', f: 'fail', s: 'skip', u: 'unstable' })[verdicts[Number(id)]]
  }), async (a, b) => Math.floor((a + b) / 2))
}

test('search verifies adjacent commits twice and reuses each observed result during audit', async () => {
  const result = await run('ppppfff')
  assert.equal(result.status, 'verified')
  assert.equal(result.parent, '3')
  assert.equal(result.culprit, '4')
  assert.deepEqual(result.timeline.map(r => r.attempts), [2, 2, 2, 4, 4, 2, 2])
})

test('search declines to blame a commit on skips, reverts, flakes or build drift', async () => {
  for (const s of ['pp', 'ff', 'upf', 'psf', 'pfppff', 'ppuff', 'pffpf']) {
    assert.equal((await run(s)).status, 'inconclusive')
  }
  assert.deepEqual((await run('pssf')).candidates, ['1', '2', '3'])
  assert.equal((await run('ppff', true)).status, 'inconclusive')
})
