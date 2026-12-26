import { inspector } from './inspector.js'
import pixelmatch from './pixelmatch.js'
import './commands.js'

const $ = id => document.getElementById(id)
function showTool() {
  const command = location.hash === '#command'
  $('images').hidden = command
  $('command').hidden = !command
  for (const a of document.querySelectorAll('.tabs a')) {
    const current = a.hash === (command ? '#command' : '#images')
    if (current) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  window.scrollTo({ top: 0, behavior: 'instant' })
}
window.addEventListener('hashchange', showTool)
showTool()

const canvas = $('output')
const context = canvas.getContext('2d')
const tolerance = $('tolerance')
const download = $('download')
const sides = [...document.querySelectorAll('.drop')].map(label => ({
  label, canvas: label.querySelector('canvas'), input: label.querySelector('input'),
  status: label.querySelector('code'), revision: 0
}))
const inspect = inspector(() => [...sides.map(side => side.canvas), canvas])
$('inspect').onclick = () => inspect('wipe')
$('magnify').onclick = () => inspect('diff')
let percentage
function verdict() {
  const threshold = tolerance.valueAsNumber
  const status = $('check')
  status.className = ''
  if (percentage === undefined) status.textContent = ''
  else if (!tolerance.validity.valid) status.textContent = 'Choose a percentage from 0 to 100.'
  else {
    status.textContent = percentage > threshold ? 'Above tolerance' : 'Within tolerance'
    status.className = percentage > threshold ? 'bad' : 'ok'
  }
}
function compare() {
  const [a, b] = sides.map(s => s.pixels)
  const summary = $('summary')
  $('inspect').disabled = download.disabled = true
  $('swap-images').disabled = !a || !b
  $('magnify').hidden = true
  canvas.hidden = true
  percentage = undefined
  verdict()
  if (!a || !b) {
    summary.textContent = 'Choose two images to compare.'
    return
  }
  const { width, height } = a
  if (b.width !== width || b.height !== height) {
    summary.textContent = 'Image sizes differ. Choose screenshots with matching dimensions.'
    return
  }
  canvas.width = width
  canvas.height = height
  const diff = context.createImageData(width, height)
  const count = pixelmatch(a.data, b.data, diff.data, width, height, {
    threshold: 0.1, alpha: 0.2, diffColor: [241, 42, 105]
  })
  context.putImageData(diff, 0, 0)
  percentage = count * 100 / (width * height)
  const pct = count && percentage < .005 ? '<0.01' : percentage.toFixed(2)
  summary.textContent = count.toLocaleString() + ' changed pixels · ' + pct + '%'
  canvas.hidden = false
  $('inspect').disabled = download.disabled = false
  $('magnify').hidden = false
  verdict()
}

async function setImage(side, file) {
  $('image-error').hidden = true
  const current = ++side.revision
  side.pixels = null
  side.canvas.hidden = true
  side.status.textContent = 'Reading image…'
  compare()
  let bitmap
  try {
    const sample = side === sides[0] ? 'baseline' : 'candidate'
    const source = file || await fetch('sample/frames/005-' + sample + '.png').then(r => r.blob())
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(source.type) || source.size > 12_000_000) {
      throw Error('Use a PNG, JPEG or WebP up to 12 MB.')
    }
    bitmap = await createImageBitmap(source)
    if (current !== side.revision) return
    const { width, height } = bitmap
    if (width * height > 8_000_000 || Math.max(width, height) > 8192) throw Error('Use up to 8 MP and 8192 px per side.')
    side.canvas.width = width
    side.canvas.height = height
    const ctx = side.canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bitmap, 0, 0)
    side.pixels = ctx.getImageData(0, 0, width, height)
    side.canvas.hidden = false
    side.status.textContent = (file ? file.name : 'Demo checkout') + ' · ' + width + ' × ' + height
    compare()
  } catch (e) {
    if (current === side.revision) {
      side.status.textContent = e.name === 'Error' ? e.message : 'Unable to read this image.'
    }
  } finally { bitmap?.close() }
}
function receive(side, files) {
  if (files.length === 2) sides.forEach((target, i) => setImage(target, files[i]))
  else if (files.length === 1) setImage(side, files[0])
  else if (files.length > 2) {
    $('image-error').hidden = false
    $('image-error').textContent = 'Choose one image per side or two images together.'
  }
}
for (const side of sides) {
  side.input.onpaste = e => {
    const files = e.clipboardData?.files
    if (!files?.length) return
    e.preventDefault()
    receive(side, files)
  }
  side.input.onchange = () => {
    if (side.input.files[0]) setImage(side, side.input.files[0])
    side.input.value = ''
  }
  side.label.ondragover = e => { e.preventDefault(); side.label.classList.add('over') }
  side.label.ondragleave = () => side.label.classList.remove('over')
  side.label.ondrop = e => {
    e.preventDefault()
    side.label.classList.remove('over')
    receive(side, e.dataTransfer.files)
  }
}
$('swap-images').onclick = () => {
  const [a, b] = sides
  const previous = sides.map(side => ({ pixels: side.pixels, name: side.status.textContent }))
  for (const [i, side] of [b, a].entries()) {
    const { pixels, name } = previous[i]
    side.canvas.width = pixels.width
    side.canvas.height = pixels.height
    side.canvas.getContext('2d').putImageData(pixels, 0, 0)
    side.status.textContent = name
    side.pixels = pixels
  }
  compare()
}
tolerance.oninput = verdict
download.onclick = () => canvas.toBlob(blob => {
  if (!blob) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'ghostbranch-diff.png'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
})
function reset() {
  tolerance.value = '0'
  for (const side of sides) setImage(side)
}
$('reset').onclick = reset
reset()
