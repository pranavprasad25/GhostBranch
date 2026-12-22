import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Result } from './results.js'

// Keep the PNGs separate from the result object so JSON consumers stay lightweight.
// Append one image at a time to avoid holding an entire run's images in the CLI.
export async function writeReport(directory: string, result: Result) {
  const output = await open(join(directory, 'report.html'), 'wx')
  try {
    const template = await readFile(new URL('../report/shell.html', import.meta.url), 'utf8')
    const style = await readFile(new URL('../report/style.css', import.meta.url), 'utf8')
    const script = await readFile(new URL('../report/view.js', import.meta.url), 'utf8')
    await output.writeFile(template.replace('/* styles */', () => style))
    const data = JSON.stringify(result).replaceAll('<', '\\u003c')
    await output.writeFile('<script id="run" type="application/json">' + data + '</script>')
    for (const frame of result.frames) {
      for (const name of [frame.sides[0].image, frame.sides[1].image, frame.diff]) {
        if (!name) continue
        const base64 = await readFile(join(directory, name), 'base64')
        await output.writeFile(`<script type="image/png" id="${name}">${base64}</script>`)
      }
    }
    await output.writeFile('<script>' + script + '</script></body></html>\n')
  } finally {
    await output.close()
  }
}
