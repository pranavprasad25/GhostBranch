import pixelmatch from '../pixelmatch.js'
import { resources } from './sources.js'

export function preview(container, version, flow, onEvent) {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('referrerpolicy', 'no-referrer')
  frame.title = 'Preview of ' + version.name
  frame.width = flow.viewport.width
  frame.height = flow.viewport.height
  const { port1: port, port2 } = new MessageChannel()
  const abort = new AbortController()
  const size = () => frame.style.transform = 'scale(' + container.clientWidth / frame.width + ')'
  const observer = new ResizeObserver(size)
  const pending = new Map()
  let closed = false, index = 0
  function close() {
    closed = true
    abort.abort()
    observer.disconnect()
    port.close()
    frame.remove()
    for (const { reject } of pending.values()) reject(Error('Preview stopped.'))
    pending.clear()
  }
  function expect(id, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(Error('Preview timed out. Use a self-contained HTML page without navigation.'))
      }, ms)
      pending.set(id, {
        resolve(value) { clearTimeout(timer); resolve(value) },
        reject(error) { clearTimeout(timer); reject(error) }
      })
    })
  }
  function send(msg) {
    if (closed) return Promise.reject(Error('Preview stopped.'))
    const id = ++index
    const answer = expect(id, 10000)
    port.postMessage({ ...msg, id })
    return answer
  }
  port.onmessage = ({ data }) => {
    if (closed) return
    if (data.event) return onEvent?.(data.event)
    const id = data.ready ? 0 : data.id
    const request = pending.get(id)
    if (!request) return
    pending.delete(id)
    if (data.failure) request.reject(Error('This page could not load. Use static HTML without modules, frames or embedded documents.'))
    else request.resolve(data.result)
  }
  const handshake = expect(0, 12000)
  // Sandboxed frames have opaque origins. Transfer the port exactly once to
  // our fixed runner. Never broadcast HTML, fixtures or events via window.
  frame.addEventListener('load', () => {
    if (!closed) frame.contentWindow.postMessage(null, '*', [port2])
  }, { once: true })
  frame.src = 'studio/frame.html'
  container.style.aspectRatio = frame.width + ' / ' + frame.height
  container.replaceChildren(frame)
  observer.observe(container)
  size()
  const ready = handshake.then(async () => {
    const { paths } = await send({ inspect: true, html: version.html })
    version.assets ??= await resources(version, paths, AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]))
    return send({ init: true, assets: version.assets, fixtures: flow.fixtures, settle: flow.settleMs })
  })
  return {
    ready, close,
    record: (record, pick = false) => send({ record, pick }),
    act: (step, visual = true, settle = flow.settleMs) => send({ step, visual, settle, mask: flow.mask })
  }
}

function render(pixels, width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
  return canvas.toDataURL('image/png')
}

export function compare(left, right, { width, height }) {
  const { pixels: a, ...baseline } = left
  const { pixels: b, ...candidate } = right
  const size = width * height * 4
  const frame = { baseline, candidate }
  if (a?.length === size && b?.length === size) {
    const diff = new Uint8ClampedArray(size)
    const changed = pixelmatch(a, b, diff, width, height, { threshold: 0.1, alpha: 0.2, diffColor: [241,42,105] })
    frame.images = [render(a, width, height), render(b, width, height), render(diff, width, height)]
    frame.percent = changed * 100 / (width * height)
  }
  if ([left.status, right.status].some(s => ['blocked','error'].includes(s))) frame.status = 'Error'
  else if (left.status === 'failed') frame.status = 'Baseline failed'
  else if (right.status === 'failed') frame.status = 'Regression'
  else if (left.errors || right.errors) frame.status = 'Page error'
  else if (frame.percent > 0 || JSON.stringify(left.calls) !== JSON.stringify(right.calls)) frame.status = 'Changed'
  else frame.status = frame.images ? 'Match' : 'Actions passed'
  return frame
}

// Two fresh loads per revision. Do not attribute a regression to a skipped,
// unstable or later reverting revision, or to a broken baseline.
export function boundary(rows) {
  if (rows.some(row => !['passed','failed'].includes(row.status))) return -1
  const first = rows.findIndex(row => row.status === 'failed')
  if (first < 1 || rows.slice(first).some(row => row.status !== 'failed' || row.actual !== rows[first].actual)) return -1
  return first
}
