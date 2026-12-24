import { readFile, writeFile, mkdir } from 'node:fs/promises'

await mkdir('dist', { recursive: true })
const template = await readFile('store.html', 'utf8')
const css = await readFile('store.css', 'utf8')
await writeFile('dist/index.html', template.replace('/* store */', () => css))
