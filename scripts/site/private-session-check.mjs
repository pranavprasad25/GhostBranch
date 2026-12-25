import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createHandler } from '../../api/github.js'
import { example } from '../../web/fullstack/github.js'

// Exercise the actual login callback, cookies, GitHub proxy and session UI.
// Only the upstream GitHub service is substituted. No account is contacted.
export async function checkSessions(browser, base) {
  let handler, denied = false, revoked = 0
  const revocation = Promise.withResolvers()
  const html = (await readFile('.ghostbranch/site/fullstack/index.html', 'utf8'))
    .replace('<body ', '<body data-private-studio ')
  const server = createServer(async (req, res) => {
    if (req.url === '/fullstack/index.html') {
      return res.writeHead(200, {
        'Content-Type': 'text/html', 'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless'
      }).end(html)
    }
    if (req.url.split('?')[0] !== '/api/github') return res.writeHead(404).end()
    if (req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      req.body = JSON.parse(Buffer.concat(chunks).toString())
    }
    await handler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const home = origin + '/fullstack/index.html'
  const env = {
    GB_ORIGIN: origin, GB_CLIENT_ID: 'fixture', GB_APP_SLUG: 'demo-studio',
    GB_SESSION_KEY: randomBytes(32).toString('hex'), GB_CLIENT_SECRET: randomBytes(20).toString('hex')
  }
  const token = 'ghu_' + randomBytes(20).toString('hex')
  async function github(url, options) {
    const path = new URL(url).pathname
    if (path === '/login/oauth/access_token') return Response.json({ access_token: token, expires_in: 600 })
    if (path === '/user') return Response.json({ login: 'tester' })
    if (path === '/applications/fixture/token' && options.method === 'DELETE') {
      revoked++
      await revocation.promise
      return new Response(null, { status: 204 })
    }
    if (denied) return new Response(null, { status: 401 })
    if (path === '/user/repos') return Response.json([{ id: 42, full_name: 'demo/hidden', private: true }])
    if (path === '/repositories/42/commits') {
      return Response.json(example.commits.map(({ sha, title }) => ({ sha, commit: { message: title } })))
    }
    throw Error('Unexpected GitHub request')
  }
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const issues = []
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) {
        issues.push('Unexpected external request')
        return route.abort()
      }
      if (url.pathname === '/api/github' || url.href === home) return route.continue()
      const response = await context.request.get(base + url.pathname.slice(1))
      return route.fulfill({ response })
    })
    const page = await context.newPage()
    const peer = await context.newPage()
    for (const tab of [page, peer]) {
      tab.setDefaultTimeout(10000)
      tab.on('pageerror', e => issues.push(e.message))
    }
    async function login() {
      const start = await context.request.get(origin + '/api/github?login=1', { maxRedirects: 0 })
      const redirect = new URL(start.headers().location)
      assert.equal(redirect.origin, 'https://github.com')
      const state = redirect.searchParams.get('state')
      await page.goto(origin + '/api/github?code=fixture&state=' + state)
      await page.waitForSelector('#connected')
      assert.equal(await page.evaluate(() => document.cookie), '')
      assert.equal(await page.getAttribute('#manage','href'), 'https://github.com/apps/demo-studio/installations/new')
    }
    async function select(tab) {
      await tab.selectOption('#private-repo', '42')
      await tab.waitForSelector('#selected')
      assert.equal(await tab.innerText('#identity'), '@tester')
    }
    async function cleared(tab) {
      await tab.waitForSelector('#login')
      assert.equal(await tab.innerText('#identity'), '')
      assert.equal(await tab.locator('#private-repo option, #base option, #head option').count(), 0)
      assert.equal(await tab.getAttribute('#base-link', 'href'), null)
      assert.equal(await tab.isVisible('#connected'), false)
    }
    handler = createHandler({ GB_ORIGIN: origin }, github)
    await page.goto(home)
    await page.waitForSelector('#inputs:enabled')
    assert.match(await page.innerText('#account-note'), /unavailable/)
    assert.equal(await page.isVisible('#login'), false)
    assert.equal(await page.locator('input[type=password]').count(), 0)

    handler = createHandler(env, github)
    await login()
    await select(page)
    await peer.goto(home)
    await select(peer)
    // Simulate the three screenshots from a completed private comparison.
    await peer.evaluate(() => {
      document.getElementById('results').hidden = false
      for (const id of ['left-shot', 'right-shot', 'pixels']) {
        document.getElementById(id).src = '../sample/frames/005-baseline.png'
      }
    })
    await peer.click('#inspect')
    await peer.waitForSelector('#inspector[open]')
    assert.ok(await peer.locator('#surface canvas').first().evaluate(canvas => canvas.width > 0))
    await page.click('#sign-out')
    await cleared(peer)
    await peer.waitForSelector('#inspector', { state: 'hidden' })
    await peer.waitForFunction(() => [...document.querySelectorAll('#surface canvas')]
      .every(canvas => !canvas.width && !canvas.height))
    assert.equal(await peer.locator('#visual img[src]').count(), 0)
    assert.equal(await page.isVisible('#stop'), false)
    assert.equal(await page.isVisible('#login'), false)
    assert.equal(await page.isVisible('#selected'), false)
    revocation.resolve()
    await page.waitForSelector('#inputs:enabled')
    await cleared(page)
    assert.equal(revoked, 1)
    assert.equal((await context.cookies()).some(c => c.name.startsWith('__Host-gb-')), false)

    await login()
    await select(page)
    denied = true
    await page.click('#refresh-repos')
    await cleared(page)
    assert.match(await page.innerText('#account-note'), /expired/i)
    denied = false

    // Reopen a ten-minute session with one minute left. Reloading must
    // preserve the original deadline even without another API request.
    await login()
    await peer.clock.install({ time: Date.now() + 9 * 60000 })
    await peer.reload()
    await select(peer)
    await peer.clock.fastForward(61000)
    await cleared(peer)
    assert.match(await peer.innerText('#account-note'), /expired/i)
    assert.deepEqual(issues, [])
    console.log('GitHub callback, HTTP-only cookies, cross-tab image cleanup, revoked access and session expiry passed')
  } finally {
    revocation.resolve()
    await context.close()
    server.closeAllConnections()
    server.close()
  }
}
