import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes, createHash } from 'node:crypto'
import { createHandler, endpoint } from '../api/github.js'
import { commits, project } from '../web/fullstack/github.js'

const origin = 'https://studio.example'
const env = {
  GB_ORIGIN: origin, GB_APP_SLUG: 'demo', GB_CLIENT_ID: 'client',
  GB_CLIENT_SECRET: randomBytes(16).toString('hex'),
  GB_SESSION_KEY: randomBytes(32).toString('hex')
}
const token = 'ghu_' + randomBytes(20).toString('hex')
const object = 'a'.repeat(40)

async function invoke(handler, body, cookie, path = '', source = origin) {
  const req = { url: '/api/github' + path, method: body ? 'POST' : 'GET', body,
    headers: { cookie, host: new URL(origin).host, origin: source, 'content-type': 'application/json' } }
  const res = {
    headers: {}, setHeader(k,v) { this.headers[k] = v },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers) },
    end(value) { this.data = value }
  }
  await handler(req,res)
  assert.equal(res.headers['Cache-Control'], 'private, no-store')
  for (const secret of [token, env.GB_CLIENT_SECRET, env.GB_SESSION_KEY]) assert.ok(!JSON.stringify(res).includes(secret))
  return res
}

test('GitHub App authorization binds state, callback and PKCE, filters reads and revokes on logout', async () => {
  const calls = []
  const handler = createHandler(env, async (url, options) => {
    assert.equal(options.redirect, 'error')
    calls.push(url)
    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(options.body.get('client_secret'), env.GB_CLIENT_SECRET)
      assert.equal(options.body.get('redirect_uri'), origin + '/api/github')
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), params.get('code_challenge'))
      return Response.json({ access_token: token, expires_in: 28800 })
    }
    if (options.method === 'DELETE') {
      assert.equal(url, 'https://api.github.com/applications/client/token')
      assert.equal(JSON.parse(options.body).access_token, token)
      return new Response(null, { status: 204 })
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + token)
    if (url.endsWith('/user')) return Response.json({ login: 'ghost' })
    if (url.includes('/user/repos?')) return Response.json([
      {id:1,full_name:'ghost/demo',private:true,secret:'omitted'}, {id:2,full_name:'ghost/public',private:false}])
    if (url.includes('/commits?')) return Response.json([{sha:object,commit:{message:'Title\nBody',author:{date:'2026-01-01'}}}])
    if (url.includes('/git/trees/')) return Response.json({truncated:false,tree:[{sha:object,type:'blob',mode:'100644',path:'package.json',size:2}]})
    if (url.endsWith('/git/blobs/' + object)) {
      assert.equal(options.headers.Accept, 'application/vnd.github.raw+json')
      return new Response('{}')
    }
    return new Response(token, {status:401})
  })
  const started = await invoke(handler, null, '', '?login=1')
  const params = new URL(started.headers.Location).searchParams
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.equal(params.has('scope'), false)
  const login = started.headers['Set-Cookie'].split(';')[0]
  assert.ok(!login.includes(params.get('state')))
  assert.match(login, /^__Host-gb-login=[A-Za-z0-9_-]+$/)
  const cb = '?code=example&state=' + params.get('state')
  const invalid = await invoke(handler, null, login, cb + 'wrong')
  assert.ok(invalid.headers.Location.endsWith('#auth-error'))
  assert.equal(calls.length, 0)
  const beforeSignIn = Date.now()
  const signed = await invoke(handler, null, login, cb)
  assert.equal(signed.status, 303)
  const cookie = signed.headers['Set-Cookie'][1]
  assert.match(cookie, /HttpOnly; Secure; Path=\/; SameSite=Strict; Max-Age=3600/)
  const session = cookie.split(';')[0]
  const read = async (action, params = {}, signal, size) => {
    const result = await invoke(handler, {action,id:1,...params}, session)
    assert.equal(result.status, 200)
    return size === undefined ? JSON.parse(result.data) : result.data
  }
  const { expiresAt, ...identity } = await read('session')
  assert.deepEqual(identity, {configured:true,login:'ghost',slug:'demo'})
  assert.ok(expiresAt >= beforeSignIn + 3600000 && expiresAt <= Date.now() + 3600000)
  assert.deepEqual(await read('repos',{page:1}), [{id:1,full_name:'ghost/demo'}])
  assert.ok(calls.includes('https://api.github.com/user/repos?visibility=private&sort=updated&per_page=100&page=1'))
  const signal = AbortSignal.timeout(5000)
  const items = await commits('ghost/demo',1,signal,read)
  assert.equal(items[0].title,'Title')
  const source = await project('ghost/demo',items[0].sha,'',signal,()=>{},new Map(),read)
  assert.deepEqual(source.manifest,{})
  assert.ok(!JSON.stringify(source).includes(token))
  assert.ok(calls.includes('https://api.github.com/repositories/1/git/blobs/' + object))
  assert.ok(calls.includes('https://api.github.com/repositories/1/git/trees/' + object + '?recursive=1'))
  assert.ok(calls.includes('https://api.github.com/repositories/1/commits?per_page=30&page=1'))
  const damaged = session.replace(/=./, prefix => prefix === '=A' ? '=B' : '=A')
  assert.equal((await invoke(handler,{action:'repos',page:1},damaged)).status,401)
  assert.equal((await invoke(handler,{action:'repos',page:1},session,'','https://example.com')).status,403)
  const offline = createHandler(env, async () => { throw Error('GitHub unavailable') })
  const failure = await invoke(offline, { action: 'logout' }, session)
  assert.equal(failure.status, 502)
  assert.match(failure.headers['Set-Cookie'], /Max-Age=0/)
  const logout = await invoke(handler,{action:'logout'},session)
  assert.equal(logout.status, 200)
  assert.match(logout.headers['Set-Cookie'],/Max-Age=0/)
  assert.equal(calls.at(-1),'https://api.github.com/applications/client/token')
})

test('Reloading preserves the original session deadline and expired cookies cannot read private data', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const calls = []
  const handler = createHandler(env, async url => {
    calls.push(url)
    if (url === 'https://github.com/login/oauth/access_token') return Response.json({ access_token: token, expires_in: 60 })
    if (url === 'https://api.github.com/user') return Response.json({ login: 'ghost' })
    return new Response(null, { status: 401 })
  })
  const start = await invoke(handler, null, '', '?login=1')
  const state = new URL(start.headers.Location).searchParams.get('state')
  const signed = await invoke(handler, null, start.headers['Set-Cookie'].split(';')[0], '?code=demo&state=' + state)
  const cookie = signed.headers['Set-Cookie'][1].split(';')[0]
  const session = async () => JSON.parse((await invoke(handler, { action: 'session' }, cookie)).data)
  const expiresAt = now + 60000
  assert.equal((await session()).expiresAt, expiresAt)
  now = expiresAt - 1
  assert.equal((await session()).expiresAt, expiresAt)
  now = expiresAt
  assert.deepEqual(await session(), { configured: true, login: null, slug: 'demo', expiresAt: null })
  const blocked = await invoke(handler, { action: 'repos', page: 1 }, cookie)
  assert.equal(blocked.status, 401)
  assert.match(blocked.headers['Set-Cookie'], /Max-Age=0/)
  assert.equal(calls.length, 2)
})

test('No missing credentials, unrecognized operations, cross-origin or arbitrary path access', async () => {
  const handler = createHandler({GB_ORIGIN:origin}, () => assert.fail('Unexpected GitHub request'))
  const session = await invoke(handler, { action: 'session' })
  assert.equal(session.status, 200)
  assert.deepEqual(JSON.parse(session.data), { configured: false, login: null, slug: null, expiresAt: null })
  assert.equal((await invoke(handler,{action:'blob',id:1,object})).status,401)
  for (const args of [{action:'other',id:1},{action:'repos',page:-1},{action:'commits',id:'../owner',page:1},
    {action:'tree',id:42,object:'main'}, {action:'blob',id:1,object:'https://example.org'}]) {
    assert.throws(() => endpoint(args))
  }
})
