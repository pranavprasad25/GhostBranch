import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ancestry, journey, resources } from '../../web/studio/sources.js'

const base = 'a'.repeat(40), branch = 'b'.repeat(40), parent = 'c'.repeat(40), head = 'd'.repeat(40)
const chain = [{ sha: head, parents: [{ sha: parent }, { sha: branch }] }, { sha: parent, parents: [{ sha: base }] }]
assert.deepEqual(ancestry(base, head, chain), [base, parent, head])
assert.throws(() => ancestry(branch, head, chain))
assert.throws(() => journey({ steps: [{ action: 'goto', path: '/other' }] }))
await assert.rejects(resources({ asset: async () => '' }, ['https://example.org/script.js']))
await assert.rejects(resources({ asset: async () => '' }, ['../outside.js']))

export async function checkStudio(page, root) {
  const wait = selector => page.waitForSelector(selector)
  const click = selector => page.locator(selector).click()
  const text = selector => page.innerText(selector)
  const download = async selector => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(selector)])
    return readFile(await file.path(), 'utf8')
  }
  async function fits() {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 890 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Studio overflow at ' + width)
    }
  }
  await page.goto(root + 'studio.html')
  await wait('#run')
  await fits()
  const first = page.frameLocator('#left-app iframe')
  assert.equal(await first.locator('body').evaluate(() => window.origin), 'null')
  assert.equal(await page.getAttribute('#left-app iframe', 'sandbox'), 'allow-scripts')
  await click('#run')
  await wait('#trace')
  assert.equal(await text('#observed-left'), '₹800')
  assert.equal(await text('#observed-right'), '₹1,000')
  await click('#back')
  assert.match(await text('#caption'), /Step 4/)
  await click('#network summary')
  assert.match(await text('#left-calls'), /GET 200/)
  await page.locator('#steps-list .row[aria-current=true]').press('ArrowRight')
  assert.match(await text('#caption'), /Step 5/)
  await click('#inspect')
  await wait('#surface[data-view=wipe]')
  await page.keyboard.press('=')
  assert.match(await text('#fit'), /%$/)
  await page.keyboard.press('-')
  assert.equal(await text('#fit'), 'Fit')
  await page.keyboard.press('=')
  await page.keyboard.press('0')
  assert.ok(await page.isDisabled('#smaller'))
  assert.ok(await page.isVisible('#inspector[open]'))
  await click('#dismiss')
  await click('#toggle-diff')
  await wait('#pixel-image')
  await click('#inspect')
  await wait('#surface[data-view=diff]')
  await page.keyboard.press('Escape')
  await click('#toggle-diff')
  await click('#trace')
  await wait('#run')
  assert.match(await text('#conclusion'), /Discount field/)
  const report = JSON.parse(await download('#export'))
  assert.deepEqual(report.verification.map(v => v.status), ['passed', 'passed', 'failed'])
  assert.equal(report.steps[0].percent, 0)
  assert.ok(report.steps[1].percent > 0)
  assert.equal(report.steps[4].status, 'Regression')
  const html = await download('#html')
  assert.match(html, /data:image\/png;base64,/)
  assert.doesNotMatch(html, /<script|<iframe/i)
  assert.match(html, /₹800/)
  const offline = await page.context().newPage()
  const requests = []
  await offline.route('**/*', route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await offline.setContent(html)
  assert.equal(await offline.locator('section').count(), 5)
  assert.equal(await offline.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(9, 10, 20)')
  await offline.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())))
  assert.deepEqual(requests, [])
  await offline.close()
  await fits()
  console.log('Live checkout, isolated origins, pixel diff, repeated history and both report exports passed')

  const file = (name, contents) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(contents) })
  const site = value => [
    file('index.html', '<link rel="stylesheet" href="main.css"><input type="password"><h2 id="output">Ready</h2><button id="buy">Buy</button><script src="app.js"></script>'),
    file('main.css', 'h2 { color: blue } body { min-height: 1800px }'),
    file('app.js', `document.querySelector('#buy').onclick = () => { document.querySelector('#output').textContent = '${value}' }`)
  ]
  await click('[data-source=files]')
  await fits()
  await page.setInputFiles('#base-file', site('In stock'))
  await page.setInputFiles('#head-file', site('Sold out'))
  await click('#load')
  await wait('#custom:enabled')
  assert.match(await text('#progress'), /trust/)
  await page.check('#trusted')
  await click('#load')
  await wait('#run')
  await click('#record')
  await wait('#pick')
  await first.locator('input').fill('private-marker')
  await first.locator('#buy').click()
  await page.frameLocator('#right-app iframe').getByText('Sold out').waitFor()
  await click('#pick')
  await first.locator('#output').click()
  await wait('#pick[aria-pressed=false]')
  await page.locator('#left-app iframe').hover()
  await page.mouse.wheel(0, 180)
  const follower = await (await page.locator('#right-app iframe').elementHandle()).contentFrame()
  await follower.waitForFunction(() => scrollY > 0)
  await click('#stop')
  await wait('#trace')
  assert.equal(await text('#observed-left'), 'In stock')
  assert.equal(await text('#observed-right'), 'Sold out')
  const flow = await download('#save-flow')
  assert.doesNotMatch(flow, /private-marker/)
  assert.deepEqual(JSON.parse(flow).steps.map(s => s.action), ['goto', 'click', 'expectText', 'scroll'])
  await page.setInputFiles('#import-flow', file('flow.json', '{'))
  await page.waitForFunction(() => document.getElementById('progress').textContent.includes('Invalid flow'))
  await page.setInputFiles('#import-flow', file('flow.json', flow))
  await page.waitForFunction(() => document.getElementById('progress').textContent.includes('step 3'))
  await wait('#trace')
  console.log('Local HTML, JS and CSS, recording, live mirroring, private input exclusion and flow round trip passed')

  await click('[data-source=github]')
  await fits()
  await page.fill('#repo', 'bad repo')
  await page.fill('#from', 'main')
  await page.check('#trusted')
  await click('#load')
  await wait('#custom:enabled')
  assert.match(await text('#progress'), /public GitHub repository/)

  const boundaries = await page.evaluate(async () => {
    const { boundary } = await import('./studio/runner.js')
    const pass = { status: 'passed' }, fail = { status: 'failed', actual: 'No' }
    return [[pass, fail], [fail, fail], [pass, fail, pass], [pass, {status: 'unstable'}, fail],
      [pass, {status: 'error'}, fail], [pass, fail, { ...fail, actual: 'Maybe' }]].map(boundary)
  })
  assert.deepEqual(boundaries, [1, -1, -1, -1, -1, -1])
  await checkPublicProject(page.context(), root, file('flow.json', flow))
}

// Test CORS requests and immutable asset resolution without contacting GitHub.
async function checkPublicProject(context, root, flow) {
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const api = 'https://api.github.com/repos/sample/site'
  const raw = 'https://raw.githubusercontent.com/sample/site/'
  const urls = new Map([
    [api + '/commits/base?per_page=1', JSON.stringify({ sha: base })],
    [api + '/commits/main?per_page=1', JSON.stringify({ sha: head })],
    [api + '/compare/' + base + '...' + head + '?per_page=40', JSON.stringify({ commits: chain })]
  ])
  for (const sha of [base, parent, head]) {
    const dir = raw + sha + '/store/'
    urls.set(dir + 'index.html', '<h2 id="output"></h2><button id="buy">Buy</button><script src="./buy.js"></script>')
    urls.set(dir + 'buy.js', `document.querySelector('#buy').onclick = () => { document.querySelector('#output').textContent = '${sha === head ? 'Sold out' : 'In stock'}' }`)
  }
  const unexpected = []
  await page.route('**/*', route => {
    const request = route.request()
    const url = request.url()
    if (url.startsWith(root)) return route.continue()
    if (request.method() !== 'GET' || !urls.has(url) || request.headers().authorization) {
      unexpected.push(url)
      return route.abort()
    }
    const body = urls.get(url)
    urls.delete(url)
    return route.fulfill({ body, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.goto(root + 'studio.html')
  await page.click('[data-source=github]')
  await page.fill('#repo', 'sample/site')
  await page.fill('#path', 'store/index.html')
  await page.fill('#from', 'base')
  await page.check('#with-history')
  await page.check('#trusted')
  await page.click('#load')
  await page.waitForSelector('#run')
  await page.setInputFiles('#import-flow', flow)
  await page.click('#trace')
  await page.waitForSelector('#run')
  assert.match(await page.innerText('#conclusion'), /First failing version · dddddddd/)
  assert.deepEqual(unexpected, [])
  assert.equal(urls.size, 0)
  await page.close()
  console.log('Public project requests, linked assets, commit attribution and inconclusive cases passed')
}
