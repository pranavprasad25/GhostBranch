import { git, resolveCommit, type Pair } from './git.js'

export type Verdict = 'pass' | 'fail' | 'skip' | 'unstable'
export type Probe = { verdict: Verdict, detail: string, signature?: string, actual?: string, attempts: number }
export type Timeline = Probe & { commit: string, index: number, order: number }
export type Search = {
  status: 'verified' | 'inconclusive'
  reason: string
  timeline: Timeline[]
  candidates: string[]
  parent?: string
  culprit?: string
}

export async function history(repo: string, refs: Pair<string>, limit: number) {
  const [good, bad] = await Promise.all(refs.map(ref => resolveCommit(repo, ref)))
  if (good === bad) throw Error('Choose two different commits')
  const log = await git(repo, 'rev-list', '--first-parent', '--max-count=' + (limit + 1), good + '..' + bad)
  const chain = log ? log.split('\n').reverse() : []
  if (chain.length > limit) throw Error('History exceeds --limit. Narrow the range or raise the audit limit.')
  if (!chain.length || await resolveCommit(repo, chain[0] + '^1') !== good) {
    throw Error('The good commit must be on the first-parent history of the bad commit')
  }
  return [good!, ...chain]
}

type ProbeFn = (commit: string, rebuild: boolean) => Promise<Probe>

// A fast pivot finds a likely boundary. An audit is necessary because a pass
// after a failure can otherwise hide a second introduction of the same bug.
export async function search(
  chain: string[], probe: ProbeFn, pivot: (lo: number, hi: number) => Promise<number>
): Promise<Search> {
  const seen = new Map<number, Timeline>()
  async function check(i: number) {
    const cached = seen.get(i)
    if (cached) return cached
    const commit = chain[i]!
    const row = { ...await probe(commit, false), index: i, commit, order: seen.size + 1 }
    seen.set(i, row)
    return row
  }
  const stop = (reason: string, candidates: string[] = []): Search => ({
    status: 'inconclusive', reason, candidates, timeline: [...seen.values()].sort((a, b) => a.index - b.index)
  })
  let lo = 0
  let hi = chain.length - 1
  const start = await check(lo)
  const end = await check(hi)
  if (start.verdict !== 'pass' || end.verdict !== 'fail') {
    return stop('Expected a stable passing baseline and a stable failing endpoint.')
  }
  while (hi - lo > 1) {
    const i = await pivot(lo, hi)
    if (!Number.isInteger(i) || i <= lo || i >= hi) throw Error('Invalid bisection pivot')
    const row = await check(i)
    if (row.verdict === 'pass') lo = i
    else if (row.verdict === 'fail') hi = i
    else break // the audit fills in both sides of an untestable pivot
  }

  for (let i = 1; i < chain.length - 1; i++) await check(i)
  const ordered = chain.map((_, i) => seen.get(i)!)
  const first = ordered.findIndex(row => row.verdict === 'fail')
  if (ordered.some(row => row.verdict === 'unstable')) return stop('Unstable result or environmental drift.')
  if (ordered.slice(first).some(row => row.verdict === 'pass')) {
    return stop('A passing revision follows a failure. A single boundary would be misleading.')
  }
  const unknown = ordered.filter(row => row.verdict === 'skip')
  if (unknown.length) {
    return stop('Skipped revisions prevent a complete audit.', [...unknown.map(row => row.commit), chain[first]!])
  }
  if (ordered.slice(first).some(row => row.signature !== end.signature)) {
    return stop('The failing observation changed across revisions.')
  }
  for (const index of [first - 1, first]) {
    const row = ordered[index]!
    const fresh = await probe(row.commit, true)
    row.attempts += fresh.attempts
    if (row.verdict !== fresh.verdict || row.signature !== fresh.signature) {
      row.detail = 'Recheck disagreed. ' + fresh.detail
      row.verdict = 'unstable'
      return stop('Independent rebuild did not reproduce the boundary.')
    }
  }
  return { status: 'verified', reason: 'The parent passed and the next revision failed on independent runs.',
    parent: chain[first - 1], culprit: chain[first], candidates: [], timeline: ordered }
}

export async function gitPivot(repo: string, chain: string[], lo: number, hi: number) {
  const commit = await git(repo, 'rev-list', '--bisect', '--first-parent', chain[lo] + '..' + chain[hi])
  const i = chain.indexOf(commit)
  return i > lo && i < hi ? i : Math.floor((lo + hi) / 2)
}
