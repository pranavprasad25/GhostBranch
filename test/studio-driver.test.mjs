import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { createDriver } from '../web/studio/driver.js'

test('Studio locates named controls by associated labels, never editable values', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.setContent('<label for="email">Work email</label><input type="email" id="email">' +
    '<span id="title">Find</span><span id="kind">books</span><input type="search" aria-labelledby="title kind">' +
    '<label><input type="checkbox"> Subscribe</label><input value="Work email">' +
    '<input type="password" aria-label="Passcode">')
  await page.addScriptTag({ content: 'window.driver = (' + createDriver.toString() + ')()' })
  const act = step => page.evaluate(s => window.driver.act(s), step)
  await act({ action: 'fill', target: { role: 'textbox', name: 'Work email' }, value: 'demo@example.test' })
  await act({ action: 'click', target: { role: 'checkbox', name: 'Subscribe' } })
  await act({ action: 'fill', target: { role: 'searchbox', name: 'Find books' }, value: 'test' })
  await act({ action: 'visible', target: { label: 'Find books' } })
  assert.equal(await page.inputValue('#email'), 'demo@example.test')
  assert.equal(await page.inputValue('input[type=search]'), 'test')
  assert.ok(await page.isChecked('input[type=checkbox]'))
  await assert.rejects(act({ action: 'visible', target: { role: 'textbox', name: 'demo@example.test' } }))
  await assert.rejects(act({ action: 'fill', target: { label: 'Passcode' }, value: 'demo' }), /private/)
})
