// Opt-in test with real GitHub and WebContainer networking, separate from offline CI.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from '../../dist/server.js'
import { example } from '../../web/fullstack/github.js'

const local = !process.env.GHOSTBRANCH_SITE_URL && await serve('.ghostbranch/site')
const root = local ? local.origin + '/' : process.env.GHOSTBRANCH_SITE_URL
const browser = await chromium.launch({ channel: 'chromium' })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const click = id => page.locator('#' + id).click()
  page.on('pageerror', e => console.log('Page error', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 280)) })
  await page.goto(root + 'fullstack/index.html')
  await page.waitForSelector('#inputs:enabled')
  assert.equal(await page.evaluate(() => crossOriginIsolated), true)
  await page.fill('#repository', 'https://github.com/' + example.repo)
  await page.locator('#find button').click()
  await page.waitForSelector('#selected:visible')
  while (!(await page.locator('#head option[value="' + example.commits[0].sha + '"]').count())) {
    if (!(await page.isVisible('#older'))) throw Error('Missing demo commits')
    await click('older')
    await page.waitForSelector('#inputs:enabled')
  }
  await page.selectOption('#base', example.commits[1].sha)
  await page.selectOption('#head', example.commits[0].sha)
  await page.click('#settings summary')
  await page.fill('#directory', example.dir)
  await page.fill('#api', example.api)
  await page.check('#trust')
  await click('compare')
  let last
  const start = Date.now()
  while (await page.isVisible('#stop')) {
    if (Date.now() - start > 900000) throw Error('Build timed out')
    const stage = await page.locator('.builds').innerText()
    if (stage !== last) console.log(stage.replaceAll('\n',' '))
    last = stage
    await page.waitForTimeout(1000)
  }
  const progress = await page.innerText('#progress')
  console.log(progress)
  assert.ok(await page.isVisible('#results'), progress + '\n' + await page.innerText('#log'))
  assert.equal(await page.innerText('#verdict'), 'Differences found')
  assert.match(await page.locator('#evidence .outputs article:last-child mark').first().innerText(), /875/)
  await page.check('#changes')
  assert.equal(await page.locator('#evidence .matching:visible').count(), 0)
  await click('inspect')
  await page.waitForSelector('#surface[data-view=wipe]')
  await click('dismiss')
  await click('toggle-diff')
  await page.waitForSelector('#pixels')
  await click('toggle-diff')
  async function download(id) {
    const [saved] = await Promise.all([page.waitForEvent('download'), click(id)])
    return readFile(await saved.path(), 'utf8')
  }
  const result = JSON.parse(await download('json'))
  const { baseline, candidate, percent } = result.steps[0]
  assert.ok(percent > 0)
  assert.equal(JSON.parse(baseline.response.body).total, 800)
  assert.equal(JSON.parse(candidate.response.body).total, 875)
  assert.match(baseline.text, /₹800/)
  assert.match(candidate.text, /₹875/)
  assert.deepEqual(candidate.calls, ['200 /api/cart'])
  const html = await download('offline')
  assert.match(html, /₹875/)
  assert.match(html, /data:image\/png;base64,/)
  assert.doesNotMatch(html, /<script|<iframe/i)
  console.log('Two live builds, rendered totals, API responses, visual diff and exported reports passed', percent)
} finally {
  await browser.close()
  if (local) await local.close()
}
