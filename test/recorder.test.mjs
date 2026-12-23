import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { temporary } from '../dist/git.js'
import { serve } from '../dist/server.js'
import { installRecorder, record } from '../dist/recorder.js'
import { newPage, screenshot, withBrowser } from '../dist/playback.js'
import { replay } from '../dist/runner.js'
import { parseFlow } from '../dist/flow.js'
import { PNG } from 'pngjs'

test('recording rejects parameters even in hash-based routes', async () => {
  for (const path of ['/?code=demo', '/#access_token=demo', '/#/login%3Fcode%3Ddemo']) {
    await assert.rejects(record('http://localhost' + path, 'unused', new AbortController().signal), /parameters/)
  }
})

test('recording refuses an existing destination before starting a browser', () => temporary(async dir => {
  const file = join(dir, 'existing.json')
  await writeFile(file, 'unchanged')
  await assert.rejects(record('http://localhost', file, new AbortController().signal), { code: 'EEXIST' })
  assert.equal(await readFile(file, 'utf8'), 'unchanged')
}))

test('record a journey, coalesce typing, skip secrets and replay the exported actions', () =>
  temporary(async dir => {
    await writeFile(join(dir, 'index.html'), `<input id="name"><input type="password">
      <input id="card" autocomplete="section-billing billing cc-number">
      <input id="otp" autocomplete="section-login one-time-code">
      <div data-ghostbranch-private><input id="custom"></div>
      <select><option>Tea</option><option>Coffee</option></select>
      <button onclick="document.querySelector('output').textContent='Done'">Go</button>
      <output data-testid="message">Ready</output>`)
    const server = await serve(dir)
    const signal = new AbortController().signal
    try {
      const steps = await withBrowser(signal, false, async browser => {
        const page = await newPage(browser, { viewport: { width: 640, height: 480 }, timeoutMs: 3000 })
        let finish
        const done = new Promise(resolve => { finish = resolve })
        const recording = await installRecorder(page, new URL(server.origin), finish)
        await page.goto(server.origin)
        await page.locator('#name').pressSequentially('Joe')
        await page.locator('input[type=password]').fill('do-not-record')
        const fields = ['#card', '#otp', '#custom']
        for (const field of fields) await page.locator(field).fill('do-not-record')
        const shot = PNG.sync.read(await screenshot(page, { timeoutMs: 3000, mask: ['#name'] }))
        for (const field of [...fields, 'input[type=password]', '#name']) {
          const { x, y } = await page.locator(field).boundingBox()
          const pixel = 4 * ((Math.floor(y) + 5) * shot.width + Math.floor(x) + 5)
          assert.equal(shot.data.subarray(pixel, pixel + 3).toString('hex'), '94a3b8')
        }
        await page.getByRole('combobox').press('ArrowDown')
        await page.getByRole('button').click()
        await page.getByTestId('message').click({ modifiers: ['Alt'] })
        await page.keyboard.press('F8')
        await done
        recording.validate()
        return recording.steps
      })
      assert.deepEqual(steps.map(s => s.action), ['goto', 'fill', 'select', 'click', 'expectText'])
      assert.equal(steps[1].value, 'Joe')
      assert.equal(steps.at(-1).value, 'Done')
      assert.ok(!JSON.stringify(steps).includes('do-not-record'))
      const result = await replay({ dir, flow: parseFlow({ name: 'Replay', steps }),
        source: { urls: [server.origin, server.origin] }, tolerance: 0, signal })
      assert.equal(result.summary.failed, 0)
      assert.equal(result.summary.changed, 0)
    } finally {
      await server.close()
    }
  }))
