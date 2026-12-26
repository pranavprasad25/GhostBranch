#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { hunt } from './hunt.js'
import type { Engine } from './playback.js'
import { benchmark } from './bench.js'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { writePrivate } from './files.js'
import { join, resolve } from 'node:path'
import { environments, type Source } from './environments.js'
import { readFlow, type Flow } from './flow.js'
import { localOrigin } from './server.js'
import { replay } from './runner.js'
import { exitCode, type Policy } from './results.js'
import { importFile } from './imports.js'
import { mirror } from './mirror.js'
import { record } from './recorder.js'
import { demo } from './demo.js'
import { writeReport } from './report.js'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const help = `GhostBranch ${version} · Replay one journey across two versions

  ghostbranch hunt <good> <bad> --step 5 --flow journey.json
  ghostbranch demo --step 5         Hunt the seeded coupon regression
  ghostbranch import session events.json samples.json --consent --flow new.json
  ghostbranch import har reviewed.har https://app.example --consent --flow new.json
  ghostbranch mirror http://localhost:3000 http://localhost:3001
  ghostbranch record http://localhost:3000 --flow journey.json
  ghostbranch demo                  Run the seeded checkout comparison (report only)
  ghostbranch compare <base> <candidate> --flow journey.json
  ghostbranch compare http://localhost:3000 http://localhost:3001 --flow journey.json

  --bench <runs>          Benchmark two passing flows after warm-up (2–30 repetitions)
  --browser <engine>      chromium (default), firefox or webkit
  --ollama <model>        Ask local Ollama about a verified patch (opt in)
  --step <number>         Investigate this one-based expectText step (hunt or demo)
  --limit <revisions>     First-parent audit limit (default 100)
  --redact                Keep summary evidence only, omit images, user text and URLs
  --repo <path>           Trusted Git repository (default current directory)
  --root <path>           Static site inside each checkout (default . or dist with --build)
  --compose <file>        Start two trusted Docker Compose projects with service web
  --port <number>         Container port of web (default 3000)
  --build                 Execute npm ci and npm run build in both trusted checkouts
  --spa                   Use index.html for missing HTML routes
  --out <directory>       New run directory (default .ghostbranch/run-*)
  --tolerance <percent>   Allowed changed pixels per frame (0 to 100, default 0)
  --fail-on <policy>      checks (default), any, or none
  -h, --help              Show usage
  -v, --version           Show version

Exit codes: 0 accepted, 1 policy failed, 2 invalid input or infrastructure error, 3 inconclusive hunt.`

async function outputDirectory(destination?: string) {
  if (destination !== undefined) {
    if (!destination.trim()) throw Error('--out needs a new directory')
    const dir = resolve(destination)
    await mkdir(resolve(dir, '..'), { recursive: true, mode: 0o700 })
    await mkdir(dir, { mode: 0o700 })
    return dir
  }
  const parent = resolve('.ghostbranch')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  return mkdtemp(join(parent, 'run-'))
}

async function main(signal: AbortSignal) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      ollama: { type: 'string' }, step: { type: 'string' }, limit: { type: 'string' }, bench: { type: 'string' }, redact: { type: 'boolean' }, consent: { type: 'boolean' }, browser: { type: 'string' },
      flow: { type: 'string' }, repo: { type: 'string' }, root: { type: 'string' },
      compose: { type: 'string' }, port: { type: 'string' }, build: { type: 'boolean' }, spa: { type: 'boolean' }, out: { type: 'string' },
      tolerance: { type: 'string' }, 'fail-on': { type: 'string' }
    }
  })
  if (values.version) { console.log(version); return 0 }
  if (values.help || !process.argv.slice(2).length) { console.log(help); return 0 }
  const [command, a, b] = positionals
  const allowed: Record<string, string[]> = {
    mirror: [],
    import: ['consent', 'flow'],
    record: ['flow'],
    demo: ['browser', 'out', 'redact', 'step', 'limit', 'ollama', 'tolerance', 'fail-on'],
    compare: ['repo', 'flow', 'root', 'spa', 'build', 'port', 'compose', 'tolerance', 'browser', 'out', 'bench', 'redact', 'fail-on'],
    hunt: ['repo', 'flow', 'root', 'spa', 'build', 'browser', 'out', 'step', 'limit', 'ollama', 'redact']
  }
  if (!command || !Object.hasOwn(allowed, command)) throw Error('Unknown command. Try --help.')
  for (const [key, value] of Object.entries(values)) {
    if (!allowed[command]!.includes(key)) throw Error('Unsupported option --' + key + ' for ' + command)
    if (typeof value === 'string' && !value.trim()) throw Error('--' + key + ' needs a non-empty value')
  }
  if (command === 'mirror') {
    if (!a || !b || positionals.length !== 3) throw Error('Expected mirror <origin> <origin>')
    await mirror(a, b, signal)
    return 0
  }
  if (command === 'import') {
    const mapping = positionals[3]
    if (!values.flow || !b || !mapping || positionals.length !== 4 || (a !== 'session' && a !== 'har')) {
      throw Error('Expected import session|har <file> <samples.json|origin> --consent --flow new.json')
    }
    await importFile(a, b, mapping, values.flow, !!values.consent)
    return 0
  }
  const tolerance = Number(values.tolerance ?? 0)
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100) {
    throw Error('--tolerance must be a percentage from 0 to 100')
  }
  const browser = values.browser ?? 'chromium'
  if (browser !== 'chromium' && browser !== 'firefox' && browser !== 'webkit') throw Error('Unknown --browser')
  const engine: Engine = browser
  const policy = values['fail-on'] ?? 'checks'
  if (policy !== 'checks' && policy !== 'any' && policy !== 'none') throw Error('Unknown --fail-on policy')
  const port = Number(values.port ?? 3000)
  if ((values.port && !values.compose) || (values.compose && (command !== 'compare' || values.root ||
      values.build || values.spa || values.bench || !Number.isInteger(port) || port < 1 || port > 65535))) {
    throw Error('--compose needs a Git comparison and a valid container port without static build or benchmark flags')
  }
  const gitOptions = values.compose || values.repo !== undefined || values.root !== undefined || values.build || values.spa

  const selected = command === 'hunt' || (command === 'demo' && values.step !== undefined)
  if (values.ollama && (!selected || values.redact)) throw Error('--ollama requires an unredacted hunt')
  if ((selected || values.bench !== undefined) && (values.tolerance !== undefined || values['fail-on'] !== undefined)) {
    throw Error('--fail-on and --tolerance apply only to comparisons')
  }
  const number = Number(values.step)
  const limit = Number(values.limit ?? 100)
  if (selected && (!Number.isInteger(number) || number < 1 || !Number.isInteger(limit) || limit < 1 || limit > 10000)) {
    throw Error('Hunt requires --step and an audit limit between 1 and 10000')
  }
  if (!selected && (values.step || values.limit)) throw Error('Use hunt or demo for a history search')
  const bench = values.bench === undefined ? undefined : Number(values.bench)
  if (bench !== undefined && (command !== 'compare' || !Number.isInteger(bench) || bench < 2 || bench > 30)) {
    throw Error('Use compare --bench with 2–30 repetitions')
  }
  async function compare(source: Source, flow: Flow, rule: Policy) {
    if (selected && 'urls' in source) throw Error('Hunt requires Git commits')
    const dir = await outputDirectory(values.out)
    if (selected && 'repo' in source) {
      const result = await hunt(source, flow, signal, engine, {
        model: values.ollama, step: number, limit, dir, redacted: !!values.redact
      })
      return result.status === 'verified' ? 0 : 3
    }
    console.log('\n' + (values.redact ? 'Redacted journey' : flow.name) + ' · ' + flow.steps.length + ' steps')
    if (bench !== undefined) {
      const samples = await environments(source, signal, sites =>
        benchmark(sites, flow, signal, engine, bench))
      const path = join(dir, 'benchmark.json')
      await writePrivate(path, JSON.stringify({ engine, warmups: 1, samples }, null, 2))
      console.table(samples.map((s, i) => ({ side: i ? 'candidate' : 'baseline',
        medianMs: s.latencyMs.median, p95Ms: s.latencyMs.p95, medianJsHeapBytes: s.jsHeapBytes?.median ?? 'n/a' })))
      console.log('Benchmark:', path)
      return 0
    }
    const result = await replay({ redacted: values.redact, engine, source, flow, dir, signal, tolerance, progress(frame) {
      const status = frame.failed ? 'FAIL' : frame.sides.some(s => s.status === 'blocked') ?
        'SKIP' : frame.differences.length ? 'DIFF' : 'PASS'
      console.log(`  ${status}  ${frame.index}. ${values.redact ? frame.action : frame.title}  ${frame.differences.join(', ')}`.trimEnd())
    } })
    if (command === 'demo') result.demo = true
    await writeReport(dir, result)
    const summary = result.summary
    console.log('\nFirst difference:', summary.firstDifference ?? 'none')
    console.log('First failure:', summary.firstFailure ?? 'none')
    console.log('Report:', join(dir, 'report.html'))
    console.log('JSON:', join(dir, 'result.json'))
    return exitCode(summary, rule)
  }

  if (command === 'record') {
    if (positionals.length !== 2 || !a || !values.flow) {
      throw Error('Expected record <local-url> --flow new-file.json')
    }
    await record(a, values.flow, signal)
    return 0
  }
  if (command === 'demo') {
    if (positionals.length !== 1 || gitOptions || values.flow) throw Error('Demo uses its own revisions and flow')
    return demo((source, flow) => compare(source, flow, values['fail-on'] ? policy : 'none'))
  }
  if ((command !== 'compare' && command !== 'hunt') || !a || !b || positionals.length !== 3 || !values.flow) {
    throw Error('Expected compare <base> <candidate> --flow journey.json. Try --help.')
  }
  const flow = await readFlow(values.flow)
  if (a.includes('://') || b.includes('://')) {
    if (gitOptions) throw Error('Git options cannot be used with URLs')
    return compare({ urls: [localOrigin(a), localOrigin(b)] }, flow, policy)
  }
  return compare({
    compose: values.compose ? { file: values.compose, port } : undefined,
    repo: resolve(values.repo ?? '.'), refs: [a, b], build: !!values.build, spa: !!values.spa,
    root: values.root ?? (values.build ? 'dist' : '.')
  }, flow, policy)
}

const controller = new AbortController()
const stop = () => controller.abort(Error('Interrupted'))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
try {
  process.exitCode = await main(controller.signal)
} catch (error) {
  if (!controller.signal.aborted) console.error('GhostBranch:', error instanceof Error ? error.message : error)
  process.exitCode = 2
} finally {
  if (controller.signal.aborted) {
    console.error('GhostBranch interrupted')
    process.exitCode = 130
  }
  process.off('SIGINT', stop)
  process.off('SIGTERM', stop)
}
