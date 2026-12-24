import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { example } from '../../web/fullstack/github.js'

// Feed a synthetic private repository to the browser. An opt-in live run
// still builds both real storefronts in WebContainers, without user data.
export async function checkPrivate(browser, root, live = false, configured = true) {
  const page = await browser.newPage({reducedMotion:'reduce',serviceWorkers:live?'allow':'block'})
  page.setDefaultTimeout(20000)
  const origin = new URL(root).origin
  const key = 'github_pat_' + randomBytes(20).toString('hex')
  let signedOut = false
  const calls = [], issues = []
  const blobs = new Map()
  const trees = {}
  for (const [i,c] of example.commits.entries()) {
    const tree = []
    for (const file of ['store.css','store.html','build.mjs','server.mjs','package.json']) {
      let contents = await readFile('examples/fullstack/' + file,'utf8')
      if (i === 1 && file === 'server.mjs') contents = contents.replace('const shipping = 75','const shipping = 0')
      const sha = randomBytes(20).toString('hex')
      blobs.set(sha,contents)
      tree.push({sha,mode:'100644',type:'blob',path:file,size:Buffer.byteLength(contents)})
    }
    trees[c.sha] = { tree, truncated:false }
  }
  const repos = [
    { id: 41, full_name: 'demo/.github', private: true },
    { id: 42, full_name: 'demo/hidden', private: true },
    { id: 43, full_name: 'demo/public', private: false }
  ]
  const commits = example.commits.map(c=>({sha:c.sha,commit:{message:c.title,author:{date:'2026-12-24'}}}))
  page.on('pageerror', e=>issues.push(e.message))
  page.on('request', req=>{
    if (req.url().includes(key) || req.postData()?.includes(key) ||
      (req.headers().authorization?.includes(key) && new URL(req.url()).origin !== 'https://api.github.com')) issues.push('Unexpected credential destination')
    if (req.url().startsWith('https://raw.githubusercontent.com/')) issues.push('Private file requested from public origin')
  })
  try {
    if (!live) {
      await page.route(root + 'fullstack/index.html', async route => {
        const response = await route.fetch()
        const body = (await response.text()).replace('<body ', '<body data-private-studio ')
        await route.fulfill({response,body,headers:{...response.headers(),'cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'credentialless'}})
      })
    }
    await page.route(origin + '/api/github', route => {
      const req = route.request()
      const { action, id, object } = req.postDataJSON()
      calls.push(action)
      if (action === 'session') return route.fulfill({json:{configured,login:configured?'tester':null,slug:configured?'studio':null}})
      if (action === 'logout') { signedOut=true;return route.fulfill({json:{signedOut:true}}) }
      if (action === 'repos') return route.fulfill({json:repos})
      if (id !== 42) return route.abort()
      if (action === 'commits') return route.fulfill({json:commits})
      if (action === 'tree') return route.fulfill({json:trees[object]})
      if (action === 'blob') return route.fulfill({body:blobs.get(object),contentType:'application/octet-stream'})
      return route.abort()
    })
    await page.route('https://api.github.com/**', route => {
      const req = route.request()
      if (configured || req.headers().authorization !== 'Bearer ' + key) {
        issues.push('Unexpected private API request')
        return route.abort()
      }
      const url = new URL(req.url())
      const data = url.pathname === '/user' ? {login:'tester'} : url.pathname === '/user/repos' ? repos :
        url.pathname === '/repositories/42/commits' ? commits : undefined
      if (!data) return route.abort()
      return route.fulfill({json:data,headers:{'Access-Control-Allow-Origin':origin}})
    })
    await page.goto(root + 'fullstack/index.html')
    if (!configured) {
      await page.fill('#access-key', key)
      await page.click('#token-access button')
    }
    await page.waitForSelector('#private-repo option[value="42"]',{state:'attached'})
    assert.deepEqual(await page.locator('#private-repo option').allTextContents(),
      ['Select a repository…', 'demo/.github', 'demo/hidden'])
    assert.equal(await page.inputValue('#access-key'),'')
    assert.equal(await page.innerText('#identity'),'@tester')
    await page.selectOption('#private-repo','42')
    await page.waitForSelector('#selected')
    assert.equal(await page.inputValue('#base'),example.commits[1].sha)
    assert.equal(await page.inputValue('#head'),example.commits[0].sha)
    assert.equal(await page.getAttribute('#base-link','href'),'https://github.com/demo/hidden/commit/' + example.commits[1].sha)
    for (const width of [320,390,768,1366]) {
      await page.setViewportSize({width,height:900})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Private picker overflow at ' + width)
    }
    if (live) {
      await page.click('#settings summary')
      await page.fill('#api',example.api)
      await page.check('#trust')
      await page.click('#compare')
      let previous
      const start = Date.now()
      while (await page.isVisible('#stop')) {
        const stage = await page.locator('.builds').innerText()
        if (stage !== previous) console.log(stage.replaceAll('\n',' '))
        previous = stage
        if (Date.now() - start > 800000) throw Error('Timed out')
        await page.waitForTimeout(1000)
      }
      assert.equal(await page.innerText('#verdict'),'Differences found', await page.innerText('#progress'))
      assert.match(await page.innerText('#evidence'), /₹800/)
      assert.match(await page.innerText('#evidence'), /₹875/)
      assert.equal(calls.filter(c=>c==='tree').length,2)
      assert.equal(calls.filter(c=>c==='blob').length,10)
    }
    await page.click('#sign-out')
    await page.waitForSelector('#inputs:enabled')
    assert.equal(await page.isVisible('#selected'),false)
    assert.equal(await page.locator('#private-repo option, #base option, #head option').count(),0)
    assert.equal(await page.getAttribute('#base-link','href'),null)
    assert.equal(await page.evaluate(()=>document.body.innerText.includes('demo/hidden')),false)
    assert.ok(!await page.evaluate(needle=>JSON.stringify([localStorage,sessionStorage]).includes(needle),key))
    assert.equal(signedOut,configured)
    assert.deepEqual(issues,[])
    console.log('Private picker, commit selection, scope checks and disconnect passed', {live,configured})
  }finally{await page.close()}
}
