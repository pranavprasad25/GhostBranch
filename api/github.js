// This function is deployed only on the dedicated Studio origin. The Pages
// build never contains it. All private data endpoints use same-origin POST.
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto'

// Public cookie names also bind each encrypted value to its intended use.
const loginCookieName = '__Host-gb-login'
const sessionCookieName = '__Host-gb-session'
const github = 'https://api.github.com'
const authURL = 'https://github.com/login/oauth/'
const nonce = () => randomBytes(32).toString('base64url')
const fail = status => { throw Object.assign(Error('Request rejected'), { status }) }

function cookie(name, data, seconds, key) {
  let value = ''
  if (seconds) {
    const iv = randomBytes(12)
    const enc = createCipheriv('aes-256-gcm', key, iv)
    enc.setAAD(Buffer.from(name))
    const body = JSON.stringify({ ...data, until: Date.now() + seconds * 1000 })
    value = Buffer.concat([iv, enc.update(body), enc.final(), enc.getAuthTag()]).toString('base64url')
  }
  const site = name === loginCookieName ? 'Lax' : 'Strict'
  return name + '=' + value + '; HttpOnly; Secure; Path=/; SameSite=' + site + '; Max-Age=' + seconds
}

function readCookie(header, name, key) {
  const pair = header?.split(/;\s*/).find(part => part.startsWith(name + '='))
  if (!pair || pair.length > 4096) return
  try {
    const bytes = Buffer.from(pair.slice(name.length + 1), 'base64url')
    const dec = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
    dec.setAAD(Buffer.from(name))
    dec.setAuthTag(bytes.subarray(-16))
    const plain = Buffer.concat([dec.update(bytes.subarray(12, -16)), dec.final()])
    const data = JSON.parse(plain.toString())
    if (data.until > Date.now()) return data
  } catch { /* Invalid cookies have no authority. */ }
}

function number(value) {
  if (!Number.isSafeInteger(value) || value < 1) fail(400)
  return value
}
function sha(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{40}$/.test(value)) fail(400)
  return value
}

// Accept only known operations, numeric repository IDs and pinned Git object
// IDs. Never accept a URL, arbitrary headers or a raw path from the caller.
export function endpoint({ action, id, page, object }) {
  const url = new URL(github)
  if (action === 'repos') {
    url.pathname = '/user/repos'
    url.search = 'visibility=private&sort=updated&per_page=100'
    url.searchParams.set('page', number(page))
  } else {
    const root = '/repositories/' + number(id)
    if (action === 'commits') {
      url.pathname = root + '/commits'
      url.searchParams.set('per_page', '30')
      url.searchParams.set('page', number(page))
    } else if (action === 'tree') {
      url.pathname = root + '/git/trees/' + encodeURIComponent(sha(object))
      url.searchParams.set('recursive', '1')
    } else if (action === 'blob') {
      url.pathname = root + '/git/blobs/' + encodeURIComponent(sha(object))
    } else fail(400)
  }
  return url
}

async function consume(response, limit) {
  if (!response.ok) fail([401,403,404,409,429].includes(response.status) ? response.status : 502)
  const chunks = []
  let length = 0
  if (Number(response.headers.get('content-length')) > limit) fail(413)
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > limit) fail(413)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function createHandler(env, send = fetch) {
  const origin = env.GB_ORIGIN || 'https://ghostbranch-studio-pranav.vercel.app'
  const callback = origin + '/api/github'
  const home = origin + '/fullstack/index.html'
  const id = env.GB_CLIENT_ID, secret = env.GB_CLIENT_SECRET, slug = env.GB_APP_SLUG
  const key = Buffer.from(env.GB_SESSION_KEY || '', 'hex')
  const configured = Boolean(id && secret && /^[a-z0-9-]+$/.test(slug || '') && key.length === 32)
  async function call(url, options) {
    return send(url, { redirect: 'error', signal: AbortSignal.timeout(20000), ...options })
  }
  async function read(url, token, raw = false) {
    if (url.origin !== github || url.username || url.password) fail(400)
    const headers = {
      Authorization: 'Bearer ' + token, 'User-Agent': 'GhostBranch-Studio',
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'
    }
    const body = await consume(await call(url.href, { headers }), raw ? 4000000 : 6000000)
    return raw ? body : JSON.parse(body.toString())
  }
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
    const url = new URL(req.url, origin)
    const redirect = target => { res.writeHead(303, { Location: target }); res.end() }
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    try {
      if (req.headers.host !== new URL(origin).host) fail(403)
      if (req.method === 'GET' && configured) {
        if (url.searchParams.get('login') === '1') {
          const state = nonce(), verifier = nonce()
          res.setHeader('Set-Cookie', cookie(loginCookieName, { state, verifier }, 600, key))
          const query = new URLSearchParams({ client_id: id, redirect_uri: callback, state,
            code_challenge: createHash('sha256').update(verifier).digest('base64url'),
            code_challenge_method: 'S256', allow_signup: 'false' })
          return redirect(authURL + 'authorize?' + query)
        }
        const login = readCookie(req.headers.cookie, loginCookieName, key)
        const code = url.searchParams.get('code')
        const expired = cookie(loginCookieName, {}, 0, key)
        res.setHeader('Set-Cookie', expired)
        if (!login || login.state !== url.searchParams.get('state') || !code || code.length > 512) {
          return redirect(home + '#auth-error')
        }
        const exchange = await call(authURL + 'access_token', {
          method: 'POST', headers: { Accept: 'application/json' },
          body: new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: callback,
            code, code_verifier: login.verifier })
        })
        const { access_token: token, expires_in: ttl } = JSON.parse((await consume(exchange, 20000)).toString())
        if (typeof token !== 'string' || !token.startsWith('ghu_')) return redirect(home + '#auth-error')
        const user = await read(new URL('/user', github), token)
        const seconds = Number.isSafeInteger(ttl) ? Math.min(ttl, 3600) : 3600
        res.setHeader('Set-Cookie', [expired, cookie(sessionCookieName, { token, login: user.login }, seconds, key)])
        return redirect(home)
      }

      if (req.method !== 'POST') fail(405)
      if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') fail(403)
      if (!req.body || typeof req.body !== 'object' || JSON.stringify(req.body).length > 1024) fail(400)
      const { action } = req.body
      const session = configured && readCookie(req.headers.cookie, sessionCookieName, key)
      if (action === 'session') return json(200, {
        configured, login: session?.login || null, slug: configured ? slug : null, expiresAt: session?.until ?? null
      })
      if (action === 'logout') {
        res.setHeader('Set-Cookie', cookie(sessionCookieName, {}, 0, key))
        if (session) {
          const result = await call(github + '/applications/' + encodeURIComponent(id) + '/token', {
            method: 'DELETE', headers: { 'User-Agent': 'GhostBranch-Studio', 'Content-Type': 'application/json',
              Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
            body: JSON.stringify({ access_token: session.token })
          })
          if (!result.ok && result.status !== 404) fail(502)
        }
        return json(200, { signedOut: true })
      }
      if (!session) fail(401)
      const result = await read(endpoint(req.body), session.token, action === 'blob')
      if (action === 'blob') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
        return res.end(result)
      }
      if (action === 'repos') return json(200, result.filter(r => r.private).map(r => ({ id: r.id, full_name: r.full_name })))
      if (action === 'commits') return json(200, result.map(({ sha, commit }) => ({
        sha, commit: { message: commit.message.split('\n')[0].slice(0, 100), author: { date: commit.author?.date } }
      })))
      const tree = result.tree.map(({ sha, path, mode, type, size }) => ({ sha, path, mode, type, size }))
      if (JSON.stringify(tree).length > 3900000) fail(413)
      return json(200, { truncated: result.truncated, tree })
    } catch (error) {
      if (req.method === 'GET' && configured && req.headers.host === new URL(origin).host) return redirect(home + '#auth-error')
      const status = [400,401,403,404,405,409,413,429].includes(error.status) ? error.status : 502
      if (status === 401) res.setHeader('Set-Cookie', cookie(sessionCookieName, {}, 0, key))
      return json(status, { error: 'GitHub request unavailable' })
    }
  }
}

export default createHandler(process.env)
