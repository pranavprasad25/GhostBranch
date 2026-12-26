import test from 'node:test'
import assert from 'node:assert/strict'
import { project } from '../web/fullstack/github.js'

test('project workers share Git blobs but hand each mount its own bytes', async () => {
  const sha = 'a'.repeat(40)
  const tree = ['package.json', 'copy.json', 'lib/copy.json'].map(path =>
    ({ path, sha, type: 'blob', size: 2, mode: '100644' }))
  const cache = new Map()
  let downloads = 0
  const client = async action => {
    if (action === 'tree') return { tree }
    assert.equal(action, 'blob')
    downloads++
    return new TextEncoder().encode('{}')
  }
  const load = () => project('demo/app', 'b'.repeat(40), '', new AbortController().signal, () => {}, cache, client)
  const first = await load()
  first.tree['package.json'].file.contents.fill(0)
  assert.equal(new TextDecoder().decode(first.tree['copy.json'].file.contents), '{}')
  assert.deepEqual((await load()).manifest, {})
  assert.equal(downloads, 1)
  tree[1].size = 3
  await assert.rejects(load(), /did not match/)
  assert.equal(cache.has(sha), false)
  tree[1].size = 2
  await load()
  assert.equal(downloads, 2)
})
