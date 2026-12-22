import { withStack, type Compose } from './compose.js'
import { spawn } from 'node:child_process'
import { withRevisions, type Pair } from './git.js'
import { serve, webRoot, localOrigin } from './server.js'

export type Site = { ref: string, commit?: string, origin: string }
export type Source =
  | { urls: Pair<string> }
  | { repo: string, refs: Pair<string>, root: string, build: boolean, spa: boolean, compose?: Compose }

export async function buildSite(cwd: string, signal: AbortSignal) {
  // These commands are intentionally fixed. No arguments come from a flow or revision name.
  for (const args of [['ci', '--no-audit', '--no-fund'], ['run', 'build']]) {
    signal.throwIfAborted()
    await new Promise<void>((ok, fail) => {
      const child = spawn('npm', args, {
        cwd, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'],
        shell: process.platform === 'win32'
      })
      child.once('error', fail)
      child.once('exit', (code, sig) => {
        if (code === 0) ok()
        else fail(Error('npm ' + args.join(' ') + ' failed (' + (sig ?? code) + ')'))
      })
    })
  }
}

export async function environments<T>(
  source: Source, signal: AbortSignal, use: (sites: Pair<Site>) => Promise<T>
): Promise<T> {
  signal.throwIfAborted()
  if ('urls' in source) {
    const site = (ref: string) => ({ ref, origin: localOrigin(ref) })
    return use([site(source.urls[0]), site(source.urls[1])])
  }
  const { build, root, spa } = source
  return withRevisions(source.repo, source.refs, async pair => {
    const stack = source.compose
    if (stack) {
      const site = (i: 0 | 1, origin: string) => ({ ref: pair[i].ref, commit: pair[i].commit, origin })
      return withStack(pair[0].directory, stack, signal, left =>
        withStack(pair[1].directory, stack, signal, right => use([site(0, left), site(1, right)])))
    }
    const servers: Awaited<ReturnType<typeof serve>>[] = []
    async function prepare(i: 0 | 1) {
      const { ref, commit, directory } = pair[i]
      if (build) await buildSite(directory, signal)
      signal.throwIfAborted()
      const site = await webRoot(directory, root).catch((cause: NodeJS.ErrnoException) => {
        if (cause.code !== 'ENOENT') throw cause
        throw new Error('Cannot find the web root or index.html for ' + ref +
          '. Check --root ' + JSON.stringify(root) + ' or use --build for a trusted npm app.', { cause })
      })
      const server = await serve(site, spa)
      servers.push(server)
      return { ref, commit, origin: server.origin }
    }
    try {
      return await use([await prepare(0), await prepare(1)])
    } finally {
      await Promise.all(servers.map(server => server.close()))
    }
  })
}
