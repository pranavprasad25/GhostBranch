import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from '../../dist/server.js'
import { PNG } from 'pngjs'
import { checkStudio } from './studio-check.mjs'
import { checkStack } from './stack-check.mjs'
import { checkPrivate } from './private-check.mjs'
import { checkSessions } from './private-session-check.mjs'

// Use the real Pages subpath so module imports that escape it fail in CI.
const host = !process.env.GHOSTBRANCH_SITE_URL && await mkdtemp('.ghostbranch/pages-test-')
if (host) await cp('.ghostbranch/site', host + '/GhostBranch', { recursive: true })
const local = host && await serve(host)
const base = local ? local.origin + '/GhostBranch/' : process.env.GHOSTBRANCH_SITE_URL
const browser = await chromium.launch()
const snapshot = JSON.parse(await readFile('web/sample/replay.json', 'utf8'))
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const issues = []
  const violations = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
  page.on('response', r => { if (r.status() >= 400) issues.push(r.status() + ' ' + r.url()) })
  page.on('request', r => {
    if (!r.url().startsWith(base) || r.method() !== 'GET') violations.push(r.url())
  })
  async function visit(path = '') {
    await page.goto(base + path)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('body').innerText().then(s => s.includes('{{icon:')), false)
    assert.deepEqual(await page.locator('[id]').evaluateAll(els => {
      const ids = els.map(el => el.id)
      return ids.filter((id, i) => ids.indexOf(id) !== i)
    }), [], 'IDs must be unique on ' + path)
  }
  async function fits(...widths) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 850 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
        'Overflow at ' + width + 'px on ' + page.url())
    }
  }
  const text = selector => page.locator(selector).innerText()
  const click = selector => page.locator(selector).click()
  await visit('index.html#demo')
  assert.equal(await page.locator('#nav a[aria-current="location"]').getAttribute('href'), './#demo')
  await visit()
  await page.keyboard.press('Tab')
  assert.ok(await page.locator('.skip').evaluate(link => link === document.activeElement))
  await page.keyboard.press('Enter')
  await page.waitForURL(base + '#main')
  assert.ok(await page.locator('main').evaluate(main => main === document.activeElement))
  await visit()
  await page.waitForSelector('#steps button')
  await fits(320, 390, 540, 740, 768, 1024, 1366, 1920)
  await page.setViewportSize({ width: 1280, height: 900 })
  assert.equal(await text('#candidate-status'), 'Failed')
  await page.keyboard.press('Control+k')
  await page.locator('#query').fill('private github')
  assert.equal(await page.locator('#destinations a:visible').first().getAttribute('href'),
    'https://ghostbranch-studio-pranav.vercel.app/fullstack/index.html')
  await page.locator('#query').fill('unmatched-query')
  assert.ok(await page.isVisible('#no-results'))
  await page.locator('#query').fill('compare local')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.locator('#quick a:focus').getAttribute('href'), 'studio.html')
  await page.keyboard.press('Escape')
  await page.locator('.track a').nth(1).click()
  assert.equal(await text('#hash'), snapshot.commits[1].sha)
  await click('#try')
  await page.waitForSelector('#play.playing')
  await click('#play')
  assert.equal(await text('#step-title'), 'Open checkout')
  await click('#speed')
  assert.equal(await text('#speed'), '1.5×')
  await page.keyboard.press('End')
  assert.equal(await text('#step-title'), snapshot.frames.at(-1).title)
  await page.keyboard.press('Home')
  await click('#next')
  assert.equal(await text('#step-title'), 'Reveal coupon field')
  for (const [i, frame] of snapshot.frames.entries()) {
    await page.locator('#steps button').nth(i).click()
    assert.equal(await text('#step-title'), frame.title)
    await page.locator('.frames img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())))
  }
  await click('[data-mode=wipe]')
  await page.locator('#slider').fill('34')
  assert.match(await page.locator('#left').evaluate(el => getComputedStyle(el).clipPath), /66%/)
  await click('[data-mode=diff]')
  assert.equal(await page.locator('#diff').isVisible(), true)
  await click('#expand')
  await page.waitForSelector('dialog[open]')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#demo .window')
  for (const [width, height] of [[320, 568], [667, 375]]) {
    await page.setViewportSize({ width, height })
    for (const selector of ['#quick-open', '.top .git', '#menu']) {
      const size = await page.locator(selector).boundingBox()
      assert.ok(size.width >= 44 && size.height >= 44, 'Small header target: ' + selector)
    }
    await click('#expand')
    await page.locator('#theater').evaluate(dialog => { dialog.scrollTop = dialog.scrollHeight })
    await page.waitForFunction(() => {
      const close = document.getElementById('expand')
      const { x, y, width, height } = close.getBoundingClientRect()
      return close.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })
    await click('#expand')
    await page.waitForSelector('#demo .window')
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await click('.trace')
  assert.equal(await text('#hash'), snapshot.commits.at(-1).sha)
  for (const [i, commit] of snapshot.commits.entries()) {
    await page.locator('#commits button').nth(i).click()
    assert.equal(await text('#total'), commit.actual)
  }
  assert.match(await text('#patch'), /data\.discount/)
  await fits(375)
  await click('#menu')
  await click('#nav a[href="docs.html"]')
  await page.waitForURL(base + 'docs.html')
  console.log('Replay, wipe, diff, verified boundary, mobile navigation and viewport checks passed')
  await page.setViewportSize({ width: 1320, height: 860 })
  await click('#outline a[href="#studio/record-a-journey"]')
  await page.waitForURL(base + 'docs.html#studio/record-a-journey')
  await page.reload()
  await page.waitForSelector('#outline a[aria-current]')
  assert.ok(await page.locator('h2:target').evaluate(h => h.getBoundingClientRect().top >= 74))
  await page.keyboard.press('/')
  assert.ok(await page.isVisible('#lookup:focus'))
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await page.locator('#query').fill('ollama')
  await page.keyboard.press('Enter')
  await page.waitForURL(base + 'docs.html#hunt')
  await page.waitForSelector('#hunt:visible')
  await fits(320, 390, 768, 1200)
  await page.locator('#lookup').fill('Ollama')
  await click('#chapters a[href="#hunt"]')
  await page.locator('#lookup').fill('F7')
  await click('#chapters a[href="#mirror"]')
  await page.waitForSelector('#mirror:visible')
  assert.equal(await page.locator('.manual article:visible').count(), 1)
  const chapters = await page.locator('#chapters a').evaluateAll(links => links.map(a => a.hash))
  for (const hash of chapters) {
    await click('#chapters a[href="' + hash + '"]')
    await page.waitForSelector(hash + ':visible')
    await fits(360, 1240)
  }
  await visit('playground.html')
  await page.waitForSelector('#download:enabled')
  await fits(320, 390, 740, 1100)
  const count = snapshot.frames.at(-1).pixels
  assert.equal(Number((await text('#summary')).split(' ')[0].replace(/\D/g, '')), count)
  await click('#inspect')
  await page.waitForSelector('#inspector[open]')
  await page.fill('#reveal input', '32')
  assert.match(await page.locator('#surface canvas').first().evaluate(el => getComputedStyle(el).clipPath), /68%/)
  await click('#larger')
  assert.ok(await page.locator('#viewport').evaluate(el => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth))
  await click('#fit')
  await click('[data-image=diff]')
  assert.ok(await page.locator('#surface canvas').last().isVisible())
  await fits(320, 390, 1024)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('#surface canvas').width === 0)
  await page.fill('#tolerance', '100')
  assert.equal(await text('#check'), 'Within tolerance')
  const [downloaded] = await Promise.all([page.waitForEvent('download'), click('#download')])
  assert.equal(downloaded.suggestedFilename(), 'ghostbranch-diff.png')
  const file = page.locator('input[type=file]').last()
  await file.setInputFiles('web/sample/frames/005-baseline.png')
  await page.waitForFunction(() => document.getElementById('summary').textContent.startsWith('0 changed'))
  await file.setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: PNG.sync.write(new PNG({ width: 1, height: 1 })) })
  await page.waitForFunction(() => document.getElementById('summary').textContent.includes('sizes differ'))
  assert.equal(await page.isDisabled('#download'), true)
  assert.ok(await page.isDisabled('#inspect'))
  await page.locator('.drop').first().evaluate(async label => {
    const transfer = new DataTransfer()
    for (const side of ['candidate', 'baseline']) {
      const response = await fetch('sample/frames/005-' + side + '.png')
      transfer.items.add(new File([await response.blob()], side + '.png', { type: 'image/png' }))
    }
    label.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer }))
  })
  await page.waitForSelector('#download:enabled')
  assert.match(await text('.drop:first-child code'), /^candidate\.png/)
  await click('#swap-images')
  assert.match(await text('.drop:first-child code'), /^baseline\.png/)
  assert.equal(Number((await text('#summary')).split(' ')[0].replace(/\D/g, '')), count)
  await click('#reset')
  await page.waitForSelector('#download:enabled')
  await click('.tabs a[href="#command"]')
  await page.waitForSelector('#command:visible')
  await fits(320, 390, 800, 1280)
  const cmd = () => text('#command-code')
  for (const option of ['record', 'mirror', 'demo', 'bench', 'compare', 'hunt']) {
    await page.selectOption('#task', option)
    const chapter = option === 'demo' ? 'start' : option
    assert.ok(chapters.includes('#' + chapter))
    assert.equal(await page.getAttribute('#guide', 'href'), 'docs.html#' + chapter)
    assert.ok((await cmd()).startsWith('node dist/cli.js ' + (option === 'bench' ? 'compare' : option)))
  }
  await page.fill('#ollama', 'qwen2.5:3b')
  assert.match(await cmd(), /--ollama qwen2.5:3b/)
  await page.check('#redact')
  assert.doesNotMatch(await cmd(), /--ollama/)
  await page.selectOption('#task', 'compare')
  await page.selectOption('#source', 'compose')
  assert.match(await cmd(), /--compose examples\/backend\/compose.yaml/)
  await page.selectOption('#source', 'urls')
  await page.fill('#a', 'https://example.org')
  assert.equal(await page.isDisabled('[data-copy]'), true)
  await page.selectOption('#task', 'import')
  assert.equal(await page.getAttribute('#guide', 'href'), 'docs.html#imports')
  assert.equal(await page.isDisabled('[data-copy]'), true)
  await page.check('#consent')
  assert.match(await cmd(), /--consent/)
  await checkStudio(page, base)
  await checkStack(page, base)
  if (local) {
    await checkPrivate(browser, base)
    await checkSessions(browser, base)
  }
  assert.deepEqual(issues, [])
  assert.deepEqual(violations, [])
  console.log('Docs, screenshot comparison, downloads, local command validation and origin checks passed')
} finally {
  await browser.close()
  if (local) await local.close()
  if (host) await rm(host, { recursive: true, force: true })
}
