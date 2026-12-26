import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { example } from '../../web/fullstack/github.js'

// Feed a synthetic private repository to the browser. An opt-in live run
// still builds both real storefronts in WebContainers, without user data.
export async function checkPrivate(browser, root, live = false) {
  const page = await browser.newPage({reducedMotion:'reduce',serviceWorkers:live?'allow':'block'})
  page.setDefaultTimeout(20000)
  const origin = new URL(root).origin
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
  for (let i = 1; i <= 28; i++) {
    commits.push({sha:i.toString(16).padStart(40,'0'),commit:{message:'Archive entry ' + i}})
  }
  // A moving default branch can repeat a commit across successive pages.
  const older = [commits.at(-1), ...Array.from({length:29}, (_, i) => ({
    sha:(100 + i).toString(16).padStart(40,'0'),commit:{message:'Earlier revision ' + i}
  }))]
  page.on('pageerror', e=>issues.push(e.message))
  page.on('request', req=>{
    if (['api.github.com','raw.githubusercontent.com'].includes(new URL(req.url()).hostname)) {
      issues.push('Private requests must go through the same-origin service')
    }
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
      if (action === 'session') return route.fulfill({json:{
        configured:true,login:signedOut?null:'tester',slug:'studio',expiresAt:signedOut?null:Date.now()+3600000
      }})
      if (action === 'logout') { signedOut=true;return route.fulfill({json:{signedOut:true}}) }
      if (action === 'repos') return route.fulfill({json:repos})
      if (id !== 42) return route.abort()
      if (action === 'commits') return route.fulfill({json:[commits, older][req.postDataJSON().page - 1] || []})
      if (action === 'tree') return route.fulfill({json:trees[object]})
      if (action === 'blob') return route.fulfill({body:blobs.get(object),contentType:'application/octet-stream'})
      return route.abort()
    })
    await page.goto(root + 'fullstack/index.html')
    await page.waitForSelector('#private-repo option[value="42"]',{state:'attached'})
    assert.deepEqual(await page.locator('#private-repo option').allTextContents(),
      ['Select a repository…', 'demo/.github', 'demo/hidden'])
    assert.equal(await page.locator('input[type=password]').count(),0)
    assert.equal(await page.innerText('#identity'),'@tester')
    await page.selectOption('#private-repo','42')
    await page.waitForSelector('#selected')
    assert.equal(await page.inputValue('#base'),example.commits[1].sha)
    assert.equal(await page.inputValue('#head'),example.commits[0].sha)
    assert.equal(await page.getAttribute('#base-link','href'),'https://github.com/demo/hidden/commit/' + example.commits[1].sha)
    await page.check('#trust')
    await page.fill('#commit-filter','ARCHIVE entry 28')
    assert.equal(await page.locator('#base option').count(),3)
    assert.match(await page.innerText('#commit-count'),/^1 of 30 match/)
    await page.fill('#commit-filter','Earlier revision 28')
    await page.click('#older')
    await page.waitForSelector('#inputs:enabled')
    assert.match(await page.innerText('#commit-count'),/^1 of 59 match/)
    assert.equal(await page.locator('#base option').count(),3)
    await page.fill('#commit-filter','missing commit')
    assert.equal(await page.locator('#head option').count(),2)
    await page.click('#older')
    await page.waitForSelector('#inputs:enabled')
    assert.equal(await page.isVisible('#older'),false)
    assert.match(await page.innerText('#progress'),/All commits/)
    assert.ok(await page.isChecked('#trust'))
    assert.equal(await page.inputValue('#base'),example.commits[1].sha)
    assert.equal(await page.inputValue('#head'),example.commits[0].sha)
    await page.fill('#commit-filter',commits[2].sha)
    await page.selectOption('#head',commits[2].sha)
    assert.equal(await page.isChecked('#trust'),false)
    await page.fill('#commit-filter','')
    await page.selectOption('#head',example.commits[0].sha)
    assert.equal(await page.locator('#head option').count(),59)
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
      await page.check('#changes')
      assert.equal(await page.locator('#evidence .matching:visible').count(),0)
      assert.match(await page.locator('#evidence .outputs article:last-child mark').first().innerText(), /875/)
      await page.click('#inspect')
      await page.waitForSelector('#surface[data-view=wipe]')
      await page.click('[data-image=diff]')
      await page.waitForSelector('#surface[data-view=diff]')
      await page.click('#dismiss')
    }
    await page.fill('#commit-filter','private search')
    await page.click('#sign-out')
    await page.waitForSelector('#inputs:enabled')
    assert.equal(await page.isVisible('#selected'),false)
    assert.equal(await page.locator('#private-repo option, #base option, #head option').count(),0)
    assert.equal(await page.getAttribute('#base-link','href'),null)
    assert.equal(await page.inputValue('#commit-filter'),'')
    assert.equal(await page.textContent('#commit-count'),'')
    assert.equal(await page.evaluate(()=>document.body.innerText.includes('demo/hidden')),false)
    assert.ok(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('demo/hidden')))
    assert.equal(signedOut,true)
    assert.deepEqual(issues,[])
    console.log('Private picker, commit selection, scope checks and sign-out passed', {live})
  }finally{await page.close()}
}
