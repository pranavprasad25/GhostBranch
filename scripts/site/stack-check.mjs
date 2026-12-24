import assert from 'node:assert/strict'
import { repository, route, directory, commands, filesIn, example, commitLink } from '../../web/fullstack/github.js'

const blob = { type: 'blob', size: 24, path: 'app/package.json', mode: '100644', sha: 'a'.repeat(40) }
const files = (...more) => filesIn({ tree: [blob, ...more.map(item => ({ ...blob, ...item }))] }, 'app')
assert.equal(repository('https://github.com/somebody/store.git/'), 'somebody/store')
assert.throws(() => commitLink('somebody/store', 'other/path'))
assert.throws(() => commitLink('https://example.org/repo', blob.sha))
for (const bad of ['https://user@github.com/name/site', 'http://example.org/one/two', 'one/two/three', 'me/..']) {
  assert.throws(() => repository(bad))
}
for (const bad of ['root/../other', '..', 'app/__proto__', 'app\\server']) assert.throws(() => directory(bad))
for (const bad of ['//other.org', '/foo#bar', '/a?b', '/\\test', 'invalid']) assert.throws(() => route(bad))
assert.equal(files({ path: 'app/.env' }, { path: 'app/.npmrc' }, { path: 'other/config' }).length, 1)
for (const bad of [{ size: 4000001 }, { mode: '120000' }, { type: 'commit' }, { path: 'app/../outside' }]) {
  assert.throws(() => files(bad))
}
assert.throws(() => filesIn({truncated: true}, ''))
assert.throws(() => filesIn({tree:[blob]}, 'other'))
const scripts = { dev:'dev', start:'serve', build:'build' }
const manifest = { scripts, dependencies: { example:'1' } }
assert.deepEqual(commands({manifest, tree:{'package-lock.json':{}}}, 'auto'), {
  steps: [['ci','--no-audit','--no-fund'],['run','build']], launch: ['start']
})
assert.equal(commands({manifest, tree:{}}, 'dev').steps[0][0], 'install')
assert.deepEqual(commands({manifest:{scripts:{dev:'run'}}, tree:{}}, 'auto').launch, ['run','dev'])
assert.throws(() => commands({manifest:{},tree:{}},'auto'))

export async function checkStack(page, root) {
  await page.goto(root + 'fullstack/index.html')
  await page.waitForSelector('#inputs:enabled')
  assert.equal(await page.evaluate(() => crossOriginIsolated), true)
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), root + 'fullstack/')
  await page.fill('#repository', 'not a github url')
  await page.click('#find button')
  assert.match(await page.innerText('#progress'), /public github.com/)
  await page.click('#example')
  await page.click('#compare')
  assert.match(await page.innerText('#progress'), /trust/)
  await page.check('#trust')
  await page.click('#swap')
  assert.equal(await page.inputValue('#base'), example.commits[0].sha)
  assert.equal(await page.getAttribute('#base-link', 'href'), 'https://github.com/' + example.repo + '/commit/' + example.commits[0].sha)
  await page.locator('#base').evaluate(select => {
    select.add(new Option('Unknown', 'f'.repeat(40), false, true))
    select.dispatchEvent(new Event('input', { bubbles: true }))
  })
  assert.equal(await page.getAttribute('#base-link', 'href'), null)
  await page.click('#example')
  assert.equal(await page.isChecked('#trust'), false)
  await page.click('#settings summary')
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 860 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Full-stack overflow at ' + width)
  }
  await page.fill('#api', '//other.example/data')
  await page.check('#trust')
  await page.click('#compare')
  await page.waitForSelector('#inputs:enabled')
  assert.match(await page.innerText('#progress'), /local path/)
  await page.fill('#repository', 'another/app')
  assert.equal(await page.isVisible('#selected'), false)
  await page.click('a[href="../studio.html"]')
  await page.waitForSelector('#run')
  assert.equal(await page.evaluate(() => crossOriginIsolated), false)
  console.log('Full-stack isolation scope, project selection, file limits, build plans and input checks passed')
}
