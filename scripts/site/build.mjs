import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { documentation } from './docs.mjs'
import { icons } from './icons.mjs'
import { landscape } from './landscape.mjs'
import { checkoutPages } from './checkout.mjs'
import { privateOrigin } from '../../web/fullstack/private.js'

const out = '.ghostbranch/site'
const repo = 'https://github.com/pranavprasad25/GhostBranch'
const read = file => readFile(file, 'utf8')
const { markup, topics } = await documentation()
const shortcuts = [
  ['monitor', 'Browser Studio', 'studio.html', 'compare record replay local html static github'],
  ['layers', 'Full-stack Studio', 'fullstack/index.html', 'build commits api github node'],
  ['github', 'Private repositories', privateOrigin + '/fullstack/index.html', 'sign in github private compare commits full-stack'],
  ['image', 'Image diff', 'playground.html', 'screenshots compare pixels'],
  ['term', 'Command builder', 'playground.html#command', 'cli options'],
  ['play', 'Checkout demo', './#demo', 'replay coupon'],
  ['git', 'Commit history', './#history', 'regression failure'],
  ['download', 'Install the CLI', './#install', 'setup local start'],
  ...topics.map(([slug, title]) => ['book', title, 'docs.html#' + slug, slug === 'hunt' ? 'ollama bisect' : slug])
]
const layout = (await read('web/layout.html')).replace('{{shortcuts}}',
  shortcuts.map(([icon, title, path, tags]) =>
    `<a href="${path}" data-tags="${tags}">{{icon:${icon}}}${title}<small>${icon === 'book' ? 'Guide' : 'Open'}</small>{{icon:enter}}</a>`
  ).join('\n'))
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
const inspector = await read('web/inspector.html')
for (const file of ['assets', 'sample', 'style.css', 'site.js', 'inspector.js']) await cp('web/' + file, out + '/' + file, { recursive: true })
await writeFile(out + '/assets/sky.png', landscape())
async function page(script, path, title, description, main) {
  const stack = script === 'fullstack'
  const prefix = stack ? '../' : ''
  const github = ' https://api.github.com https://raw.githubusercontent.com'
  const policy = stack ? github + "; worker-src 'self'; frame-src https://stackblitz.com https://*.local-credentialless.webcontainer-api.io" :
    script === 'studio' ? github + "; frame-src 'self'" : ''
  const html = layout.replaceAll('{{script}}', script)
    .replace(/(href|src)="(?!https:|#|\{\{repo)/g, (_, attr) => attr + '="' + prefix)
    .replace('{{path}}', path)
    .replace('{{studioPolicy}}', policy)
    .replace('{{extraStyle}}', stack ? '<meta name="referrer" content="strict-origin"><link rel="stylesheet" href="../studio/style.css"><link rel="stylesheet" href="style.css">' :
      script === 'studio' ? '<link rel="stylesheet" href="studio/style.css">' : '<link rel="stylesheet" href="' + script + '.css">')
    .replaceAll('{{title}}', title).replaceAll('{{description}}', description)
    .replace('{{main}}', () => main.replace('{{inspector}}', inspector)).replaceAll('{{repo}}', repo)
  await writeFile(out + '/' + (path || 'index.html'), icons(html))
  await cp('web/' + script + '.js', out + '/' + script + '.js')
  if (!stack && script !== 'studio') await cp('web/' + script + '.css', out + '/' + script + '.css')
}
const { version } = JSON.parse(await read('package.json'))
const { commits } = JSON.parse(await read('web/sample/replay.json'))
const home = (await read('web/home.html')).replace('{{version}}', version)
  .replaceAll('{{base}}', commits[0].sha).replaceAll('{{head}}', commits.at(-1).sha).replace('{{middle}}', commits[1].sha)
  .replace('{{features}}', features.map(([icon, title, text, slug]) =>
  `<a href="docs.html#${slug}"><div>{{icon:${icon}}}<h3>${title}</h3>{{icon:up}}</div><p>${text}</p></a>`).join('\n'))
await page('home', '', 'GhostBranch — Find the commit that broke it',
  'Replay a browser journey across Git revisions, compare screenshots and find the first failing commit. Try an interactive demo of the open-source CLI.', home)

await page('docs', 'docs.html', 'Documentation — GhostBranch', 'Record, compare and investigate browser regressions. Explore the CLI, flow format and privacy options.', markup)

await cp('node_modules/pixelmatch/index.js', out + '/pixelmatch.js')
await cp('node_modules/pixelmatch/LICENSE', out + '/pixelmatch-license.txt')
await cp('web/commands.js', out + '/commands.js')
await page('playground', 'playground.html', 'Playground — GhostBranch', 'Compare screenshots in your browser or build a command for your local project.', await read('web/playground.html'))

await mkdir(out + '/studio', { recursive: true })
for (const file of ['runner.js', 'sources.js', 'report.js', 'driver.js', 'style.css']) await cp('web/studio/' + file, out + '/studio/' + file)
// Only this isolated frame may execute the HTML supplied for a comparison.
// The host keeps the strict script and style policy used by the public site.
const driver = (await read('web/studio/driver.js')).replace('export function', 'function')
const engine = driver + '\n' + await read('web/studio/frame.js')
await writeFile(out + '/studio/frame.html', `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>Isolated preview</title></head><body>
<script>${engine}</script></body></html>`)
const sky = 'data:image/png;base64,' + landscape().toString('base64')
const [base, styled, broken] = checkoutPages(await read('examples/checkout/index.html'))
  .map(html => html.replace('sky.png', sky))
await writeFile(out + '/studio/sample.json', JSON.stringify([
  { name: 'Working checkout', html: base },
  { name: 'Button refresh', html: styled },
  { name: 'Discount field', html: broken }
]))
await page('studio', 'studio.html', 'Studio — GhostBranch', 'Record and replay a journey against two HTML versions in your browser. Compare results and trace a failing check.', await read('web/studio.html'))
await cp('web/fullstack', out + '/fullstack', { recursive: true })
await cp('node_modules/@webcontainer/api/dist', out + '/fullstack/runtime', {
  recursive: true, filter: path => !path.endsWith('.ts')
})
await cp('node_modules/@webcontainer/api/LICENSE', out + '/fullstack/runtime/LICENSE.txt')
await page('fullstack', 'fullstack/index.html', 'Full-stack Studio — GhostBranch', 'Build two GitHub commits of a Node app in your browser and compare the rendered pages and API results.', await read('web/fullstack.html'))
