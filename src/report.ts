import { randomBytes } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Result } from './results.js'

// Keep the PNGs separate from the result object so JSON consumers stay lightweight.
// Append one image at a time to avoid holding an entire run's images in the CLI.
export async function writeReport(directory: string, result: Result) {
  const output = await open(join(directory, 'report.html'), 'wx', 0o600)
  try {
    const nonce = randomBytes(18).toString('base64')
    const template = await readFile(new URL('../report/shell.html', import.meta.url), 'utf8')
    const style = await readFile(new URL('../report/style.css', import.meta.url), 'utf8')
    const script = await readFile(new URL('../report/view.js', import.meta.url), 'utf8')
    await output.writeFile(template.replaceAll('__GB_NONCE__', nonce).replace('/* styles */', () => style))
    const data = JSON.stringify(result).replaceAll('<', '\\u003c')
    await output.writeFile('<script id="run" type="application/json">' + data + '</script>')
    for (const frame of result.frames) {
      const images = { baseline: frame.sides[0].image, candidate: frame.sides[1].image, diff: frame.diff }
      for (const [kind, name] of Object.entries(images)) {
        if (!name) continue
        const id = `frames/${String(frame.index).padStart(3, '0')}-${kind}.png`
        if (!Number.isSafeInteger(frame.index) || frame.index < 1 || id !== name) throw Error('Unexpected frame filename')
        const base64 = await readFile(join(directory, id), 'base64')
        await output.writeFile(`<template id="${id}"><img alt="" src="data:image/png;base64,${base64}"></template>`)
      }
    }
    await output.writeFile(`<script nonce="${nonce}">` + script + '</script></body></html>\n')
  } finally {
    await output.close()
  }
}
