import type { Browser, Page } from 'playwright'
import { installRecorder } from './recorder.js'
import { act, newPage, withBrowser } from './playback.js'
import { observe } from './evidence.js'
import { localOrigin } from './server.js'
import type { Step } from './flow.js'

const config = { viewport: { width: 760, height: 720 }, timeoutMs: 5000 }

export async function mirrorPages(source: Page, browser: Browser, from: string, to: string, finish: () => void) {
  let follower: Page
  let paused = false
  let epoch = 0
  let queue = Promise.resolve()
  function pause() {
    paused = true
    epoch++
    console.log('Paused · F7 replays the journey in a fresh candidate context')
  }
  async function fresh() {
    const previous = follower
    follower = await newPage(browser, config)
    await observe(follower, to)
    // Open the replacement before closing the old window in headed mode.
    if (previous) await previous.context().close()
  }
  function enqueue(steps: Step[], reset: boolean) {
    const current = epoch
    queue = queue.then(async () => {
      if (paused || current !== epoch) return
      if (reset) await fresh()
      for (const step of steps) {
        if (paused || current !== epoch) return
        const result = await act(follower, to, step, config.timeoutMs)
        if (result.status !== 'passed') {
          console.log('Candidate failed at', step.action)
          pause()
          return
        }
      }
      if (reset) {
        await source.bringToFront()
        console.log('Live · F6 pauses, F7 resynchronizes, F8 ends')
      }
    }).catch(() => pause())
    return queue
  }
  const recording = await installRecorder(source, new URL(from), finish, event => {
    if (event === 'pause') return pause()
    if (event === 'sync') {
      epoch++
      paused = false
      void enqueue([...recording.steps], true)
    } else if (!paused) void enqueue([event], false)
  })
  await source.goto(from, { waitUntil: 'domcontentloaded' })
  await enqueue([recording.steps[0]!], true)
  return { follower: () => follower, ready: () => queue, paused: () => paused, validate: recording.validate }
}

export async function mirror(a: string, b: string, signal: AbortSignal) {
  const from = localOrigin(a)
  const to = localOrigin(b)
  console.log('Use disposable test data. F7 repeats all recorded actions, including writes.')
  await withBrowser(signal, true, async browser => {
    const source = await newPage(browser, config)
    let finish!: () => void
    const stopped = new Promise<void>(resolve => { finish = resolve })
    source.on('close', finish)
    const session = await mirrorPages(source, browser, from, to, finish)
    await stopped
    session.validate()
  })
}
