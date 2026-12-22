import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { git, temporary } from './git.js'
import { readFlow, type Flow } from './flow.js'
import type { Source } from './environments.js'

export async function demo<T>(compare: (source: Source, flow: Flow) => Promise<T>) {
  const sample = new URL('../examples/checkout/index.html', import.meta.url)
  const original = await readFile(sample, 'utf8')
  const flow = await readFlow(fileURLToPath(new URL('../examples/checkout.flow.json', import.meta.url)))
  return temporary(async repo => {
    await git(repo, 'init', '--quiet', '--initial-branch=main')
    async function commit(page: string, title: string) {
      await writeFile(join(repo, 'index.html'), page)
      await git(repo, 'add', 'index.html')
      await git(repo, '-c', 'user.name=GhostBranch', '-c', 'user.email=demo@example.invalid',
        '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=' + join(repo, 'no-hooks'), 'commit', '-qm', title)
    }
    await commit(original, 'Working checkout')
    const styled = original.replace('#08775e', '#5f49d0')
    await commit(styled, 'Refresh coupon button color')
    await commit(styled.replace('data.percent', 'data.discount'), 'Read a different discount field')
    return compare({ repo, refs: ['HEAD~2', 'HEAD'], root: '.', build: false, spa: false }, flow)
  })
}
