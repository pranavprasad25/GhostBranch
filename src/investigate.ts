import { setTimeout as delay } from 'node:timers/promises'
import type { Browser } from 'playwright'
import type { Flow } from './flow.js'
import { withCheckout } from './git.js'
import { buildSite, type Source } from './environments.js'
import { gitPivot, history, search, type Probe } from './search.js'
import { act, newPage, withBrowser, type Engine } from './playback.js'
import { serve, webRoot } from './server.js'
import { observe } from './evidence.js'
import { fingerprint } from './inspect.js'

export type GitSource = Extract<Source, { refs: unknown }>

export function criterion(flow: Flow, index: number) {
  if (!Number.isInteger(index) || flow.steps[index - 1]?.action !== 'expectText') {
    throw Error('Select an expectText checkpoint with --step <one-based number>')
  }
  return { ...flow, steps: flow.steps.slice(0, index) }
}

async function probeOnce(browser: Browser, flow: Flow, origin: string, signal: AbortSignal): Promise<Probe> {
  const page = await newPage(browser, flow)
  try {
    const drain = await observe(page, origin, flow.fixtures, flow.inspect?.jsonFields)
    const events: string[] = []
    for (const [i, step] of flow.steps.entries()) {
      signal.throwIfAborted()
      const outcome = await act(page, origin, step, flow.timeoutMs)
      if (outcome.status === 'error') return { verdict: 'skip', detail: 'Cannot execute step ' + (i + 1), attempts: 1 }
      await delay(flow.settleMs, undefined, { signal })
      const { batch, body } = drain()
      events.push(...batch.errors, ...batch.requests, ...body.split('\n').filter(Boolean))
      if (i === flow.steps.length - 1) {
        const pass = outcome.status === 'passed'
        return { verdict: pass ? 'pass' : 'fail', attempts: 1, actual: outcome.actual?.slice(0, 500),
          detail: pass ? 'Expected text matched' : 'Expected text differed',
          signature: fingerprint(JSON.stringify([outcome.actual, ...events.sort()])) }
      }
    }
    throw Error('Missing check')
  } finally {
    await page.context().close()
  }
}

// A build belongs to a single pinned SHA. Repeat attempts share only the build
// and local server. Independent boundary rechecks always rebuild from scratch.
export async function investigate(source: GitSource, flow: Flow, signal: AbortSignal, engine: Engine, limit: number) {
  const chain = await history(source.repo, source.refs, limit)
  return withBrowser(signal, false, async browser => {
    async function probe(commit: string, rebuild: boolean): Promise<Probe> {
      signal.throwIfAborted()
      console.log(rebuild ? 'Recheck' : 'Probe', commit.slice(0, 10))
      return withCheckout(source.repo, commit, async directory => {
        let root
        try {
          if (source.build) await buildSite(directory, signal)
          root = await webRoot(directory, source.root)
        } catch {
          signal.throwIfAborted()
          return { verdict: 'skip', attempts: 0, detail: 'Build or static root unavailable' }
        }
        const app = await serve(root, source.spa)
        try {
          const a = await probeOnce(browser, flow, app.origin, signal)
          const b = await probeOnce(browser, flow, app.origin, signal)
          if (a.verdict !== b.verdict || a.signature !== b.signature || a.detail !== b.detail) {
            return { verdict: 'unstable', attempts: 2, detail: 'Repeated checks or request traces disagreed' }
          }
          return { ...a, attempts: 2 }
        } finally {
          await app.close()
        }
      })
    }
    return search(chain, probe, (lo, hi) => gitPivot(source.repo, chain, lo, hi))
  }, engine)
}
