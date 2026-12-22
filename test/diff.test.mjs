import assert from 'node:assert/strict'
import test from 'node:test'
import { PNG } from 'pngjs'
import { compareImages } from '../dist/diff.js'

function solid(n, shade) {
  const p = new PNG({ width: n, height: n })
  p.data.fill(shade)
  for (let i = 3; i < p.data.length; i += 4) p.data[i] = 255
  return PNG.sync.write(p)
}

test('tolerance is a percentage of pixels, with equality allowed', () => {
  const a = solid(10, 0)
  const b = solid(10, 255)
  assert.equal(compareImages(a, a, 0).visual.pixels, 0)
  assert.deepEqual(compareImages(a, b, 99).visual, { pixels: 100, percent: 100, changed: true })
  assert.equal(compareImages(a, b, 100).visual.changed, false)
  assert.throws(() => compareImages(a, solid(8, 0), 0), /dimensions/)
  assert.throws(() => compareImages(a, a, -1), /tolerance/)
})
