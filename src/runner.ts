import { redact, redactFrame } from './privacy.js'
import { mkdir } from 'node:fs/promises'
import { writePrivate } from './files.js'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { firstDelta, inspect } from './inspect.js'
import { compareImages } from './diff.js'
import { environments, type Source } from './environments.js'
import { emptyEvidence, observe } from './evidence.js'
import type { Flow } from './flow.js'
import type { Pair } from './git.js'
import { act, newPage, screenshot, title, withBrowser, type Engine, type Outcome } from './playback.js'
import { classify, summarize, type Frame, type Result, type Snapshot } from './results.js'

type Options = {
  redacted?: boolean
  engine?: Engine
  source: Source
  flow: Flow
  dir: string
  signal: AbortSignal
  tolerance: number
  progress?: (frame: Frame) => void
}

export async function replay(options: Options): Promise<Result> {
  const { source, flow, dir, signal, tolerance } = options
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100) throw Error('Invalid visual tolerance')
  await mkdir(join(dir, 'frames'), { recursive: true, mode: 0o700 })
  const created = new Date().toISOString()
  const frames: Frame[] = []
  const sites = await environments(source, signal, async sites => {
    await withBrowser(signal, false, async browser => {
      const open = async (i: 0 | 1) => {
        const page = await newPage(browser, flow)
        const origin = sites[i].origin
        return { page, origin, drain: await observe(page, origin, flow.fixtures, flow.inspect?.jsonFields), blocked: false }
      }
      const pair = await Promise.all([open(0), open(1)])
      for (const step of flow.steps) {
        signal.throwIfAborted()
        const index = frames.length + 1
        const prefix = 'frames/' + String(index).padStart(3, '0')
        const save = async (tag: string, image: Buffer) => {
          if (options.redacted) return undefined
          const file = prefix + '-' + tag + '.png'
          await writePrivate(join(dir, file), image)
          return file
        }

        const perform = async (i: 0 | 1): Promise<Outcome> => {
          const side = pair[i]
          if (side.blocked) return { status: 'blocked' }
          const result = await act(side.page, side.origin, step, flow.timeoutMs)
          // A text mismatch does not prevent subsequent actions. A missing target does.
          side.blocked = result.status === 'error'
          return result
        }
        const actions = await Promise.all([perform(0), perform(1)])
        await delay(flow.settleMs, undefined, { signal })
        const capture = async (i: 0 | 1): Promise<{ snapshot: Snapshot, body?: string, png?: Buffer, tree?: Awaited<ReturnType<typeof inspect>> }> => {
          const { page, drain } = pair[i]
          const outcome = actions[i]
          if (outcome.status === 'blocked') return { snapshot: { ...outcome, ...emptyEvidence() } }
          const png = page.isClosed() ? undefined : await screenshot(page, flow)
          const { batch, body } = drain()
          const snapshot: Snapshot = {
            ...outcome, ...batch, path: new URL(page.url()).pathname,
            image: png && await save(i ? 'candidate' : 'baseline', png)
          }
          if (page.isClosed()) {
            snapshot.status = 'error'
            snapshot.message = 'Page closed'
            pair[i].blocked = true
          }
          return { snapshot, body, png, tree: png && await inspect(page, flow.inspect) }
        }
        const [left, right] = await Promise.all([capture(0), capture(1)])
        const compared = left.png && right.png ? compareImages(left.png, right.png, tolerance) : undefined
        const frame = classify({
          index, title: title(step), action: step.action, sides: [left.snapshot, right.snapshot],
          responseChanged: !!flow.inspect?.jsonFields && (left.body ?? '') !== (right.body ?? ''),
          domLine: firstDelta(left.tree?.dom, right.tree?.dom),
          ariaLine: firstDelta(left.tree?.accessibility, right.tree?.accessibility),
          visual: compared?.visual, diff: compared && await save('diff', compared.image)
        })
        frames.push(frame)
        options.progress?.(options.redacted ? redactFrame(frame) : frame)
      }
    }, options.engine)
    return sites.map(({ ref, commit }) => ({ ref, commit })) as Pair<Result['sites'][0]>
  })
  signal.throwIfAborted()
  const result: Result = {
    version: 1, engine: options.engine ?? 'chromium', created, name: flow.name, viewport: flow.viewport,
    sites, tolerance, frames, summary: summarize(frames)
  }
  const output = options.redacted ? redact(result) : result
  await writePrivate(join(dir, 'result.json'), JSON.stringify(output, null, 2) + '\n')
  return output
}
