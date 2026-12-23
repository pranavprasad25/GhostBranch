import { createServer, type ServerResponse } from 'node:http'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { contentType } from 'mime-types'

export function localOrigin(input: string): string {
  const u = new URL(input)
  if (!['http:', 'https:'].includes(u.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
      || u.username || u.password || u.href !== u.origin + '/') {
    throw new Error('Use a loopback origin without credentials or paths. Set the initial path in the flow.')
  }
  return u.origin
}

function inside(root: string, file: string) {
  const p = relative(root, file)
  return !isAbsolute(p) && (!p || p.split(sep).every(part => !part.startsWith('.') && !part.includes(':')))
}

export async function webRoot(checkout: string, subdir: string) {
  const root = await realpath(checkout)
  const requested = resolve(root, subdir)
  if (!inside(root, requested)) throw Error('The static site must be inside the checkout')
  const target = await realpath(requested)
  if (!inside(root, target) || !(await lstat(join(target, 'index.html'))).isFile()) {
    throw Error('The static site must be inside the checkout')
  }
  return target
}

// Only directory entries may supply filesystem names. Request components
// select entries by exact match, including on case-insensitive filesystems.
async function lookup(root: string, parts: string[]): Promise<string | 403 | 404> {
  let folder = root
  for (let i = 0; i <= parts.length; i++) {
    const name = parts[i] ?? 'index.html'
    const entries = await readdir(folder, { withFileTypes: true })
    const entry = entries.find(item => item.name === name)
    if (!entry) return 404
    if (entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())) return 403
    const file = await realpath(join(folder, entry.name))
    if (!inside(root, file)) return 403
    if (entry.isFile()) return i >= parts.length - 1 ? file : 404
    folder = file
  }
  return 404
}

function fail(res: ServerResponse, status: number) {
  res.writeHead(status).end()
}

export async function serve(directory: string, spa = false) {
  const root = await realpath(directory)
  const server = createServer(async (req, res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    const { origin, 'sec-fetch-site': site } = req.headers
    if (req.headers.host !== host || (origin !== undefined && origin !== 'http://' + host)
        || (site && site !== 'same-origin' && site !== 'none')) return fail(res, 403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405)
    try {
      const raw = decodeURIComponent((req.url ?? '').split('?')[0]!)
      if (!raw.startsWith('/') || raw.includes('\\') || raw.includes('\0') || raw.includes(':') ||
          raw.split('/').some(segment => segment.startsWith('.'))) return fail(res, 403)
      let actual = await lookup(root, raw.split('/').filter(Boolean))
      if (actual === 404 && spa && req.headers.accept?.includes('text/html')) actual = await lookup(root, [])
      if (typeof actual === 'number') return fail(res, actual)
      const body = await readFile(actual)
      res.writeHead(200, {
        'Content-Type': contentType(extname(actual)) || 'application/octet-stream'
      }).end(body)
    } catch {
      fail(res, 404)
    }
  })
  let host = ''
  await new Promise<void>((ok, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', ok)
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Could not bind a loopback server')
  host = '127.0.0.1:' + addr.port
  return {
    origin: 'http://' + host,
    close: () => new Promise<void>((done, reject) => {
      server.close(error => error ? reject(error) : done())
      server.closeAllConnections()
    })
  }
}
