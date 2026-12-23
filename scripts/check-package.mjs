import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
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
const manifest = JSON.parse(await readFile('package.json', 'utf8'))
const { stdout } = await exec('git', ['ls-files', '-z', '--', 'src/*.ts'])
const compiled = stdout.split('\0').filter(Boolean).map(path => path.replace(/^src\//, 'dist/').replace(/\.ts$/, '.js'))
const expected = ['package.json', 'README.md', 'LICENSE', ...compiled,
  ...manifest.files.filter(path => path !== 'dist/*.js')]
assert.deepEqual(artifact.files.map(f => f.path).sort(), expected.sort(), 'Unexpected or missing package files')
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
const digest = createHash('sha256').update(await readFile(archive)).digest('hex')
await writeFile(archive + '.sha256', digest + '  ' + artifact.filename + '\n')
console.log('SHA-256', digest)
