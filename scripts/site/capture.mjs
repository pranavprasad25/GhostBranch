// Regenerate the public, synthetic walkthrough using the same replay and hunt
// engines as the CLI. Never copy files from a user's .ghostbranch directory.
import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { git, temporary } from '../../dist/git.js'
import { readFlow } from '../../dist/flow.js'
import { replay } from '../../dist/runner.js'
import { hunt } from '../../dist/hunt.js'
import { landscape } from './landscape.mjs'
import { checkoutPages } from './checkout.mjs'

const target = 'web/sample'
const signal = AbortSignal.timeout(100000)
const flow = await readFlow('examples/checkout.flow.json')
flow.viewport = { width: 600, height: 332 }
const page = await readFile('examples/checkout/index.html', 'utf8')

const titles = ['Working checkout', 'Refresh coupon button color', 'Read a different discount field']
await temporary(async repo => {
  await git(repo, 'init', '--quiet', '--initial-branch=main')
  await writeFile(join(repo, 'sky.png'), landscape())
  const revisions = checkoutPages(page)
  for (const [i, html] of revisions.entries()) {
    await writeFile(join(repo, 'index.html'), html)
    await git(repo, 'add', 'index.html', 'sky.png')
    await git(repo, '-c', 'user.name=GhostBranch', '-c', 'user.email=demo@example.invalid',
      '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=' + join(repo, 'no-hooks'), 'commit', '-qm', titles[i])
  }
  const source = { repo, refs: ['HEAD~2', 'HEAD'], root: '.', build: false, spa: false }
  await temporary(async dir => {
    const result = await replay({ source, flow, dir, signal, tolerance: 0 })
    assert.equal(result.summary.firstDifference, 2)
    assert.equal(result.summary.firstRegression, 5)
    const search = await hunt(source, flow, signal, 'chromium', { step: 5, limit: 3, dir, redacted: false })
    assert.equal(search.status, 'verified')
    assert.equal(search.culprit, result.sites[1].commit)
    const frames = result.frames.map(({ title, visual, sides, diff }) => ({
      title, ...visual, images: [sides[0].image, sides[1].image, diff],
      requests: sides[0].requests, outcomes: sides.map(s => s.status), actual: sides.map(s => s.actual)
    }))
    const commits = search.timeline.map(({ commit, actual, verdict, attempts }, i) =>
      ({ sha: commit.slice(0, 7), title: titles[i], actual, verdict, attempts }))
    await mkdir(target + '/frames', { recursive: true })
    for (const frame of frames) for (const image of frame.images) {
      await copyFile(join(dir, image), join(target, image))
    }
    await writeFile(target + '/replay.json', JSON.stringify({ frames, commits, patch: search.patch }, null, 2) + '\n')
    await copyFile(join(dir, 'regression.mjs'), target + '/regression.txt')
    await writeFile(target + '/checkout.flow.json', JSON.stringify(flow, null, 2) + '\n')
  })
})
