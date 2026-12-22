import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

export type Visual = { pixels: number, percent: number, changed: boolean }

export function compareImages(left: Buffer, right: Buffer, tolerance: number) {
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100) {
    throw Error('Visual tolerance must be a percentage between 0 and 100')
  }
  const a = PNG.sync.read(left)
  const b = PNG.sync.read(right)
  const { width, height } = a
  if (b.width !== width || b.height !== height) throw Error('Viewport dimensions disagree')
  const diff = new PNG({ width, height })
  const pixels = pixelmatch(a.data, b.data, diff.data, width, height, {
    threshold: 0.1, alpha: 0.2, diffColor: [241, 42, 105]
  })
  const percent = pixels * 100 / (width * height)
  return { visual: { pixels, percent, changed: percent > tolerance }, image: PNG.sync.write(diff) }
}
