import { WebContainer } from './runtime/index.js'
import { createDriver } from '../studio/driver.js'
import { instrument } from './instrument.js'
import { commands } from './github.js'

function until(signal, promise) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

function checked(data, viewport) {
  const small = (s, length) => typeof s === 'string' && s.length <= length
  const status = n => Number.isInteger(n) && n >= 0 && n <= 599
  if (!data || data.failure || !['passed','failed','error','blocked'].includes(data.status) ||
      !small(data.text, 32000) || (data.actual !== undefined && !small(data.actual, 500)) ||
      !Number.isSafeInteger(data.errors) || data.errors < 0 || !Array.isArray(data.calls) ||
      data.calls.length > 30 || data.calls.some(s => !small(s, 220)) ||
      (data.pageStatus !== undefined && !status(data.pageStatus)) ||
      (data.response && (!status(data.response.status) || !small(data.response.body, 64000)))) {
    throw Error('Could not inspect the page or API. Check the route, masks and 32,000 character limit.')
  }
  const { pixels, text, response, calls, errors, actual, pageStatus } = data
  if (pixels && (!(pixels instanceof Uint8ClampedArray) || pixels.length !== viewport.width * viewport.height * 4)) {
    throw Error('Unexpected image dimensions from preview.')
  }
  return { pixels, text, calls, errors, actual, pageStatus, status: data.status,
    response: response ? { status: response.status, body: response.body } : undefined }
}

async function inspect(url, options, signal, stage) {
  const origin = new URL(url).origin
  if (!/^https:\/\/[a-z0-9-]+\.local-credentialless\.webcontainer-api\.io$/.test(origin)) throw Error('Unexpected preview origin.')
  const { flow, path, api } = options
  const frame = document.createElement('iframe')
  frame.title = 'Live app during comparison'
  frame.width = flow.viewport.width
  frame.height = flow.viewport.height
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms')
  frame.referrerPolicy = 'no-referrer'
  const ready = new Promise(resolve => {
    function receive(event) {
      if (event.origin !== origin || event.source !== frame.contentWindow ||
          event.data !== 'ghostbranch-preview' || !event.ports[0]) return
      window.removeEventListener('message', receive)
      resolve(event.ports[0])
    }
    window.addEventListener('message', receive, { signal })
  })
  const target = new URL(path, origin)
  if (target.origin !== origin) throw Error('Only app-local routes are allowed.')
  frame.src = target.href
  const container = document.getElementById('live')
  container.style.aspectRatio = frame.width + ' / ' + frame.height
  const resize = new ResizeObserver(() => { frame.style.transform = 'scale(' + container.clientWidth / frame.width + ')' })
  resize.observe(container)
  container.replaceChildren(frame)
  let port
  try {
    const connection = AbortSignal.any([signal, AbortSignal.timeout(80000)])
    port = await until(connection, ready)
    const results = []
    for (const [i, step] of flow.steps.entries()) {
      stage('Replay step ' + (i + 1) + ' / ' + flow.steps.length)
      const message = new Promise(resolve => { port.onmessage = e => resolve(e.data) })
      port.postMessage({ step, mask: flow.mask, settleMs: flow.settleMs, api: i === flow.steps.length - 1 ? api : '' })
      const answer = await until(AbortSignal.any([signal, AbortSignal.timeout(25000)]), message)
      const result = checked(answer, flow.viewport)
      if (api && i === flow.steps.length - 1 && !result.response) throw Error('No API result returned.')
      results.push(result)
    }
    return results
  } finally {
    port?.close()
    resize.disconnect()
    frame.remove()
    container.style.removeProperty('aspect-ratio')
  }
}

// Run one pinned revision per disposable filesystem. Never share a running
// server, build output or installed dependencies between the two revisions.
export async function execute(project, options, parent, stage, log) {
  const plan = commands(project, options.mode)
  const lifecycle = new AbortController()
  const signal = AbortSignal.any([parent, lifecycle.signal, AbortSignal.timeout(360000)])
  let wc
  try {
    stage('Starting browser runtime')
    const boot = WebContainer.boot({ coep: 'credentialless' })
    boot.then(instance => { if (signal.aborted) instance.teardown() }, () => {})
    wc = await until(signal, boot)
    await until(signal, wc.mount(project.tree))
    const script = '(' + instrument.toString() + ')(' + JSON.stringify(location.origin) + ', ' + createDriver.toString() + ');'
    await until(signal, wc.setPreviewScript(script))
    async function start(args) {
      signal.throwIfAborted()
      stage('npm ' + args.slice(0, args[0] === 'run' ? 2 : 1).join(' '))
      const proc = await wc.spawn('npm', args, {
        env: { PORT: String(options.port || 3000), CI: 'true', NEXT_TELEMETRY_DISABLED: '1', BROWSER: 'none' }
      })
      proc.output.pipeTo(new WritableStream({ write(data) { if (!signal.aborted) log(data) } })).catch(() => {})
      return proc
    }
    for (const args of plan.steps) {
      const proc = await until(signal, start(args))
      if (await until(signal, proc.exit) !== 0) throw Error('npm ' + args[0] + ' failed. Check the build log.')
    }
    const ready = new Promise(resolve => {
      wc.on('server-ready', (port, url) => {
        if (!options.port || options.port === port) resolve(url)
      })
    })
    const server = await until(signal, start(plan.launch))
    stage('Waiting for an HTTP server')
    const exited = server.exit.then(() => { throw Error('The server exited early. Check the npm script and build log.') })
    const url = await until(signal, Promise.race([exited, ready]))
    stage('Waiting for the app page')
    return await until(signal, Promise.race([exited, inspect(url, options, signal, stage)]))
  } finally {
    lifecycle.abort()
    wc?.teardown()
  }
}
