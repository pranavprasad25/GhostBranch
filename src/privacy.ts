import { summarize, type Frame, type Result, type Snapshot } from './results.js'
import { fingerprint } from './inspect.js'

// HTML autocomplete can contain section and address tokens before the field type.
export const privateFields = [
  'input[type="password" i]', 'input[type="file" i]', '[autocomplete*="password" i]',
  '[autocomplete~="one-time-code" i]', '[autocomplete*="cc-" i]', '[data-ghostbranch-private]'
].join(',')

// Compare a projection in memory only. Discard every unlisted field and never
// serialize the selected values or their hashes to a report.
export function project(body: unknown, fields: string[]) {
  const values = fields.map(path => {
    let item = body
    for (const key of path.split('.')) {
      if (!item || typeof item !== 'object' || !Object.hasOwn(item, key)) return ['absent']
      item = (item as Record<string, unknown>)[key]
    }
    return typeof item === 'object' && item !== null ? ['container'] : ['value', item]
  })
  return fingerprint(JSON.stringify(values))
}

function scrub(s: Snapshot): Snapshot {
  return { status: s.status, errors: s.errors.map(() => 'Redacted error'),
    requests: s.requests.map(() => 'Redacted request') }
}

export function redactFrame(frame: Frame): Frame {
  const { index, action, visual, responseChanged, domLine, ariaLine, differences, failed, sides } = frame
  return {
    index, action, title: 'Step ' + index + ' · ' + action,
    visual: visual && { pixels: visual.pixels, percent: visual.percent, changed: visual.changed },
    responseChanged, domLine, ariaLine, differences, failed,
    sides: [scrub(sides[0]), scrub(sides[1])]
  }
}

export function redact(result: Result): Result {
  const { engine, version, created, tolerance, viewport: { width, height } } = result
  const frames = result.frames.map(redactFrame)
  return {
    engine, version, created, tolerance, viewport: { width, height }, name: 'Redacted journey',
    sites: [{ ref: 'baseline' }, { ref: 'candidate' }],
    frames, summary: summarize(frames)
  }
}
