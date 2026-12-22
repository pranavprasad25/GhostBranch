import type { Result, Snapshot } from './results.js'
import { fingerprint } from './inspect.js'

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

export function redact(result: Result): Result {
  return {
    ...result, name: 'Redacted journey',
    sites: [{ ref: 'baseline' }, { ref: 'candidate' }],
    frames: result.frames.map(f => ({
      ...f, title: 'Step ' + f.index + ' · ' + f.action, diff: undefined,
      sides: [scrub(f.sides[0]), scrub(f.sides[1])]
    }))
  }
}
