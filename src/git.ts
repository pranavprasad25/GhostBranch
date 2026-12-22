import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export async function git(repo: string, ...args: string[]) {
  const { stdout } = await exec('git', ['-C', repo, ...args], {
    windowsHide: true, maxBuffer: 4_000_000, timeout: 120_000
  })
  return stdout.trim()
}

export type Revision = { ref: string, commit: string, directory: string }
export type Pair<T> = [T, T]

export async function resolveCommit(repo: string, ref: string) {
  try {
    return await git(repo, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}')
  } catch (cause) {
    throw new Error('Cannot resolve Git revision ' + JSON.stringify(ref) + ' in ' + repo, { cause })
  }
}

export async function temporary<T>(use: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'ghostbranch-'))
  try {
    return await use(dir)
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
  }
}

export function withCheckout<T>(repo: string, commit: string, use: (dir: string) => Promise<T>) {
  return temporary(async root => {
    const dir = join(root, 'site')
    await git(repo, '-c', 'core.hooksPath=' + join(root, 'no-hooks'),
      'worktree', 'add', '--quiet', '--detach', dir, commit)
    try {
      return await use(dir)
    } finally {
      await git(repo, 'worktree', 'remove', '--force', dir)
    }
  })
}

// Resolve both names up front so a branch moving during setup cannot change the comparison.
export async function withRevisions<T>(
  repo: string, refs: Pair<string>, use: (pair: Pair<Revision>) => Promise<T>
): Promise<T> {
  const commits = await Promise.all(refs.map(ref => resolveCommit(repo, ref)))
  return temporary(async root => {
    async function checkout(i: 0 | 1) {
      const directory = join(root, i === 0 ? 'baseline' : 'candidate')
      const commit = commits[i]!
      await git(repo, '-c', 'core.hooksPath=' + join(root, 'no-hooks'),
        'worktree', 'add', '--quiet', '--detach', directory, commit)
      return { directory, ref: refs[i], commit }
    }
    const remove = (entry: Revision) => git(repo, 'worktree', 'remove', '--force', entry.directory)
    const left = await checkout(0)
    try {
      const right = await checkout(1)
      try {
        return await use([left, right])
      } finally {
        await remove(right)
      }
    } finally {
      await remove(left)
    }
  })
}
