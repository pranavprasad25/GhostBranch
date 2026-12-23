import { open } from 'node:fs/promises'
import type { Page } from 'playwright'
import { parseFlow, type Step, type Target } from './flow.js'
import { newPage, withBrowser } from './playback.js'
import { localOrigin } from './server.js'
import { observe } from './evidence.js'
import { privateFields } from './privacy.js'

// Runs inside the recording page. Keep this function independent of Node modules.
function listen(sensitive: string) {
  if (window !== window.top) return
  const send = (window as unknown as { ghostbranchRecord: (step: unknown) => Promise<void> }).ghostbranchRecord
  const excluded = (el: Element) => el.closest(sensitive) || el.closest('label')?.control?.matches(sensitive)
  // Label clicks on checkboxes also produce a second click on the control.
  // Preserve just the control click so replay toggles exactly once.

  function target(el: Element): Target {
    const id = el.getAttribute('data-testid')
    if (id) return { testId: id }
    if (el.id) return '#' + CSS.escape(el.id)
    const label = el.getAttribute('aria-label')
    if (label && el.matches('textarea,input,select')) return { label }
    const path = []
    for (let item: Element | null = el; item; item = item.parentElement) {
      const name = item.localName
      const parent: Element | null = item.parentElement
      if (!parent) { path.unshift(name); break }
      const peers = [...parent.children].filter(c => c.localName === name)
      path.unshift(name + (peers.length > 1 ? ':nth-of-type(' + (peers.indexOf(item) + 1) + ')' : ''))
    }
    return path.join(' > ')
  }
  document.addEventListener('click', e => {
    if (!e.isTrusted || !(e.target instanceof Element) || excluded(e.target)) return
    if (e.altKey && e.target instanceof HTMLElement) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.target.querySelector(sensitive) || e.target.matches('textarea,input,select')) return
      void send({ action: 'expectText', target: target(e.target), value: e.target.innerText.trim() })
      return
    }
    const el = e.target.closest('button,a,input,[role="button"],label') ?? e.target
    if (el.matches('select,option,textarea,label') || (el.matches('input') &&
      !el.matches('[type=button],[type=submit],[type=checkbox],[type=radio]'))) return
    void send({ action: 'click', target: target(el) })
  }, true)
  document.addEventListener('input', e => {
    const el = e.target
    if (!e.isTrusted || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) ||
      excluded(el) || el.matches('[type=checkbox],[type=radio],[type=submit],[type=button]')) return
    void send({ action: 'fill', target: target(el), value: el.value })
  }, true)
  document.addEventListener('change', e => {
    const el = e.target
    if (e.isTrusted && el instanceof HTMLSelectElement && !excluded(el)) {
      void send({ action: 'select', target: target(el), value: el.value })
    }
  }, true)
  document.addEventListener('keydown', e => {
    if (!e.isTrusted) return
    if (e.key === 'F6' || e.key === 'F7') {
      e.preventDefault()
      void send(e.key === 'F6' ? 'pause' : 'sync')
      return
    }
    if (e.key === 'F8') { e.preventDefault(); void send('finish'); return }
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !excluded(e.target)) {
      void send({ action: 'press', target: target(e.target), key: 'Enter' })
    }
  }, true)
  let manualScroll = false
  window.addEventListener('wheel', () => { manualScroll = true }, { passive: true })
  window.addEventListener('scrollend', () => {
    if (manualScroll) void send({ action: 'scroll', y: Math.max(0, Math.round(scrollY)), x: Math.max(0, Math.round(scrollX)) })
    manualScroll = false
  })
}

export async function installRecorder(page: Page, start: URL, finish: () => void,
  notify?: (event: Step | 'pause' | 'sync') => void) {
  const steps: Step[] = [{ action: 'goto', path: start.pathname + start.hash }]
  let invalid: Error | undefined
  await observe(page, start.origin)
  await page.exposeBinding('ghostbranchRecord', ({ frame }, input: unknown) => {
    if (frame !== page.mainFrame() || new URL(frame.url()).origin !== start.origin) return
    if (input === 'finish') return finish()
    if (input === 'pause' || input === 'sync') return notify?.(input)
    let step: Step
    try {
      step = parseFlow({ name: 'Record', steps: [steps[0], input] }).steps[1]!
    } catch {
      invalid = Error('An action exceeded the flow limits or had an unsupported target. Shorten the selection and retry.')
      return finish()
    }
    const previous = steps.at(-1)
    if (step.action === 'fill' && previous?.action === 'fill' &&
      JSON.stringify(step.target) === JSON.stringify(previous.target)) {
      steps[steps.length - 1] = step
    } else if (steps.length < 100) {
      steps.push(step)
      console.log(steps.length + '. ' + step.action)
    }
    notify?.(step)
    if (steps.length >= 100) finish()
  })
  await page.addInitScript(listen, privateFields)
  return { steps, validate() { if (invalid) throw invalid } }
}

export async function record(url: string, file: string, signal: AbortSignal) {
  const start = new URL(url)
  localOrigin(start.origin)
  parseFlow({ name: 'Start', steps: [{ action: 'goto', path: start.pathname + start.hash }] })
  if (start.username || start.password || start.search || /[?&=]/.test(decodeURIComponent(start.hash)) || !url.startsWith('http')) {
    throw Error('Use a local HTTP(S) recording URL without credentials, query or fragment parameters')
  }
  // Reserve the destination atomically. Keep the handle across the interactive
  // session so replacing the pathname cannot redirect the final write.
  const output = await open(file, 'wx', 0o600)
  try {
    const flow = await captureFlow(start, signal)
    await output.writeFile(JSON.stringify(flow, null, 2) + '\n')
    console.log('Saved ' + flow.steps.length + ' steps in ' + file + '. Review before sharing.')
  } finally {
    await output.close()
  }
}

async function captureFlow(start: URL, signal: AbortSignal) {
  console.log('Use test data only. Regular input values will be saved to the flow.')
  console.log('Alt+click visible text to check it. Press F8 or close the tab to finish.')
  const viewport = { width: 1200, height: 760 }
  const steps = await withBrowser(signal, true, async browser => {
    const page = await newPage(browser, { viewport, timeoutMs: 15000 })
    let finish!: () => void
    const stopped = new Promise<void>(resolve => { finish = resolve })
    const recording = await installRecorder(page, start, finish)
    page.on('close', finish)
    const response = await page.goto(start.href, { waitUntil: 'domcontentloaded' })
    if (!response?.ok()) throw Error('Recording page could not load')
    await stopped
    signal.throwIfAborted()
    recording.validate()
    return recording.steps
  })
  const flow = { name: 'Recorded journey', viewport, steps }
  parseFlow(flow)
  return flow
}
