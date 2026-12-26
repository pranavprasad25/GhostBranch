import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import test from 'node:test'
import { validateStack } from '../dist/compose.js'

test('reject external volumes and public bindings before starting a Compose project', () => {
  const services = { web: { ports: [{ host_ip: '127.0.0.1' }] } }
  validateStack({ services, volumes: { data: { name: 'test_data' } } }, 'test')
  for (const volume of [{ name: 'database' }, { name: 'test_data', external: true }]) {
    assert.throws(() => validateStack({ services, volumes: { data: volume } }, 'test'))
  }
  assert.throws(() => validateStack({ services: { web: { ports: [{}] } } }, 'test'))
  assert.throws(() => validateStack({ services: { web: { volumes: [{ type: 'bind' }] } } }, 'test'))
})

test('Compose services use isolated resources and unprivileged builds', () => {
  const web = { ports: [{ host_ip: '127.0.0.1' }], security_opt: ['no-new-privileges:true'],
    volumes: [{ type: 'volume' }, { type: 'tmpfs' }] }
  const config = { services: { web }, networks: { default: { name: 'test_default' } } }
  validateStack(config, 'test')
  for (const extra of [
    { privileged: true }, { pid: 'host' }, { ipc: 'host' }, { network_mode: 'host' }, { userns_mode: 'host' },
    { cap_add: ['SYS_ADMIN'] }, { security_opt: ['seccomp:unconfined'] }, { devices: ['device'] },
    { volumes_from: ['container:other'] }, { secrets: ['key'] }, { configs: ['settings'] },
    { build: { network: 'host' } }, { build: { ssh: ['default'] } }, { build: { secrets: ['token'] } }
  ]) {
    assert.throws(() => validateStack({ services: { web, worker: extra } }, 'test'))
  }
  for (const network of [{ name: 'shared' }, { name: 'test_shared', external: true }, { name: 'test_net', driver: 'host' }]) {
    assert.throws(() => validateStack({ ...config, networks: { net: network } }, 'test'))
  }
  for (const extra of [{ driver_opts: { o: 'bind' } }, { driver: 'custom' }]) {
    assert.throws(() => validateStack({ ...config, volumes: { db: { name: 'test_db', ...extra } } }, 'test'))
  }
})

test('never silently accept an irrelevant redaction or consent switch', async () => {
  for (const args of [['record', '--redact'], ['import', '--redact'], ['hunt', '--consent']]) {
    await assert.rejects(promisify(execFile)(process.execPath, ['dist/cli.js', ...args]),
      e => e.code === 2 && e.stderr.includes('Unsupported option'))
  }
})

test('empty option values cannot silently switch modes or use the working directory', async () => {
  for (const option of ['--compose=', '--repo=  ', '--port=', '--root=', '--flow=']) {
    await assert.rejects(promisify(execFile)(process.execPath, ['dist/cli.js', 'compare', 'HEAD', 'HEAD', option]),
      e => e.code === 2 && e.stderr.includes(option.split('=')[0] + ' needs a non-empty value'))
  }
})
