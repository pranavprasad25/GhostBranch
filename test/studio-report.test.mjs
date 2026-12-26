import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { offlineReport } from '../web/studio/report.js'

test('offline Studio reports link to every step without executing user text', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 680 } })
  await page.addScriptTag({ content: 'window.report = ' + offlineReport.toString() })
  const html = await page.evaluate(async () => {
    const baseline = { status: 'passed', errors: 0, calls: ['GET 200'] }
    const frame = { status: 'Changed', baseline, candidate: { ...baseline, calls: ['GET 404'] } }
    const flow = { viewport: { width: 960, height: 640 }, steps: [
      { action: 'goto' }, { action: 'click', title: '<img src=x> & Pay' }
    ] }
    return window.report([{ name: 'old' }, { name: 'new' }], [frame, frame], flow, [], '').text()
  })
  assert.doesNotMatch(html, /<script|<img|<iframe/i)
  await page.setContent(html)
  assert.equal(await page.locator('nav a').count(), 2)
  await page.locator('nav a').last().click()
  assert.equal(await page.locator('section:target').getAttribute('id'), 'step-2')
  assert.match(await page.innerText('#step-2'), /GET 404/)
  await page.locator('#step-2 a').click()
  assert.equal(await page.locator('nav:target').count(), 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
