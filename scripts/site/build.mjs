import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { icons } from './icons.mjs'
import { landscape } from './landscape.mjs'

const out = '.ghostbranch/site'
const repo = 'https://github.com/pranavprasad25/GhostBranch'
const read = file => readFile(file, 'utf8')
const layout = await read('web/layout.html')
const features = [
  ['record', 'Record and mirror', 'Capture clicks, typing and text checks in Chromium. Mirror them live across two apps, pause, then resync.', 'record'],
  ['split', 'Compare two versions', 'Run the same flow against Git revisions or local servers in Chromium, Firefox or WebKit. Review screenshots side by side or drag the wipe.', 'compare'],
  ['search', 'Inspect the difference', 'Compare pixels, DOM structure, accessibility snapshots, selected JSON fields, requests and console errors.', 'inspect'],
  ['branch', 'Trace a regression', 'Bisect Git history, check for reversions and retest the boundary. Export a Playwright test or ask local Ollama for a hypothesis.', 'hunt'],
  ['diff', 'Control your test data', 'Fix the clock and random seed, replay reviewed fixtures, import sanitized sessions and isolate backends with Docker Compose.', 'imports'],
  ['git', 'Measure performance', 'Run repeated trials after warm-up. Compare median and p95 latency, plus JavaScript heap usage in Chromium.', 'bench'],
  ['github', 'Review pull requests', 'Run the GitHub Action on committed static sites. Choose what fails your build and how long redacted reports are retained.', 'action'],
  ['file', 'Keep reports local', 'Save standalone HTML and JSON. Mask private controls or omit screenshots and sensitive details with redaction.', 'security']
]
await mkdir(out, { recursive: true })
for (const file of ['assets', 'sample', 'style.css', 'site.js']) await cp('web/' + file, out + '/' + file, { recursive: true })
await writeFile(out + '/assets/sky.png', landscape())
async function page(script, path, title, description, main) {
  const html = layout.replaceAll('{{script}}', script).replace('{{path}}', path)
    .replaceAll('{{title}}', title).replaceAll('{{description}}', description)
    .replace('{{main}}', () => main).replaceAll('{{repo}}', repo)
  await writeFile(out + '/' + (path || 'index.html'), icons(html))
  await cp('web/' + script + '.js', out + '/' + script + '.js')
}
const { commits } = JSON.parse(await read('web/sample/replay.json'))
const home = (await read('web/home.html')).replace('{{base}}', commits[0].sha).replace('{{head}}', commits.at(-1).sha)
  .replace('{{features}}', features.map(([icon, title, text, slug]) =>
  `<a href="docs.html#${slug}"><div>{{icon:${icon}}}<h3>${title}</h3>{{icon:up}}</div><p>${text}</p></a>`).join('\n'))
await page('home', '', 'GhostBranch — Find the commit that broke it',
  'Replay a browser journey across Git revisions, compare screenshots and find the first failing commit. Try an interactive demo of the open-source CLI.', home)

const { documentation } = await import('./docs.mjs')
await page('docs', 'docs.html', 'Documentation — GhostBranch', 'Record, compare and investigate browser regressions. Explore the CLI, flow format and privacy options.', await documentation())

await cp('node_modules/pixelmatch/index.js', out + '/pixelmatch.js')
await cp('node_modules/pixelmatch/LICENSE', out + '/pixelmatch-license.txt')
await cp('web/commands.js', out + '/commands.js')
await page('playground', 'playground.html', 'Playground — GhostBranch', 'Compare screenshots in your browser or build a command for your local project.', await read('web/playground.html'))
