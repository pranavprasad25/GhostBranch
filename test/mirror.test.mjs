import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { temporary } from '../dist/git.js'
import { mirrorPages } from '../dist/mirror.js'
import { serve } from '../dist/server.js'
import { withBrowser, newPage } from '../dist/playback.js'

test('live mirror pauses immediately and replays the whole journey into a fresh browser context', () =>
  temporary(async directory => {
    await writeFile(join(directory,'index.html'), '<button onclick="this.textContent=Number(this.textContent)+1">0</button>')
    const server = await serve(directory)
    try {
      await withBrowser(new AbortController().signal, false, async browser => {
        const page = await newPage(browser, { viewport: { width: 640, height: 480 }, timeoutMs: 5000 })
        const session = await mirrorPages(page, browser, server.origin, server.origin, () => {})
        const first = session.follower()
        await page.locator('button').click()
        await first.getByText('1').waitFor()
        await page.keyboard.press('F6')
        await page.locator('button').click()
        await session.ready()
        assert.equal(session.paused(), true)
        assert.equal(await first.locator('button').textContent(), '1')
        await page.keyboard.press('F7')
        if (!first.isClosed()) await first.waitForEvent('close')
        await session.ready()
        assert.equal(await session.follower().locator('button').textContent(), '2')
        assert.equal(session.paused(), false)
      })
    } finally { await server.close() }
  }))
