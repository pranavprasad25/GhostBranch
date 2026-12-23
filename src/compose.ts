import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'

const exec = promisify(execFile)
export type Compose = { file: string, port: number }

type Manifest = {
  volumes?: Record<string, { name?: string, external?: boolean, driver?: string, driver_opts?: object }>
  networks?: Record<string, { name?: string, external?: boolean, driver?: string, driver_opts?: object }>
  services?: Record<string, {
    network_mode?: string
    privileged?: boolean
    pid?: string
    ipc?: string
    uts?: string
    userns_mode?: string
    cap_add?: string[]
    devices?: unknown[]
    device_cgroup_rules?: unknown[]
    security_opt?: string[]
    volumes_from?: string[]
    secrets?: unknown[]
    configs?: unknown[]
    build?: { network?: string, privileged?: boolean, ssh?: unknown[], secrets?: unknown[], entitlements?: string[] }
    volumes?: Array<{ type: string }>
    ports?: Array<{ host_ip?: string }>
  }>
}

// Reserve teardown for project-scoped resources. Never let an explicitly
// named database volume be removed by the cleanup of a generated stack.
export function validateStack(config: Manifest, project: string) {
  for (const volume of Object.values(config.volumes ?? {})) {
    if (volume.external || !volume.name?.startsWith(project + '_') || volume.driver_opts ||
        (volume.driver && volume.driver !== 'local')) throw Error('Use project-scoped local volumes without driver options')
  }
  for (const network of Object.values(config.networks ?? {})) {
    if (network.external || !network.name?.startsWith(project + '_') || network.driver_opts ||
        (network.driver && network.driver !== 'bridge')) throw Error('Use project-scoped bridge networks')
  }
  for (const service of Object.values(config.services ?? {})) {
    if ((service.network_mode && service.network_mode !== 'none') ||
        service.ports?.some(port => port.host_ip !== '127.0.0.1')) {
      throw Error('Publish Compose ports only on 127.0.0.1')
    }
    if (service.volumes_from?.length || service.volumes?.some(m => !['volume', 'tmpfs'].includes(m.type))) {
      throw Error('Use isolated volumes or tmpfs')
    }
    if (service.privileged || service.pid || service.uts || service.userns_mode ||
        (service.ipc && service.ipc !== 'private') || service.cap_add?.length || service.devices?.length ||
        service.device_cgroup_rules?.length || service.secrets?.length || service.configs?.length ||
        service.security_opt?.some(option => !/^no-new-privileges([:=]true)?$/.test(option))) {
      throw Error('Use unprivileged Compose services without shared host resources')
    }
    const build = service.build
    if (build?.privileged || build?.ssh?.length || build?.secrets?.length || build?.entitlements?.length ||
        (build?.network && !['default', 'none'].includes(build.network))) {
      throw Error('Use an unprivileged build without host networking, SSH or secrets')
    }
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
