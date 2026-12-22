import { setTimeout as delay } from 'node:timers/promises'
import type { Page } from 'playwright'
import type { Flow } from './flow.js'
import type { Pair } from './git.js'
import type { Site } from './environments.js'
import { observe } from './evidence.js'
import { act, newPage, withBrowser, type Engine } from './playback.js'

async function heap(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  await cdp.detach()
  return usedSize
}

export function stats(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return {
    samples: values,
    median: Number(((sorted[mid]! + sorted[Math.floor((values.length - 1) / 2)]!) / 2).toFixed(3)),
    p95: sorted[Math.ceil(sorted.length * .95) - 1]!
  }
}

export function benchmark(sites: Pair<Site>, flow: Flow, signal: AbortSignal, engine: Engine, count: number) {
  if (!Number.isInteger(count) || count < 2 || count > 30) throw Error('Use 2–30 measured runs')
  return withBrowser(signal, false, async browser => {
    const results = sites.map(() => ({ times: [] as number[], bytes: [] as number[] }))
    // Alternate ordering, warm the shared browser, always start with empty storage.
    for (let trial = 0; trial <= count; trial++) {
      for (const index of trial % 2 ? [1, 0] : [0, 1]) {
        signal.throwIfAborted()
        const page = await newPage(browser, flow)
        const { origin } = sites[index]!
        try {
          await observe(page, origin, flow.fixtures)
          let total = 0
          for (const step of flow.steps) {
            const start = performance.now()
            const outcome = await act(page, origin, step, flow.timeoutMs)
            if (outcome.status !== 'passed') throw Error('Benchmark requires passing steps on both versions')
            if (step.action !== 'wait') total += performance.now() - start
            await delay(flow.settleMs, undefined, { signal })
          }
          if (trial) {
            results[index]!.times.push(Math.round(total * 100) / 100)
            if (engine === 'chromium') results[index]!.bytes.push(await heap(page))
          }
        } finally {
          await page.context().close()
        }
      }
    }
    return results.map(({ times, bytes }) => ({ latencyMs: stats(times), jsHeapBytes: bytes.length ? stats(bytes) : null }))
  }, engine)
}
