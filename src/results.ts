import type { Flow, Step } from './flow.js'
import type { Site } from './environments.js'
import type { Pair } from './git.js'
import type { Visual } from './diff.js'
import type { Outcome } from './playback.js'
import type { Evidence } from './evidence.js'

export type Snapshot = Outcome & Evidence & { path?: string, image?: string }
export type Difference = 'response' | 'dom' | 'accessibility' | 'visual' | 'outcome' | 'navigation' | 'requests' | 'errors'
export type Frame = {
  index: number
  title: string
  action: Step['action']
  sides: Pair<Snapshot>
  visual?: Visual
  diff?: string
  responseChanged?: boolean
  domLine?: number
  ariaLine?: number
  differences: Difference[]
  failed: boolean
}
export type Result = {
  engine: import('./playback.js').Engine
  demo?: boolean
  version: 1
  created: string
  name: string
  sites: Pair<Omit<Site, 'origin'>>
  viewport: Flow['viewport']
  tolerance: number
  frames: Frame[]
  summary: ReturnType<typeof summarize>
}
export type Policy = 'checks' | 'any' | 'none'

function equivalent(a: string[], b: string[]) {
  // Independent requests may finish in different orders. Keep duplicate counts.
  return JSON.stringify(a.toSorted()) === JSON.stringify(b.toSorted())
}

export function classify(frame: Omit<Frame, 'differences' | 'failed'>): Frame {
  const [a, b] = frame.sides
  const differences: Difference[] = []
  if (frame.responseChanged) differences.push('response')
  if (frame.domLine) differences.push('dom')
  if (frame.ariaLine) differences.push('accessibility')
  if (frame.visual?.changed) differences.push('visual')
  if (a.status !== b.status || a.actual !== b.actual || a.message !== b.message) differences.push('outcome')
  if (a.path !== b.path) differences.push('navigation')
  if (!equivalent(a.requests, b.requests)) differences.push('requests')
  if (!equivalent(a.errors, b.errors)) differences.push('errors')
  return { ...frame, differences, failed: frame.sides.some(s => s.status === 'failed' || s.status === 'error') }
}

export function summarize(frames: Frame[]) {
  const changes = frames.filter(f => f.differences.length)
  const failures = frames.filter(f => f.failed)
  return {
    changed: changes.length,
    failed: failures.length,
    firstDifference: changes[0]?.index ?? null,
    firstFailure: failures[0]?.index ?? null,
    firstRegression: failures.find(f => f.sides[0].status === 'passed')?.index ?? null
  }
}

export function exitCode(summary: Result['summary'], policy: Policy) {
  if (policy === 'none') return 0
  return summary.failed || (policy === 'any' && summary.changed) ? 1 : 0
}
