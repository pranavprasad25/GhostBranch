import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { git, temporary } from '../dist/git.js'
import { newPage, withBrowser } from '../dist/playback.js'
import { parseFlow } from '../dist/flow.js'
import { replay } from '../dist/runner.js'

const invoke = promisify(execFile)
const cli = (...args) => invoke(process.execPath, [resolve('dist/cli.js'), ...args], { timeout: 75000 })
const signal = new AbortController().signal

test('demo exits on the selected policy and produces a working standalone HTML file', () =>
  temporary(async dir => {
    const out = join(dir, 'checkout report')
    await assert.rejects(cli('demo', '--fail-on', 'checks', '--out', out), error =>
      error.code === 1 && error.stdout.includes('First difference: 2') && error.stdout.includes('First failure: 5'))
    const result = JSON.parse(await readFile(join(out, 'result.json'), 'utf8'))
    assert.equal(result.summary.firstRegression, 5)
    assert.notEqual(result.sites[0].commit, result.sites[1].commit)
    assert.deepEqual(result.frames.at(-1).sides.map(s => s.actual), ['₹800', '₹1,000'])
    assert.deepEqual(result.frames[1].differences, ['visual'])
    const standalone = join(dir, 'standalone.html')
    await copyFile(join(out, 'report.html'), standalone)
    const html = await readFile(standalone, 'utf8')
    assert.doesNotMatch(html, /unsafe-inline|__GB_NONCE__/)
    assert.match(html, /script-src 'nonce-[A-Za-z0-9+/]{24}'/)
    await withBrowser(signal, false, async browser => {
      const page = await newPage(browser, { viewport: { width: 1360, height: 900 }, timeoutMs: 4000 })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
      page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()) })
      await page.goto(pathToFileURL(standalone).href)
      assert.equal(await page.locator('#title').innerText(), 'Verify total')
      assert.equal(await page.locator('#shots img').count(), 2)
      assert.ok(await page.isDisabled('#next-change'))
      await page.keyboard.press('Shift+ArrowLeft')
      assert.equal(await page.innerText('#title'), result.frames.findLast(f => f.index < 5 && f.differences.length).title)
      await page.click('#next-change')
      assert.equal(await page.innerText('#title'), 'Verify total')
      await page.locator('#steps button').first().click()
      assert.ok(await page.isDisabled('#prev-change'))
      await page.keyboard.press('Shift+ArrowRight')
      assert.equal(await page.innerText('#title'), 'Reveal coupon field')
      await page.locator('#jump-diff').click()
      assert.equal(await page.locator('#title').innerText(), 'Reveal coupon field')
      await page.getByText('Wipe', { exact: true }).click()
      await page.locator('#slider').fill('30')
      assert.equal(await page.locator('#ratio').innerText(), '30%')
      await page.getByText('Pixel diff', { exact: true }).click()
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.locator('#title').innerText(), 'Enter SAVE20')
      await page.locator('#shots img').evaluate(img => img.decode())
      await page.setViewportSize({ width: 320, height: 660 })
      await page.locator('#jump-fail').click()
      assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
      assert.deepEqual(errors, [])
    })
    await assert.rejects(cli('demo', '--out', out), e => e.code === 2 && e.stderr.includes('EEXIST'))
  }))

test('real ref comparison builds a trusted site twice and keeps identical revisions clean', () =>
  temporary(async repo => {
    await git(repo, 'init', '-q')
    const manifest = { name: 'test-store', version: '1.0.0', scripts: { build: 'node site.cjs' } }
    const lock = { name: manifest.name, lockfileVersion: 3, packages: { '': manifest } }
    await writeFile(join(repo, 'package.json'), JSON.stringify(manifest))
    await writeFile(join(repo, 'package-lock.json'), JSON.stringify(lock))
    await writeFile(join(repo, 'site.cjs'), `
      const fs = require('node:fs')
      fs.mkdirSync('dist')
      fs.writeFileSync('dist/index.html', '<h1>Built</h1><small style="display:block">' + Math.random() + '</small>')
    `)
    await git(repo, 'add', '.')
    await git(repo, '-c', 'user.name=Example', '-c', 'user.email=test@example.invalid',
      '-c', 'commit.gpgSign=false', 'commit', '-qm', 'site')
    const flow = { name: '</script><script>document.title="unsafe"</script>', mask: ['small'], steps: [
      { action: 'goto', path: '/shop' }, { action: 'expectText', target: 'h1', value: 'Built' }
    ] }
    const file = join(repo, 'flow.json')
    const out = join(repo, 'results')
    await writeFile(file, JSON.stringify(flow))
    const before = await git(repo, 'worktree', 'list', '--porcelain')
    const { stdout } = await cli('compare', 'HEAD', 'HEAD', '--build', '--spa', '--flow', file,
      '--repo', repo, '--out', out, '--fail-on', 'any')
    assert.match(stdout, /First difference: none/)
    assert.equal((await readFile(join(out, 'report.html'), 'utf8')).includes(flow.name), false)
    assert.equal(await git(repo, 'worktree', 'list', '--porcelain'), before)
    const controller = new AbortController()
    await assert.rejects(replay({
      source: { repo, refs: ['HEAD', 'HEAD'], root: '.', build: false, spa: false },
      flow: parseFlow(flow), dir: join(repo, 'missing'), signal, tolerance: 0
    }), /index\.html/)
    await writeFile(join(repo, 'index.html'), '<h1>Built</h1>')
    await git(repo, 'add', 'index.html')
    await git(repo, '-c', 'user.name=Example', '-c', 'user.email=test@example.invalid',
      '-c', 'commit.gpgSign=false', 'commit', '-qm', 'static')
    const updated = await git(repo, 'worktree', 'list', '--porcelain')
    await assert.rejects(replay({
      source: { repo, refs: ['HEAD', 'HEAD'], root: '.', build: false, spa: true },
      flow: parseFlow(flow), dir: join(repo, 'aborted'), signal: controller.signal, tolerance: 0,
      progress: () => controller.abort()
    }))
    assert.equal(controller.signal.aborted, true)
    assert.equal(await git(repo, 'worktree', 'list', '--porcelain'), updated)
  }))
