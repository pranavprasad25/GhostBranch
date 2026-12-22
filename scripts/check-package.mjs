import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { temporary } from '../dist/git.js'

const exec = promisify(execFile)
const npm = (...args) => exec(process.execPath, [process.env.npm_execpath, ...args], { windowsHide: true })
const destination = resolve('.ghostbranch', 'release')
await mkdir(destination, { recursive: true })
const pack = await npm('pack', '--json', '--ignore-scripts', '--pack-destination', destination)
const [artifact] = JSON.parse(pack.stdout)
const archive = join(destination, artifact.filename)
assert.ok(artifact.files.every(f => /^(dist\/|examples\/|report\/|docs\/|package\.json$|LICENSE$|README\.md$|ROADMAP\.md$|CONTRIBUTING\.md$)/.test(f.path)))
console.log('Built', archive)
await temporary(async cwd => {
  await npm('install', '--prefix', cwd, '--no-audit', '--no-fund', '--ignore-scripts', '--prefer-offline', archive)
  const cli = join(cwd, 'node_modules', 'ghostbranch', 'dist', 'cli.js')
  const run = (...args) => exec(process.execPath, [cli, ...args], { cwd, windowsHide: true })
  assert.equal((await run('--version')).stdout.trim(), artifact.version)
  await run('demo', '--out', 'run')
  const report = JSON.parse(await readFile(join(cwd, 'run', 'result.json'), 'utf8'))
  assert.equal(report.summary.firstDifference, 2)
  assert.equal(report.summary.firstRegression, 5)
  assert.ok((await readFile(join(cwd, 'run', 'report.html'), 'utf8')).includes('data:image/png'))
  console.log('Fresh installation and demo passed for', artifact.version)
})
