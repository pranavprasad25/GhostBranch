import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

const exec = promisify(execFile)
export type Compose = { file: string, port: number }

type Manifest = {
  volumes?: Record<string, { name?: string, external?: boolean }>
  services?: Record<string, {
    network_mode?: string
    volumes?: Array<{ type: string }>
    ports?: Array<{ host_ip?: string }>
  }>
}

// Reserve teardown for project-scoped resources. Never let an explicitly
// named database volume be removed by the cleanup of a generated stack.
export function validateStack(config: Manifest, project: string) {
  for (const volume of Object.values(config.volumes ?? {})) {
    if (volume.external || !volume.name?.startsWith(project + '_')) throw Error('Use project-scoped volumes')
  }
  for (const service of Object.values(config.services ?? {})) {
    if (service.network_mode === 'host' || service.ports?.some(port => port.host_ip !== '127.0.0.1')) {
      throw Error('Publish Compose ports only on 127.0.0.1')
    }
    if (service.volumes?.some(mount => mount.type === 'bind')) throw Error('Use isolated volumes instead of bind mounts')
  }
  if (!config.services?.web) throw Error('Missing web service')
}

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
  validateStack(JSON.parse(await docker('config', '--format', 'json')), project)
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
