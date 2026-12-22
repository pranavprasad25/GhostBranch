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

test('never silently accept an irrelevant redaction or consent switch', async () => {
  for (const args of [['record', '--redact'], ['import', '--redact'], ['hunt', '--consent']]) {
    await assert.rejects(promisify(execFile)(process.execPath, ['dist/cli.js', ...args]),
      e => e.code === 2 && e.stderr.includes('Unsupported option'))
  }
})
