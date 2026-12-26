import assert from 'node:assert/strict'
import { readFile, stat, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { readJson, writePrivate } from '../dist/files.js'
import { readFlow } from '../dist/flow.js'
import { temporary } from '../dist/git.js'
import { importFile, reviewedHar } from '../dist/imports.js'
import { writeReport } from '../dist/report.js'

test('input limits apply before parsing and invalid inputs stay out of errors', () =>
  temporary(async dir => {
    const file = join(dir, 'input.json')
    const cleanError = error => !error.message.includes('sensitive-marker') && /Invalid/.test(error.message)
    await assert.rejects(readJson(dir), /regular JSON file|EISDIR|EPERM/)
    await writeFile(file, 'sensitive-marker')
    await assert.rejects(readFlow(file), cleanError)
    await writeFile(file, JSON.stringify({
      name: 'Demo', steps: [{ action: 'goto', path: '/' }], 'sensitive-marker': true
    }))
    await assert.rejects(readFlow(file), cleanError)
    await assert.rejects(importFile('session', file, file, join(dir, 'out.json'), true), cleanError)
    const item = { request: { method: 'GET', url: 'https://example.test/data' },
      response: { status: 200, content: { mimeType: 'application/json', text: 'sensitive-marker' } } }
    assert.throws(() => reviewedHar({ log: { entries: [item] } }, 'https://example.test'), cleanError)
    await truncate(file, 16 * 1024 * 1024 + 1)
    await assert.rejects(readJson(file), /16 MiB/)
  }))

test('JSON reads allow a UTF-8 BOM but never substitute malformed bytes', () => temporary(async dir => {
  const file = join(dir, 'editor.json')
  await writeFile(file, '\uFEFF{"value":"café"}')
  assert.deepEqual(await readJson(file), { value: 'café' })
  await writeFile(file, Buffer.from([0x22, 0xff, 0x22]))
  await assert.rejects(readJson(file), /^Error: Invalid UTF-8 in JSON input$/)
}))

test('private files are exclusive and owner-only on POSIX', () => temporary(async dir => {
  const file = join(dir, 'data.json')
  await writePrivate(file, '[]')
  await assert.rejects(writePrivate(file, 'changed'), { code: 'EEXIST' })
  assert.equal(await readFile(file, 'utf8'), '[]')
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o077, 0)
}))

test('report images must match their frame and side', () => temporary(async dir => {
  const frames = [{ index: 1, sides: [{ image: 'frames/002-baseline.png' }, {}] }]
  await assert.rejects(writeReport(dir, { frames }), /Unexpected frame filename/)
}))
