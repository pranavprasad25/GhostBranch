import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

const exec = promisify(execFile)
export type Compose = { file: string, port: number }

export async function withStack<T>(cwd: string, config: Compose, signal: AbortSignal,
  run: (origin: string) => Promise<T>) {
  const root = await realpath(cwd)
  const file = await realpath(resolve(root, config.file))
  const path = relative(root, file)
  if (isAbsolute(path) || path.split(sep)[0] === '..') throw Error('Compose file must be inside its checkout')
  const project = 'gb-' + randomUUID()
  const docker = async (...args: string[]) => (await exec('docker', [
    'compose', '--project-name', project, '--file', file, ...args
  ], { cwd, windowsHide: true, maxBuffer: 8_000_000, timeout: 240000 })).stdout.trim()
  signal.throwIfAborted()
  try {
    await docker('up', '--build', '--detach', '--wait', '--wait-timeout', '120')
    const address = await docker('port', 'web', String(config.port))
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Expose web on a loopback-only port')
    const origin = 'http://' + address
    for (let i = 0; i < 60; i++) {
      signal.throwIfAborted()
      const ready = await fetch(origin, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(1000) })
        .then(r => r.status < 500, () => false)
      if (ready) return await run(origin)
      await delay(500, undefined, { signal })
    }
    throw Error('Docker web service did not become ready')
  } finally {
    await docker('down', '--volumes', '--remove-orphans', '--rmi', 'local')
  }
}
