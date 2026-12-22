import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { git, temporary } from '../dist/git.js'
import { hunt } from '../dist/hunt.js'
import { serve } from '../dist/server.js'
import { parseFlow } from '../dist/flow.js'

const exec = promisify(execFile)

test('real history identifies the planted regression and the portable test passes only on its parent', () =>
  temporary(async repo => {
    await git(repo, 'init', '-q')
    const commits = []
    const save = async (html) => {
      await writeFile(join(repo, 'index.html'), html)
      await git(repo, 'add', 'index.html')
      await git(repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgSign=false', 'commit', '-qm', 'change')
      commits.push(await git(repo, 'rev-parse', 'HEAD'))
    }
    await save('<h1>10</h1>')
    await save('<h1 class="old">10</h1>')
    await save('<h1 class="old">11</h1>')
    await save('<h1 class="new">11</h1>')
    const dir = join(repo, 'out')
    await mkdir(dir)
    const flow = parseFlow({ name: 'Number', timeoutMs: 700, settleMs: 20, steps: [
      { action: 'goto', path: '/' },
      { action: 'expectText', target: 'h1', value: '10' }
    ] })
    const result = await hunt({ repo, refs: [commits[0], 'HEAD'], root: '.', spa: false, build: false },
      flow, new AbortController().signal, 'chromium', { step: 2, limit: 8, dir, redacted: false })
    assert.equal(result.status, 'verified')
    assert.equal(result.culprit, commits[2])
    assert.equal(result.parent, commits[1])
    assert.equal(result.expected, '10')
    assert.equal(result.timeline[2].actual, '11')
    assert.match(result.patch, /11/)
    assert.ok((await readFile(join(dir, 'report.html'), 'utf8')).includes('Verified passing parent'))
    const app = await serve(repo)
    try {
      const testFile = join(dir, 'regression.mjs')
      for (const i of [1, 2]) {
        await writeFile(join(repo, 'index.html'), await git(repo, 'show', commits[i] + ':index.html'))
        const run = exec(process.execPath, [testFile, app.origin])
        if (i === 1) assert.match((await run).stdout, /PASS/)
        else await assert.rejects(run, e => e.code === 1 && e.stderr.includes('Selected text checkpoint'))
      }
    } finally {
      await app.close()
    }
  }))
