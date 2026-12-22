import { createServer, type ServerResponse } from 'node:http'
import { readFile, realpath, stat } from 'node:fs/promises'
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
  const target = await realpath(resolve(root, subdir))
  if (!inside(root, target) || !inside(root, await realpath(join(target, 'index.html')))) {
    throw Error('The static site must be inside the checkout')
  }
  return target
}

function fail(res: ServerResponse, status: number) {
  res.writeHead(status).end()
}

export async function serve(directory: string, spa = false) {
  const root = await realpath(directory)
  const server = createServer(async (req, res) => {
    if (req.headers.host !== host) return fail(res, 403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405)
    try {
      const raw = decodeURIComponent((req.url ?? '').split('?')[0]!)
      if (raw.includes('\\') || raw.includes('\0') || raw.includes(':') ||
          raw.split('/').some(segment => segment.startsWith('.'))) return fail(res, 403)
      let file = resolve(root, '.' + raw)
      if (!inside(root, file)) return fail(res, 403)
      const info = await stat(file).catch(() => null)
      if (!info && spa && req.headers.accept?.includes('text/html')) file = join(root, 'index.html')
      else if (info?.isDirectory()) file = join(file, 'index.html')
      const actual = await realpath(file)
      if (!inside(root, actual)) return fail(res, 403)
      const body = await readFile(actual)
      res.writeHead(200, {
        'Content-Type': contentType(extname(actual)) || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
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
