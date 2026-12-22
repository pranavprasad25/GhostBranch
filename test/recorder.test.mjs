import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { temporary } from '../dist/git.js'
import { serve } from '../dist/server.js'
import { installRecorder } from '../dist/recorder.js'
import { newPage, withBrowser } from '../dist/playback.js'
import { replay } from '../dist/runner.js'
import { parseFlow } from '../dist/flow.js'

test('record a journey, coalesce typing, skip secrets and replay the exported actions', () =>
  temporary(async dir => {
    await writeFile(join(dir, 'index.html'), `<input id="name"><input type="password">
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
