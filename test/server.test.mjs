import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { serve, webRoot, localOrigin } from '../dist/server.js'
import { temporary } from '../dist/git.js'

test('only bare loopback origins can be compared', () => {
  assert.equal(localOrigin('http://localhost:8000/'), 'http://localhost:8000')
  for (const url of ['http://example.com', 'https://localhost/abc', 'http://x@localhost', 'file:///file']) {
    assert.throws(() => localOrigin(url))
  }
})

test('loopback hosting handles deep links, rejects dotfiles and follows no escaping links', () =>
  temporary(async dir => {
    const root = join(dir, 'web')
    await mkdir(root)
    await writeFile(join(dir, 'private.txt'), 'private')
    await writeFile(join(root, '.hidden'), 'hidden')
    await writeFile(join(root, 'index.html'), 'home')
    await mkdir(join(root, 'nested folder'))
    await writeFile(join(root, 'nested folder', 'index.html'), 'nested')
    await symlink(dir, join(root, 'link'), 'junction')
    await symlink(join(root, 'nested folder'), join(root, 'alias'), 'junction')
    await assert.rejects(webRoot(root, 'link'))
    await assert.rejects(webRoot(root, '..'), /inside the checkout/)
    const app = await serve(await webRoot(dir, 'web'), true)
    try {
      const page = await fetch(app.origin + '/deep/link', { headers: { accept: 'text/html' } })
      assert.match(page.headers.get('content-type'), /^text\/html/)
      assert.equal(page.headers.get('cross-origin-resource-policy'), 'same-origin')
      assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
      assert.equal(await page.text(), 'home')
      assert.equal(await (await fetch(app.origin + '/nested%20folder/')).text(), 'nested')
      assert.equal((await fetch(app.origin, { headers: { origin: 'https://example.org' } })).status, 403)
      assert.equal((await fetch(app.origin, { headers: { origin: app.origin } })).status, 200)
      assert.equal((await fetch(app.origin, { method: 'POST' })).status, 405)
      assert.equal((await fetch(app.origin + '/unknown.js')).status, 404)
      for (const path of ['/%2Ehidden', '/..%2fprivate.txt', '/link/private.txt', '/alias/', '/a%5cb', '/file%3astream']) {
        assert.equal((await fetch(app.origin + path, { headers: { accept: 'text/html' } })).status, 403)
      }
    } finally {
      await app.close()
    }
  }))
